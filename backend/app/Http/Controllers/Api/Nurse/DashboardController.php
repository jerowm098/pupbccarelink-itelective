<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Consultation;
use App\Models\User;
use Illuminate\Http\Request;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;

class DashboardController extends Controller
{
    /*
     * Live counts for the sidebar badges of the Management pages:
     * appointment requests still waiting for an answer, patients in today's
     * queue (waiting or being called), and patients now in consultation.
     */
    public function navCounts()
    {
        $today = \App\Models\AppointmentCheckin::where('is_walk_in', false)
            ->where('created_at', '>=', today())
            ->where('created_at', '<', today()->addDay());

        return response()->json(['success' => true, 'data' => [
            'appointments' => Appointment::where('status', 'pending')->count(),
            'queue' => (clone $today)->whereIn('status', ['waiting', 'called'])->count(),
            'consultation' => (clone $today)->where('status', 'serving')->count(),
        ]])->header('Cache-Control', 'private, no-store');
    }

    public function stats()
    {
        $revisions = \App\Services\NurseSync::revisions();
        $cacheKey = 'nurse_dashboard_counts:' . hash('sha256', json_encode(array_intersect_key($revisions,
            array_flip(['appointments', 'consultations', 'students', 'day']))));
        $stats = Cache::remember($cacheKey, 300, function() {
            $today = Carbon::today('Asia/Manila');
            $appointments = Appointment::selectRaw(
                "COUNT(CASE WHEN appointment_date = ? AND status IN ('pending', 'approved', 'completed') THEN 1 END) AS today_count,
                COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_count,
                COUNT(CASE WHEN appointment_date = ? AND status = 'approved' THEN 1 END) AS confirmed_count",
                [$today->toDateString(), $today->toDateString()])->first();
            $consultations = Consultation::selectRaw(
                "COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed_count,
                COUNT(CASE WHEN created_at >= ? AND created_at < ? THEN 1 END) AS today_count",
                [$today, $today->copy()->addDay()])->first();
            return [
                'today_appointments' => (int) $appointments->today_count,
                'pending_appointments' => (int) $appointments->pending_count,
                'pending_approvals' => (int) $appointments->pending_count,
                'confirmed_appointments' => (int) $appointments->confirmed_count,
                'completed_consultations' => (int) $consultations->completed_count,
                'today_consultations' => (int) $consultations->today_count,
                'total_students' => User::where('role', 'student')->count(),
            ];
        });
        // Cache only aggregates; clinical rows stay fresh and out of the shared file cache.
        $today = Carbon::today('Asia/Manila')->toDateString();
        $stats['upcoming_appointments'] = Appointment::with('user:id,student_id,first_name,last_name')
                    ->where('status', 'approved')
                    ->where('appointment_date', '>=', $today)
                    ->orderBy('appointment_date')
                    ->limit(5)
                    ->get();
        $stats['recent_consultations'] = Consultation::with('user:id,first_name,last_name')
                    ->orderBy('created_at', 'desc')
                    ->limit(5)
                    ->get();
        $stats['today_schedule'] = Appointment::with('user:id,student_id,first_name,last_name')
            ->where('appointment_date', $today)->orderBy('time_slot')->limit(5)->get();
        
        return response()->json(['success' => true, 'data' => $stats]);
    }

    public function appointmentsToday()
    {
        $appointments = Appointment::with('user:id,student_id,first_name,last_name')
            ->whereDate('appointment_date', Carbon::today('Asia/Manila'))
            ->orderBy('time_slot')
            ->get();

        return response()->json(['success' => true, 'data' => $appointments]);
    }

