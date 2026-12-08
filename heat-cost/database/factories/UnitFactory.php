<?php

namespace Database\Factories;

use App\Enums\UnitType;
use App\Models\Building;
use App\Models\Unit;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Unit> */
class UnitFactory extends Factory
{
    public function definition(): array
    {
        return [
            'building_id' => Building::factory(),
            'label' => 'Unit '.fake()->unique()->numberBetween(1, 9999),
            'type' => UnitType::Flat,
            'heated_area_m2' => 50,
            'height_m' => 2.5,
            'occupants' => 2,
            'heat_loss_w' => 1500,
        ];
    }
}
