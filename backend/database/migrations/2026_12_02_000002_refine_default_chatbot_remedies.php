<?php

use App\Models\ClinicSymptomRemedy;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

class RefineDefaultChatbotRemedies extends Migration
{
    public function up()
    {
        if (!Schema::hasTable('clinic_symptom_remedies')) {
            return;
        }

        $targets = ['cough', 'colds', 'fever', 'minor_wound'];
        foreach (ClinicSymptomRemedy::defaultRemedies() as $item) {
            if (!in_array($item['slug'], $targets, true)) {
                continue;
            }
            ClinicSymptomRemedy::where('slug', $item['slug'])
                ->where('is_nurse_verified', false)
                ->update([
                    'remedy' => $item['remedy'],
                    'escalation_signs' => $item['escalation_signs'],
                ]);
        }
    }

    public function down()
    {
        // Additive text refinement only.
    }
}
