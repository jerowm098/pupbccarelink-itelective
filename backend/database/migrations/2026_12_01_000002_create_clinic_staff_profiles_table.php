<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('clinic_staff_profiles')) {
            Schema::create('clinic_staff_profiles', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->string('full_name', 150);
                $table->string('role_title', 100)->default('Campus Nurse');
                $table->string('clinic_name', 150)->default('Campus Clinic · Medical Clinic');
                $table->string('room', 60)->default('Room 101');
                $table->boolean('is_on_duty')->default(false)->index();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('clinic_staff_profiles');
    }
};
