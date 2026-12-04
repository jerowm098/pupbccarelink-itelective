<?php

namespace Tests\Feature;

use App\Models\{Appointment, User};
use App\Services\{AppointmentExpiry, NurseSync};
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class NurseDashboardLiveCountsTest extends TestCase
{
    use DatabaseTransactions;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function person(string $role = 'student'): User
    {
        return User::create([
            'student_id' => $role === 'student' ? 'LIVE-' . Str::random(10) : null,
            'first_name' => 'Live', 'last_name' => 'Count',
            'email' => Str::uuid() . '@example.test',
            'password' => Hash::make('TestPassword123!'),
            'role' => $role, 'status' => null,
        ]);
    }

    private function appointment(User $student, string $date, string $status): Appointment
    {
        return Appointment::create(['user_id' => $student->id, 'service' => 'General Checkup',
            'appointment_date' => $date, 'time_slot' => '4:30 PM', 'status' => $status]);
    }

    public function test_todays_appointments_counts_only_pending_approved_and_completed_today()
    {
        config(['dev_tools.enabled' => false]);
        Carbon::setTestNow(Carbon::parse('2026-10-12 07:00:00', 'Asia/Manila'));
        $student = $this->person();
        $baseline = $this->actingAs($this->person('nurse'), 'api')->getJson('/api/nurse/dashboard-stats')
            ->assertOk()->json('data.today_appointments');

        foreach (['pending', 'approved', 'completed', 'rejected', 'cancelled', 'expired'] as $status) {
            $this->appointment($student, '2026-10-12', $status);
        }
        $this->appointment($student, '2026-10-13', 'approved');
        $this->appointment($student, '2026-10-11', 'completed');

        $this->getJson('/api/nurse/dashboard-stats')->assertOk()
            ->assertJsonPath('data.today_appointments', $baseline + 3);
    }

    public function test_after_hours_bulk_archive_marks_appointments_changed()
    {
        config(['dev_tools.enabled' => false]);
        Carbon::setTestNow(Carbon::parse('2026-10-12 18:00:00', 'Asia/Manila'));
        $appointment = $this->appointment($this->person(), '2026-10-12', 'expired');
        $before = NurseSync::revisions()['appointments'];

        app(AppointmentExpiry::class)->run();

        $this->assertSoftDeleted($appointment);
        $this->assertGreaterThan($before, NurseSync::revisions()['appointments']);
    }

    public function test_deleting_a_student_marks_dashboard_topics_changed()
    {
        config(['dev_tools.password' => 'admin']);
        $student = $this->person();
        $this->appointment($student, today('Asia/Manila')->subDays(3)->toDateString(), 'completed');
        $before = NurseSync::revisions();

        $this->actingAs($this->person('nurse'), 'api')
            ->deleteJson('/api/nurse/students/' . $student->id, ['password' => 'admin'])->assertOk();

        $after = NurseSync::revisions();
        foreach (['appointments', 'consultations', 'queue', 'students'] as $topic) {
            $this->assertGreaterThan($before[$topic], $after[$topic], $topic);
        }
    }

    public function test_bulk_deleting_students_marks_dashboard_topics_changed()
    {
        config(['dev_tools.password' => 'admin']);
        $student = $this->person();
        $this->appointment($student, today('Asia/Manila')->subDays(3)->toDateString(), 'completed');
        $before = NurseSync::revisions();

        $this->actingAs($this->person('nurse'), 'api')
            ->postJson('/api/nurse/students/bulk-delete', ['password' => 'admin', 'student_ids' => [$student->id]])->assertOk();

        $this->assertNull(User::withTrashed()->find($student->id));
        $after = NurseSync::revisions();
        foreach (['appointments', 'consultations', 'queue', 'students'] as $topic) {
            $this->assertGreaterThan($before[$topic], $after[$topic], $topic);
        }
    }
}
