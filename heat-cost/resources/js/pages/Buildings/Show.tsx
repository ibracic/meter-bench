import { Head } from '@inertiajs/react';

import type { Building, Unit } from '@/types';

// Unstyled placeholder. Replace with your own design (see TASK.md, "User experience").
export default function BuildingsShow({ building, units }: { building: Building; units: Unit[] }) {
    return (
        <main>
            <Head title={building.name} />
            <h1>{building.name}</h1>
            <p>{building.address}</p>
            <ul data-testid="units-table">
                {units.map((unit) => (
                    <li key={unit.id}>
                        {unit.label} ({unit.type}): {unit.heated_area_m2} m², {unit.occupants} occupants, heat loss{' '}
                        {unit.heat_loss_w} W, owner {unit.owner?.name ?? '-'}
                    </li>
                ))}
            </ul>
        </main>
    );
}
