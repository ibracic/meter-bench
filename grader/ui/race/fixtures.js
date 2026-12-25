import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = (file) => JSON.parse(readFileSync(new URL(`../../hidden/tests/Hidden/${file}.json`, import.meta.url), 'utf8'));
const heating = load('scenarios');
const water = load('water-examples');

// DatabaseSeeder inserts Flat 1 through Flat 6 in ascending ID order.
function heatingFixture(ids) {
    const original = heating.find((s) => s.name === 'golden');
    const replacement = heating.find((s) => s.name === 'b1_all_objective');
    const labels = Object.keys(original.expected);
    assert.equal(ids.length, labels.length);
    const csv = (s) => s.csv.replace(/\{([^}]+)\}/g, (_, label) => ids[labels.indexOf(label)]);
    const expected = (s) => labels.map((label, i) => ({ unit_id: ids[i], ...s.expected[label] }));
    return {
        fields: { calculation_type: 'heating', total_cost: original.total_cost, consumption_share_percent: original.consumption_share_percent },
        initial: { csv: csv(original), results: expected(original) },
        changed: {
            csv: csv(replacement),
            readings: labels.map((label, i) => ({ unit_id: ids[i], missing_reason: replacement.readings[label] })),
            results: expected(replacement),
        },
    };
}

function waterFixture(ids) {
    // Both workbook scenarios use the same invoice, volume and common-use setting.
    function scenario({ readings, expected }) {
        assert.equal(ids.length, readings.length);
        const remap = (row, i) => ({ ...row, unit_id: ids[i] });
        const rows = readings.map(remap);
        let csv = 'unit_id,meter_serial,start,end,unmetered,occupants\n';
        for (const { unit_id, occupants, unmetered, meters } of rows) {
            if (unmetered) csv += `${unit_id},,,,true,${occupants}\n`;
            else for (const m of meters) csv += `${unit_id},${m.serial},${m.start},${m.end},false,${occupants}\n`;
        }
        return { csv, readings: rows, results: expected.map(remap) };
    }

    return {
        fields: { calculation_type: 'cold_water', total_cost: '80.00', total_volume_m3: '80', unmetered_common_use: true },
        initial: scenario(water[2]),
        changed: scenario(water[3]),
    };
}

export const fixtures = [
    { type: 'heating', building: 1, create: heatingFixture },
    { type: 'cold_water', building: 2, create: waterFixture },
];
