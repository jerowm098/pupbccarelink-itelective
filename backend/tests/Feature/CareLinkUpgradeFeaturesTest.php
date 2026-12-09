<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\AppointmentCheckin;
use App\Models\Medicine;
use App\Models\MedicineBatch;
use App\Models\User;
use App\Support\PhilippineHolidays;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class CareLinkUpgradeFeaturesTest extends TestCase
{
    use DatabaseTransactions;

    private function makeUser(string $role = 'nurse'): User
    {
        return User::create([
            'student_id' => strtoupper($role[0]) . '-' . Str::random(10),
            'first_name' => 'Test',
            'last_name' => ucfirst($role) . Str::random(4),
            'email' => Str::uuid() . '@example.test',
            'password' => Hash::make('TestPassword123!'),
            'birthday' => '2002-05-15',
            'role' => $role,
            'status' => null,
        ]);
    }

    public function test_slots_include_12pm_to_1pm_and_holidays_are_blocked(): void
    {
        $student = $this->makeUser('student');
        $this->actingAs($student, 'api');

        // Pick a known future Philippine regular holiday (Christmas Day next year)
        $holidayDate = (now('Asia/Manila')->year + 1) . '-12-25';
        $this->assertTrue(PhilippineHolidays::isHoliday($holidayDate));

        $holidayResp = $this->getJson("/api/student/available-slots?date={$holidayDate}")->assertOk();
        $holidayResp->assertJsonPath('data.closed', true);
        $this->assertSame([], $holidayResp->json('data.slots'));

        // Pick a non-Sunday, non-holiday weekday in the future
        $openDate = now('Asia/Manila')->addDays(14);
        while ($openDate->isSunday() || PhilippineHolidays::isHoliday($openDate->toDateString())) {
            $openDate->addDay();
        }
        $openStr = $openDate->toDateString();

        $slotsResp = $this->getJson("/api/student/available-slots?date={$openStr}")->assertOk();
        $times = collect($slotsResp->json('data.slots'))->pluck('time')->all();
        $this->assertContains('8:00 AM', $times);
        $this->assertContains('12:00 PM', $times);
        $this->assertContains('12:30 PM', $times);
        $this->assertContains('5:00 PM', $times);
    }

    public function test_nurse_can_reinstate_expired_queue_with_valid_reason(): void
    {
        $nurse = $this->makeUser('nurse');
        $student = $this->makeUser('student');
        $appointment = Appointment::create([
            'user_id' => $student->id,
            'service' => 'Consultation',
            'appointment_date' => now('Asia/Manila')->toDateString(),
            'time_slot' => '12:00 PM',
            'status' => 'approved',
            'no_show' => true,
        ]);
        $checkin = AppointmentCheckin::create([
            'appointment_id' => $appointment->id,
            'user_id' => $student->id,
            'queue_number' => 'R-901',
            'status' => 'no_show',
            'check_in_time' => now('Asia/Manila'),
            'no_show_at' => now('Asia/Manila'),
        ]);

        $this->actingAs($nurse, 'api');

        // Reject missing/too-short reason
        $this->postJson("/api/nurse/queue/{$checkin->id}/reinstate", ['reason' => 'ok'])
            ->assertStatus(422);

        // Valid reason reinstates to waiting
        $this->postJson("/api/nurse/queue/{$checkin->id}/reinstate", [
            'reason' => 'Student returned right after laboratory class dismissal.',
        ])->assertOk()->assertJsonPath('data.status', 'waiting');

        $fresh = $checkin->fresh();
        $this->assertSame('waiting', $fresh->status);
        $this->assertSame($nurse->id, $fresh->reinstated_by);
        $this->assertNotNull($fresh->reinstated_at);
        $this->assertSame('Student returned right after laboratory class dismissal.', $fresh->reinstatement_reason);
        $this->assertFalse((bool) $appointment->fresh()->no_show);
    }

    public function test_overdue_call_skips_within_window_returns_behind_waiting_and_no_shows_after_deadline(): void
    {
        $nurse = $this->makeUser('nurse');
        $studentA = $this->makeUser('student');
        $studentB = $this->makeUser('student');
        $studentC = $this->makeUser('student');

        $base = \Carbon\Carbon::today('Asia/Manila')->setTime(8, 0, 0);
        \Carbon\Carbon::setTestNow($base);

        try {
            $today = $base->toDateString();
            $apptA = Appointment::create(['user_id' => $studentA->id, 'service' => 'Consultation', 'appointment_date' => $today, 'time_slot' => '8:00 AM', 'status' => 'approved']);
            $apptB = Appointment::create(['user_id' => $studentB->id, 'service' => 'Consultation', 'appointment_date' => $today, 'time_slot' => '8:00 AM', 'status' => 'approved']);
            $apptC = Appointment::create(['user_id' => $studentC->id, 'service' => 'Consultation', 'appointment_date' => $today, 'time_slot' => '8:00 AM', 'status' => 'approved']);

            $checkinA = AppointmentCheckin::create(['appointment_id' => $apptA->id, 'user_id' => $studentA->id, 'queue_number' => 'R-911', 'status' => 'called', 'check_in_time' => $base->copy()->subMinutes(10), 'called_at' => $base->copy()]);
            $checkinB = AppointmentCheckin::create(['appointment_id' => $apptB->id, 'user_id' => $studentB->id, 'queue_number' => 'R-912', 'status' => 'waiting', 'check_in_time' => $base->copy()->subMinutes(8)]);
            $checkinC = AppointmentCheckin::create(['appointment_id' => $apptC->id, 'user_id' => $studentC->id, 'queue_number' => 'R-913', 'status' => 'waiting', 'check_in_time' => $base->copy()->subMinutes(5)]);

            // 8:02 AM (past 1-min call timeout, but still well before 8:30 AM deadline)
            \Carbon\Carbon::setTestNow($base->copy()->addMinutes(2));
            app(\App\Services\SkippedQueueExpiry::class)->run();

            $this->assertSame('skipped', $checkinA->fresh()->status);
            $this->assertFalse((bool) $apptA->fresh()->no_show);

            // Nurse calls next -> Student B goes first, and Student A returns while B is called -> placed behind C!
            $this->actingAs($nurse, 'api');
            $this->postJson('/api/nurse/queue/call-next')->assertOk()->assertJsonPath('data.id', $checkinB->id);
            $this->postJson("/api/nurse/queue/{$checkinA->id}/return")->assertOk()->assertJsonPath('data.status', 'waiting');

            $waitingOrder = \App\Services\ClinicQueue::ordered()->where('status', 'waiting')->pluck('id')->all();
            $this->assertLessThan(array_search($checkinA->id, $waitingOrder, true), array_search($checkinC->id, $waitingOrder, true));

            // If a skipped visit passes the 8:30 AM deadline (8:31 AM), it becomes no_show automatically
            $checkinA->update(['status' => 'skipped', 'skipped_at' => now()]);
            \Carbon\Carbon::setTestNow($base->copy()->addMinutes(31));
            app(\App\Services\SkippedQueueExpiry::class)->run();

            $this->assertSame('no_show', $checkinA->fresh()->status);
            $this->assertTrue((bool) $apptA->fresh()->no_show);
        } finally {
            \Carbon\Carbon::setTestNow();
        }
    }

    public function test_expired_medicine_cannot_be_updated_and_batch_preserves_expiry(): void
    {
        $nurse = $this->makeUser('nurse');
        $this->actingAs($nurse, 'api');

        $expired = Medicine::create([
            'name' => 'Expired Med ' . Str::random(6),
            'generic_name' => 'Test',
            'category' => 'Analgesics',
            'unit' => 'tablet',
            'quantity' => 5,
            'minimum_stock' => 2,
            'expiry_date' => now()->subDays(10)->toDateString(),
        ]);

        $this->putJson("/api/nurse/medicines/{$expired->id}", [
            'name' => 'Should Fail',
        ], ['If-Match' => $expired->fresh()->sync_version])->assertStatus(422);

        $active = Medicine::create([
            'name' => 'Active Med ' . Str::random(6),
            'generic_name' => 'Paracetamol',
            'category' => 'Analgesics',
            'unit' => 'tablet',
            'quantity' => 10,
            'minimum_stock' => 5,
            'expiry_date' => now()->addMonths(6)->toDateString(),
        ]);

        $originalExpiry = now()->addMonths(8)->toDateString();
        $this->postJson("/api/nurse/medicines/{$active->id}/batches", [
            'lot_number' => 'LOT-A1',
            'batch_date' => now()->toDateString(),
            'expiry_date' => $originalExpiry,
            'reference' => 'DR-2026-001',
            'quantity' => 15,
        ])->assertCreated();

        // Adding more stock to the same lot with a different expiry must NOT overwrite the existing expiry_date
        $this->postJson("/api/nurse/medicines/{$active->id}/batches", [
            'lot_number' => 'LOT-A1',
            'batch_date' => now()->toDateString(),
            'expiry_date' => now()->addYear()->toDateString(),
            'reference' => 'DR-2026-002',
            'quantity' => 5,
        ])->assertCreated();

        $batch = MedicineBatch::where('medicine_id', $active->id)->where('lot_number', 'LOT-A1')->firstOrFail();
        $this->assertSame($originalExpiry, $batch->expiry_date->toDateString());
        $this->assertSame(20, $batch->quantity);
        $this->assertSame('DR-2026-002', $batch->reference);
    }

    public function test_nurse_esignature_and_analytics_endpoints(): void
    {
        $nurse = $this->makeUser('nurse');
        $this->actingAs($nurse, 'api');

        // Reject unsafe SVG data URL
        $this->putJson('/api/nurse/esignature', [
            'type' => 'draw',
            'data' => 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
        ])->assertStatus(422);

        // Save valid typed e-signature
        $this->putJson('/api/nurse/esignature', [
            'type' => 'text',
            'data' => 'Maria Clara, RN',
        ])->assertOk()->assertJsonPath('data.type', 'text')->assertJsonPath('data.data', 'Maria Clara, RN');

        $this->getJson('/api/nurse/esignature')->assertOk()->assertJsonPath('data.data', 'Maria Clara, RN');

        // Analytics endpoint
        $this->getJson('/api/nurse/analytics')
            ->assertOk()
            ->assertJsonStructure([
                'success',
                'data' => [
                    'summary',
                    'daily_trend',
                    'appointment_status',
                    'queue_metrics',
                    'top_complaints',
                    'top_allergies',
                    'medicine_inventory',
                ],
            ]);
    }
}
