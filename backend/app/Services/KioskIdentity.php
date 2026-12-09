<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\User;
use App\Services\AppointmentExpiry;
use Carbon\Carbon;
use Illuminate\Http\Request;

class KioskIdentity
{
    public static function student(Request $request): User
    {
        $request->validate([
            'student_id' => 'required|string|max:191',
            'method' => 'sometimes|in:qr,manual',
            'qr_hash' => 'required_if:method,qr|nullable|string|max:191',
        ]);

        /*
         * Student identification is based on the student role,
         * Student ID, and QR validity.
         *
         * Student access no longer depends on users.status.
         */
        $query = User::where('role', 'student');

        $id = trim(
            (string) $request->student_id
        );

        if ($request->filled('qr_hash')) {
            $hash = trim(
                (string) $request->qr_hash
            );

            $query->whereHas(
                'qrCode',
                function ($q) use ($hash) {
                    $q->where(
                        'qr_code_hash',
                        $hash
                    )
                        ->where(
                            'is_active',
                            true
                        )
                        ->where(
                            function ($q) {
                                $q->whereNull(
                                    'expires_at'
                                )
                                    ->orWhere(
                                        'expires_at',
                                        '>',
                                        now()
                                    );
                            }
                        );
                }
            );

            /*
             * For JSON QR scans, both the Student ID
             * and QR hash must identify the same student.
             *
             * A raw QR hash may be supplied without a
             * separate Student ID value.
             */
            if ($id !== $hash) {
                $query->where(
                    'student_id',
                    $id
                );
            }
        } else {
            $query->where(
                'student_id',
                $id
            );
        }

        $student = $query->first();

        abort_unless(
            $student !== null,
            422,
            'Student ID or QR code could not be verified.'
        );

        return $student;
    }

    public static function appointment(User $student, bool $lock = false)
    {
        $appointment = Appointment::where(
            'user_id',
            $student->id
        )
            ->whereDate(
                'appointment_date',
                Carbon::now('Asia/Manila')->toDateString()
            )
            ->where(
                'status',
                'approved'
            )
            // A visit already closed as No Show is over; a new booking for today is the one to check in.
            ->where(fn ($query) => $query->where('no_show', false)->orWhereNull('no_show'))
            ->when($lock, function ($query) { $query->lockForUpdate(); })
            ->orderBy(
                'created_at'
            )
            ->first();

        if (! $appointment instanceof Appointment) {
            abort(
                422,
                'No approved appointment for today. Please contact the clinic for emergency assistance.'
            );
        }

        // Check if appointment is within check-in window
        $expiryService = app(AppointmentExpiry::class);
        $now = now('Asia/Manila');

        // Check if check-in window has opened (15 minutes before)
        $checkinOpening = $expiryService->getCheckinOpening($appointment);
        if ($now->lt($checkinOpening)) {
            $minutesUntilOpen = (int) $now->diffInMinutes($checkinOpening, false);
            abort_if(true, 422, 'Check-in opens ' . $minutesUntilOpen . ' minutes before your appointment at ' . $checkinOpening->format('g:i A') . '. Please wait.');
        }

        // Check if check-in deadline has passed (30 minutes after)
        $checkinDeadline = $expiryService->getCheckinDeadline($appointment);
        if ($now->gte($checkinDeadline)) {
            abort_if(true, 422, 'Check-in deadline has passed at ' . $checkinDeadline->format('g:i A') . '. Your appointment may have expired. Please contact the clinic.');
        }

        return $appointment;
    }
}
