<?php

namespace App\Models;

use App\Enums\UnitType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Unit extends Model
{
    use HasFactory;

    protected $fillable = [
        'building_id', 'owner_id', 'label', 'type',
        'heated_area_m2', 'height_m', 'occupants', 'heat_loss_w',
    ];

    protected function casts(): array
    {
        return [
            'type' => UnitType::class,
            'heated_area_m2' => 'decimal:2',
            'height_m' => 'decimal:2',
            'occupants' => 'integer',
            'heat_loss_w' => 'integer',
        ];
    }

    public function building(): BelongsTo
    {
        return $this->belongsTo(Building::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }
}
