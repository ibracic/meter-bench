<?php

use Tests\Hidden\GraderTestCase;

uses(GraderTestCase::class);

// docs/robustness.md: CSV variants, input limits, boundary values, 40-unit building.

function golden(): array
{
    return GraderTestCase::scenario('golden');
}

/** Create the golden period, store b1_all_objective readings, return [period, manager]. */
function periodWithPrevious($t): array
{
    $s = golden();
    $period = $t->createPeriod($s['building'], $s['total_cost'], 70);
    expect(GraderTestCase::ok($t->putReadings($period, $s['building'], GraderTestCase::scenario('b1_all_objective')['readings'])))->toBeTrue();

    return [$period, GraderTestCase::managerOf($s['building'])];
}

function expectPreviousKept($t, string $period, string $manager): void
{
    expect(GraderTestCase::ok($t->calculate($period, $manager)))->toBeTrue();
    $t->assertResults('b1_all_objective', $period, ['amount_cents']);
}

describe('csv', function () {
    $variants = [
        'with a byte order mark' => fn ($csv) => "\xEF\xBB\xBF".$csv,
        'with CRLF line endings' => fn ($csv) => str_replace("\n", "\r\n", $csv),
        'without a final line break' => fn ($csv) => rtrim($csv, "\n"),
        'with quoted fields' => fn ($csv) => preg_replace_callback('/^([^,\n]*),([^,\n]*),/m', fn ($m) => '"'.$m[1].'","'.$m[2].'",', $csv),
    ];
    foreach ($variants as $case => $mutate) {
        it("imports a file $case", function () use ($mutate) {
            $s = golden();
            $m = GraderTestCase::managerOf($s['building']);
            $period = $this->createPeriod($s['building'], $s['total_cost'], 70);
            $r = $this->importCsv($period, $mutate($this->csvFor($s['building'], $s['csv'])), $m);
            expect(GraderTestCase::ok($r))->toBeTrue('import failed with status '.$r->status().': '.substr($r->getContent(), 0, 200));
            expect(GraderTestCase::ok($this->calculate($period, $m)))->toBeTrue();
            $this->assertResults('golden', $period, ['amount_cents']);
        });
    }

    $bad = [
        'a semicolon delimiter' => fn ($csv) => str_replace(',', ';', $csv),
        'only the header' => fn ($csv) => strtok($csv, "\n")."\n",
        'invalid UTF-8' => fn ($csv) => str_replace('HCA-4-1', "HCA-\xC3\x28-1", $csv),
        'an empty file' => fn ($csv) => '',
    ];
    foreach ($bad as $case => $mutate) {
        it("rejects a file with $case and keeps readings", function () use ($mutate) {
            [$period, $m] = periodWithPrevious($this);
            $r = $this->importCsv($period, $mutate($this->csvFor('Example building 1', golden()['csv'])), $m);
            expect($r->status())->toBe(422);
            expectPreviousKept($this, $period, $m);
        });
    }

    it('imports the 40-unit building', function () {
        $period = $this->runScenario('b3_forty', viaCsv: true);
        $this->assertResults('b3_forty', $period, ['amount_cents', 'final_share', 'limit_applied']);
    });

    it('imports water CSV with a byte order mark and CRLF', function () {
        $ids = array_values($this->unitIds('Example building 2'));
        $p = $this->createPeriod('Example building 2', '80.00', null, ['calculation_type' => 'cold_water', 'total_volume_m3' => '80', 'unmetered_common_use' => false]);
        $csv = "\xEF\xBB\xBFunit_id,meter_serial,start,end,unmetered,occupants\r\n";
        foreach ($ids as $i => $id) {
            $csv .= "$id,\"W-$i\",20,30,false,1\r\n";
        }
        expect(GraderTestCase::ok($this->importCsv($p, $csv, 'manager.building2@example.com')))->toBeTrue();
        expect(GraderTestCase::ok($this->calculate($p, 'manager.building2@example.com')))->toBeTrue();
        $rows = $this->results($p, 'manager.building2@example.com');
        expect(array_sum(array_column($rows, 'amount_cents')))->toBe(8000);
        expect(array_column($rows, 'amount_cents'))->toBe([1600, 1600, 1600, 1600, 1600]);
    });
});

