<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('consultations') && !Schema::hasColumn('consultations', 'attending_nurse_name')) {
            Schema::table('consultations', function (Blueprint $table) {
                $table->string('attending_nurse_name', 150)->nullable()->after('nurse_id');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('consultations') && Schema::hasColumn('consultations', 'attending_nurse_name')) {
            Schema::table('consultations', function (Blueprint $table) {
                $table->dropColumn('attending_nurse_name');
            });
        }
    }
};