    /**
     * One clinic activity feed, newest first: bookings, approvals and
     * cancellations, kiosk check-ins, consultations and emergency encounters.
     * Each item: id, kind, title, detail, tone (success|warning|danger|info), occurred_at.
     */
    public function recentActivity()
    {
        $limit = 10;
        $name = fn ($user) => trim(($user->first_name ?? '') . ' ' . ($user->last_name ?? '')) ?: 'A student';
        $items = collect();

        Appointment::with('user:id,first_name,last_name')->latest()->limit($limit)->get()
            ->each(fn ($a) => $items->push([
                'id' => "booked-{$a->id}", 'kind' => 'appointment_booked', 'tone' => 'info',
                'title' => "{$name($a->user)} booked an appointment",
                'detail' => trim(($a->service ?? 'Clinic visit') . ' · ' . optional($a->appointment_date)->format('M j') . ' ' . ($a->time_slot ?? '')),
                'occurred_at' => $a->created_at,
            ]));

        Appointment::with('user:id,first_name,last_name')->whereNotNull('approved_at')->orderByDesc('approved_at')->limit($limit)->get()
            ->each(fn ($a) => $items->push([
                'id' => "approved-{$a->id}", 'kind' => 'appointment_approved', 'tone' => 'success',
                'title' => "Appointment approved for {$name($a->user)}",
                'detail' => trim(($a->service ?? 'Clinic visit') . ' · ' . optional($a->appointment_date)->format('M j') . ' ' . ($a->time_slot ?? '')),
                'occurred_at' => $a->approved_at,
            ]));

        Appointment::with('user:id,first_name,last_name')->whereNotNull('cancelled_at')->orderByDesc('cancelled_at')->limit($limit)->get()
            ->each(fn ($a) => $items->push([
                'id' => "cancelled-{$a->id}", 'kind' => 'appointment_cancelled', 'tone' => 'danger',
                'title' => "Appointment cancelled for {$name($a->user)}",
                'detail' => $a->cancellation_reason ?: ($a->service ?? 'Clinic visit'),
                'occurred_at' => $a->cancelled_at,
            ]));

        \App\Models\AppointmentCheckin::with('user:id,first_name,last_name')->whereNotNull('checked_in_at')->orderByDesc('checked_in_at')->limit($limit)->get()
            ->each(fn ($c) => $items->push([
                'id' => "checkin-{$c->id}", 'kind' => 'checked_in', 'tone' => 'info',
                'title' => "{$name($c->user)} checked in at the kiosk",
                'detail' => $c->queue_number ? "Queue number {$c->queue_number}" : null,
                'occurred_at' => $c->checked_in_at,
            ]));

        Consultation::with('user:id,first_name,last_name')->latest()->limit($limit)->get()
            ->each(fn ($c) => $items->push([
                'id' => "consultation-{$c->id}", 'kind' => 'consultation',
                'tone' => $c->status === 'completed' ? 'success' : ($c->status === 'cancelled' ? 'warning' : 'info'),
                'title' => "Consultation with {$name($c->user)}",
                'detail' => $c->chief_complaint,
                'occurred_at' => $c->created_at,
            ]));

        \App\Models\EmergencyEncounter::with('student:id,first_name,last_name')->latest()->limit($limit)->get()
            ->each(fn ($e) => $items->push([
                'id' => "emergency-{$e->id}", 'kind' => 'emergency', 'tone' => 'danger',
                'title' => "Emergency encounter for {$name($e->student)}",
                'detail' => $e->reason,
                'occurred_at' => $e->created_at,
            ]));

        $feed = $items->filter(fn ($item) => $item['occurred_at'])
            ->sortByDesc(fn ($item) => $item['occurred_at']->getTimestamp())
            ->take($limit)
            ->map(fn ($item) => array_merge($item, ['occurred_at' => $item['occurred_at']->toIso8601String()]))
            ->values();

        return response()->json(['success' => true, 'data' => $feed])->header('Cache-Control', 'private, no-store');
    }

