<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['users', 'clinic_staff_profiles'] as $tableName) {
            if (! Schema::hasTable($tableName)) {
                continue;
            }

            Schema::table($tableName, function (Blueprint $table) use ($tableName) {
                if (! Schema::hasColumn($tableName, 'esignature_type')) {
                    $table->string('esignature_type', 20)->nullable();
                }
                if (! Schema::hasColumn($tableName, 'esignature_data')) {
                    $table->text('esignature_data')->nullable();
                }
                if (! Schema::hasColumn($tableName, 'esignature_updated_at')) {
                    $table->timestamp('esignature_updated_at')->nullable();
                }
            });
        }
    }

    public function down(): void
    {
        foreach (['users', 'clinic_staff_profiles'] as $tableName) {
            if (! Schema::hasTable($tableName)) {
                continue;
            }

            Schema::table($tableName, function (Blueprint $table) use ($tableName) {
                $columns = array_values(array_filter(
                    ['esignature_type', 'esignature_data', 'esignature_updated_at'],
                    fn ($col) => Schema::hasColumn($tableName, $col)
                ));
                if ($columns !== []) {
                    $table->dropColumn($columns);
                }
            });
        }
    }
};
