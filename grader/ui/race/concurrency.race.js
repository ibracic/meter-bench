// Fires conflicting requests for the same period at the same time against an app served by
// 4 PHP workers and checks the invariants in docs/robustness.md. HTTP only: session cookie + XSRF.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const B1 = 'Example building 1';
const MANAGER = 'manager.building1@example.com';
const TRIALS = Number(process.env.RACE_TRIALS || 8);
const GOLDEN_CSV = readFileSync(new URL('../golden.csv', import.meta.url), 'utf8');
const scenarios = JSON.parse(readFileSync(new URL('../../hidden/tests/Hidden/scenarios.json', import.meta.url), 'utf8'));
const GOLDEN = scenarios.find((s) => s.name === 'golden');
const OBJECTIVE = scenarios.find((s) => s.name === 'b1_all_objective');
const LABELS = Object.keys(GOLDEN.expected);

async function login(page) {
    await page.goto('/login');
    await page.getByLabel(/email/i).and(page.locator('input')).first().fill(MANAGER);
    await page.getByLabel(/password/i).and(page.locator('input')).first().fill('password');
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')),
        page.locator('form:has(input[type=password]) button:not([type=button]):not([type=reset]), button[type=submit]').first().click()]);
}

async function headers(page) {
    const c = (await page.context().cookies()).find((x) => x.name === 'XSRF-TOKEN');
    return { 'X-XSRF-TOKEN': c ? decodeURIComponent(c.value) : '', Accept: 'application/json' };
}

async function pageProps(page, path) {
    await page.goto(path);
    return page.evaluate(() => {
        const el = document.querySelector('[data-page]');
        const raw = el?.getAttribute('data-page');
        return JSON.parse(raw && raw.trim().startsWith('{') ? raw : el.textContent).props;
    });
}

let ctx;
async function setup(page) {
    if (!ctx) {
        const building = (await pageProps(page, '/buildings')).buildings.find((x) => x.name === B1).id;
        const units = [...(await pageProps(page, `/buildings/${building}`)).units].sort((a, b) => a.id - b.id);
        const ids = Object.fromEntries(units.map((u, i) => [LABELS[i], u.id]));
        ctx = { building, ids, csv: GOLDEN_CSV.replace(/\{Flat (\d)\}/g, (_, n) => String(ids[`Flat ${n}`])) };
    }
    return ctx;
}

const ok = (r) => r.status() >= 200 && r.status() < 400;
const cents = (rows) => (rows || []).map((r) => r.amount_cents);

/** New period with golden readings imported and calculated once. */
async function freshPeriod(page) {
    const { building, csv } = await setup(page);
    const h = await headers(page);
    const r = await page.request.post(`/buildings/${building}/billing-periods`, {
        headers: { ...h, Accept: 'text/html' }, maxRedirects: 0,
        form: { name: `Race ${Date.now()}`, starts_on: '2026-01-01', ends_on: '2026-01-31', total_cost: '1000.00', consumption_share_percent: '70' },
    });
    const m = (r.headers()['location'] || '').match(/\/billing-periods\/([^/?#]+)/);
    expect(m, `create ${r.status()}`).toBeTruthy();
    const period = m[1];
    expect(ok(await page.request.post(`/billing-periods/${period}/readings/import`, { headers: h, maxRedirects: 0,
        multipart: { file: { name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } } })), 'import').toBe(true);
    expect(ok(await page.request.post(`/billing-periods/${period}/calculate`, { headers: h, maxRedirects: 0 })), 'calculate').toBe(true);
    return period;
}

const objectivePayload = (ids) => ({ readings: LABELS.map((l) => ({ unit_id: ids[l], missing_reason: OBJECTIVE.readings[l] })) });
const objectiveCsv = (ids) => 'unit_id,allocator_serial,start,end,missing_reason\n' + LABELS.map((l) => `${ids[l]},,,,${OBJECTIVE.readings[l]}`).join('\n') + '\n';

const changes = [
    ['saving readings', (page, p, h, ids) => page.request.put(`/billing-periods/${p}/readings`, { headers: h, data: objectivePayload(ids), maxRedirects: 0 })],
    ['importing', (page, p, h, ids) => page.request.post(`/billing-periods/${p}/readings/import`, { headers: h, maxRedirects: 0,
        multipart: { file: { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from(objectiveCsv(ids)) } } })],
];

test.describe('`lifecycle` concurrent', () => {
    test.beforeEach(async ({ page }) => { ctx = undefined; await login(page); });

    for (const [label, change] of changes) {
        test(`close and ${label} never both succeed`, async ({ page }) => {
            const { ids } = await setup(page);
            for (let i = 0; i < TRIALS; i++) {
                const p = await freshPeriod(page);
                const h = await headers(page);
                const [close, other] = await Promise.all([
                    page.request.post(`/billing-periods/${p}/close`, { headers: h, maxRedirects: 0 }),
                    change(page, p, h, ids),
                ]);
                if (process.env.RACE_DEBUG) console.log(`RACE ${label} ${close.status()} ${other.status()}`);
                expect(ok(close) && ok(other), `trial ${i}: close ${close.status()}, ${label} ${other.status()}`).toBe(false);
                const s = await pageProps(page, `/billing-periods/${p}`);
                if (s.status === 'closed') {
                    expect(cents(s.results), `trial ${i}: closed result must match the golden readings`)
                        .toEqual(LABELS.map((l) => GOLDEN.expected[l].amount_cents));
                }
            }
        });
    }

    test('parallel calculations are all counted', async ({ page }) => {
        for (let i = 0; i < Math.ceil(TRIALS / 2); i++) {
            const p = await freshPeriod(page);
            const h = await headers(page);
            const rs = await Promise.all(Array.from({ length: 5 }, () => page.request.post(`/billing-periods/${p}/calculate`, { headers: h, maxRedirects: 0 })));
            const s = await pageProps(page, `/billing-periods/${p}`);
            expect(s.calculation_count, `trial ${i}: statuses ${rs.map((r) => r.status())}`).toBe(1 + rs.filter(ok).length);
        }
    });

    test('a close after racing save and calculate never locks a stale result', async ({ page }) => {
        const { ids } = await setup(page);
        const expected = LABELS.map((l) => OBJECTIVE.expected[l].amount_cents);
        for (let i = 0; i < TRIALS; i++) {
            const p = await freshPeriod(page);
            const h = await headers(page);
            const [save] = await Promise.all([
                page.request.put(`/billing-periods/${p}/readings`, { headers: h, data: objectivePayload(ids), maxRedirects: 0 }),
                page.request.post(`/billing-periods/${p}/calculate`, { headers: h, maxRedirects: 0 }),
            ]);
            expect(ok(save), `trial ${i}: save ${save.status()}`).toBe(true);
            if (process.env.RACE_DEBUG) console.log(`RACE stale-check calc-first?`);
            const close = await page.request.post(`/billing-periods/${p}/close`, { headers: h, maxRedirects: 0 });
            if (ok(close)) {
                const s = await pageProps(page, `/billing-periods/${p}`);
                expect(cents(s.results), `trial ${i}: closed a result that does not match the saved readings`).toEqual(expected);
            }
        }
    });
});