    public function consultationReport(Request $request)
    {
        $validated = $request->validate([
            'start_date' => 'nullable|date_format:Y-m-d',
            'end_date' => 'nullable|date_format:Y-m-d|after_or_equal:start_date',
        ]);

        $today = Carbon::today('Asia/Manila');
        $startStr = $validated['start_date'] ?? $today->copy()->subDays(29)->toDateString();
        $endStr = $validated['end_date'] ?? $today->toDateString();

        if (Carbon::parse($startStr, 'Asia/Manila')->diffInDays(Carbon::parse($endStr, 'Asia/Manila')) > 366) {
            return response()->json([
                'success' => false,
                'message' => 'Date range cannot exceed 366 days.',
                'errors' => ['end_date' => ['Date range cannot exceed 366 days.']],
            ], 422);
        }

        $zone = config('app.timezone');
        $startAt = Carbon::parse($startStr, 'Asia/Manila')->startOfDay()->setTimezone($zone);
        $endAt = Carbon::parse($endStr, 'Asia/Manila')->endOfDay()->setTimezone($zone);

        $consultations = Consultation::withTrashed()
            ->with(['user:id,student_id,first_name,last_name,course,year,section', 'user.profile:id,user_id,course,year,section', 'nurse:id,first_name,last_name'])
            ->where('status', 'completed')
            ->whereBetween('created_at', [$startAt, $endAt])
            ->orderByDesc('created_at')
            ->get();

        $emergencies = \App\Models\EmergencyEncounter::with(['student:id,student_id,first_name,last_name,course,year,section', 'student.profile:id,user_id,course,year,section', 'nurse:id,first_name,last_name'])
            ->whereBetween('incident_datetime', [$startAt, $endAt])
            ->orderByDesc('incident_datetime')
            ->get();

        $courseCounts = [];
        $complaintCounts = [];
        $certificatesIssued = 0;

        $records = collect();

        foreach ($consultations as $item) {
            $student = $item->user;
            $course = $student?->profile?->course ?: ($student?->course ?: 'Unassigned');
            $courseCounts[$course] = ($courseCounts[$course] ?? 0) + 1;

            $complaint = trim((string) $item->chief_complaint) ?: 'Unspecified';
            $complaintKey = mb_strtolower($complaint);
            if (!isset($complaintCounts[$complaintKey])) {
                $complaintCounts[$complaintKey] = ['complaint' => $complaint, 'count' => 0];
            }
            $complaintCounts[$complaintKey]['count']++;

            $certs = [];
            $medCertCount = 0;
            if ($item->medical_certificate) {
                $ref = trim((string) $item->medical_certificate_ref);
                $certs[] = $ref !== '' ? "Medical Certificate ({$ref})" : 'Medical Certificate';
                $medCertCount++;
            }
            if ($item->sick_certificate) {
                $ref = trim((string) $item->sick_certificate_ref);
                $certs[] = $ref !== '' ? "Medical Certificate — Sick ({$ref})" : 'Medical Certificate (Sick)';
                $medCertCount++;
            }
            if ($item->ojt_certificate) {
                $ref = trim((string) $item->ojt_certificate_ref);
                $certs[] = $ref !== '' ? "Medical Certificate — OJT ({$ref})" : 'Medical Certificate (OJT)';
                $medCertCount++;
            }
            if ($item->liability_form) {
                $certs[] = 'Medical Liability Form';
            }
            // Only actual Medical Certificates (not liability waivers) increment certificates_issued.
            $certificatesIssued += $medCertCount;

            $attendingName = trim((string) ($item->attending_nurse_name ?? ''));
            if ($attendingName === '') {
                $attendingName = trim(($item->nurse?->first_name ?? '') . ' ' . ($item->nurse?->last_name ?? ''));
            }

            $records->push([
                'id' => $item->id,
                'record_type' => 'Consultation',
                'date' => optional($item->created_at)->timezone('Asia/Manila')->format('Y-m-d H:i'),
                'student_id' => $student?->student_id ?? '—',
                'student_name' => trim(($student?->first_name ?? '') . ' ' . ($student?->last_name ?? '')) ?: '—',
                'course' => $course,
                'chief_complaint' => $complaint,
                'assessment' => $item->nursing_assessment ?: ($item->general_remarks ?: '—'),
                'certificates' => $certs ? implode(', ', $certs) : 'None',
                'nurse_name' => $attendingName ?: '—',
            ]);
        }

        foreach ($emergencies as $item) {
            $student = $item->student;
            $course = $student?->profile?->course ?: ($student?->course ?: 'Unassigned');
            $courseCounts[$course] = ($courseCounts[$course] ?? 0) + 1;

            $records->push([
                'id' => $item->id,
                'record_type' => 'Emergency',
                'date' => optional($item->incident_datetime)->timezone('Asia/Manila')->format('Y-m-d H:i'),
                'student_id' => $student?->student_id ?? '—',
                'student_name' => trim(($student?->first_name ?? '') . ' ' . ($student?->last_name ?? '')) ?: '—',
                'course' => $course,
                'chief_complaint' => $item->reason ?: 'Emergency Encounter',
                'assessment' => $item->assessment ?: ($item->disposition ?: '—'),
                'certificates' => 'None',
                'nurse_name' => trim(($item->nurse?->first_name ?? '') . ' ' . ($item->nurse?->last_name ?? '')) ?: '—',
            ]);
        }

        arsort($courseCounts);
        usort($complaintCounts, fn ($a, $b) => $b['count'] <=> $a['count']);

        return response()->json([
            'success' => true,
            'data' => [
                'total' => $consultations->count(),
                'consultations_count' => $consultations->count(),
                'emergencies_count' => $emergencies->count(),
                'total_visits' => $consultations->count() + $emergencies->count(),
                'certificates_issued' => $certificatesIssued,
                'date_range' => ['start_date' => $startStr, 'end_date' => $endStr],
                'by_course' => collect($courseCounts)->map(fn ($count, $course) => ['course' => $course, 'count' => $count])->values(),
                'top_complaints' => array_slice(array_values($complaintCounts), 0, 10),
                'records' => $records->sortByDesc('date')->values(),
            ],
        ]);
    }

