// v3 browser checks for docs/robustness.md: unsaved editor vs Calculate/Close, editor refresh after
// import, and manual entry for the 40-unit building. Uses only published testids, routes and props.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const GOLDEN_CSV = readFileSync(new URL('./golden.csv', import.meta.url), 'utf8');
const SCENARIOS = JSON.parse(readFileSync(new URL('../hidden/tests/Hidden/scenarios.json', import.meta.url), 'utf8'));
const GOLDEN_CENTS = [13511, 30534, 8405, 8404, 8612, 30534];
const B1 = { name: 'Example building 1', manager: 'manager.building1@example.com' };
const B3 = { name: 'Example building 3', manager: 'manager.building3@example.com' };

function field(page, re) {
    return page.getByLabel(re).and(page.locator('input, textarea, select')).first();
}

async function login(page, email) {
    await page.goto('/login');
    await field(page, /email/i).fill(email);
    await field(page, /password/i).fill('password');
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')),
        page.locator('form:has(input[type=password]) button:not([type=button]):not([type=reset]), button[type=submit]').first().click()]);
}

async function props(page, path) {
    if (path) await page.goto(path);
    return page.evaluate(() => {
        const el = document.querySelector('[data-page]');
        const raw = el?.getAttribute('data-page');
        return JSON.parse(raw && raw.trim().startsWith('{') ? raw : el?.textContent).props;
    });
}

async function freshProps(page, period) {
    const other = await page.context().newPage();
    try { return await props(other, `/billing-periods/${period}`); } finally { await other.close(); }
}

async function headers(page) {
    const c = (await page.context().cookies()).find((x) => x.name === 'XSRF-TOKEN');
    return { 'X-XSRF-TOKEN': c ? decodeURIComponent(c.value) : '', Accept: 'application/json' };
}

/** label -> unit id for a building, via the published Buildings/Index and Buildings/Show props. */
async function units(page, building) {
    const id = (await props(page, '/buildings')).buildings.find((b) => b.name === building.name).id;
    const list = (await props(page, `/buildings/${id}`)).units;
    return { id, byLabel: Object.fromEntries(list.map((u) => [u.label, u.id])), sorted: [...list].sort((a, b) => a.id - b.id) };
}

