<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Support\DatabaseSearch;
use App\Support\TextRules;
use App\Models\Appointment;
use App\Services\AppointmentEventNotification;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Cache;
use Carbon\Carbon;

class AppointmentController extends Controller
{
    public function index(Request $request)
    {
        $base = $request->boolean('archived') ? Appointment::onlyTrashed() : Appointment::query();
        $query = $base->with(['user:id,student_id,first_name,middle_name,last_name', 'user.studentProfile'])
            ->when($request->date, fn($q) => $q->whereDate('appointment_date', $request->date))
            ->when($request->service, fn($q) => $q->where('service', $request->service))
            ->when($request->search, function ($q) use ($request) {
                $raw = trim((string) $request->search);
                $tokens = array_slice(preg_split('/[\s,]+/u', $raw, -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, 8);
                foreach ($tokens as $token) {
                    $q->where(function ($outer) use ($token) {
                        $outer->where('reference_number', DatabaseSearch::like($outer), "%{$token}%")
                            ->orWhereHas('user', function ($uq) use ($token) {
                                $like = DatabaseSearch::like($uq);
                                $uq->where('first_name', $like, "%{$token}%")
                                    ->orWhere('middle_name', $like, "%{$token}%")
                                    ->orWhere('last_name', $like, "%{$token}%")
                                    ->orWhere('student_id', $like, "%{$token}%");
                            });
                    });
                }
            });

        // Status tab counts follow the search and filters, but not the selected tab.
        $counts = ['all' => (clone $query)->setEagerLoads([])->count()];
        foreach (self::STAGES as $stage) {
            $counts[$stage] = $this->whereStage((clone $query)->setEagerLoads([]), $stage)->count();
        }
        $counts['archived'] = Appointment::onlyTrashed()->count();

        $perPage = min(max((int) $request->input('per_page', 20), 1), 50);
        $page = $query
            ->when($request->status && $request->status !== 'archived', fn($q) => $this->whereStage($q, $request->status))
            // Pending approval requests always appear at the top, followed by most recent bookings.
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json(['success' => true, 'data' => $page, 'counts' => $counts]);
    }

    /*
     * Appointments-page tabs: the state of the booking request only. Where the visit is in the
     * queue (waiting, called, in consultation, completed) lives on the Consultation page.
     *   approved  = approved requests whose visit has not finished yet
     *   completed = the visit's consultation was saved
     *   expired   = expired, plus approved bookings the student never attended (no_show)
     */
    private const STAGES = ['pending', 'approved', 'completed', 'rejected', 'cancelled', 'expired'];

    private function whereStage($query, string $stage)
    {
        $attended = fn($q) => $q->where('no_show', false)->orWhereNull('no_show');

        if ($stage === 'approved') {
            return $query->where('status', 'approved')->where($attended);
        }
        if ($stage === 'expired') {
            return $query->where(fn($q) => $q->where('status', 'expired')
                ->orWhere(fn($q) => $q->where('status', 'approved')->where('no_show', true)));
        }

        return $query->where('status', $stage);
    }

    public function show($id)
    {
        $appointment = Appointment::with([
            'user.studentProfile', 'user.healthProfile', 'approvedBy:id,first_name,last_name'
        ])->findOrFail($id);

        return response()->json(['success' => true, 'data' => $appointment]);
    }

    public function approve($id)
    {
        return $this->decide($id, 'approved');
    }
    public function reject(Request $request, $id)
    {
        $request->validate(['reason' => 'required|string|max:500']);
        TextRules::check($request->only('reason'), ['reason' => TextRules::TEXT]);
        return $this->decide($id, 'rejected', $request->reason);
    }
    public function cancel(Request $request, $id)
    {
        $data = $request->validate(['reason' => 'required|string|max:500']);
        TextRules::check($data, ['reason' => TextRules::TEXT]);

        $result = DB::transaction(function () use ($id, $data) {
            \App\Services\ClinicQueue::lock();
            $appointment = Appointment::findOrFail($id);
            abort_unless(in_array($appointment->status, ['pending', 'rejected'], true), 422, 'Only pending or rejected appointments can be cancelled by a nurse.');
            abort_if($appointment->checkins()->exists(), 409, 'A checked-in appointment cannot be cancelled.');

            $appointment->update([
                'status' => 'cancelled',
                'cancellation_reason' => $data['reason'],
                'cancelled_by' => auth()->id(),
                'cancelled_at' => now(),
            ]);

            app(AppointmentEventNotification::class)->send($appointment);

            AuditLog::create([
                'user_id' => auth()->id(),
                'action' => 'appointment_cancelled',
                'description' => 'Cancelled appointment ' . $appointment->id,
                'ip_address' => request()->ip(),
            ]);

            return response()->json(['success' => true, 'message' => 'Appointment cancelled.']);
        }, 3);

        Cache::forget('nurse_dashboard_stats');
        return $result;
    }
    private function decide($id, $status, $reason = null)
    {
        $result = DB::transaction(function () use ($id, $status, $reason) {
            \App\Services\ClinicQueue::lock();
            $appointment = Appointment::findOrFail($id);
            abort_unless($appointment->status === 'pending', 422, 'Only pending appointments can be approved or rejected.');
            $appointment->update(['status' => $status, 'approved_by' => $status === 'approved' ? auth()->id() : null, 'approved_at' => $status === 'approved' ? now() : null, 'rejection_reason' => $reason]);
            app(AppointmentEventNotification::class)->send($appointment);
            return response()->json(['success' => true, 'message' => 'Appointment ' . $status, 'data' => $appointment]);
        }, 3);
        Cache::forget('nurse_dashboard_stats');
        return $result;
    }
    public function availableSlots(Request $request)
    {
        $nurseBypass = \App\Support\TimeGuard::nursePortalBypassed();
        $validated = $request->validate([
            'date' => 'required|date_format:Y-m-d',
            'exclude_appointment_id' => 'nullable|string|max:64',
        ]);

        $date = $validated['date'];
        $excludeId = $validated['exclude_appointment_id'] ?? null;

        if (!$nurseBypass && $date < today('Asia/Manila')->toDateString()) {
            return response()->json([
                'success' => true,
                'message' => 'Past dates are not available.',
                'data' => [
                    'date' => $date,
                    'closed' => true,
                    'slots' => [],
                ],
            ]);
        }

        if (\App\Models\AppointmentSlot::isClosed($date, $nurseBypass)) {
            return response()->json([
                'success' => true,
                'message' => \App\Models\AppointmentSlot::closedReason($date, $nurseBypass) ?? 'The clinic is closed on the selected date.',
                'data' => [
                    'date' => $date,
                    'closed' => true,
                    'holiday' => \App\Models\AppointmentSlot::holidayName($date),
                    'slots' => [],
                ],
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'date' => $date,
                'closed' => false,
                'slots' => \App\Models\AppointmentSlot::getAvailableSlots($date, $excludeId, $nurseBypass),
            ],
        ]);
    }

    public function reschedule(Request $request, $id)
    {
        $nurseBypass = \App\Support\TimeGuard::nursePortalBypassed();
        $data = $request->validate([
            'appointment_date' => 'required|date_format:Y-m-d' . ($nurseBypass ? '' : '|after_or_equal:' . today('Asia/Manila')->toDateString()),
            'time_slot' => 'required|string|in:' . implode(',', \App\Models\AppointmentSlot::TIME_SLOTS),
        ]);
        return DB::transaction(function () use ($data, $id, $nurseBypass) {
            \App\Services\ClinicQueue::lock();
            $appointment = Appointment::findOrFail($id);
            abort_unless(in_array($appointment->status, ['pending', 'approved'], true), 422, 'This appointment cannot be rescheduled.');
            abort_if(\App\Models\AppointmentCheckin::where('appointment_id', $id)->exists(), 409, 'A checked-in visit cannot be rescheduled.');
            // Nurse → Developer Tools → Remove time Guard lifts these (the student's switch does not).
            $bypass = $nurseBypass;
            abort_if(!$bypass && \App\Models\AppointmentSlot::isClosed($data['appointment_date'], $bypass), 422, \App\Models\AppointmentSlot::closedReason($data['appointment_date'], $bypass) ?? 'The clinic is closed on the selected date.');
            abort_if(!$bypass && Carbon::parse($data['appointment_date'] . ' ' . $data['time_slot'], 'Asia/Manila')->isPast(), 422, 'Select a future appointment time.');
            $others = Appointment::where('id', '!=', $id)
                ->whereDate('appointment_date', $data['appointment_date'])
                ->whereIn('status', ['pending', 'approved'])
                ->where(fn ($q) => $q->where('no_show', false)->orWhereNull('no_show'));
            abort_if((clone $others)->where('user_id', $appointment->user_id)->exists(), 422, 'Student already has an appointment that day.');
            abort_if((clone $others)->where('time_slot', $data['time_slot'])->count() >= 10, 422, 'Time slot is full.');
            $appointment->update($data);
            if ($appointment->wasChanged(['appointment_date', 'time_slot'])) {
                app(AppointmentEventNotification::class)->send($appointment, 'rescheduled');
            }
            Cache::forget('nurse_dashboard_stats');
            return response()->json(['success' => true, 'message' => 'Appointment rescheduled.', 'data' => $appointment]);
        }, 3);
    }
    public function complete($id)
    {
        $appointment = Appointment::findOrFail($id);
        abort_unless($appointment->status === 'completed' && \App\Models\Consultation::where('appointment_id', $id)->where('status', 'completed')->exists(), 422, 'Save the visit consultation to complete this appointment.');
        return response()->json(['success' => true, 'message' => 'Consultation already completed.']);
    }

    public function filterByStatus($status)
    {
        $appointments = Appointment::where('status', $status)
            ->with('user:id,student_id,first_name,last_name')->paginate(20);
        return response()->json(['success' => true, 'data' => $appointments]);
    }

    public function filterByDate($date)
    {
        $appointments = Appointment::whereDate('appointment_date', $date)
            ->with('user:id,student_id,first_name,last_name')->paginate(20);
        return response()->json(['success' => true, 'data' => $appointments]);
    }
}