    public function appointmentReport(Request $request)
    {
        $validated = $request->validate([
            'start_date' => 'nullable|date_format:Y-m-d',
            'end_date' => 'nullable|date_format:Y-m-d|after_or_equal:start_date',
            'status' => 'nullable|string|in:all,pending,approved,completed,rejected,cancelled,expired',
        ]);

        $today = Carbon::today('Asia/Manila');
        $startStr = $validated['start_date'] ?? $today->copy()->subDays(29)->toDateString();
        $endStr = $validated['end_date'] ?? $today->toDateString();
        $statusFilter = $validated['status'] ?? 'all';

        if (Carbon::parse($startStr, 'Asia/Manila')->diffInDays(Carbon::parse($endStr, 'Asia/Manila')) > 366) {
            return response()->json([
                'success' => false,
                'message' => 'Date range cannot exceed 366 days.',
                'errors' => ['end_date' => ['Date range cannot exceed 366 days.']],
            ], 422);
        }

        $appointments = Appointment::withTrashed()
            ->with(['user:id,student_id,first_name,last_name,course', 'user.profile:id,user_id,course'])
            ->where('appointment_date', '>=', $startStr)
            ->where('appointment_date', '<=', $endStr)
            ->when($statusFilter !== 'all', function ($q) use ($statusFilter) {
                if ($statusFilter === 'expired') {
                    $q->where(fn ($sub) => $sub->where('status', 'expired')
                        ->orWhere(fn ($noShow) => $noShow->where('status', 'approved')->where('no_show', true)));
                } else {
                    $q->where('status', $statusFilter);
                }
            })
            ->orderByDesc('appointment_date')
            ->orderByDesc('created_at')
            ->get();

        $byStatus = [
            'pending' => 0,
            'approved' => 0,
            'completed' => 0,
            'rejected' => 0,
            'cancelled' => 0,
            'expired' => 0,
        ];
        $byService = [];

        $records = $appointments->map(function ($a) use (&$byStatus, &$byService) {
            /** @var Appointment $a */
            $effectiveStatus = ($a->status === 'approved' && $a->no_show) ? 'expired' : $a->status;
            if (array_key_exists($effectiveStatus, $byStatus)) {
                $byStatus[$effectiveStatus]++;
            }
            $service = $a->service ?: 'Other';
            $byService[$service] = ($byService[$service] ?? 0) + 1;

            return [
                'id' => $a->id,
                'reference_number' => $a->reference_number,
                'appointment_date' => optional($a->appointment_date)->format('Y-m-d'),
                'time_slot' => $a->time_slot,
                'student_id' => $a->user?->student_id ?? '—',
                'student_name' => trim(($a->user?->first_name ?? '') . ' ' . ($a->user?->last_name ?? '')) ?: '—',
                'course' => $a->user?->profile?->course ?: ($a->user?->course ?: '—'),
                'service' => $service,
                'status' => $effectiveStatus,
                'archived' => $a->deleted_at !== null,
                'concern' => $a->concern ?: '—',
            ];
        });

        arsort($byService);

        return response()->json([
            'success' => true,
            'data' => [
                'total' => $appointments->count(),
                'date_range' => ['start_date' => $startStr, 'end_date' => $endStr],
                'by_status' => $byStatus,
                'by_service' => collect($byService)->map(fn ($count, $service) => ['service' => $service, 'count' => $count])->values(),
                'records' => $records->values(),
            ],
        ]);
    }

