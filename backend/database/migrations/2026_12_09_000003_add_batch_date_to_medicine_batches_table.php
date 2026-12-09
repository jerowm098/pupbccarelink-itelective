<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('medicine_batches')) {
            return;
        }

        if (! Schema::hasColumn('medicine_batches', 'batch_date')) {
            Schema::table('medicine_batches', function (Blueprint $table) {
                $table->date('batch_date')->nullable()->after('lot_number');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('medicine_batches') && Schema::hasColumn('medicine_batches', 'batch_date')) {
            Schema::table('medicine_batches', function (Blueprint $table) {
                $table->dropColumn('batch_date');
            });
        }
    }
};
