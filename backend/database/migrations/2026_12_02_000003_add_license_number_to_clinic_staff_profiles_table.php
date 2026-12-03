<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AddLicenseNumberToClinicStaffProfilesTable extends Migration
{
    public function up()
    {
        if (Schema::hasTable('clinic_staff_profiles') && !Schema::hasColumn('clinic_staff_profiles', 'license_number')) {
            Schema::table('clinic_staff_profiles', function (Blueprint $table) {
                $table->string('license_number', 64)->nullable()->after('room');
            });
        }

        if (Schema::hasTable('clinic_staff_profiles') && Schema::hasColumn('clinic_staff_profiles', 'license_number')) {
            DB::table('clinic_staff_profiles')
                ->whereNull('license_number')
                ->orWhere('license_number', '')
                ->update(['license_number' => '0847291']);
        }
    }

    public function down()
    {
        if (Schema::hasTable('clinic_staff_profiles') && Schema::hasColumn('clinic_staff_profiles', 'license_number')) {
            Schema::table('clinic_staff_profiles', function (Blueprint $table) {
                $table->dropColumn('license_number');
            });
        }
    }
}