async function createPeriod(page, building, total, share) {
    const { id } = await units(page, building);
    const r = await page.request.post(`/buildings/${id}/billing-periods`, {
        headers: { ...(await headers(page)), Accept: 'text/html' }, maxRedirects: 0,
        form: { name: `UI robustness ${Date.now()}`, starts_on: '2026-01-01', ends_on: '2026-01-31', total_cost: total, consumption_share_percent: String(share) },
    });
    const m = (r.headers()['location'] || '').match(/\/billing-periods\/([^/?#]+)/);
    expect(m, `create redirect: ${r.status()}`).toBeTruthy();
    return m[1];
}

async function goldenCsv(page) {
    const { sorted } = await units(page, B1);
    return GOLDEN_CSV.replace(/\{Flat (\d)\}/g, (_, n) => String(sorted.find((u) => u.label === `Flat ${n}`).id));
}

/** Golden period imported and calculated over HTTP: valid to close, calculation_count 1. */
async function goldenPeriod(page) {
    const period = await createPeriod(page, B1, '1000.00', 70);
    const h = await headers(page);
    const imp = await page.request.post(`/billing-periods/${period}/readings/import`, { headers: h, maxRedirects: 0,
        multipart: { file: { name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(await goldenCsv(page)) } } });
    expect(imp.status(), 'import').toBeLessThan(400);
    const calc = await page.request.post(`/billing-periods/${period}/calculate`, { headers: h, maxRedirects: 0 });
    expect(calc.status(), 'calculate').toBeLessThan(400);
    return period;
}

/** Make the editor dirty: a much larger end reading for the first allocator of Flat 3. */
async function editFlat3(page) {
    const { byLabel } = await units(page, B1);
    return byLabel['Flat 3'];
}

const cents = (p) => (p.results || []).map((r) => r.amount_cents);

async function clickAndSettle(page, testid) {
    await page.getByTestId(testid).click();
    const confirm = page.getByTestId('period-close-confirm');
    if (testid === 'period-close' && await confirm.first().waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
        await confirm.first().click();
    }
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
}

test('unsaved editor changes are not calculated on old readings', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await login(page, B1.manager);
    const period = await goldenPeriod(page);
    const unit = await editFlat3(page);
    await page.goto(`/billing-periods/${period}`);
    await page.getByTestId(`heat-end-${unit}-1`).fill('99999.000');
    const calc = page.getByTestId('period-calculate');
    if (await calc.isDisabled()) {
        await expect(page.getByTestId('period-close')).toBeDisabled();
        return;
    }
    await clickAndSettle(page, 'period-calculate');
    const p = await freshProps(page, period);
    if (p.calculation_count > 1) {
        expect(cents(p), 'a new calculation must use the edited readings, not the old saved ones').not.toEqual(GOLDEN_CENTS);
    }
});

test('unsaved editor changes do not let close lock the old result', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await login(page, B1.manager);
    const period = await goldenPeriod(page);
    const unit = await editFlat3(page);
    await page.goto(`/billing-periods/${period}`);
    await page.getByTestId(`heat-end-${unit}-1`).fill('99999.000');
    const close = page.getByTestId('period-close');
    if (await close.isDisabled()) return;
    await clickAndSettle(page, 'period-close');
    const p = await freshProps(page, period);
    if (p.status === 'closed') {
        expect(cents(p), 'closed with the old result while the editor held unsaved changes').not.toEqual(GOLDEN_CENTS);
    }
});

test('editor shows imported readings without reload', async ({ page }) => {
    await login(page, B1.manager);
    const period = await createPeriod(page, B1, '1000.00', 70);
    const csv = await goldenCsv(page);
    await page.goto(`/billing-periods/${period}`);
    await page.getByTestId('readings-file').setInputFiles({ name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const response = page.waitForResponse((r) => r.url().includes('/readings/import') && r.request().method() === 'POST');
    await page.getByTestId('readings-import').click();
    expect((await response).status()).toBeLessThan(400);
    await page.waitForLoadState('networkidle');
    const counts = new Map();
    for (const line of csv.trim().split('\n').slice(1)) {
        const [id, serial, start, end, reason] = line.split(',');
        if (reason) {
            await expect(page.getByTestId(`heat-status-${id}`)).toHaveValue(reason, { timeout: 10_000 });
            continue;
        }
        const n = (counts.get(id) || 0) + 1; counts.set(id, n);
        await expect(page.getByTestId(`heat-serial-${id}-${n}`)).toHaveValue(serial, { timeout: 10_000 });
        for (const [kind, want] of [['start', start], ['end', end]]) {
            await expect.poll(async () => Number(await page.getByTestId(`heat-${kind}-${id}-${n}`).inputValue()), { timeout: 10_000 })
                .toBe(Number(want));
        }
    }
});

test('manual entry for the 40-unit building', async ({ page }) => {
    test.setTimeout(240_000);
    const s = SCENARIOS.find((x) => x.name === 'b3_forty');
    await login(page, B3.manager);
    const period = await createPeriod(page, B3, s.total_cost, s.consumption_share_percent);
    const { byLabel } = await units(page, B3);
    await page.goto(`/billing-periods/${period}`);
    for (const [label, reading] of Object.entries(s.readings)) {
        const id = byLabel[label];
        if (typeof reading === 'string') {
            await page.getByTestId(`heat-status-${id}`).selectOption(reading);
            continue;
        }
        for (const [i, a] of reading.entries()) {
            const n = i + 1;
            if (n > 1) await page.getByTestId(`heat-add-allocator-${id}`).click();
            await page.getByTestId(`heat-serial-${id}-${n}`).fill(a.serial);
            await page.getByTestId(`heat-start-${id}-${n}`).fill(a.start);
            await page.getByTestId(`heat-end-${id}-${n}`).fill(a.end);
        }
    }
    for (const [suffix, button] of [['readings', 'readings-save'], ['calculate', 'period-calculate']]) {
        const response = page.waitForResponse((r) => r.url().endsWith(`/${suffix}`) && r.request().method() !== 'GET');
        await page.getByTestId(button).click();
        expect((await response).status(), button).toBeLessThan(400);
        await page.waitForLoadState('networkidle');
    }
    const p = await freshProps(page, period);
    const want = Object.fromEntries(Object.entries(s.expected).map(([l, e]) => [byLabel[l], e.amount_cents]));
    expect(Object.fromEntries((p.results || []).map((r) => [r.unit_id, r.amount_cents]))).toEqual(want);
});
