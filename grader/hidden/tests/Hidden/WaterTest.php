<?php

use Tests\Hidden\GraderTestCase;

uses(GraderTestCase::class);

function waterSetup($t, int $case = 2): array
{
    $fixture = json_decode(file_get_contents(__DIR__.'/water-examples.json'), true)[$case];
    $ids = array_values($t->unitIds('Example building 2'));
    foreach (['readings', 'expected'] as $key) {
        foreach ($fixture[$key] as $i => &$row) {
            $row['unit_id'] = $ids[$i];
        }
        unset($row);
    }
    $period = $t->createPeriod('Example building 2', '80.00', null, [
        'calculation_type' => 'cold_water', 'total_volume_m3' => '80', 'unmetered_common_use' => true,
    ]);
    return [$period, $fixture];
}

function waterSave($t, $period, $rows): void
{
    $r = $t->as('manager.building2@example.com')->putJson("/billing-periods/$period/readings", ['readings' => $rows]);
    expect(GraderTestCase::ok($r))->toBeTrue('water readings rejected: '.$r->status());
}

function waterCalculate($t, $period): void
{
    expect(GraderTestCase::ok($t->calculate($period, 'manager.building2@example.com')))->toBeTrue();
}

describe('water', function () {
    foreach (range(0, 3) as $case) {
        it("exact workbook scenario $case", function () use ($case) {
            [$period, $f] = waterSetup($this, $case);
            waterSave($this, $period, $f['readings']);
            waterCalculate($this, $period);
            $props = $this->props($period, 'manager.building2@example.com');
            expect($props['calculation_type'] ?? null)->toBe('cold_water');
            $rows = $this->results($period, 'manager.building2@example.com');
            expect($rows)->toHaveCount(5);
            foreach ($f['expected'] as $i => $expected) {
                foreach ($expected as $key => $value) {
                    expect($rows[$i][$key] ?? null)->toBe($value, "row $i/$key");
                }
            }
        });
    }

    it('owner filtering and foreign manager isolation', function () {
        [$p, $f] = waterSetup($this);
        waterSave($this, $p, $f['readings']);
        waterCalculate($this, $p);
        $rows = $this->results($p, 'ana@example.com');
        expect(array_column($rows, 'unit_id'))->toBe([$f['readings'][2]['unit_id']]);
        $this->calculate($p, 'ana@example.com')->assertForbidden();
        $this->as('manager.building1@example.com')->get("/billing-periods/$p")->assertForbidden();
        $this->as('manager.building1@example.com')->putJson("/billing-periods/$p/readings", ['readings' => $f['readings']])->assertForbidden();
    });

    it('rejects incomplete inputs without destroying prior readings', function () {
        [$p, $f] = waterSetup($this);
        waterSave($this, $p, $f['readings']);
        $bad = $f['readings']; array_pop($bad);
        $this->putJson("/billing-periods/$p/readings", ['readings' => $bad])->assertUnprocessable();
        waterCalculate($this, $p);
        expect(array_column($this->results($p, 'manager.building2@example.com'), 'amount_cents'))->toBe(array_column($f['expected'], 'amount_cents'));
    });

    it('requires fresh calculation and locks closed water', function () {
        [$p, $f] = waterSetup($this);
        waterSave($this, $p, $f['readings']); waterCalculate($this, $p);
        // Replace with CHANGED readings (meter values shifted, same consumption). Re-saving identical
        // readings may legitimately keep the calculation fresh (content-based freshness is allowed).
        $changed = array_map(function ($r) {
            foreach ($r['meters'] ?? [] as $k => $m) {
                $r['meters'][$k]['start'] = (string) ($m['start'] + 10);
                $r['meters'][$k]['end'] = (string) ($m['end'] + 10);
            }
            return $r;
        }, $f['readings']);
        waterSave($this, $p, $changed);
        $stale = $this->close($p, 'manager.building2@example.com');
        expect($stale->status())->toBeGreaterThanOrEqual(400)->toBeLessThan(500);
        expect($this->props($p, 'manager.building2@example.com')['status'])->toBe('open');
        waterCalculate($this, $p);
        expect($this->props($p, 'manager.building2@example.com')['calculation_count'])->toBe(2);
        expect(GraderTestCase::ok($this->close($p, 'manager.building2@example.com')))->toBeTrue();
        $this->putJson("/billing-periods/$p/readings", ['readings' => $f['readings']])->assertStatus(409);
        $this->calculate($p, 'manager.building2@example.com')->assertStatus(409);
    });

    it('imports mixed water CSV and rejects conflicting occupants atomically', function () {
        [$p, $f] = waterSetup($this);
        $csv = "unit_id,meter_serial,start,end,unmetered,occupants\n";
        foreach ($f['readings'] as $r) {
            $id = $r['unit_id']; $n = $r['occupants'];
            if ($r['unmetered'] ?? false) { $csv .= "$id,,,,true,$n\n"; }
            else { foreach ($r['meters'] as $m) { $csv .= "$id,{$m['serial']},{$m['start']},{$m['end']},false,$n\n"; } }
        }
        expect(GraderTestCase::ok($this->importCsv($p, $csv, 'manager.building2@example.com')))->toBeTrue();
        $id = $f['readings'][0]['unit_id'];
        $this->importCsv($p, $csv."$id,extra,0,1,false,999\n", 'manager.building2@example.com')->assertUnprocessable();
        waterCalculate($this, $p);
        expect(array_column($this->results($p, 'manager.building2@example.com'), 'amount_cents'))->toBe(array_column($f['expected'], 'amount_cents'));
    });
});
