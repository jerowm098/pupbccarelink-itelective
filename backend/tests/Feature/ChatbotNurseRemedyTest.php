<?php

namespace Tests\Feature;

use App\Models\ClinicStaffProfile;
use App\Models\ClinicSymptomRemedy;
use App\Models\Consultation;
use App\Models\HealthProfile;
use App\Models\StudentProfile;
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

    public function test_full_student_system_data_and_on_duty_nurse_are_injected_without_leaking_other_students(): void
    {
        $student = $this->user('student');
        $otherStudent = $this->user('student');
        $nurse = $this->user('nurse');

        StudentProfile::create([
            'user_id' => $student->id,
            'course' => 'BSIT',
            'year' => '3',
            'section' => '1',
            'gender' => 'Female',
            'mobile_number' => '+639171234567',
        ]);

        HealthProfile::create([
            'user_id' => $student->id,
            'emergency_name' => 'Maria Tester',
            'emergency_relationship' => 'Mother',
            'emergency_phone' => '+639179876543',
            'medical_history' => ['Asthma'],
            'allergy_details' => 'Peanuts and shrimp',
            'medications' => 'Salbutamol inhaler',
            'consent_signature' => 'Student Tester',
            'consent_date' => now()->toDateString(),
            'agree_privacy' => true,
            'agree_terms' => true,
        ]);

        HealthProfile::create([
            'user_id' => $otherStudent->id,
            'emergency_name' => 'Secret Contact',
            'emergency_relationship' => 'Father',
            'emergency_phone' => '+639181112222',
            'allergy_details' => 'Secret Other Allergy',
            'consent_signature' => 'Other Tester',
            'consent_date' => now()->toDateString(),
            'agree_privacy' => true,
            'agree_terms' => true,
        ]);

        Consultation::create([
            'user_id' => $student->id,
            'nurse_id' => $nurse->id,
            'attending_nurse_name' => 'Nurse Romina Alcantara',
            'chief_complaint' => 'Mild tension headache',
            'nursing_assessment' => 'Stable vital signs, advised rest',
            'medical_certificate' => true,
            'medical_certificate_ref' => 'MC-2026-0099',
            'follow_up_required' => true,
            'follow_up_date' => now()->addDays(3)->toDateString(),
            'status' => 'completed',
        ]);

        ClinicStaffProfile::query()->update(['is_on_duty' => false]);
        ClinicStaffProfile::create([
            'full_name' => 'Nurse Romina Alcantara',
            'role_title' => 'Campus Nurse',
            'clinic_name' => 'Main Campus Clinic',
            'room' => 'Room 101',
            'is_on_duty' => true,
        ]);

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => json_encode([
                            'reply' => 'Hi po! Base sa record mo, BSIT 3-1 ka at may allergy sa peanuts and shrimp.',
                            'symptom' => ['category' => 'none', 'severity' => null, 'red_flags' => []],
                            'suggestions' => [
                                'May upcoming appointment ba ako?',
                                'Ready na ba ang QR code ko today?',
                                'Sino ang nurse on duty ngayon?',
                            ],
                        ]),
                    ],
                    'finish_reason' => 'stop',
                ]],
            ]),
        ]);

        $this->actingAs($student, 'api')
            ->postJson('/api/student/chatbot/message', ['message' => 'Ano pong laman ng health profile at last visit ko?'])
            ->assertStatus(200);

        Http::assertSent(function ($request) {
            $body = $request->body();

            return str_contains($body, 'BSIT 3-1')
                && str_contains($body, 'Asthma')
                && str_contains($body, 'Peanuts and shrimp')
                && str_contains($body, 'Salbutamol inhaler')
                && str_contains($body, 'Mild tension headache')
                && str_contains($body, 'MC-2026-0099')
                && str_contains($body, 'QR code status today:')
                && str_contains($body, 'On-duty nurse: Nurse Romina Alcantara (Campus Nurse)')
                && !str_contains($body, 'Secret Other Allergy')
                && !str_contains($body, 'Secret Contact');
        });
    }
}