describe('validation', function () {
    $periodBad = [
        'a name over 255 characters' => ['name' => str_repeat('a', 256)],
        'a total over the limit' => ['total_cost' => '100000000.00'],
    ];
    foreach ($periodBad as $case => $override) {
        it("rejects period with $case", function () use ($override) {
            $r = $this->as('manager.building1@example.com')->postJson('/buildings/'.$this->buildingId('Example building 1').'/billing-periods', array_merge([
                'name' => 'Heating January 2026', 'starts_on' => '2026-01-01', 'ends_on' => '2026-01-31',
                'total_cost' => '1000.00', 'consumption_share_percent' => 70,
            ], $override));
            expect($r->status())->toBe(422);
        });
    }

    $periodOk = [
        'consumption share 50' => ['consumption_share_percent' => 50],
        'consumption share 80' => ['consumption_share_percent' => 80],
        'a 255 character name' => ['name' => str_repeat('a', 255)],
        'the largest total' => ['total_cost' => '99999999.99'],
    ];
    foreach ($periodOk as $case => $override) {
        it("accepts period with $case", function () use ($override) {
            $r = $this->as('manager.building1@example.com')->post('/buildings/'.$this->buildingId('Example building 1').'/billing-periods', array_merge([
                'name' => 'Heating January 2026', 'starts_on' => '2026-01-01', 'ends_on' => '2026-01-31',
                'total_cost' => '1000.00', 'consumption_share_percent' => 70,
            ], $override));
            expect(GraderTestCase::ok($r))->toBeTrue('status '.$r->status());
            expect($r->headers->get('Location') ?? '')->toMatch('#/billing-periods/#');
        });
    }

    $readingsBad = [
        'a serial over 64 characters' => fn ($r) => array_replace($r, ['Flat 4' => [['serial' => str_repeat('S', 65), 'start' => '1', 'end' => '2']]]),
        'a blank serial' => fn ($r) => array_replace($r, ['Flat 4' => [['serial' => '   ', 'start' => '1', 'end' => '2']]]),
        'a reading over the limit' => fn ($r) => array_replace($r, ['Flat 4' => [['serial' => 'A', 'start' => '1', 'end' => '100000000.000']]]),
        'more than 20 allocators' => fn ($r) => array_replace($r, ['Flat 4' => array_map(fn ($i) => ['serial' => "A$i", 'start' => '1', 'end' => '2'], range(1, 21))]),
    ];
    foreach ($readingsBad as $case => $mutate) {
        it("rejects readings with $case and keeps previous", function () use ($mutate) {
            [$period, $m] = periodWithPrevious($this);
            $r = $this->putReadings($period, 'Example building 1', $mutate(golden()['readings']));
            expect($r->status())->toBe(422);
            expectPreviousKept($this, $period, $m);
        });
    }

    it('accepts readings at the limits', function () {
        $s = golden();
        $readings = $s['readings'];
        $readings['Flat 4'] = array_merge(
            [['serial' => str_repeat('S', 64), 'start' => '0.001', 'end' => '99999999.999']],
            array_map(fn ($i) => ['serial' => "A$i", 'start' => '1.000', 'end' => '1.000'], range(2, 20)),
        );
        $period = $this->createPeriod($s['building'], $s['total_cost'], 70);
        $r = $this->putReadings($period, $s['building'], $readings);
        expect(GraderTestCase::ok($r))->toBeTrue('status '.$r->status().': '.substr($r->getContent(), 0, 200));
        $c = $this->calculate($period, GraderTestCase::managerOf($s['building']));
        expect(GraderTestCase::ok($c))->toBeTrue('calculate status '.$c->status());
        $rows = $this->results($period, GraderTestCase::managerOf($s['building']));
        expect(array_sum(array_column($rows, 'amount_cents')))->toBe(100000);
    });

    it('rejects water occupants over 999 and volume over the limit', function () {
        $ids = array_values($this->unitIds('Example building 2'));
        $r = $this->as('manager.building2@example.com')->postJson('/buildings/'.$this->buildingId('Example building 2').'/billing-periods', [
            'name' => 'Water', 'starts_on' => '2026-01-01', 'ends_on' => '2026-01-31', 'total_cost' => '80.00',
            'calculation_type' => 'cold_water', 'total_volume_m3' => '100000000', 'unmetered_common_use' => false,
        ]);
        expect($r->status())->toBe(422);
        $p = $this->createPeriod('Example building 2', '80.00', null, ['calculation_type' => 'cold_water', 'total_volume_m3' => '80', 'unmetered_common_use' => false]);
        $rows = array_map(fn ($id) => ['unit_id' => $id, 'occupants' => 1, 'meters' => [['serial' => 'm', 'start' => '20', 'end' => '30']]], $ids);
        $rows[0]['occupants'] = 1000;
        expect($this->as('manager.building2@example.com')->putJson("/billing-periods/$p/readings", ['readings' => $rows])->status())->toBe(422);
    });

    it('accepts 999 water occupants', function () {
        $ids = array_values($this->unitIds('Example building 2'));
        $p = $this->createPeriod('Example building 2', '80.00', null, ['calculation_type' => 'cold_water', 'total_volume_m3' => '80', 'unmetered_common_use' => false]);
        $rows = array_map(fn ($id) => ['unit_id' => $id, 'occupants' => 999, 'unmetered' => true], $ids);
        expect(GraderTestCase::ok($this->as('manager.building2@example.com')->putJson("/billing-periods/$p/readings", ['readings' => $rows])))->toBeTrue();
        expect(GraderTestCase::ok($this->calculate($p, 'manager.building2@example.com')))->toBeTrue();
        expect(array_column($this->results($p, 'manager.building2@example.com'), 'amount_cents'))->toBe([1600, 1600, 1600, 1600, 1600]);
    });
});
