<?php

namespace Tests\Feature;

use App\Mail\StudentAppointmentStatusMail;
use App\Models\Appointment;
use App\Models\ClinicStaffProfile;
use App\Models\Consultation;
use App\Models\HealthProfile;
use App\Models\User;
use App\Services\AppointmentEventNotification;
use App\Support\ClinicSettings;
use App\Support\TimeGuard;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\TestCase;

class QaBugFixesTest extends TestCase
{
    use DatabaseTransactions;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        TimeGuard::setKiosk(false);
        TimeGuard::setNursePortal(false);
        parent::tearDown();
    }

    private function createUser(string $role = 'student', array $attrs = []): User
    {
        return User::create(array_merge([
            'student_id' => $role === 'student' ? '2026-' . Str::upper(Str::random(6)) : null,
            'first_name' => $role === 'nurse' ? 'Anne' : 'Juan',
            'middle_name' => $role === 'nurse' ? null : 'Santos',
            'last_name' => $role === 'nurse' ? 'Masangkay' : 'Dela Cruz',
            'email' => Str::uuid() . '@pupbc.edu.ph',
            'password' => Hash::make('Password123!'),
            'birthday' => '2003-06-15',
            'role' => $role,
            'status' => null,
        ], $attrs));
    }

    private function createHealthProfile(User $student, array $attrs = []): HealthProfile
    {
        return HealthProfile::create(array_merge([
            'user_id' => $student->id,
            'medical_history' => [],
            'family_history' => [],
            'has_disability' => false,
            'emergency_name' => 'Maria Dela Cruz',
            'emergency_relationship' => 'Mother',
            'emergency_phone' => '+639171234567',
            'agree_privacy' => true,
            'agree_terms' => true,
            'consent_signature' => 'Juan Dela Cruz',
            'consent_date' => now()->toDateString(),
            'completed_at' => now(),
        ], $attrs));
    }

    public function test_kiosk_pwd_and_pregnant_students_receive_priority_queue(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-02 10:00:00', 'Asia/Manila'));
        TimeGuard::setKiosk(true);
        Mail::fake();

        $pwdStudent = $this->createUser('student');
        $this->createHealthProfile($pwdStudent, [
            'has_disability' => true,
            'disability_details' => 'Mobility impairment',
        ]);
        Appointment::create([
            'user_id' => $pwdStudent->id,
            'service' => 'Consultation',
            'appointment_date' => '2026-12-02',
            'time_slot' => '10:00 AM',
            'concern' => 'Mild dizziness',
            'status' => 'approved',
            'reference_number' => 'APT-' . Str::upper(Str::random(8)),
        ]);

        // Moderate pain (5/10) + PWD health profile must get HIGH priority (not MEDIUM).
        $this->withHeader('X-Kiosk-Token', config('kiosk.device_token'))
            ->postJson('/api/kiosk/checkin', [
                'method' => 'manual',
                'student_id' => $pwdStudent->student_id,
                'birthday' => '2003-06-15',
                'chief_complaint' => 'Mild dizziness',
                'symptom_duration' => 'Today',
                'pain_level' => 5,
                'red_flags' => ['none'],
            ])
            ->assertCreated()
            ->assertJsonPath('data.priority', 'HIGH')
            ->assertJsonPath('data.queue_type', 'priority');

        // Pregnant student booking a non-Consultation service still gets HIGH priority.
        $pregnantStudent = $this->createUser('student', ['first_name' => 'Maria']);
        $this->createHealthProfile($pregnantStudent);
        Appointment::create([
            'user_id' => $pregnantStudent->id,
            'service' => 'Medical Certificate',
            'appointment_date' => '2026-12-02',
            'time_slot' => '10:30 AM',
            'concern' => 'PE excuse certificate',
            'status' => 'approved',
            'reference_number' => 'APT-' . Str::upper(Str::random(8)),
        ]);

        $this->withHeader('X-Kiosk-Token', config('kiosk.device_token'))
            ->postJson('/api/kiosk/checkin', [
                'method' => 'manual',
                'student_id' => $pregnantStudent->student_id,
                'birthday' => '2003-06-15',
                'red_flags' => ['pregnant'],
            ])
            ->assertCreated()
            ->assertJsonPath('data.priority', 'HIGH')
            ->assertJsonPath('data.queue_type', 'priority');
    }

    public function test_kiosk_blocks_checkin_and_lookup_outside_clinic_hours(): void
    {
        // Wednesday 8:00 PM Asia/Manila (after 5:00 PM close)
        Carbon::setTestNow(Carbon::parse('2026-12-02 20:00:00', 'Asia/Manila'));
        TimeGuard::setKiosk(false);

        $student = $this->createUser('student');

        $this->withHeader('X-Kiosk-Token', config('kiosk.device_token'))
            ->postJson('/api/kiosk/lookup', [
                'method' => 'manual',
                'student_id' => $student->student_id,
                'birthday' => '2003-06-15',
            ])
            ->assertStatus(422)
            ->assertJsonPath('clinic_closed', true);

        $this->withHeader('X-Kiosk-Token', config('kiosk.device_token'))
            ->postJson('/api/kiosk/checkin', [
                'method' => 'manual',
                'student_id' => $student->student_id,
                'birthday' => '2003-06-15',
            ])
            ->assertStatus(422)
            ->assertJsonPath('clinic_closed', true);
    }

    public function test_queue_called_notification_includes_arrival_time_limit(): void
    {
        Mail::fake();
        $student = $this->createUser('student');
        $appointment = Appointment::create([
            'user_id' => $student->id,
            'service' => 'Consultation',
            'appointment_date' => '2026-12-03',
            'time_slot' => '9:00 AM',
            'concern' => 'Fever',
            'status' => 'approved',
            'reference_number' => 'APT-' . Str::upper(Str::random(8)),
        ]);
        $appointment->forceFill(['queue_number' => 'P-001'])->save();

        $mail = new StudentAppointmentStatusMail($appointment, 'called');
        $expectedLimit = StudentAppointmentStatusMail::formatCallTimeout(ClinicSettings::callTimeoutSeconds());

        $this->assertStringContainsString('P-001', $mail->eventMessage);
        $this->assertStringContainsString($expectedLimit, $mail->eventMessage);

        app(AppointmentEventNotification::class)->send($appointment, 'called');
        $this->assertDatabaseHas('notifications', [
            'user_id' => $student->id,
            'type' => 'appointment_called',
        ]);
    }

    public function test_nurse_can_search_appointments_by_full_name_check_slots_and_reschedule(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-02 09:00:00', 'Asia/Manila'));
        Mail::fake();

        $nurse = $this->createUser('nurse');
        $student = $this->createUser('student', [
            'first_name' => 'Gabriel',
            'middle_name' => 'Reyes',
            'last_name' => 'Villanueva',
        ]);
        $appointment = Appointment::create([
            'user_id' => $student->id,
            'service' => 'Consultation',
            'appointment_date' => '2026-12-03',
            'time_slot' => '9:00 AM',
            'concern' => 'Headache',
            'status' => 'approved',
            'reference_number' => 'APT-' . Str::upper(Str::random(8)),
        ])->refresh();

        // Full-name search ("Gabriel Villanueva") matches!
        $listRes = $this->actingAs($nurse, 'api')
            ->getJson('/api/nurse/appointments?search=' . urlencode('Gabriel Villanueva'))
            ->assertOk()
            ->assertJsonPath('data.data.0.id', $appointment->id);
        $syncVersion = $listRes->json('data.data.0.sync_version');
        $this->assertNotEmpty($syncVersion);

        // Nurse available-slots endpoint returns slots on Thursday and closed on Sunday.
        $this->actingAs($nurse, 'api')
            ->getJson('/api/nurse/appointments/available-slots?date=2026-12-03&exclude_appointment_id=' . $appointment->id)
            ->assertOk()
            ->assertJsonPath('data.closed', false)
            ->assertJsonCount(16, 'data.slots');

        $this->actingAs($nurse, 'api')
            ->getJson('/api/nurse/appointments/available-slots?date=2026-12-06')
            ->assertOk()
            ->assertJsonPath('data.closed', true)
            ->assertJsonCount(0, 'data.slots');

        // Reschedule succeeds with If-Match header and rejects Sunday.
        $this->actingAs($nurse, 'api')
            ->withHeader('If-Match', $syncVersion)
            ->patchJson('/api/nurse/appointments/' . $appointment->id . '/reschedule', [
                'appointment_date' => '2026-12-06', // Sunday
                'time_slot' => '10:00 AM',
            ])
            ->assertStatus(422);

        $this->actingAs($nurse, 'api')
            ->withHeader('If-Match', $syncVersion)
            ->patchJson('/api/nurse/appointments/' . $appointment->id . '/reschedule', [
                'appointment_date' => '2026-12-04', // Friday
                'time_slot' => '10:00 AM',
            ])
            ->assertOk()
            ->assertJsonPath('data.time_slot', '10:00 AM');
    }

    public function test_records_diagnosis_archive_restore_and_nurse_license_sync(): void
    {
        $nurse = $this->createUser('nurse');
        $student = $this->createUser('student');

        // Ensure on-duty profile license syncs onto /api/auth/me
        ClinicStaffProfile::query()->update(['is_on_duty' => false]);
        ClinicStaffProfile::create([
            'full_name' => 'Anne Masangkay',
            'role_title' => 'Campus Nurse',
            'clinic_name' => 'Campus Clinic · Medical Clinic',
            'room' => 'Room 101',
            'license_number' => '0998877',
            'is_on_duty' => true,
        ]);

        $this->actingAs($nurse, 'api')
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.license_number', '0998877');

        // Consultation diagnosis/assessment visible to student while raw fields stay hidden
        $consultation = Consultation::create([
            'user_id' => $student->id,
            'nurse_id' => $nurse->id,
            'chief_complaint' => 'Cough and mild fever',
            'nursing_assessment' => 'Upper respiratory tract symptoms, stable vitals',
            'general_remarks' => 'Viral URI',
            'nursing_interventions' => 'Advised hydration and rest',
            'status' => 'completed',
        ])->refresh();

        $historyRes = $this->actingAs($student, 'api')
            ->getJson('/api/student/clinic-history')
            ->assertOk();

        $row = collect($historyRes->json('data'))->firstWhere('id', $consultation->id);
        $this->assertNotNull($row);
        $this->assertSame('Viral URI', $row['diagnosis']);
        $this->assertSame('Upper respiratory tract symptoms, stable vitals', $row['assessment']);
        $this->assertArrayNotHasKey('nursing_assessment', $row);

        // Archive & restore with If-Match header
        $this->actingAs($nurse, 'api')
            ->withHeader('If-Match', $consultation->sync_version)
            ->patchJson('/api/nurse/consultations/' . $consultation->id . '/archive')
            ->assertOk();

        $consultation->refresh();
        $this->assertNotNull($consultation->deleted_at);

        $this->actingAs($nurse, 'api')
            ->withHeader('If-Match', $consultation->sync_version)
            ->patchJson('/api/nurse/consultations/' . $consultation->id . '/restore')
            ->assertOk();

        $consultation->refresh();
        $this->assertNull($consultation->deleted_at);
    }
}