    public function dailySummary(Request $request)
    {
        $validated = $request->validate([
            'date' => 'nullable|date_format:Y-m-d',
        ]);

        $dateStr = $validated['date'] ?? Carbon::today('Asia/Manila')->toDateString();
        $zone = config('app.timezone');
        $startAt = Carbon::parse($dateStr, 'Asia/Manila')->startOfDay()->setTimezone($zone);
        $endAt = Carbon::parse($dateStr, 'Asia/Manila')->endOfDay()->setTimezone($zone);

        $consultations = Consultation::with(['user:id,student_id,first_name,last_name', 'nurse:id,first_name,last_name'])
            ->where('status', 'completed')
            ->whereBetween('created_at', [$startAt, $endAt])
            ->orderByDesc('created_at')
            ->get();

        $emergencies = \App\Models\EmergencyEncounter::whereBetween('incident_datetime', [$startAt, $endAt])->count();

        $appointments = Appointment::withTrashed()
            ->with('user:id,student_id,first_name,last_name')
            ->whereDate('appointment_date', $dateStr)
            ->orderBy('time_slot')
            ->get();

        $checkins = \App\Models\AppointmentCheckin::where('is_walk_in', false)
            ->whereBetween('checked_in_at', [$startAt, $endAt])
            ->get();

        $studentDispensed = \App\Models\MedicineStockMovement::where('movement_type', 'dispensed')
            ->whereNull('faculty_member_id')
            ->whereBetween('created_at', [$startAt, $endAt])
            ->selectRaw('COUNT(*) as count, COALESCE(SUM(ABS(quantity)), 0) as units')
            ->first();

        $facultyDispensed = \App\Models\FacultyDispensing::whereBetween('created_at', [$startAt, $endAt])
            ->selectRaw('COUNT(*) as count, COALESCE(SUM(quantity), 0) as units')
            ->first();

        $appointmentsByStatus = [
            'pending' => $appointments->where('status', 'pending')->count(),
            'approved' => $appointments->filter(fn ($a) => $a->status === 'approved' && !$a->no_show)->count(),
            'completed' => $appointments->where('status', 'completed')->count(),
            'rejected' => $appointments->where('status', 'rejected')->count(),
            'cancelled' => $appointments->where('status', 'cancelled')->count(),
            'expired' => $appointments->filter(fn ($a) => $a->status === 'expired' || ($a->status === 'approved' && $a->no_show))->count(),
        ];

        $queueSummary = [
            'checked_in' => $checkins->count(),
            'waiting' => $checkins->where('status', 'waiting')->count(),
            'called' => $checkins->where('status', 'called')->count(),
            'serving' => $checkins->where('status', 'serving')->count(),
            'completed' => $checkins->where('status', 'completed')->count(),
            'no_show' => $checkins->where('status', 'no_show')->count(),
        ];

        return response()->json([
            'success' => true,
            'data' => [
                'date' => $dateStr,
                'consultations' => $consultations->count(),
                'emergencies' => $emergencies,
                'appointments' => $appointments->count(),
                'checked_in' => $checkins->count(),
                'appointments_by_status' => $appointmentsByStatus,
                'queue_summary' => $queueSummary,
                'medicines_dispensed_count' => (int) ($studentDispensed->count ?? 0),
                'medicines_dispensed_units' => (int) ($studentDispensed->units ?? 0),
                'faculty_dispensings_count' => (int) ($facultyDispensed->count ?? 0),
                'faculty_dispensings_units' => (int) ($facultyDispensed->units ?? 0),
                'consultation_list' => $consultations->map(fn ($c) => [
                    'id' => $c->id,
                    'time' => optional($c->created_at)->timezone('Asia/Manila')->format('g:i A'),
                    'student_id' => $c->user?->student_id ?? '—',
                    'student_name' => trim(($c->user?->first_name ?? '') . ' ' . ($c->user?->last_name ?? '')) ?: '—',
                    'chief_complaint' => $c->chief_complaint,
                    'nurse_name' => trim(($c->nurse?->first_name ?? '') . ' ' . ($c->nurse?->last_name ?? '')) ?: '—',
                ])->values(),
                'appointment_list' => $appointments->map(fn ($a) => [
                    'id' => $a->id,
                    'reference_number' => $a->reference_number,
                    'time_slot' => $a->time_slot,
                    'student_id' => $a->user?->student_id ?? '—',
                    'student_name' => trim(($a->user?->first_name ?? '') . ' ' . ($a->user?->last_name ?? '')) ?: '—',
                    'service' => $a->service,
                    'status' => ($a->status === 'approved' && $a->no_show) ? 'expired' : $a->status,
                ])->values(),
            ],
        ]);
    }

