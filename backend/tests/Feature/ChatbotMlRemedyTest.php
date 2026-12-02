<?php

namespace Tests\Feature;

use App\Models\ClinicSymptomRemedy;
use App\Models\User;
use App\Services\Chatbot\SymptomClassifier;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class ChatbotMlRemedyTest extends TestCase
{
    use DatabaseTransactions;

    private const ENDPOINT = '/api/student/chatbot/message';

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        config([
            'services.ollama.key' => '',
            'services.gemini.key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-test',
            'services.gemini.fallback_models' => [],
            'chatbot.enabled' => true,
            'chatbot.triage.enabled' => true,
            'chatbot.ml_remedies.enabled' => true,
            'chatbot.ml_remedies.confidence_threshold' => 0.50,
            'chatbot.ml_remedies.offline_fallback' => true,
        ]);

        ClinicSymptomRemedy::ensureDefaultsSeeded();
    }

    private function student(): User
    {
        return User::create([
            'student_id' => 'STUDENT-' . Str::random(10),
            'first_name' => 'Student',
            'last_name' => 'Tester',
            'email' => Str::uuid() . '@iskolarngbayan.pup.edu.ph',
            'password' => Hash::make('TestPassword123!'),
            'birthday' => '2003-04-12',
            'role' => 'student',
            'status' => null,
        ]);
    }

    private function fakeGeminiReply(array $symptom, string $reply = 'Based on the clinic guide, please rest and hydrate.'): void
    {
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => json_encode([
                            'reply' => $reply,
                            'symptom' => $symptom,
                            'suggestions' => [
                                'How do I book a consultation?',
                                'What are the clinic hours?',
                                'Where can I see my appointments?',
                            ],
                        ]),
                    ],
                    'finish_reason' => 'stop',
                ]],
            ]),
        ]);
    }

    public function test_php_ml_classifier_matches_top_15_bilingual_symptoms(): void
    {
        $classifier = app(SymptomClassifier::class);

        $cases = [
            'masakit po ulo ko kaka-review kagabi' => 'headache',
            'inuubo ako tapos may konting plema' => 'cough',
            'parang may sinat ako 38.0 temp ko' => 'fever',
            'humihilab tiyan ko after kumain' => 'stomach_pain',
            'nangangasim sikmura ko kasi nagkape ako' => 'hyperacidity',
            'mahirap lumunok masakit lalamunan ko' => 'sore_throat',
            'nagpapantal braso ko sobrang kati' => 'allergy',
            'natapilok ako sa court namamaga paa ko' => 'sprain',
            'nahihilo ako parang umiikot paligid' => 'dizziness',
            'nag lbm ako kanina pang umaga' => 'lbm',
            'sakit ng puson ko dysme today' => 'hypogastric_pain',
            'barado ilong ko sinisipon ako' => 'colds',
            'nagasgasan tuhod ko may konting dugo' => 'minor_wound',
            'sumasakit bagang ko pag uminom ng malamig' => 'toothache',
            'nanghihina ako sobrang init sa labas' => 'fatigue',
        ];

        foreach ($cases as $text => $expected) {
            $res = $classifier->classify($text);
            $this->assertTrue($res['available'], 'Trained ML model JSON must be loaded.');
            $this->assertSame($expected, $res['label'], "Failed for input: {$text}");
            $this->assertTrue($res['matched'], "Expected match for {$expected} (conf={$res['confidence']})");
            $this->assertNotNull($res['remedy'], "Expected remedy DB record for {$expected}");
        }
    }

    public function test_red_flag_emergency_escalates_and_never_returns_home_remedy(): void
    {
        $this->fakeGeminiReply([
            'category' => 'other',
            'severity' => 'mild',
            'red_flags' => [],
        ], 'Please go to the PUP Biñan Campus Clinic or nearest emergency room immediately.');

        $response = $this->actingAs($this->student(), 'api')
            ->postJson(self::ENDPOINT, ['message' => 'Naninikip dibdib ko at hirap akong huminga.'])
            ->assertStatus(200);

        $response->assertJsonPath('data.triage.level', 'HIGH');
        $response->assertJsonPath('data.recommendation', 'go_now');
        $response->assertJsonPath('data.remedy', null);
        $this->assertNotEmpty($response->json('data.ml_match.red_flags'));
    }

    public function test_out_of_scope_medical_query_escalates_without_invented_remedy(): void
    {
        $this->fakeGeminiReply([
            'category' => 'other',
            'severity' => 'moderate',
            'red_flags' => [],
        ], 'Please visit the PUP Biñan Campus Clinic so the nurse can check you properly.');

        $response = $this->actingAs($this->student(), 'api')
            ->postJson(self::ENDPOINT, ['message' => 'Masakit umihi at parang may UTI ako.'])
            ->assertStatus(200);

        $response->assertJsonPath('data.remedy', null);
        $response->assertJsonPath('data.ml_match.matched', false);
        $response->assertJsonPath('data.ml_match.escalate', true);
    }

    public function test_mild_top_15_match_injects_nurse_remedy_into_prompt_and_response(): void
    {
        $this->fakeGeminiReply([
            'category' => 'pain',
            'severity' => 'mild',
            'red_flags' => [],
        ], 'Maglagay po ng warm compress sa puson ng 15-20 minutes at magpahinga.');

        $response = $this->actingAs($this->student(), 'api')
            ->postJson(self::ENDPOINT, ['message' => 'Ang sakit ng puson ko, may dysmenorrhea ako today.'])
            ->assertStatus(200);

        $response->assertJsonPath('data.remedy.slug', 'hypogastric_pain');
        $response->assertJsonPath('data.ml_match.matched', true);
        $response->assertJsonPath('data.triage.level', 'LOW');

        // Confirm the grounded nurse remedy was actually injected into the Gemini system prompt.
        Http::assertSent(function ($request) {
            return str_contains($request->body(), 'BEGIN NURSE-VERIFIED CLINIC REMEDY')
                && str_contains($request->body(), 'Hypogastric Pain');
        });
    }

    public function test_offline_ml_fallback_returns_nurse_remedy_when_llm_fails(): void
    {
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response(['error' => 'down'], 500),
        ]);

        $response = $this->actingAs($this->student(), 'api')
            ->postJson(self::ENDPOINT, ['message' => 'Natapilok po ako sa hagdan, namamaga paa ko.'])
            ->assertStatus(200);

        $response->assertJsonPath('data.degraded', true);
        $response->assertJsonPath('data.triage', null);
        $response->assertJsonPath('data.remedy.slug', 'sprain');
        $this->assertStringContainsString('R.I.C.E.', (string) $response->json('data.reply'));
    }
}
