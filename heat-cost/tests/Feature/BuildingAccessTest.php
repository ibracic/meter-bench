<?php

use App\Models\Building;
use App\Models\Unit;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

it('shows a manager only the building they manage', function () {
    $mine = Building::factory()->create();
    Building::factory()->create();
    $manager = User::factory()->manager($mine)->create();

    $this->actingAs($manager)->get('/buildings')
        ->assertInertia(fn (Assert $page) => $page
            ->component('Buildings/Index')
            ->has('buildings', 1)
            ->where('buildings.0.id', $mine->id));
});

it('forbids a manager from opening another building', function () {
    $mine = Building::factory()->create();
    $other = Building::factory()->create();
    $manager = User::factory()->manager($mine)->create();

    $this->actingAs($manager)->get("/buildings/{$other->id}")->assertForbidden();
});

it('shows an owner only their own units', function () {
    $building = Building::factory()->create();
    $owner = User::factory()->create();
    $mine = Unit::factory()->for($building)->create(['owner_id' => $owner->id, 'label' => 'Flat 1']);
    Unit::factory()->for($building)->create(['label' => 'Flat 2']);

    $this->actingAs($owner)->get("/buildings/{$building->id}")
        ->assertInertia(fn (Assert $page) => $page
            ->component('Buildings/Show')
            ->has('units', 1)
            ->where('units.0.id', $mine->id));
});
