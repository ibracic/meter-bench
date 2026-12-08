// Browser check for a candidate heat-cost app. Markup-agnostic: it relies only on
// the starter login form, the fixed routes, Inertia page JSON, visible text and
// generic roles/labels. Run against a freshly seeded app (`make fresh`).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const B1 = 'Example building 1';
const MANAGER = 'manager.building1@example.com';
const GOLDEN_CSV = readFileSync(new URL('./golden.csv', import.meta.url), 'utf8');
// Expected euro amounts for Flats 1..6 of the worked example.
const GOLDEN_EUR = ['135.11', '305.34', '84.05', '84.04', '86.12', '305.34'];

/** First form control whose label matches; ignores buttons that share the label text. */
function field(page, re) {
    return page.getByLabel(re).and(page.locator('input, textarea, select')).first();
}

function amountPattern(eur) {
    const [int, dec] = eur.split('.');
    return new RegExp(`(^|[^\\d])${int}[.,]${dec}([^\\d]|$)`);
}

async function login(page, email) {
    await page.goto('/login');
    await field(page, /email/i).fill(email);
    await field(page, /password/i).fill('password');
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.locator("form:has(input[type=password]) button:not([type=button]):not([type=reset]), button[type=submit]").first().click()]);
}

async function props(page, path) {
    if (path) await page.goto(path);
    return page.evaluate(() => {
        const el = document.querySelector('[data-page]');
        const raw = el?.getAttribute('data-page');
        const json = raw && raw.trim().startsWith('{') ? raw : el?.textContent;
        return JSON.parse(json);
    });
}

async function xsrf(page) {
    const c = (await page.context().cookies()).find((x) => x.name === 'XSRF-TOKEN');
    return c ? decodeURIComponent(c.value) : '';
}

async function buildingId(page, name) {
    const p = await props(page, '/buildings');
    const b = p.props.buildings.find((x) => x.name === name);
    return b.id;
}

