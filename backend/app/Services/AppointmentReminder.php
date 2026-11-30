<?php

namespace App\Services;

use App\Models\Appointment;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AppointmentReminder
{
    /**
     * Send one email + in-app reminder for each approved upcoming appointment
     * scheduled for today or tomorrow (Asia/Manila) that has not yet been reminded.
     */
    public function run(): int
    {
        if (!Schema::hasColumn('appointments', 'reminder_sent_at')) {
            return 0;
        }

        $now = now('Asia/Manila');
        $today = $now->toDateString();
        $tomorrow = $now->copy()->addDay()->toDateString();
        $count = 0;

        Appointment::where('status', 'approved')
            ->whereNull('reminder_sent_at')
            ->where(fn ($q) => $q->where('no_show', false)->orWhereNull('no_show'))
            ->whereDate('appointment_date', '>=', $today)
            ->whereDate('appointment_date', '<=', $tomorrow)
            ->whereDoesntHave('checkins', fn ($q) => $q->where('is_walk_in', false))
            ->orderBy('id')
            ->chunkById(100, function ($appointments) use ($now, &$count) {
                foreach ($appointments as $appointment) {
                    $slotTime = $this->slotTime($appointment);
                    if ($slotTime && $slotTime->lte($now)) {
                        continue;
                    }

                    DB::transaction(function () use ($appointment, &$count) {
                        $locked = Appointment::whereKey($appointment->id)->lockForUpdate()->first();
                        if (!$locked || $locked->status !== 'approved' || $locked->reminder_sent_at !== null) {
                            return;
                        }

                        $locked->forceFill(['reminder_sent_at' => now()])->save();
                        app(AppointmentEventNotification::class)->send($locked, 'reminder');
                        $count++;
                    });
                }
            });

        return $count;
    }

    private function slotTime(Appointment $appointment): ?Carbon
    {
        try {
            return Carbon::createFromFormat(
                '!Y-m-d g:i A',
                $appointment->appointment_date->format('Y-m-d') . ' ' . $appointment->time_slot,
                'Asia/Manila'
            );
        } catch (\Throwable $e) {
            return null;
        }
    }
}
