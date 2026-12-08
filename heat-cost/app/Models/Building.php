<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Building extends Model
{
    use HasFactory;

    protected $fillable = ['name', 'address'];

    public function units(): HasMany
    {
        return $this->hasMany(Unit::class);
    }

    public function managers(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
