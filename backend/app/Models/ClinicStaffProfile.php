<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class ClinicStaffProfile extends Model
{
    protected $table = 'clinic_staff_profiles';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = [
        'full_name',
        'role_title',
        'clinic_name',
        'room',
        'license_number',
        'is_on_duty',
        'esignature_type',
        'esignature_data',
        'esignature_updated_at',
    ];

    protected $casts = [
        'is_on_duty' => 'boolean',
        'esignature_updated_at' => 'datetime',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($model) {
            if (!$model->getKey()) {
                $model->{$model->getKeyName()} = (string) Str::uuid();
            }
        });
    }

    public static function onDuty(): ?self
    {
        if (!Schema::hasTable('clinic_staff_profiles')) {
            return null;
        }

        return static::where('is_on_duty', true)->first()
            ?? static::orderBy('created_at')->first();
    }

    public static function ensureDefaultExists(?User $fallbackUser = null): void
    {
        if (!Schema::hasTable('clinic_staff_profiles') || static::query()->exists()) {
            return;
        }

        $name = trim(($fallbackUser?->first_name ?? '') . ' ' . ($fallbackUser?->last_name ?? ''));
        if ($name === '') {
            $name = 'Campus Nurse';
        }

        static::create([
            'full_name' => $name,
            'role_title' => 'Campus Nurse',
            'clinic_name' => 'Campus Clinic · Medical Clinic',
            'room' => 'Room 101',
            'license_number' => '0847291',
            'is_on_duty' => true,
        ]);
    }
}
