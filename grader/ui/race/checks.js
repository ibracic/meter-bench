import assert from 'node:assert/strict';

const success = (status) => (status >= 200 && status < 300) || [301, 302, 303, 307, 308].includes(status);

export function requireSuccess(status, operation) {
    assert.ok(success(status), `${operation} returned HTTP ${status}`);
}

export async function checkState(period, status, count, expected) {
    const saved = await period.read();
    assert.equal(saved.calculation_type, period.fixture.fields.calculation_type);
    assert.equal(saved.status, status);
    assert.equal(saved.calculation_count, count);
    // Identify the snapshot by its allocation. Arithmetic and display precision have separate tests.
    const amounts = (rows) => rows.map(({ unit_id, amount_cents }) => [unit_id, amount_cents]);
    assert.deepEqual(amounts(saved.results), amounts(expected.results));
}

async function checkStaleClose(period, close, count) {
    // A stale close can be a bad request, conflict, failed precondition or validation error.
    // Authentication, routing and throttling errors cannot establish freshness.
    assert.ok([400, 409, 412, 422].includes(close), `expected a stale close rejection, got HTTP ${close}`);
    await checkState(period, 'open', count, period.fixture.initial);

    // The page exposes the latest calculation, not necessarily the readings. Recalculate to
    // establish that the winning write actually persisted and the new result can be closed.
    requireSuccess(await period.calculate(), 'recalculate');
    requireSuccess(await period.close(), 'close after recalculation');
    await checkState(period, 'closed', count + 1, period.fixture.changed);
}

export async function checkCloseAndChange(period, action) {
    const [close, change] = await Promise.all([period.close(), period[action]()]);
    if (success(close)) {
        assert.equal(change, 409, `${action} after close returned HTTP ${change}`);
        await checkState(period, 'closed', 1, period.fixture.initial);
    } else {
        requireSuccess(change, action);
        await checkStaleClose(period, close, 1);
    }
}

export async function checkParallelCalculations(period) {
    const statuses = await Promise.all(Array.from({ length: 5 }, () => period.calculate()));
    assert.ok(statuses.every(success), `parallel calculations returned HTTP ${statuses.join(', ')}`);
    await checkState(period, 'open', 6, period.fixture.initial);
}

export async function checkSaveAndCalculate(period) {
    const [save, calculate] = await Promise.all([period.save(), period.calculate()]);
    requireSuccess(save, 'save');
    requireSuccess(calculate, 'calculate');
    const close = await period.close();
    if (success(close)) {
        await checkState(period, 'closed', 2, period.fixture.changed);
    } else {
        await checkStaleClose(period, close, 2);
    }
}
