<?php

use Tests\Hidden\GraderTestCase;

uses(GraderTestCase::class);

$scenarios = ['golden', 'golden_100', 'golden_pct50', 'b1_all_objective', 'b2_mixed', 'b2_all_zero', 'b2_no_readings', 'b2_cap_floor', 'b3_forty'];

describe('calc', function () use ($scenarios) {
    foreach ($scenarios as $name) {
        it("amounts $name", function () use ($name) {
            $period = $this->runScenario($name);
            $this->assertResults($name, $period, ['amount_cents']);
        });

        it("shares $name", function () use ($name) {
            $period = $this->runScenario($name);
            $this->assertResults($name, $period, ['reading_status', 'correction_factor', 'basic_share', 'corrected_share', 'limit_applied', 'final_share']);
        });
    }

    it('amounts sum to the total', function () {
        foreach (['golden_100', 'b2_mixed', 'b2_cap_floor'] as $name) {
            $s = self::scenario($name);
            $period = $this->runScenario($name);
            $sum = array_sum(array_column($this->results($period, self::managerOf($s['building'])), 'amount_cents'));
            expect($sum)->toBe((int) str_replace('.', '', $s['total_cost']));
        }
    });

    it('defaults the consumption share to 70', function () {
        $s = self::scenario('golden');
        $period = $this->createPeriod($s['building'], $s['total_cost'], null);
        expect(self::ok($this->putReadings($period, $s['building'], $s['readings'])))->toBeTrue();
        expect(self::ok($this->calculate($period, self::managerOf($s['building']))))->toBeTrue();
        $this->assertResults('golden', $period, ['amount_cents']);
    });

    it('accepts the same serial in different units', function () {
        $s = self::scenario('b2_mixed');
        $readings = $s['readings'];
        $readings['Attic'] = [['serial' => 'F1-1', 'start' => '1.000', 'end' => '2.000']];
        $period = $this->createPeriod($s['building'], $s['total_cost'], $s['consumption_share_percent']);
        expect(self::ok($this->putReadings($period, $s['building'], $readings)))->toBeTrue();
        expect(self::ok($this->calculate($period, self::managerOf($s['building']))))->toBeTrue();
        $this->assertResults('b2_mixed', $period, ['amount_cents']);
    });
});

describe('csv', function () {
    it('imports the worked example', function () {
        $period = $this->runScenario('golden', viaCsv: true);
        $this->assertResults('golden', $period, ['amount_cents', 'final_share', 'limit_applied']);
    });

    it('imports a mixed building', function () {
        $period = $this->runScenario('b2_mixed', viaCsv: true);
        $this->assertResults('b2_mixed', $period, ['amount_cents']);
    });

    it('import replaces earlier readings', function () {
        $s = self::scenario('golden');
        $m = self::managerOf($s['building']);
        $period = $this->createPeriod($s['building'], $s['total_cost'], 70);
        expect(self::ok($this->putReadings($period, $s['building'], self::scenario('b1_all_objective')['readings'])))->toBeTrue();
        expect(self::ok($this->importCsv($period, $this->csvFor($s['building'], $s['csv']), $m)))->toBeTrue();
        expect(self::ok($this->calculate($period, $m)))->toBeTrue();
        $this->assertResults('golden', $period, ['amount_cents']);
    });

    $bad = [
        'missing unit' => fn ($csv) => preg_replace('/^\{Flat 1\},,,,objective\n/m', '', $csv),
        'end below start' => fn ($csv) => str_replace('HCA-4-1,980.500,990.500', 'HCA-4-1,990.500,980.500', $csv),
        'comma decimal' => fn ($csv) => str_replace('HCA-4-2,120.000,125.000', 'HCA-4-2,"120,000","125,000"', $csv),
        'not a number' => fn ($csv) => str_replace('HCA-5-1,2100.000', 'HCA-5-1,abc', $csv),
        'negative reading' => fn ($csv) => str_replace('HCA-3-2,410.000,410.000', 'HCA-3-2,-1.000,410.000', $csv),
        'duplicate serial' => fn ($csv) => str_replace('HCA-5-2,', 'HCA-5-1,', $csv),
        'allocator and missing reason' => fn ($csv) => $csv."{Flat 6},,,,objective\n",
        'unknown reason' => fn ($csv) => str_replace(',,,,owner_fault', ',,,,broken', $csv),
        'unit of another building' => fn ($csv) => $csv."{B2},X-1,1.000,2.000,\n",
        'wrong header' => fn ($csv) => str_replace('unit_id,allocator_serial', 'unit,serial', $csv),
    ];

    foreach ($bad as $case => $mutate) {
        it("rejects $case and keeps readings", function () use ($mutate) {
            $s = self::scenario('golden');
            $m = self::managerOf($s['building']);
            $period = $this->createPeriod($s['building'], $s['total_cost'], 70);
            expect(self::ok($this->putReadings($period, $s['building'], $s['readings'])))->toBeTrue();

            $csv = $this->csvFor($s['building'], $mutate($s['csv']));
            $csv = str_replace('{B2}', (string) array_values($this->unitIds('Example building 2'))[0], $csv);
            $r = $this->importCsv($period, $csv, $m);
            expect($r->status())->toBe(422);

            expect(self::ok($this->calculate($period, $m)))->toBeTrue();
            $this->assertResults('golden', $period, ['amount_cents']);
        });
    }
});
