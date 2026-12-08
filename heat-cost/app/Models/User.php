<?php

namespace App\Models;

use App\Enums\Role;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    protected $fillable = ['name', 'email', 'password', 'role', 'building_id'];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'role' => Role::class,
        ];
    }

    /** Building managed by this user (managers only). */
    public function building(): BelongsTo
    {
        return $this->belongsTo(Building::class);
    }

    /** Units owned by this user (owners only). */
    public function units(): HasMany
    {
        return $this->hasMany(Unit::class, 'owner_id');
    }

    public function isManager(): bool
    {
        return $this->role === Role::Manager;
    }

    public function isOwner(): bool
    {
        return $this->role === Role::Owner;
    }

    public function managesBuilding(Building $building): bool
    {
        return $this->isManager() && $this->building_id === $building->id;
    }

    public function ownsUnitIn(Building $building): bool
    {
        return $this->isOwner() && $this->units()->where('building_id', $building->id)->exists();
    }

    /** Buildings this user may see. */
    public function visibleBuildings(): Builder
    {
        if ($this->isManager()) {
            return Building::query()->whereKey($this->building_id);
        }

        return Building::query()->whereHas('units', fn (Builder $q) => $q->where('owner_id', $this->id));
    }
}
