<?php

use App\Support\DemoQueue;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class DisableDevToolsAndClampCallTimeout extends Migration
{
    public function up()
    {
        if (Schema::hasTable('clinic_settings')) {
            // Turn off demo queue setting and purge any leftover demo patients so only real data remains.
            DB::table('clinic_settings')
                ->where('key', DemoQueue::SETTING)
                ->update(['value' => '0', 'updated_at' => now()]);

            // Clamp stored call timeout to the supported 10–60s (max 1 minute) range.
            $current = DB::table('clinic_settings')
                ->where('key', 'call_timeout_seconds')
                ->value('value');

            if ($current !== null) {
                $seconds = (int) $current;
                $clamped = $seconds <= 10 ? 10 : ($seconds <= 30 ? 30 : 60);
                if ($clamped !== $seconds) {
                    DB::table('clinic_settings')
                        ->where('key', 'call_timeout_seconds')
                        ->update(['value' => (string) $clamped, 'updated_at' => now()]);
                }
            }
        }

        if (Schema::hasTable('users')) {
            DemoQueue::remove();
        }
    }

    public function down()
    {
        // No-op: demo data is intentionally not restored.
    }
}
