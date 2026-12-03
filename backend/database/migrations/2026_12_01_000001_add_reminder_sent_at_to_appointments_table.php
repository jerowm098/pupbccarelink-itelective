<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class AddReminderSentAtToAppointmentsTable extends Migration
{
    public function up()
    {
        if (!Schema::hasColumn('appointments', 'reminder_sent_at')) {
            Schema::table('appointments', function (Blueprint $table) {
                $table->timestamp('reminder_sent_at')->nullable()->after('approved_at');
            });
        }
    }

    public function down()
    {
        if (Schema::hasColumn('appointments', 'reminder_sent_at')) {
            Schema::table('appointments', function (Blueprint $table) {
                $table->dropColumn('reminder_sent_at');
            });
        }
    }
}
