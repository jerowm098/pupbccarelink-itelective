<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('appointment_checkins')) {
            return;
        }

        Schema::table('appointment_checkins', function (Blueprint $table) {
            if (! Schema::hasColumn('appointment_checkins', 'reinstated_at')) {
                $table->timestamp('reinstated_at')->nullable();
            }
            if (! Schema::hasColumn('appointment_checkins', 'reinstated_by')) {
                $table->foreignUuid('reinstated_by')->nullable()->constrained('users')->nullOnDelete();
            }
            if (! Schema::hasColumn('appointment_checkins', 'reinstatement_reason')) {
                $table->string('reinstatement_reason', 500)->nullable();
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('appointment_checkins')) {
            return;
        }

        Schema::table('appointment_checkins', function (Blueprint $table) {
            if (Schema::hasColumn('appointment_checkins', 'reinstated_by')) {
                $table->dropForeign(['reinstated_by']);
                $table->dropColumn('reinstated_by');
            }
            if (Schema::hasColumn('appointment_checkins', 'reinstated_at')) {
                $table->dropColumn('reinstated_at');
            }
            if (Schema::hasColumn('appointment_checkins', 'reinstatement_reason')) {
                $table->dropColumn('reinstatement_reason');
            }
        });
    }
};
