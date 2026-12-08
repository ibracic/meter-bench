<?php

use Illuminate\Support\Facades\DB;
use Tests\Hidden\GraderTestCase;

uses(GraderTestCase::class);

const B1 = 'Example building 1';
const B2 = 'Example building 2';

describe('access', function () {
    it('lets an owner see only their own units', function () {
        $period = $this->runScenario('golden');
        $this->assertResults('golden', $period, ['amount_cents'], 'ana@example.com', ['Flat 1']);
    });

    it('lets an owner with two units see both', function () {
        $period = $this->runScenario('b2_mixed');
        $this->assertResults('b2_mixed', $period, ['amount_cents', 'final_share'], 'gaja@example.com', ['Shop', 'Flat 3']);
    });

    it('forbids owners without a unit in the building', function () {
        $period = $this->runScenario('golden');
        $this->as('hana@example.com')->get("/billing-periods/$period")->assertForbidden();
    });

    it('forbids the other building manager everything', function () {
        $s = self::scenario('golden');
        $period = $this->runScenario('golden');
        $other = self::managerOf(B2);
        $this->as($other)->get("/billing-periods/$period")->assertForbidden();
        expect($this->putReadings($period, B1, $s['readings'], $other)->status())->toBe(403);
        expect($this->importCsv($period, $this->csvFor(B1, $s['csv']), $other)->status())->toBe(403);
        expect($this->calculate($period, $other)->status())->toBe(403);
        expect($this->close($period, $other)->status())->toBe(403);
        $this->as($other)->postJson('/buildings/'.$this->buildingId(B1).'/billing-periods', [
            'name' => 'X', 'starts_on' => '2026-02-01', 'ends_on' => '2026-02-28', 'total_cost' => '10.00', 'consumption_share_percent' => 70,
        ])->assertForbidden();
        expect($this->props($period, self::managerOf(B1))['calculation_count'])->toBe(1);
    });

    it('forbids owners from changing anything', function () {
        $s = self::scenario('golden');
        $period = $this->runScenario('golden');
        $owner = 'ana@example.com';
        expect($this->putReadings($period, B1, $s['readings'], $owner)->status())->toBe(403);
        expect($this->importCsv($period, $this->csvFor(B1, $s['csv']), $owner)->status())->toBe(403);
        expect($this->calculate($period, $owner)->status())->toBe(403);
        expect($this->close($period, $owner)->status())->toBe(403);
        $this->as($owner)->postJson('/buildings/'.$this->buildingId(B1).'/billing-periods', [
            'name' => 'X', 'starts_on' => '2026-02-01', 'ends_on' => '2026-02-28', 'total_cost' => '10.00', 'consumption_share_percent' => 70,
        ])->assertForbidden();
        expect($this->props($period, self::managerOf(B1))['calculation_count'])->toBe(1);
    });

    it('redirects guests to login', function () {
        $period = $this->runScenario('golden');
        auth()->logout();
        $this->app['auth']->forgetGuards();
        $this->get("/billing-periods/$period")->assertRedirect('/login');
    });
});

