<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Enums\UnitType;
use App\Models\Building;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Demo data. Every user's password is "password".
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $building1 = Building::create(['name' => 'Example building 1', 'address' => 'Example street 1']);
        $building2 = Building::create(['name' => 'Example building 2', 'address' => 'Example street 2']);
        $building3 = Building::create(['name' => 'Example building 3', 'address' => 'Example street 3']);

        $user = fn (string $name, string $email, Role $role, ?Building $building = null) => User::create([
            'name' => $name,
            'email' => $email,
            'password' => 'password',
            'role' => $role,
            'building_id' => $building?->id,
        ]);

        $user('Maja Manager', 'manager.building1@example.com', Role::Manager, $building1);
        $user('Marko Manager', 'manager.building2@example.com', Role::Manager, $building2);
        $user('Nina Manager', 'manager.building3@example.com', Role::Manager, $building3);

        $ana = $user('Ana Novak', 'ana@example.com', Role::Owner);
        $bojan = $user('Bojan Kranjc', 'bojan@example.com', Role::Owner);
        $cvetka = $user('Cvetka Zupan', 'cvetka@example.com', Role::Owner);
        $dusan = $user('Dušan Horvat', 'dusan@example.com', Role::Owner);
        $eva = $user('Eva Kos', 'eva@example.com', Role::Owner);
        $franc = $user('Franc Golob', 'franc@example.com', Role::Owner);
        $gaja = $user('Gaja Vidmar', 'gaja@example.com', Role::Owner);
        $hana = $user('Hana Kovač', 'hana@example.com', Role::Owner);

        // Example building 1: six identical flats, equal heights.
        $building1Units = [
            ['Flat 1', 1870, 2, $ana],
            ['Flat 2', 1670, 3, $bojan],
            ['Flat 3', 1500, 1, $cvetka],
            ['Flat 4', 1500, 2, $dusan],
            ['Flat 5', 1670, 4, $eva],
            ['Flat 6', 1870, 2, $franc],
        ];

        foreach ($building1Units as [$label, $loss, $occupants, $owner]) {
            $building1->units()->create([
                'label' => $label,
                'type' => UnitType::Flat,
                'heated_area_m2' => 50,
                'height_m' => 2.5,
                'occupants' => $occupants,
                'heat_loss_w' => $loss,
                'owner_id' => $owner->id,
            ]);
        }

        // Example building 2: mixed unit sizes and heat losses.
        $building2Units = [
            ['Shop', UnitType::Business, 80, 3.0, 0, 3400, $gaja],
            ['Flat 1', UnitType::Flat, 62.5, 2.6, 3, 2300, $hana],
            ['Flat 2', UnitType::Flat, 48, 2.6, 2, 1600, $ana],
            ['Flat 3', UnitType::Flat, 71.2, 2.6, 4, 2100, $gaja],
            ['Attic', UnitType::Flat, 55, 3.2, 1, 2900, null],
        ];

        foreach ($building2Units as [$label, $type, $area, $height, $occupants, $loss, $owner]) {
            $building2->units()->create([
                'label' => $label,
                'type' => $type,
                'heated_area_m2' => $area,
                'height_m' => $height,
                'occupants' => $occupants,
                'heat_loss_w' => $loss,
                'owner_id' => $owner?->id,
            ]);
        }

        // Example building 3: 40 flats on 10 floors, for the size requirement in docs/robustness.md.
        for ($i = 1; $i <= 40; $i++) {
            $building3->units()->create([
                'label' => sprintf('Flat %02d', $i),
                'type' => UnitType::Flat,
                'heated_area_m2' => [42, 55.5, 63, 78.25][$i % 4],
                'height_m' => 2.6,
                'occupants' => ($i % 5) + 1,
                'heat_loss_w' => 1400 + ($i * 37) % 900,
                'owner_id' => $i === 1 ? $eva->id : null,
            ]);
        }
    }
}
