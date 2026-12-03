<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class ClinicSymptomRemedy extends Model
{
    protected $table = 'clinic_symptom_remedies';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = [
        'slug',
        'name',
        'tagalog_name',
        'triage_category',
        'default_severity',
        'keywords',
        'remedy',
        'escalation_signs',
        'is_active',
        'is_nurse_verified',
        'sort_order',
        'updated_by',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'is_nurse_verified' => 'boolean',
        'sort_order' => 'integer',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($model) {
            if (empty($model->id)) {
                $model->id = (string) Str::uuid();
            }
        });
    }

    /**
     * Draft Top 15 common PUP Biñan Campus Clinic symptoms & non-prescription
     * first-aid remedies (editable & verifiable by the Campus Nurse).
     */
    public static function defaultRemedies(): array
    {
        return [
            [
                'slug' => 'headache',
                'name' => 'Headache',
                'tagalog_name' => 'Sakit ng ulo',
                'triage_category' => 'headache',
                'default_severity' => 'mild',
                'keywords' => 'headache, sakit ng ulo, masakit ulo, migraine, throbbing head, sumasakit ulo',
                'remedy' => 'Rest in a quiet, dimly lit room and reduce screen brightness or phone use. Drink plenty of water to prevent dehydration, avoid skipping meals, and apply a cool or warm compress to your forehead or the back of your neck.',
                'escalation_signs' => 'Visit the clinic or seek immediate care if the headache is sudden and severe, follows a head injury, comes with stiff neck, blurred vision, confusion, or lasts longer than 24-48 hours.',
                'sort_order' => 1,
            ],
            [
                'slug' => 'cough',
                'name' => 'Cough',
                'tagalog_name' => 'Ubo',
                'triage_category' => 'respiratory',
                'default_severity' => 'mild',
                'keywords' => 'cough, ubo, inuubo, dry cough, phlegm, plema, ubo ng ubo',
                'remedy' => 'Drink warm water, warm calamansi or lemon water, or clear broth to soothe the throat and loosen phlegm. Get enough rest, stay away from smoke or dust, and wear a face mask around classmates to help prevent spreading infection.',
                'escalation_signs' => 'Visit the campus clinic if a mild cough worsens, lasts longer than 5-7 days (or 1-2 weeks), or comes with a persistent fever. Seek immediate care for difficulty breathing, chest pain, wheezing, or coughing up blood.',
                'sort_order' => 2,
            ],
            [
                'slug' => 'fever',
                'name' => 'Fever',
                'tagalog_name' => 'Lagnat',
                'triage_category' => 'fever',
                'default_severity' => 'moderate',
                'keywords' => 'fever, lagnat, nilalagnat, sinat, mainit pakiramdam, chills, giniginaw',
                'remedy' => 'Rest well, wear light breathable clothing, and drink plenty of water or oral rehydration fluids. Apply a lukewarm (not ice-cold) damp towel compress on your forehead, neck, and armpits. Monitor and record your temperature every 4-6 hours using a thermometer so you can track whether it is rising or improving.',
                'escalation_signs' => 'Seek clinic or urgent medical care if your temperature rises to 39°C (102.2°F) or higher, lasts longer than 2-3 days without improving, or comes with a rash, stiff neck, severe headache, persistent vomiting, confusion, or extreme weakness.',
                'sort_order' => 3,
            ],
            [
                'slug' => 'stomach_pain',
                'name' => 'Stomach Pain',
                'tagalog_name' => 'Sakit ng tiyan',
                'triage_category' => 'gastrointestinal',
                'default_severity' => 'mild',
                'keywords' => 'stomach pain, sakit ng tiyan, abdominal pain, humihilab tiyan, kabag, tummy ache',
                'remedy' => 'Rest comfortably and avoid heavy, oily, spicy, or caffeinated food. Take slow sips of warm water or clear fluids, and place a warm compress gently over your abdomen to help ease mild cramping.',
                'escalation_signs' => 'Visit the clinic immediately if the pain becomes sharp or severe (especially on the lower right side), or comes with fever, persistent vomiting, inability to keep fluids down, or bloody stool.',
                'sort_order' => 4,
            ],
            [
                'slug' => 'hyperacidity',
                'name' => 'Hyperacidity / Acid Reflux',
                'tagalog_name' => 'Pangangasim ng sikmura',
                'triage_category' => 'gastrointestinal',
                'default_severity' => 'mild',
                'keywords' => 'hyperacidity, acidic, heartburn, acid reflux, gerd, mahapdi sikmura, sikmura, pangangasim',
                'remedy' => 'Avoid skipping meals and eat small, bland meals (such as crackers, banana, or plain rice). Stay upright for at least 2-3 hours after eating—do not lie down right away. Avoid coffee, soda, spicy, sour, and greasy foods, and take small sips of plain water.',
                'escalation_signs' => 'Visit the clinic right away if you feel severe chest tightness or pain spreading to the arm or jaw, difficulty swallowing, vomiting blood or dark material, or frequent episodes disrupting classes.',
                'sort_order' => 5,
            ],
            [
                'slug' => 'sore_throat',
                'name' => 'Sore Throat',
                'tagalog_name' => 'Sakit / Kati ng lalamunan',
                'triage_category' => 'respiratory',
                'default_severity' => 'mild',
                'keywords' => 'sore throat, sakit ng lalamunan, makati lalamunan, mahirap lumunok, paos, tonsils',
                'remedy' => 'Gargle gently with warm salt water (about half a teaspoon of salt in a glass of warm water) 2-3 times a day. Drink warm fluids, rest your voice, and avoid very cold, spicy, or irritating foods and smoke.',
                'escalation_signs' => 'Visit the clinic if you have severe difficulty swallowing or breathing, swollen neck glands with high fever, white patches on your tonsils, or symptoms lasting longer than 3-5 days.',
                'sort_order' => 6,
            ],
            [
                'slug' => 'allergy',
                'name' => 'Allergy / Mild Allergic Reaction',
                'tagalog_name' => 'Allergy / Pantal / Bahing',
                'triage_category' => 'skin',
                'default_severity' => 'mild',
                'keywords' => 'allergy, allergic, pantal, hives, makati balat, kati, bahing, allergic rhinitis, rashes',
                'remedy' => 'Move away from the suspected trigger (such as dust, pollen, certain foods, perfume, or insects) right away. Wash the affected skin gently with cool water and mild soap, apply a cool compress to ease itching, and avoid scratching to prevent infection.',
                'escalation_signs' => 'EMERGENCY: Go to the Campus Clinic or nearest ER immediately if you develop swelling of the lips, face, tongue, or throat, difficulty breathing, wheezing, dizziness, or a rapidly spreading rash.',
                'sort_order' => 7,
            ],
            [
                'slug' => 'sprain',
                'name' => 'Sprain / Minor Strain',
                'tagalog_name' => 'Tapilok / Pilay',
                'triage_category' => 'injury',
                'default_severity' => 'moderate',
                'keywords' => 'sprain, natapilok, pilay, twisted ankle, wrist sprain, namamaga bukong-bukong, na-sprain',
                'remedy' => 'Follow the R.I.C.E. method: Rest the injured joint and avoid putting weight on it; apply Ice wrapped in a cloth for 15-20 minutes every 2-3 hours during the first 24-48 hours; wrap with a snug (not tight) elastic Compression bandage; and Elevate the limb above heart level while sitting or lying down.',
                'escalation_signs' => 'Visit the clinic promptly if you cannot bear weight on the joint, notice visible deformity, feel numbness or tingling, have severe swelling or bruising, or if pain does not improve within 48 hours.',
                'sort_order' => 8,
            ],
            [
                'slug' => 'dizziness',
                'name' => 'Dizziness',
                'tagalog_name' => 'Pagkahilo',
                'triage_category' => 'other',
                'default_severity' => 'mild',
                'keywords' => 'dizziness, nahihilo, hilo, umiikot paningin, lightheaded, vertigo, parang mahihimatay',
                'remedy' => 'Sit or lie down immediately in a cool, well-ventilated spot to prevent falling. Loosen tight clothing, elevate your legs slightly if feeling lightheaded, sip water slowly, and eat a light snack if you skipped a meal. Stand up slowly once the dizziness fades.',
                'escalation_signs' => 'Seek immediate clinic or emergency care if dizziness comes with fainting, chest pain, shortness of breath, slurred speech, numbness or weakness on one side, severe headache, or follows a head injury.',
                'sort_order' => 9,
            ],
            [
                'slug' => 'lbm',
                'name' => 'LBM / Mild Diarrhea',
                'tagalog_name' => 'Pagtatae / LBM',
                'triage_category' => 'gastrointestinal',
                'default_severity' => 'moderate',
                'keywords' => 'lbm, diarrhea, pagtatae, nagtatae, matubig dumi, loose bowel movement, nag-lbm',
                'remedy' => 'Focus on rehydration: take small, frequent sips of Oral Rehydration Solution (ORS), clean water, or clear broth after every loose stool. Eat bland foods (banana, plain rice, soft toast) and avoid dairy, oily, spicy, and caffeinated drinks. Wash hands thoroughly.',
                'escalation_signs' => 'Visit the clinic immediately if you show signs of dehydration (very dry mouth, little or no urination, severe dizziness), high fever, blood or mucus in stool, severe abdominal pain, or LBM lasting over 24-48 hours.',
                'sort_order' => 10,
            ],
            [
                'slug' => 'hypogastric_pain',
                'name' => 'Hypogastric Pain (Menstrual Cramps)',
                'tagalog_name' => 'Pananakit ng puson / Dysmenorrhea',
                'triage_category' => 'pain',
                'default_severity' => 'mild',
                'keywords' => 'hypogastric pain, menstrual cramps, dysmenorrhea, dysme, puson, masakit puson, period pain, regla',
                'remedy' => 'Place a warm compress or hot water bag gently over your lower abdomen (puson) for 15-20 minutes. Drink warm water or caffeine-free warm tea, rest comfortably, and do light gentle stretching. Avoid very cold or high-caffeine drinks if they worsen cramps.',
                'escalation_signs' => 'Visit the clinic if the pain is severe enough to stop normal movement, is not relieved by rest and warmth, or comes with unusually heavy bleeding, fever, fainting, or pain outside your regular cycle.',
                'sort_order' => 11,
            ],
            [
                'slug' => 'colds',
                'name' => 'Common Colds / Runny Nose',
                'tagalog_name' => 'Sipon / Baradong ilong',
                'triage_category' => 'respiratory',
                'default_severity' => 'mild',
                'keywords' => 'colds, sipon, sinisipon, baradong ilong, runny nose, clogged nose, sneezing',
                'remedy' => 'Get plenty of rest, drink warm water or clear soup, and inhale warm steam (such as from a warm shower) to help clear nasal congestion. Wash your hands frequently and wear a face mask in class.',
                'escalation_signs' => 'Visit the campus clinic if a mild cold does not improve after 5-7 days (or lasts past 10 days), worsens instead of improving, or comes with a high/persistent fever, severe facial or sinus pain, earache, or difficulty breathing.',
                'sort_order' => 12,
            ],
            [
                'slug' => 'minor_wound',
                'name' => 'Minor Wound / Abrasion',
                'tagalog_name' => 'Maliit na sugat / Gasgas',
                'triage_category' => 'injury',
                'default_severity' => 'mild',
                'keywords' => 'wound, cut, scrape, gasgas, sugat, nasugatan, minor bleeding, bruise',
                'remedy' => 'Wash your hands first. To stop bleeding, place a clean cloth or sterile gauze directly over the wound and apply firm, steady, continuous pressure for 5-10 minutes without lifting it to check, and elevate the injured area above heart level if possible. Once bleeding slows, rinse gently under clean running water, pat dry, and cover with a clean sterile bandage. Drop by the campus clinic for proper antiseptic dressing.',
                'escalation_signs' => 'Visit the clinic or ER immediately for a deep/wide cut, bleeding that does not stop after 10 minutes of firm direct pressure, a puncture from a dirty or rusty object, an animal bite, or any signs of infection (spreading redness, warmth, swelling, worsening pain, pus or cloudy drainage, foul odor, or fever).',
                'sort_order' => 13,
            ],
            [
                'slug' => 'toothache',
                'name' => 'Toothache',
                'tagalog_name' => 'Sakit ng ngipin',
                'triage_category' => 'dental',
                'default_severity' => 'mild',
                'keywords' => 'toothache, sakit ng ngipin, sumasakit ngipin, namamaga gilagid, dental pain, ngipin',
                'remedy' => 'Rinse gently with warm salt water to keep the area clean and soothe irritation. Apply a cold compress on the outside of your cheek for 15 minutes if swollen, and avoid very hot, cold, hard, or sugary foods on the affected side.',
                'escalation_signs' => 'Visit the clinic or dentist promptly if you have facial or jaw swelling, fever, difficulty swallowing or opening your mouth, pus, or severe throbbing pain.',
                'sort_order' => 14,
            ],
            [
                'slug' => 'fatigue',
                'name' => 'Mild Fatigue / Heat Exhaustion',
                'tagalog_name' => 'Pagkapagod / Init ng katawan',
                'triage_category' => 'stress',
                'default_severity' => 'mild',
                'keywords' => 'fatigue, heat exhaustion, pagod, sobrang init, nanghihina, dehydrated, overheated, exhausted',
                'remedy' => 'Move immediately to a shaded or air-conditioned area, loosen tight clothing, and rest. Sip cool water or electrolyte fluids slowly, and place a cool wet cloth on your forehead, neck, and wrists.',
                'escalation_signs' => 'Seek immediate clinic or emergency care if you experience confusion, fainting, vomiting, hot dry skin with very high temperature (possible heat stroke), or persistent weakness.',
                'sort_order' => 15,
            ],
        ];
    }

    /**
     * Ensure the default Top 15 draft remedies exist in the database.
     */
    public static function ensureDefaultsSeeded(): void
    {
        if (!Schema::hasTable('clinic_symptom_remedies')) {
            return;
        }

        if (static::count() > 0) {
            return;
        }

        foreach (static::defaultRemedies() as $item) {
            static::firstOrCreate(['slug' => $item['slug']], $item);
        }
    }
}
