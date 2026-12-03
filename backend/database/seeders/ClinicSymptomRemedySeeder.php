<?php

namespace Database\Seeders;

use App\Models\ClinicSymptomRemedy;
use Illuminate\Database\Seeder;

class ClinicSymptomRemedySeeder extends Seeder
{
    public function run()
    {
        foreach (ClinicSymptomRemedy::defaultRemedies() as $item) {
            ClinicSymptomRemedy::firstOrCreate(['slug' => $item['slug']], $item);
        }
    }
}
