export type Role = 'manager' | 'owner';

export interface AuthUser {
    id: number;
    name: string;
    email: string;
    role: Role;
}

export interface SharedProps {
    auth: { user: AuthUser | null };
    flash: { success: string | null; error: string | null };
    [key: string]: unknown;
}

export interface Building {
    id: number;
    name: string;
    address: string;
    units_count?: number;
}

export type UnitType = 'flat' | 'business';

export interface Unit {
    id: number;
    label: string;
    type: UnitType;
    heated_area_m2: string;
    height_m: string;
    occupants: number;
    heat_loss_w: number;
    owner: { id: number; name: string } | null;
}
