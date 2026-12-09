<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\AppointmentCheckin;
use App\Support\ClinicSettings;
use App\Support\TimeGuard;
use Illuminate\Support\Facades\DB;

class SkippedQueueExpiry
{
    /** The default arrival time only; the clinic's own is ClinicSettings::callTimeoutSeconds(). */
    public const CALL_TIMEOUT_SECONDS = ClinicSettings::DEFAULT_CALL_TIMEOUT_SECONDS;

    /**
     * Server-side housekeeping that runs before every nurse queue/sync request and
     * on kiosk queue reads: 1) skip called students who did not arrive in time,
     * 2) turn students who are still skipped at their appointment deadline into no-shows.
     * Returns the number of no-shows (the second step).
     */
    public function run(): int
    {
        // Nurse → Developer Tools → Remove time Guard: keep called and skipped patients as they are.
        if (TimeGuard::nursePortalBypassed()) {
            return 0;
        }

        $this->skipOverdueCalls();

        return $this->markNoShows();
    }

    /*
     * A called student who has not been confirmed as arrived within the clinic's arrival time
     * is moved to `skipped` (not `no_show`) as long as their appointment check-in deadline
     * (e.g. 8:30 AM for an 8:00 AM slot) has NOT passed yet. That frees the desk so the next
     * waiting student is called first. Once the deadline passes, markNoShows() closes any
     * remaining `skipped` visit as `no_show` so the student must book a new appointment.
     */
    public function skipOverdueCalls(): int
    {
        $cutoff = now()->subSeconds(ClinicSettings::callTimeoutSeconds());
        $count = 0;

        AppointmentCheckin::where('status', 'called')->where('is_walk_in', false)
            ->where('called_at', '<=', $cutoff)->orderBy('id')->chunkById(100, function ($checkins) use ($cutoff, &$count) {
                foreach ($checkins as $candidate) {
                    DB::transaction(function () use ($candidate, $cutoff, &$count) {
                        ClinicQueue::lock();
                        $checkin = AppointmentCheckin::whereKey($candidate->id)->lockForUpdate()->first();
                        // Re-check under the lock: the nurse may just have confirmed arrival or recalled.
                        if (!$checkin || $checkin->status !== 'called' || !$checkin->called_at
                            || $checkin->called_at->gt($cutoff) || $checkin->consultation()->exists()) {
                            return;
                        }
                        $appointment = $checkin->appointment_id
                            ? Appointment::whereKey($checkin->appointment_id)->lockForUpdate()->first()
                            : null;
                        $deadline = $appointment ? app(AppointmentExpiry::class)->getCheckinDeadline($appointment) : null;
                        $pastDeadline = $deadline !== null && now('Asia/Manila')->gte($deadline);

                        DB::table('nurse_visit_claims')->where('checkin_id', $checkin->id)->delete();

                        if ($pastDeadline) {
                            $checkin->update(['status' => 'no_show', 'no_show_at' => now(), 'no_show_by' => null]);
                            $appointment?->forceFill(['no_show' => true])->save();
                            \App\Models\Notification::create([
                                'user_id' => $checkin->user_id,
                                'type' => 'appointment_no_show',
                                'title' => 'Missed Clinic Appointment',
                                'message' => 'Your appointment window has ended and you did not arrive in time. Please book a new appointment.',
                            ]);
                        } else {
                            $checkin->update([
                                'status' => 'skipped',
                                'skipped_at' => now(),
                                'skipped_by' => null,
                                'called_at' => null,
                            ]);
                            $until = $deadline ? $deadline->format('g:i A') : 'your appointment deadline';
                            \App\Models\Notification::create([
                                'user_id' => $checkin->user_id,
                                'type' => 'appointment_skipped',
                                'title' => 'Missed Call — Still in Queue',
                                'message' => "You missed your call, so the next student in line will be called first. Your queue number stays active until {$until} — please return to the clinic desk before then.",
                            ]);
                        }
                        $count++;
                    }, 3);
                }
            });

        return $count;
    }

    /** Reconcile only students still skipped, using their original slot deadline. */
    private function markNoShows(): int
    {
        $count = 0;
        AppointmentCheckin::where('status', 'skipped')->where('is_walk_in', false)
            ->with('appointment')->orderBy('id')->chunkById(100, function ($checkins) use (&$count) {
                foreach ($checkins as $candidate) {
                    $appointment = $candidate->appointment;
                    if (!$appointment || $appointment->status === 'completed' ||
                        now('Asia/Manila')->lt(app(AppointmentExpiry::class)->getCheckinDeadline($appointment))) {
                        continue;
                    }
                    DB::transaction(function () use ($candidate, &$count) {
                        ClinicQueue::lock();
                        $appointment = Appointment::whereKey($candidate->appointment_id)->lockForUpdate()->first();
                        $checkin = AppointmentCheckin::whereKey($candidate->id)->lockForUpdate()->first();
                        if (!$appointment || !$checkin || $checkin->status !== 'skipped' ||
                            $appointment->status === 'completed' ||
                            $checkin->consultation()->exists() ||
                            now('Asia/Manila')->lt(app(AppointmentExpiry::class)->getCheckinDeadline($appointment))) {
                            return;
                        }
                        $checkin->update(['status' => 'no_show', 'no_show_at' => now(), 'no_show_by' => null]);
                        $appointment->forceFill(['no_show' => true])->save();
                        DB::table('nurse_visit_claims')->where('checkin_id', $checkin->id)->delete();
                        if ($checkin->user_id) {
                            \App\Models\Notification::create([
                                'user_id' => $checkin->user_id,
                                'type' => 'appointment_no_show',
                                'title' => 'Missed Clinic Appointment',
                                'message' => 'Your appointment time frame has ended and you did not return to the clinic in time. Please book a new appointment.',
                            ]);
                        }
                        $count++;
                    }, 3);
                }
            });
        return $count;
    }
}