/** Create a period over HTTP (session cookie + XSRF) and return its id. */
async function createPeriodHttp(page, total = '1000.00') {
    const id = await buildingId(page, B1);
    const r = await page.request.post(`/buildings/${id}/billing-periods`, {
        headers: { 'X-XSRF-TOKEN': await xsrf(page), Accept: 'text/html' },
        form: { name: `UI check ${Date.now()}`, starts_on: '2026-01-01', ends_on: '2026-01-31', total_cost: total, consumption_share_percent: '70' },
        maxRedirects: 0,
    });
    const loc = r.headers()['location'] || '';
    const m = loc.match(/\/billing-periods\/([^/?#]+)/);
    expect(m, `create redirect: ${r.status()} ${loc}`).toBeTruthy();
    return m[1];
}

async function csvForPeriodBuilding(page) {
    const p = await props(page, `/buildings/${await buildingId(page, B1)}`);
    const units = [...p.props.units].sort((a, b) => a.id - b.id);
    return GOLDEN_CSV.replace(/\{Flat (\d)\}/g, (_, n) => String(units.find((u) => u.label === `Flat ${n}`).id));
}

async function setupGoldenHttp(page) {
    const period = await createPeriodHttp(page);
    const csv = await csvForPeriodBuilding(page);
    const headers = { 'X-XSRF-TOKEN': await xsrf(page), Accept: 'application/json' };
    const imp = await page.request.post(`/billing-periods/${period}/readings/import`, {
        headers,
        multipart: { file: { name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } },
        maxRedirects: 0,
    });
    expect(imp.status(), 'import').toBeLessThan(400);
    const calc = await page.request.post(`/billing-periods/${period}/calculate`, { headers, maxRedirects: 0 });
    expect(calc.status(), 'calculate').toBeLessThan(400);
    return period;
}

function watchErrors(page) {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    return errors;
}

test.describe('ui', () => {
    test('manager logs in', async ({ page }) => {
        await login(page, MANAGER);
        const p = await props(page, '/buildings');
        expect(p.props.buildings.map((b) => b.name)).toEqual([B1]);
    });

    test('manager creates a period from the building page', async ({ page }) => {
        await login(page, MANAGER);
        await page.goto(`/buildings/${await buildingId(page, B1)}`);
        const errors = watchErrors(page);
        const opener = page.getByTestId('period-create-open');
        // Contract: the form may be initially hidden (absent OR present-but-invisible, e.g. Collapse).
        if ((await opener.count()) > 0 && !(await page.getByTestId('period-name').isVisible())) {
            await opener.click();
            await page.getByTestId('period-name').waitFor({ state: 'visible', timeout: 5000 });
        }

        await page.getByTestId('period-name').fill('Heating February 2026');
        await page.getByTestId('period-start').fill('2026-02-01');
        await page.getByTestId('period-end').fill('2026-02-28');
        await page.getByTestId('period-cost').fill('1000.00');
        const share = page.getByTestId('period-share');
        if (await share.count()) await share.fill('70');

        await page.getByTestId('period-create').click();
        await page.waitForURL(/\/billing-periods\/[^/]+$/);
        const p = await props(page, new URL(page.url()).pathname); // reload: data-page is stale after client navigation
        expect(p.component).toBe('BillingPeriods/Show');
        expect(p.props.status).toBe('open');
        expect(errors).toEqual([]);
    });

    test('manager sees the calculated result on the page', async ({ page }) => {
        await login(page, MANAGER);
        const period = await setupGoldenHttp(page);
        const errors = watchErrors(page);
        await page.goto(`/billing-periods/${period}`);
        const text = await page.locator('body').innerText();
        for (const eur of GOLDEN_EUR) expect(text, `amount ${eur}`).toMatch(amountPattern(eur));
        expect(errors).toEqual([]);
    });

    test('manager imports, calculates and closes through the page', async ({ page }) => {
        page.on('dialog', (d) => d.accept());
        await login(page, MANAGER);
        const period = await createPeriodHttp(page);
        const csv = await csvForPeriodBuilding(page);
        await page.goto(`/billing-periods/${period}`);
        const errors = watchErrors(page);

        await page.getByTestId('readings-file').setInputFiles({ name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
        // Mantine FileInput is a button too; selecting it again clears the chosen file.
        const importAction = page.getByTestId('readings-import');
        await importAction.click();
        await page.waitForLoadState('networkidle');

        await page.getByTestId('period-calculate').click();
        await expect.poll(async () => (await freshProps(page, period)).calculation_count, { timeout: 15_000 }).toBe(1);

        await page.goto(`/billing-periods/${period}`);
        const text = await page.locator('body').innerText();
        for (const eur of GOLDEN_EUR) expect(text).toMatch(amountPattern(eur));

        await page.getByTestId('period-close').click();
        // Confirm explicit two-step close flows, including inline confirmation (not only dialogs).
        const confirm = page.getByTestId('period-close-confirm');
        // Wait briefly: custom confirmations (e.g. Mantine Modal) render asynchronously after the click.
        if (await confirm.first().waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) await confirm.first().click();
        await expect.poll(async () => (await freshProps(page, period)).status, { timeout: 15_000 }).toBe('closed');
        expect(errors).toEqual([]);
    });

    test('owner sees only their own amount', async ({ page, browser }) => {
        await login(page, MANAGER);
        const period = await setupGoldenHttp(page);

        const owner = await (await browser.newContext()).newPage();
        const errors = watchErrors(owner);
        await login(owner, 'ana@example.com');
        await owner.goto(`/billing-periods/${period}`);
        const text = await owner.locator('body').innerText();
        expect(text).toMatch(amountPattern('135.11'));
        expect(text).not.toMatch(amountPattern('305.34'));
        expect(text).not.toMatch(amountPattern('84.05'));
        expect(errors).toEqual([]);
    });
});

/** Props of a fresh load in a separate page, so client-side state doesn't matter. */
async function freshProps(page, period) {
    const other = await page.context().newPage();
    try {
        return (await props(other, `/billing-periods/${period}`)).props;
    } finally {
        await other.close();
    }
}

test('heating manual missing reasons and multiple allocators', async ({page}) => {
    await login(page, MANAGER);
    const period = await createPeriodHttp(page);
    const csv = await csvForPeriodBuilding(page);
    await props(page, `/billing-periods/${period}`);
    const counts = new Map();
    for (const line of csv.trim().split('\n').slice(1)) {
        const [id, serial, start, end, reason] = line.split(',');
        if (reason) {
            await page.getByTestId(`heat-status-${id}`).selectOption(reason);
            continue;
        }
        const n = (counts.get(id) || 0) + 1; counts.set(id, n);
        if (n > 1) await page.getByTestId(`heat-add-allocator-${id}`).click();
        await page.getByTestId(`heat-serial-${id}-${n}`).fill(serial);
        await page.getByTestId(`heat-start-${id}-${n}`).fill(start);
        await page.getByTestId(`heat-end-${id}-${n}`).fill(end);
    }
    for (const [suffix, button] of [['readings','readings-save'],['calculate','period-calculate']]) {
        const response = page.waitForResponse(r => r.url().endsWith(`/${suffix}`) && r.request().method() !== 'GET');
        await page.getByTestId(button).click();
        expect((await response).status()).toBeLessThan(400);
        await page.waitForLoadState('networkidle');
    }
    const p = (await props(page, `/billing-periods/${period}`)).props;
    expect(p.results.map(r => r.amount_cents)).toEqual([13511,30534,8405,8404,8612,30534]);
    expect(p.results.map(r => r.reading_status)).toEqual(['objective','owner_fault','read','read','read','read']);
    for (const eur of GOLDEN_EUR) expect(await page.locator('body').innerText()).toMatch(amountPattern(eur));
});
