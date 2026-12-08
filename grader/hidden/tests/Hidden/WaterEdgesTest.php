<?php

use Tests\Hidden\GraderTestCase;

uses(GraderTestCase::class);

describe('water', function () {
    foreach (json_decode(file_get_contents(__DIR__.'/water-edges.json'), true) as $case) {
        it($case['name'], function () use ($case) {
            $ids = array_values($this->unitIds('Example building 2'));
            foreach (['readings', 'expected'] as $key) {
                foreach ($case[$key] as $i => &$row) { $row['unit_id'] = $ids[$i]; }
                unset($row);
            }
            $p = $this->createPeriod('Example building 2', $case['total_cost'], null, ['calculation_type' => 'cold_water', 'total_volume_m3' => $case['volume'], 'unmetered_common_use' => $case['common']]);
            $r = $this->putJson("/billing-periods/$p/readings", ['readings' => $case['readings']]);
            expect(self::ok($r))->toBeTrue();
            expect(self::ok($this->calculate($p, 'manager.building2@example.com')))->toBeTrue();
            $rows = $this->results($p, 'manager.building2@example.com');
            expect($rows)->toHaveCount(5);
            foreach ($case['expected'] as $i => $row) {
                foreach ($row as $k => $v) { expect($rows[$i][$k] ?? null)->toBe($v, "$i/$k"); }
            }
        });
    }

    foreach (['zero metered', 'zero unmetered'] as $mode) {
        it("rejects $mode denominator without history", function () use ($mode) {
            $p = $this->createPeriod('Example building 2', '80.00', null, ['calculation_type'=>'cold_water', 'total_volume_m3'=>'80','unmetered_common_use'=>true]);
            $rows = array_map(fn($id)=>['unit_id'=>$id,'occupants'=>0]+($mode==='zero metered'?['meters'=>[['serial'=>'m','start'=>'0','end'=>'0']]]:['unmetered'=>true]),array_values($this->unitIds('Example building 2')));
            expect(self::ok($this->putJson("/billing-periods/$p/readings",['readings'=>$rows])))->toBeTrue();
            $this->calculate($p,'manager.building2@example.com')->assertUnprocessable();
            $props=$this->props($p,'manager.building2@example.com');
            expect($props['calculation_count'])->toBe(0);
            expect($props['results'])->toBeNull();
        });
    }

    foreach (['negative occupants','fractional occupants','duplicate serial','decreasing meter','mixed representation','precision'] as $mode) {
        it("rejects $mode",function()use($mode){
            $p=$this->createPeriod('Example building 2','80.00',null,['calculation_type'=>'cold_water','total_volume_m3'=>'80','unmetered_common_use'=>false]);
            $rows=array_map(fn($id)=>['unit_id'=>$id,'occupants'=>1,'meters'=>[['serial'=>'m','start'=>'20','end'=>'30']]],array_values($this->unitIds('Example building 2')));
            switch($mode){
                case 'negative occupants':$rows[0]['occupants']=-1;break;
                case 'fractional occupants':$rows[0]['occupants']=1.5;break;
                case 'duplicate serial':$rows[0]['meters'][]=$rows[0]['meters'][0];break;
                case 'decreasing meter':$rows[0]['meters'][0]['end']='19';break;
                case 'mixed representation':$rows[0]['unmetered']=true;break;
                case 'precision':$rows[0]['meters'][0]['end']='30.0001';break;
            }
            $this->putJson("/billing-periods/$p/readings",['readings'=>$rows])->assertUnprocessable();
        });
    }
});
