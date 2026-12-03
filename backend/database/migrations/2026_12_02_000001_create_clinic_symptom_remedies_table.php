<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class CreateClinicSymptomRemediesTable extends Migration
{
    public function up()
    {
        if (Schema::hasTable('clinic_symptom_remedies')) {
            return;
        }

        Schema::create('clinic_symptom_remedies', function (Blueprint $table) {
            $table->string('id', 36)->primary();
            $table->string('slug', 64)->unique();
            $table->string('name', 120);
            $table->string('tagalog_name', 120)->nullable();
            $table->string('triage_category', 40)->default('other');
            $table->string('default_severity', 20)->default('mild');
            $table->text('keywords')->nullable();
            $table->text('remedy');
            $table->text('escalation_signs');
            $table->boolean('is_active')->default(true);
            $table->boolean('is_nurse_verified')->default(false);
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('updated_by', 36)->nullable();
            $table->timestamps();
        });
    }

    public function down()
    {
        Schema::dropIfExists('clinic_symptom_remedies');
    }
}
