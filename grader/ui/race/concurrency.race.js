// Exercise the HTTP contract in docs/robustness.md against the four-worker app.
import { expect, test } from '@playwright/test';
import { fixtures } from './fixtures.js';
import { checkCloseAndChange, checkParallelCalculations, checkSaveAndCalculate, checkState, requireSuccess } from './checks.js';

const TRIALS = Number(process.env.RACE_TRIALS || 8);
if (!Number.isSafeInteger(TRIALS) || TRIALS < 1) throw new Error('RACE_TRIALS must be a positive integer');

async function login(page, manager) {
    await page.goto('/login');
    await page.getByLabel(/email/i).and(page.locator('input')).first().fill(manager);
    await page.getByLabel(/password/i).and(page.locator('input')).first().fill('password');
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')),
        page.locator('form:has(input[type=password]) button:not([type=button]):not([type=reset]), button[type=submit]').first().click()]);
}

async function headers(page) {
    const c = (await page.context().cookies()).find((x) => x.name === 'XSRF-TOKEN');
    return { 'X-XSRF-TOKEN': c ? decodeURIComponent(c.value) : '', Accept: 'application/json' };
}

async function pageProps(page, path) {
    const response = await page.goto(path);
    expect(response.status(), path).toBe(200);
    return page.evaluate(() => {
        const el = document.querySelector('[data-page]');
        const raw = el?.getAttribute('data-page');
        return JSON.parse(raw && raw.trim().startsWith('{') ? raw : el.textContent).props;
    });
}

async function freshPeriod(page, building, fixture) {
    const h = await headers(page);
    const created = await page.request.post(`/buildings/${building}/billing-periods`, {
        headers: { ...h, Accept: 'text/html' }, maxRedirects: 0,
        data: { name: `Race ${Date.now()}`, starts_on: '2026-01-01', ends_on: '2026-01-31', ...fixture.fields },
    });
    requireSuccess(created.status(), 'create');
    const location = new URL(created.headers().location || '', created.url());
    const path = location.pathname.replace(/\/$/, '');
    expect(path).toMatch(/^\/billing-periods\/[^/]+$/);

    async function send(method, suffix, options = {}) {
        const response = await page.request[method](path + suffix, {
            headers: { ...h, Referer: location.href }, maxRedirects: 0, ...options,
        });
        const status = response.status();
        if (process.env.RACE_DEBUG) console.log(`RACE ${path}${suffix} ${status}`);
        if (status >= 300 && status < 400) {
            const target = new URL(response.headers().location, response.url()).pathname.replace(/\/$/, '');
            expect(target).not.toBe('/login');
            if (suffix === '/calculate' || suffix === '/close') expect(target).toBe(path);
        }
        return status;
    }
    const upload = (csv) => send('post', '/readings/import', {
        multipart: { file: { name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } },
    });
    const period = {
        fixture,
        read: () => pageProps(page, path),
        close: () => send('post', '/close'),
        calculate: () => send('post', '/calculate'),
        save: () => send('put', '/readings', { data: { readings: fixture.changed.readings } }),
        import: () => upload(fixture.changed.csv),
    };
    requireSuccess(await upload(fixture.initial.csv), 'initial import');
    requireSuccess(await period.calculate(), 'initial calculation');
    await checkState(period, 'open', 1, fixture.initial);
    return period;
}

for (const fixture of fixtures) {
    test.describe(`\`lifecycle\` concurrent ${fixture.type}`, () => {
        async function trials(page, check, count = TRIALS) {
            await login(page, `manager.building${fixture.building}@example.com`);
            const { buildings } = await pageProps(page, '/buildings');
            const building = buildings.find((b) => b.name === `Example building ${fixture.building}`).id;
            const { units } = await pageProps(page, `/buildings/${building}`);
            const data = fixture.create(units.map((u) => u.id).sort((a, b) => a - b));
            for (let i = 1; i <= count; i++) {
                await test.step(`trial ${i}`, async () => check(await freshPeriod(page, building, data)));
            }
        }

        for (const [label, action] of [['saving readings', 'save'], ['importing', 'import']]) {
            test(`close and ${label} never both succeed`, async ({ page }) => {
                await trials(page, (period) => checkCloseAndChange(period, action));
            });
        }

        test('parallel calculations are all counted', async ({ page }) => {
            await trials(page, checkParallelCalculations, Math.ceil(TRIALS / 2));
        });

        test('a close after racing save and calculate never locks a stale result', async ({ page }) => {
            await trials(page, checkSaveAndCalculate);
        });
    });
}