    /**
     * Clinic-wide analytics endpoint: daily trends, appointments, queue metrics,
     * top complaints & allergies, and medicine inventory / dispensing summary.
     */
    public function analytics(Request $request)
    {
        $validated = $request->validate([
            'start_date' => 'nullable|date_format:Y-m-d',
            'end_date' => 'nullable|date_format:Y-m-d|after_or_equal:start_date',
        ]);

        $today = Carbon::today('Asia/Manila');
        $startStr = $validated['start_date'] ?? $today->copy()->subDays(29)->toDateString();
        $endStr = $validated['end_date'] ?? $today->toDateString();

        $startDate = Carbon::parse($startStr, 'Asia/Manila');
        $endDate = Carbon::parse($endStr, 'Asia/Manila');
        if (abs($startDate->diffInDays($endDate)) > 366) {
            return response()->json([
                'success' => false,
                'message' => 'Date range cannot exceed 366 days.',
                'errors' => ['end_date' => ['Date range cannot exceed 366 days.']],
            ], 422);
        }

        $zone = config('app.timezone');
        $rangeStart = $startDate->copy()->startOfDay()->setTimezone($zone);
        $rangeEnd = $endDate->copy()->endOfDay()->setTimezone($zone);

        $consultations = Consultation::withTrashed()
            ->with('user:id,course')
            ->whereBetween('created_at', [$rangeStart, $rangeEnd])
            ->get(['id', 'user_id', 'chief_complaint', 'allergy', 'medical_certificate', 'ojt_certificate', 'sick_certificate', 'created_at']);

        $appointments = Appointment::withTrashed()
            ->whereDate('appointment_date', '>=', $startStr)
            ->whereDate('appointment_date', '<=', $endStr)
            ->get(['id', 'appointment_date', 'service', 'status', 'no_show']);

        $checkins = \App\Models\AppointmentCheckin::with('triage:id,appointment_checkin_id,priority')
            ->whereBetween('created_at', [$rangeStart, $rangeEnd])
            ->get(['id', 'status', 'reinstated_at', 'created_at']);

        // Build daily trend map (cap to last 31 days for chart readability if range is huge, or full range up to 90 days)
        $trendStart = $endDate->copy()->subDays(min(29, (int) abs($startDate->diffInDays($endDate))));
        if ($trendStart->lt($startDate)) {
            $trendStart = $startDate->copy();
        }
        $daily = [];
        for ($d = $trendStart->copy(); $d->lte($endDate); $d->addDay()) {
            $key = $d->toDateString();
            $daily[$key] = [
                'date' => $key,
                'label' => $d->format('M j'),
                'consultations' => 0,
                'appointments' => 0,
                'checkins' => 0,
                'no_shows' => 0,
            ];
        }

        foreach ($consultations as $c) {
            /** @var Consultation $c */
            $k = optional($c->created_at)->setTimezone('Asia/Manila')->toDateString();
            if ($k && isset($daily[$k])) {
                $daily[$k]['consultations']++;
            }
        }
        foreach ($appointments as $a) {
            /** @var Appointment $a */
            $k = substr((string) $a->appointment_date, 0, 10);
            if (isset($daily[$k])) {
                $daily[$k]['appointments']++;
            }
        }
        foreach ($checkins as $ch) {
            /** @var \App\Models\AppointmentCheckin $ch */
            $k = optional($ch->created_at)->setTimezone('Asia/Manila')->toDateString();
            if ($k && isset($daily[$k])) {
                $daily[$k]['checkins']++;
                if ($ch->status === 'no_show') {
                    $daily[$k]['no_shows']++;
                }
            }
        }

        // Top complaints
        $complaintCounts = [];
        $allergyCounts = [];
        $byCourse = [];
        foreach ($consultations as $c) {
            $cc = trim((string) ($c->chief_complaint ?? ''));
            if ($cc !== '') {
                $complaintCounts[$cc] = ($complaintCounts[$cc] ?? 0) + 1;
            }
            $al = trim((string) ($c->allergy ?? ''));
            if ($al !== '' && ! in_array(strtolower($al), ['none', 'n/a', 'na', 'nil', '-'], true)) {
                foreach (preg_split('/[,;]+/', $al) as $part) {
                    $item = trim($part);
                    if ($item !== '') {
                        $allergyCounts[$item] = ($allergyCounts[$item] ?? 0) + 1;
                    }
                }
            }
            $course = trim((string) ($c->user?->course ?? '')) ?: 'Unspecified';
            $byCourse[$course] = ($byCourse[$course] ?? 0) + 1;
        }

        // Also surface top reported student allergies from health profiles
        $profileAllergies = \App\Models\HealthProfile::whereNotNull('allergy_details')
            ->where('allergy_details', '!=', '')
            ->pluck('allergy_details');
        foreach ($profileAllergies as $raw) {
            $clean = trim((string) $raw);
            if ($clean === '' || in_array(strtolower($clean), ['none', 'n/a', 'na', 'nil', '-'], true)) {
                continue;
            }
            foreach (preg_split('/[,;]+/', $clean) as $part) {
                $item = trim($part);
                if ($item !== '' && mb_strlen($item) <= 80) {
                    $allergyCounts[$item] = ($allergyCounts[$item] ?? 0) + 1;
                }
            }
        }

        arsort($complaintCounts);
        arsort($allergyCounts);
        arsort($byCourse);

        $appointmentStatuses = [
            'pending' => $appointments->where('status', 'pending')->count(),
            'approved' => $appointments->filter(fn ($a) => $a->status === 'approved' && ! $a->no_show)->count(),
            'completed' => $appointments->where('status', 'completed')->count(),
            'cancelled' => $appointments->where('status', 'cancelled')->count(),
            'rejected' => $appointments->where('status', 'rejected')->count(),
            'expired' => $appointments->filter(fn ($a) => $a->status === 'expired' || ($a->status === 'approved' && $a->no_show))->count(),
        ];

        $priorityBreakdown = [
            'HIGH' => $checkins->filter(fn ($ch) => strtoupper((string) ($ch->triage?->priority ?? '')) === 'HIGH')->count(),
            'MEDIUM' => $checkins->filter(fn ($ch) => strtoupper((string) ($ch->triage?->priority ?? '')) === 'MEDIUM')->count(),
            'LOW' => $checkins->filter(fn ($ch) => strtoupper((string) ($ch->triage?->priority ?? 'LOW')) === 'LOW')->count(),
        ];

        // Medicine inventory & dispensing summary
        $medicines = \App\Models\Medicine::with('batches')->get();
        $lowStock = 0;
        $outOfStock = 0;
        $expiringSoon = 0;
        $expiredCount = 0;
        $todayDate = today();
        $soonDate = today()->addDays(30);

        foreach ($medicines as $m) {
            /** @var \App\Models\Medicine $m */
            if ($m->quantity <= 0) {
                $outOfStock++;
            } elseif ($m->quantity <= ($m->minimum_stock ?? 10)) {
                $lowStock++;
            }
            $exp = $m->effectiveExpiryDate();
            if ($exp) {
                if ($exp->isBefore($todayDate)) {
                    $expiredCount++;
                } elseif ($exp->lte($soonDate)) {
                    $expiringSoon++;
                }
            }
        }

        $dispensedRows = \App\Models\MedicineStockMovement::with('medicine:id,name,unit')
            ->where('movement_type', 'dispensed')
            ->whereBetween('created_at', [$rangeStart, $rangeEnd])
            ->get(['medicine_id', 'quantity']);

        $topDispensedMap = [];
        $dispensedUnits = 0;
        foreach ($dispensedRows as $row) {
            /** @var \App\Models\MedicineStockMovement $row */
            $qty = abs((int) $row->quantity);
            $dispensedUnits += $qty;
            $name = $row->medicine?->name ?? 'Unknown';
            $topDispensedMap[$name] = ($topDispensedMap[$name] ?? 0) + $qty;
        }
        arsort($topDispensedMap);

        return response()->json([
            'success' => true,
            'data' => [
                'start_date' => $startStr,
                'end_date' => $endStr,
                'summary' => [
                    'consultations' => $consultations->count(),
                    'appointments' => $appointments->count(),
                    'checkins' => $checkins->count(),
                    'certificates_issued' => $consultations->filter(fn ($c) => $c->medical_certificate || $c->ojt_certificate || $c->sick_certificate)->count(),
                    'reinstated_queues' => $checkins->filter(fn ($ch) => $ch->reinstated_at !== null)->count(),
                    'medicines_dispensed_units' => $dispensedUnits,
                ],
                'daily_trend' => array_values($daily),
                'appointment_status' => $appointmentStatuses,
                'queue_metrics' => [
                    'total' => $checkins->count(),
                    'completed' => $checkins->where('status', 'completed')->count(),
                    'no_show' => $checkins->where('status', 'no_show')->count(),
                    'reinstated' => $checkins->filter(fn ($ch) => $ch->reinstated_at !== null)->count(),
                    'priority' => $priorityBreakdown,
                ],
                'top_complaints' => collect($complaintCounts)->take(8)->map(fn ($count, $label) => ['label' => $label, 'count' => $count])->values(),
                'top_allergies' => collect($allergyCounts)->take(8)->map(fn ($count, $label) => ['label' => $label, 'count' => $count])->values(),
                'by_course' => collect($byCourse)->take(8)->map(fn ($count, $label) => ['label' => $label, 'count' => $count])->values(),
                'medicine_inventory' => [
                    'total' => $medicines->count(),
                    'low_stock' => $lowStock,
                    'out_of_stock' => $outOfStock,
                    'expiring_soon' => $expiringSoon,
                    'expired' => $expiredCount,
                    'dispensed_units' => $dispensedUnits,
                    'top_dispensed' => collect($topDispensedMap)->take(8)->map(fn ($count, $label) => ['label' => $label, 'count' => $count])->values(),
                ],
            ],
        ]);
    }
}
