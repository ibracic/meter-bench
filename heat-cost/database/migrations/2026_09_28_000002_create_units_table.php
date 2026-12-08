<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('units', function (Blueprint $table) {
            $table->id();
            $table->foreignId('building_id')->constrained()->cascadeOnDelete();
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('label');
            $table->string('type')->default('flat');
            $table->decimal('heated_area_m2', 10, 2);
            $table->decimal('height_m', 5, 2);
            $table->unsignedSmallInteger('occupants')->default(0);
            $table->unsignedInteger('heat_loss_w');
            $table->timestamps();

            $table->unique(['building_id', 'label']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('units');
    }
};
