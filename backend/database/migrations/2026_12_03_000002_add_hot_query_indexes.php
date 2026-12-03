<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->addIndexSafely('qr_codes', ['user_id'], 'qr_codes_user_id_idx');
        $this->addIndexSafely('appointment_checkins', ['user_id'], 'appointment_checkins_user_id_idx');
        $this->addIndexSafely('announcements', ['is_published', 'target_audience', 'published_at'], 'announcements_public_feed_idx');
        $this->addIndexSafely('notifications', ['user_id', 'type'], 'notifications_user_type_idx');
    }

    public function down(): void
    {
        $this->dropIndexSafely('qr_codes', 'qr_codes_user_id_idx');
        $this->dropIndexSafely('appointment_checkins', 'appointment_checkins_user_id_idx');
        $this->dropIndexSafely('announcements', 'announcements_public_feed_idx');
        $this->dropIndexSafely('notifications', 'notifications_user_type_idx');
    }

    /**
     * @param  array<int, string>  $columns
     */
    private function addIndexSafely(string $table, array $columns, string $indexName): void
    {
        if (!Schema::hasTable($table)) {
            return;
        }

        foreach ($columns as $column) {
            if (!Schema::hasColumn($table, $column)) {
                return;
            }
        }

        if (DB::connection()->getDriverName() === 'pgsql') {
            $cols = implode(', ', array_map(fn ($c) => '"' . $c . '"', $columns));
            DB::statement("CREATE INDEX IF NOT EXISTS \"{$indexName}\" ON \"{$table}\" ({$cols})");

            return;
        }

        try {
            Schema::table($table, function (Blueprint $blueprint) use ($columns, $indexName) {
                $blueprint->index($columns, $indexName);
            });
        } catch (\Throwable $e) {
            // Index already exists on MySQL/SQLite.
        }
    }

    private function dropIndexSafely(string $table, string $indexName): void
    {
        if (!Schema::hasTable($table)) {
            return;
        }

        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::statement("DROP INDEX IF EXISTS \"{$indexName}\"");

            return;
        }

        try {
            Schema::table($table, function (Blueprint $blueprint) use ($indexName) {
                $blueprint->dropIndex($indexName);
            });
        } catch (\Throwable $e) {
            // Index already absent.
        }
    }
};
