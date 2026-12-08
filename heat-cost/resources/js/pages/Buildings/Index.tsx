import { Head, Link } from '@inertiajs/react';

import type { Building } from '@/types';

// Unstyled placeholder. Replace with your own design (see TASK.md, "User experience").
export default function BuildingsIndex({ buildings }: { buildings: Building[] }) {
    return (
        <main>
            <Head title="Buildings" />
            <h1>Buildings</h1>
            <ul data-testid="buildings-table">
                {buildings.map((building) => (
                    <li key={building.id}>
                        <Link href={`/buildings/${building.id}`}>{building.name}</Link> ({building.address},{' '}
                        {building.units_count} units)
                    </li>
                ))}
            </ul>
        </main>
    );
}
