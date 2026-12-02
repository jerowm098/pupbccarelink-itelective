<?php

namespace Tests\Feature;

use App\Models\ClinicSymptomRemedy;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class ChatbotNurseRemedyTest extends TestCase
{
    use DatabaseTransactions;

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
            'chatbot.nurse_remedies.enabled' => true,
        ]);

        ClinicSymptomRemedy::ensureDefaultsSeeded();
    }

    private function user(string $role): User
    {
        return User::create([
            'student_id' => $role === 'student' ? 'STUDENT-' . Str::random(8) : null,
            'first_name' => ucfirst($role),
            'last_name' => 'Tester',
            'email' => Str::uuid() . ($role === 'student' ? '@iskolarngbayan.pup.edu.ph' : '@pupbc.edu.ph'),
            'password' => Hash::make('TestPassword123!'),
            'birthday' => '2003-04-12',
            'role' => $role,
            'status' => null,
        ]);
    }

    public function test_active_nurse_remedies_are_injected_into_chatbot_prompt(): void
    {
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => json_encode([
                            'reply' => 'Maglagay po ng warm compress sa puson ng 15-20 minutes at magpahinga.',
                            'symptom' => ['category' => 'pain', 'severity' => 'mild', 'red_flags' => []],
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

        $this->actingAs($this->user('student'), 'api')
            ->postJson('/api/student/chatbot/message', ['message' => 'Masakit ang puson ko today.'])
            ->assertStatus(200)
            ->assertJsonPath('data.triage.level', 'LOW');

        Http::assertSent(function ($request) {
            return str_contains($request->body(), 'BEGIN NURSE-APPROVED CLINIC REMEDIES')
                && str_contains($request->body(), 'Hypogastric Pain (Menstrual Cramps)')
                && str_contains($request->body(), 'R.I.C.E.');
        });
    }

    public function test_nurse_can_list_add_update_and_delete_chatbot_remedies(): void
    {
        $nurse = $this->user('nurse');

        // List defaults (15)
        $this->actingAs($nurse, 'api')
            ->getJson('/api/nurse/chatbot-remedies')
            ->assertStatus(200)
            ->assertJsonCount(15, 'data');

        // Add new remedy
        $created = $this->actingAs($nurse, 'api')
            ->postJson('/api/nurse/chatbot-remedies', [
                'name' => 'Nosebleed',
                'tagalog_name' => 'Balinguyngoy',
                'keywords' => 'nosebleed, balinguyngoy, dumudugo ilong',
                'remedy' => 'Sit upright and lean slightly forward. Pinch the soft part of the nose for 10 minutes.',
                'escalation_signs' => 'Visit the clinic or ER if bleeding lasts longer than 20 minutes or follows a head injury.',
                'is_active' => true,
                'is_nurse_verified' => true,
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'Nosebleed')
            ->json('data');

        // Update remedy
        $this->actingAs($nurse, 'api')
            ->putJson('/api/nurse/chatbot-remedies/' . $created['id'], [
                'remedy' => 'Sit upright, lean slightly forward, pinch soft nose for 10-15 minutes, apply cool compress.',
                'is_nurse_verified' => true,
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.is_nurse_verified', true);

        // Delete remedy
        $this->actingAs($nurse, 'api')
            ->deleteJson('/api/nurse/chatbot-remedies/' . $created['id'])
            ->assertStatus(200)
            ->assertJsonPath('success', true);
    }
}
