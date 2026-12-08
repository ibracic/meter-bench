// UX measurements for a candidate app (benchmark v2). Reporting only: this file never
// fails the grade. Every measurement is fail-soft and records its own error.
// Output: $UX_OUT/ux-metrics.json and $UX_OUT/shots/<state>-<width>.png (for blind judging).
// Relies only on published contracts: login form, fixed routes, Inertia page JSON and
// the test identifiers in docs/ui-automation.md.
import { test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.env.UX_OUT || 'ux-out';
const SHOTS = join(OUT, 'shots');
const WIDTHS = [1280, 768, 390];
const GOLDEN_CSV = readFileSync(new URL('../golden.csv', import.meta.url), 'utf8');
const metrics = { version: 1, states: {}, interaction: {}, errors: [] };

function field(page, re) {
    return page.getByLabel(re).and(page.locator('input, textarea, select')).first();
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
        return JSON.parse(raw && raw.trim().startsWith('{') ? raw : el?.textContent);
    });
}
async function xsrf(page) {
    const c = (await page.context().cookies()).find((x) => x.name === 'XSRF-TOKEN');
    return c ? decodeURIComponent(c.value) : '';
}
async function building(page, name) {
    return (await props(page, '/buildings')).props.buildings.find((b) => b.name === name);
}
async function post(page, path, data, json = true) {
    const r = await page.request.post(path, {
        headers: { 'X-XSRF-TOKEN': await xsrf(page), Accept: json ? 'application/json' : 'text/html' },
        ...(json ? { data } : { form: data }),
        maxRedirects: 0,
    });
    if (r.status() >= 400) throw new Error(`${path} -> ${r.status()}`);
    return r;
}
function periodFrom(r) {
    const m = (r.headers()['location'] || '').match(/\/billing-periods\/([^/?#]+)/);
    if (!m) throw new Error('no period redirect');
    return `/billing-periods/${m[1]}`;
}

/** Heating period on building 1 with golden readings; optionally calculated. */
async function heatingPeriod(page, calculated) {
    const b = await building(page, 'Example building 1');
    const path = periodFrom(await post(page, `/buildings/${b.id}/billing-periods`, {
        name: `UX heating ${Date.now()}`, starts_on: '2026-01-01', ends_on: '2026-01-31', total_cost: '1000.00', consumption_share_percent: '70',
    }, false));
    if (calculated) {
        const units = [...(await props(page, `/buildings/${b.id}`)).props.units].sort((a, c) => a.id - c.id);
        const csv = GOLDEN_CSV.replace(/\{Flat (\d)\}/g, (_, n) => String(units.find((u) => u.label === `Flat ${n}`).id));
        const imp = await page.request.post(`${path}/readings/import`, {
            headers: { 'X-XSRF-TOKEN': await xsrf(page), Accept: 'application/json' },
            multipart: { file: { name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } }, maxRedirects: 0,
        });
        if (imp.status() >= 400) throw new Error(`import ${imp.status()}`);
        await post(page, `${path}/calculate`, {});
    }
    return { path, buildingId: b.id };
}

/** Measure one page state: axe serious/critical, horizontal overflow and screenshots per width. */
async function measure(page, name) {
    const s = { overflow: {}, axe: null, height_1280: null };
    try {
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        const bad = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        s.axe = { serious_critical_nodes: bad.reduce((n, v) => n + v.nodes.length, 0), rules: bad.map((v) => `${v.id}:${v.nodes.length}`) };
    } catch (e) { metrics.errors.push(`${name} axe: ${e.message}`); }
    for (const w of WIDTHS) {
        try {
            await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
            await page.waitForTimeout(250);
            s.overflow[w] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            if (w === 1280) s.height_1280 = await page.evaluate(() => document.documentElement.scrollHeight);
            await page.screenshot({ path: join(SHOTS, `${name}-${w}.png`), fullPage: true });
        } catch (e) { metrics.errors.push(`${name} ${w}: ${e.message}`); }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    metrics.states[name] = s;
}

/** Tab presses needed to move between consecutive contract fields (ideal 1). */
async function tabDistance(page, fromId, toId) {
    await page.getByTestId(fromId).focus();
    for (let n = 1; n <= 15; n++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate((id) => document.activeElement?.getAttribute('data-testid') === id, toId)) return n;
    }
    return null; // not reachable within 15 tabs
}

test('ux measurements', async ({ page, browser }) => {
    test.setTimeout(300_000);
    mkdirSync(SHOTS, { recursive: true });
    page.on('dialog', (d) => d.accept());
    const step = async (name, fn) => { try { await fn(); } catch (e) { metrics.errors.push(`${name}: ${e.message}`); } };

    await step('login', async () => { await page.goto('/login'); await measure(page, 'login'); });
    await step('manager', async () => login(page, 'manager.building1@example.com'));
    await step('buildings', async () => { await page.goto('/buildings'); await measure(page, 'buildings'); });
    let heat;
    await step('building', async () => {
        heat = await heatingPeriod(page, false);
        await page.goto(`/buildings/${heat.buildingId}`); await measure(page, 'building');
    });
    await step('heating-entry', async () => {
        await page.goto(heat.path); await measure(page, 'heating-entry');
        const units = (await props(page)).props.units ?? null;
        const ids = (units ? [...units] : (await props(page, `/buildings/${heat.buildingId}`)).props.units).map((u) => u.id).sort((a, b) => a - b);
        heat.ids = ids;
        await page.goto(heat.path);
        const chain = [];
        for (const id of ids) chain.push(`heat-serial-${id}-1`, `heat-start-${id}-1`, `heat-end-${id}-1`);
        const d = [];
        for (let i = 0; i + 1 < chain.length; i++) d.push(await tabDistance(page, chain[i], chain[i + 1]));
        const reached = d.filter((x) => x !== null);
        metrics.interaction.heating_tab = {
            pairs: d.length, unreachable: d.length - reached.length, ideal: reached.filter((x) => x === 1).length,
            mean_tabs: reached.length ? +(reached.reduce((a, b) => a + b, 0) / reached.length).toFixed(2) : null,
        };
        metrics.interaction.heating_height_per_unit_px = Math.round(metrics.states['heating-entry'].height_1280 / ids.length);
    });
    await step('heating-result', async () => {
        const done = await heatingPeriod(page, true);
        await page.goto(done.path); await measure(page, 'heating-result');
        heat.result = done.path;
    });
    await step('validation-error', async () => {
        await page.goto(heat.path);
        const id = heat.ids[0];
        await page.getByTestId(`heat-serial-${id}-1`).fill('X1');
        await page.getByTestId(`heat-start-${id}-1`).fill('10');
        await page.getByTestId(`heat-end-${id}-1`).fill('5');
        await page.getByTestId('readings-save').click();
        await page.waitForLoadState('networkidle');
        await measure(page, 'validation-error');
        metrics.interaction.input_kept_after_error = (await page.getByTestId(`heat-end-${id}-1`).inputValue()) === '5';
    });
    await step('owner', async () => {
        const owner = await (await browser.newContext()).newPage();
        await login(owner, 'ana@example.com');
        await owner.goto(heat.result); await measure(owner, 'owner-result');
        await owner.context().close();
    });
    await step('water-result', async () => {
        const w = await (await browser.newContext()).newPage();
        await login(w, 'manager.building2@example.com');
        const b = await building(w, 'Example building 2');
        const units = [...(await props(w, `/buildings/${b.id}`)).props.units].sort((a, c) => a.id - c.id);
        const path = periodFrom(await post(w, `/buildings/${b.id}/billing-periods`, {
            name: `UX water ${Date.now()}`, starts_on: '2026-02-01', ends_on: '2026-02-28', total_cost: '80', calculation_type: 'cold_water', total_volume_m3: '80', unmetered_common_use: true,
        }));
        const values = [10, null, null, 25, 15], occ = [2, 2, 3, 5, 3];
        const readings = units.map((u, i) => ({ unit_id: u.id, occupants: occ[i], ...(values[i] === null ? { unmetered: true } : { meters: [{ serial: `m${i}`, start: 20, end: 20 + values[i] }] }) }));
        const r = await w.request.put(`${path}/readings`, { headers: { 'X-XSRF-TOKEN': await xsrf(w), Accept: 'application/json' }, data: { readings }, maxRedirects: 0 });
        if (r.status() >= 400) throw new Error(`water readings ${r.status()}`);
        await post(w, `${path}/calculate`, {});
        await w.goto(path); await measure(w, 'water-result');
        await w.context().close();
    });

    const states = Object.values(metrics.states);
    metrics.summary = {
        states_measured: states.length,
        axe_serious_critical_nodes: states.reduce((n, s) => n + (s.axe?.serious_critical_nodes ?? 0), 0),
        overflow_states: Object.fromEntries(WIDTHS.map((w) => [w, states.filter((s) => (s.overflow[w] ?? 0) > 1).length])),
        error_count: metrics.errors.length,
    };
    writeFileSync(join(OUT, 'ux-metrics.json'), JSON.stringify(metrics, null, 2));
});