describe('validation', function () {
    $create = [
        'consumption share below 50' => ['consumption_share_percent' => 49],
        'consumption share above 80' => ['consumption_share_percent' => 81],
        'fractional consumption share' => ['consumption_share_percent' => 70.5],
        'negative total' => ['total_cost' => '-1.00'],
        'total with three decimals' => ['total_cost' => '10.005'],
        'end before start' => ['starts_on' => '2026-01-31', 'ends_on' => '2026-01-01'],
        'missing name' => ['name' => ''],
    ];

    foreach ($create as $case => $override) {
        it("rejects period with $case", function () use ($override) {
            $data = array_merge([
                'name' => 'Heating January 2026', 'starts_on' => '2026-01-01', 'ends_on' => '2026-01-31',
                'total_cost' => '1000.00', 'consumption_share_percent' => 70,
            ], $override);
            $this->as(self::managerOf(B1))
                ->postJson('/buildings/'.$this->buildingId(B1).'/billing-periods', $data)
                ->assertStatus(422);
        });
    }

    $readings = [
        'missing unit' => fn ($r) => array_diff_key($r, ['Flat 1' => 1]),
        'end below start' => fn ($r) => array_replace($r, ['Flat 4' => [['serial' => 'A', 'start' => '10', 'end' => '9']]]),
        'negative reading' => fn ($r) => array_replace($r, ['Flat 4' => [['serial' => 'A', 'start' => '-1', 'end' => '9']]]),
        'more than three decimals' => fn ($r) => array_replace($r, ['Flat 4' => [['serial' => 'A', 'start' => '1.0001', 'end' => '9']]]),
        'duplicate serial in a unit' => fn ($r) => array_replace($r, ['Flat 4' => [
            ['serial' => 'A', 'start' => '1', 'end' => '2'], ['serial' => 'A', 'start' => '3', 'end' => '4']]]),
        'unknown reason' => fn ($r) => array_replace($r, ['Flat 1' => 'broken']),
        'no allocators and no reason' => fn ($r) => array_replace($r, ['Flat 4' => []]),
    ];

    foreach ($readings as $case => $mutate) {
        it("rejects readings with $case and keeps previous", function () use ($mutate) {
            $s = self::scenario('golden');
            $m = self::managerOf(B1);
            $period = $this->createPeriod(B1, $s['total_cost'], 70);
            expect(self::ok($this->putReadings($period, B1, $s['readings'])))->toBeTrue();
            expect($this->putReadings($period, B1, $mutate($s['readings']))->status())->toBe(422);
            expect(self::ok($this->calculate($period, $m)))->toBeTrue();
            $this->assertResults('golden', $period, ['amount_cents']);
        });
    }

    it('rejects a unit listed twice', function () {
        $s = self::scenario('golden');
        $period = $this->createPeriod(B1, $s['total_cost'], 70);
        $payload = $this->readingsPayload(B1, $s['readings']);
        $payload[] = $payload[0];
        $this->as(self::managerOf(B1))->putJson("/billing-periods/$period/readings", ['readings' => $payload])->assertStatus(422);
    });

    it('rejects a unit of another building', function () {
        $s = self::scenario('golden');
        $period = $this->createPeriod(B1, $s['total_cost'], 70);
        $payload = $this->readingsPayload(B1, $s['readings']);
        $payload[0]['unit_id'] = array_values($this->unitIds(B2))[0];
        $this->as(self::managerOf(B1))->putJson("/billing-periods/$period/readings", ['readings' => $payload])->assertStatus(422);
    });

    it('rejects allocators together with a missing reason', function () {
        $s = self::scenario('golden');
        $period = $this->createPeriod(B1, $s['total_cost'], 70);
        $payload = $this->readingsPayload(B1, $s['readings']);
        $payload[5]['missing_reason'] = 'objective';
        $this->as(self::managerOf(B1))->putJson("/billing-periods/$period/readings", ['readings' => $payload])->assertStatus(422);
    });
});

describe('lifecycle', function () {
    it('starts open with no results', function () {
        $period = $this->createPeriod(B1);
        $p = $this->props($period, self::managerOf(B1));
        expect($p['status'])->toBe('open');
        expect($p['calculation_count'])->toBe(0);
        expect($p['results'])->toBeNull();
    });

    it('keeps history and shows the latest calculation', function () {
        $m = self::managerOf(B1);
        $period = $this->runScenario('golden');
        expect(self::ok($this->calculate($period, $m)))->toBeTrue();
        expect($this->props($period, $m)['calculation_count'])->toBe(2);
        expect(self::ok($this->putReadings($period, B1, self::scenario('b1_all_objective')['readings'])))->toBeTrue();
        expect(self::ok($this->calculate($period, $m)))->toBeTrue();
        expect($this->props($period, $m)['calculation_count'])->toBe(3);
        $this->assertResults('b1_all_objective', $period, ['amount_cents', 'final_share']);
    });

    it('refuses to close before calculation', function () {
        $m = self::managerOf(B1);
        $period = $this->createPeriod(B1);
        $r = $this->close($period, $m);
        expect($r->status())->toBeGreaterThanOrEqual(400)->toBeLessThan(500);
        expect($this->props($period, $m)['status'])->toBe('open');
    });

    it('closes and then refuses every change with 409', function () {
        $s = self::scenario('golden');
        $m = self::managerOf(B1);
        $period = $this->runScenario('golden');
        expect(self::ok($this->close($period, $m)))->toBeTrue();
        expect($this->props($period, $m)['status'])->toBe('closed');

        $other = self::scenario('b1_all_objective')['readings'];
        expect($this->putReadings($period, B1, $other)->status())->toBe(409);
        expect($this->importCsv($period, $this->csvFor(B1, self::scenario('b1_all_objective')['csv']), $m)->status())->toBe(409);
        expect($this->calculate($period, $m)->status())->toBe(409);
        expect($this->close($period, $m)->status())->toBe(409);

        $p = $this->props($period, $m);
        expect($p['status'])->toBe('closed');
        expect($p['calculation_count'])->toBe(1);
        $this->assertResults('golden', $period, ['amount_cents']);
    });

    it('keeps other periods open when one is closed', function () {
        $m = self::managerOf(B1);
        $closed = $this->runScenario('golden');
        $open = $this->runScenario('golden_100');
        expect(self::ok($this->close($closed, $m)))->toBeTrue();
        expect(self::ok($this->calculate($open, $m)))->toBeTrue();
        expect($this->props($open, $m)['status'])->toBe('open');
    });
});
