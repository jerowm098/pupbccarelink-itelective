<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Clinic-wide options stored in clinic_settings.
 * - Queue arrival timeout (call_timeout_seconds) for SkippedQueueExpiry.
 * - Enrollment period academic updates (allow_academic_updates) & nurse notification preferences.
 */
class ClinicSettings
{
    public const DEFAULT_CALL_TIMEOUT_SECONDS = 60;
    public const MIN_CALL_TIMEOUT_SECONDS = 10;
    public const MAX_CALL_TIMEOUT_SECONDS = 900;
    public const ALLOWED_CALL_TIMEOUT_SECONDS = [10, 30, 60, 180, 300];

    public const ALLOW_ACADEMIC_UPDATES = 'allow_academic_updates';
    public const EMAIL_NOTIFICATIONS = 'nurse_email_notifications';
    public const APPOINTMENT_ALERTS = 'nurse_appointment_alerts';

    public static function callTimeoutSeconds(): int
    {
        // Always read the current persisted clinic setting so email & notifications reflect updates immediately.
        $value = Schema::hasTable('clinic_settings')
            ? DB::table('clinic_settings')->where('key', 'call_timeout_seconds')->value('value')
            : null;
        $seconds = (int) ($value ?: self::DEFAULT_CALL_TIMEOUT_SECONDS);
        return max(self::MIN_CALL_TIMEOUT_SECONDS, min(self::MAX_CALL_TIMEOUT_SECONDS, $seconds));
    }

    public static function setCallTimeoutSeconds(int $seconds, ?string $userId): void
    {
        $clamped = max(self::MIN_CALL_TIMEOUT_SECONDS, min(self::MAX_CALL_TIMEOUT_SECONDS, $seconds));
        $values = ['value' => (string) $clamped, 'updated_by' => $userId, 'updated_at' => now()];
        if (!DB::table('clinic_settings')->where('key', 'call_timeout_seconds')->update($values)) {
            DB::table('clinic_settings')->insert($values + ['key' => 'call_timeout_seconds', 'created_at' => now()]);
        }
        \App\Services\NurseSync::changed('queue');
    }

    public static function getBool(string $key, bool $default = false): bool
    {
        if (!Schema::hasTable('clinic_settings')) {
            return $default;
        }

        $value = DB::table('clinic_settings')->where('key', $key)->value('value');
        if ($value === null) {
            return $default;
        }

        return in_array(strtolower((string) $value), ['1', 'true', 'yes', 'on'], true);
    }

    public static function setBool(string $key, bool $value, ?string $userId = null): void
    {
        if (!Schema::hasTable('clinic_settings')) {
            return;
        }

        $now = now();
        $row = [
            'value' => $value ? '1' : '0',
            'updated_by' => $userId,
            'updated_at' => $now,
        ];

        if (!DB::table('clinic_settings')->where('key', $key)->update($row)) {
            DB::table('clinic_settings')->insert($row + [
                'key' => $key,
                'created_at' => $now,
            ]);
        }
    }

    public static function allowAcademicUpdates(): bool
    {
        return self::getBool(self::ALLOW_ACADEMIC_UPDATES, false);
    }

    public static function general(): array
    {
        return [
            'allow_academic_updates' => self::allowAcademicUpdates(),
            'email_notifications' => self::getBool(self::EMAIL_NOTIFICATIONS, true),
            'appointment_alerts' => self::getBool(self::APPOINTMENT_ALERTS, true),
        ];
    }
}
