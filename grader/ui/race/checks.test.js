import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCloseAndChange, checkParallelCalculations, checkSaveAndCalculate } from './checks.js';
import { fixtures } from './fixtures.js';

// Script HTTP responses and GET snapshots separately to catch disagreement between them.
function period(fixture, { change = 204, close = [], calculate = [], states }) {
    return {
        fixture,
        save: async () => change,
        import: async () => change,
        close: async () => close.shift(),
        calculate: async () => calculate.shift(),
        read: async () => {
            const [status, calculation_count, source] = states.shift();
            return { calculation_type: fixture.fields.calculation_type, status, calculation_count, results: fixture[source].results };
        },
    };
}

for (const { type, create } of fixtures) {
    const ids = type === 'heating' ? [11, 12, 14, 17, 18, 19] : [21, 22, 24, 27, 28];
    const fixture = create(ids);
    const run = (options) => period(fixture, options);
    const initial = ['open', 1, 'initial'];

    test(`${type} fixtures use actual unit IDs and distinguish the two snapshots`, () => {
        assert.equal(fixture.fields.calculation_type, type);
        assert.deepEqual(fixture.changed.readings.map((row) => row.unit_id), ids);
        for (const snapshot of [fixture.initial, fixture.changed]) {
            assert.deepEqual(snapshot.results.map((row) => row.unit_id), ids);
            const csvIds = snapshot.csv.trim().split('\n').slice(1).map((line) => Number(line.split(',')[0]));
            assert.deepEqual([...new Set(csvIds)], ids);
        }
        const amounts = ({ results }) => results.map((r) => r.amount_cents);
        assert.notDeepEqual(amounts(fixture.initial), amounts(fixture.changed));
        if (type === 'cold_water') {
            assert.deepEqual(amounts(fixture.initial), [1030, 1140, 1710, 2575, 1545]);
            assert.deepEqual(amounts(fixture.changed), [2824, 0, 0, 3294, 1882]);
            assert.match(fixture.changed.csv, /21,m0,20,50,false,2\n22,,,,true,2\n/);
        }
    });

    test(`${type} close and change allow either serial order`, async () => {
        for (const action of ['save', 'import']) {
            await checkCloseAndChange(run({ close: [302], change: 409, states: [['closed', 1, 'initial']] }), action);
            await checkCloseAndChange(run({
                close: [422, 303], calculate: [200], states: [initial, ['closed', 2, 'changed']],
            }), action);
        }
    });

    test(`${type} close and change reject server errors, two successes and incorrect losers`, async () => {
        for (const [close, change] of [[500, 500], [500, 200], [200, 500], [302, 204], [302, 422], [409, 409]]) {
            await assert.rejects(checkCloseAndChange(run({ close: [close], change, states: [initial] }), 'save'), /HTTP/);
        }
    });

    test(`${type} only a relevant client error can reject a stale close`, async () => {
        const stale = (code) => checkCloseAndChange(run({
            close: [code, 302], calculate: [302], states: [initial, ['closed', 2, 'changed']],
        }), 'import');
        for (const code of [400, 409, 412, 422]) await stale(code);
        for (const code of [401, 403, 404, 405, 419, 429]) await assert.rejects(stale(code), /stale close rejection/);
    });

    test(`${type} the persisted state must agree with the winning request`, async () => {
        await assert.rejects(checkCloseAndChange(run({ close: [302], change: 409, states: [initial] }), 'save'), assert.AssertionError);
        await assert.rejects(checkCloseAndChange(run({
            close: [409, 302], calculate: [302], states: [initial, ['closed', 2, 'initial']],
        }), 'import'), assert.AssertionError);
    });

    test(`${type} five successful calculations must leave exactly six snapshots`, async () => {
        const parallel = (calculate, count) => checkParallelCalculations(run({ calculate, states: [['open', count, 'initial']] }));
        await parallel([302, 303, 204, 200, 302], 6);
        await assert.rejects(parallel(Array(5).fill(500), 1), /500/);
        await assert.rejects(parallel([302, 302, 302, 302, 500], 5), /500/);
        await assert.rejects(parallel(Array(5).fill(302), 5), assert.AssertionError);
    });

    test(`${type} save and calculate allow either serial order but forbid stale results`, async () => {
        await checkSaveAndCalculate(run({ calculate: [302], close: [303], states: [['closed', 2, 'changed']] }));
        await checkSaveAndCalculate(run({
            calculate: [302, 302], close: [409, 302], states: [['open', 2, 'initial'], ['closed', 3, 'changed']],
        }));
        await assert.rejects(checkSaveAndCalculate(run({
            calculate: [302], close: [302], states: [['closed', 2, 'initial']],
        })), assert.AssertionError);
        for (const [change, calculate, close] of [[500, 302, 422], [204, 500, 422], [204, 302, 500]]) {
            await assert.rejects(checkSaveAndCalculate(run({ change, calculate: [calculate], close: [close] })), /500/);
        }
    });
}
