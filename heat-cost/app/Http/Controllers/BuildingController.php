<?php

namespace App\Http\Controllers;

use App\Models\Building;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class BuildingController extends Controller
{
    public function index(Request $request): Response
    {
        $buildings = $request->user()
            ->visibleBuildings()
            ->withCount('units')
            ->orderBy('name')
            ->get(['id', 'name', 'address']);

        return Inertia::render('Buildings/Index', ['buildings' => $buildings]);
    }

    public function show(Request $request, Building $building): Response
    {
        Gate::authorize('view', $building);

        $user = $request->user();

        $units = $building->units()
            ->with('owner:id,name')
            ->when($user->isOwner(), fn ($q) => $q->where('owner_id', $user->id))
            ->orderBy('label')
            ->get();

        return Inertia::render('Buildings/Show', [
            'building' => $building->only(['id', 'name', 'address']),
            'units' => $units->map(fn ($unit) => [
                'id' => $unit->id,
                'label' => $unit->label,
                'type' => $unit->type->value,
                'heated_area_m2' => $unit->heated_area_m2,
                'height_m' => $unit->height_m,
                'occupants' => $unit->occupants,
                'heat_loss_w' => $unit->heat_loss_w,
                'owner' => $unit->owner?->only(['id', 'name']),
            ]),
        ]);
    }
}
