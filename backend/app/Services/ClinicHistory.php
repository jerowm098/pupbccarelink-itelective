<?php

namespace App\Services;

use App\Models\Consultation;
use App\Models\EmergencyEncounter;
use App\Models\MedicineStockMovement;

class ClinicHistory
{
    private function nurseInfo($item): ?array
    {
        $explicit = trim((string) ($item->attending_nurse_name ?? ''));
        if ($explicit !== '') {
            $parts = preg_split('/\s+/', $explicit) ?: [];
            $last = count($parts) > 1 ? array_pop($parts) : '';
            $first = implode(' ', $parts) ?: $explicit;
            return [
                'full_name' => $explicit,
                'first_name' => $first,
                'last_name' => $last,
            ];
        }

        if (!$item->nurse) {
            return null;
        }

        return [
            'full_name' => trim($item->nurse->first_name . ' ' . $item->nurse->last_name),
            'first_name' => $item->nurse->first_name,
            'last_name' => $item->nurse->last_name,
        ];
    }

    public function forStudent(?string $id, bool $studentView = false, bool $includeArchived = false)
    {
        $consultationQuery = (!$studentView && $includeArchived) ? Consultation::withTrashed() : Consultation::query();

        // When loading a single student's clinic history, also collect their dispensed medicines
        // grouped by clinic date (Asia/Manila) so each visit record & printout shows medicines given.
        $dispensedByDay = collect();
        if ($id) {
            $dispensedByDay = MedicineStockMovement::where('student_user_id', $id)
                ->where('movement_type', 'dispensed')
                ->with(['medicine' => fn ($q) => $q->withTrashed()->select(['id', 'name', 'unit'])])
                ->orderBy('created_at')
                ->get()
                ->groupBy(fn ($m) => $m->created_at?->copy()->timezone('Asia/Manila')->toDateString() ?? '');
        }

        $visits = $consultationQuery
            ->with([
                'nurse:id,first_name,last_name',
                'user:id,student_id,first_name,last_name,course,year,section',
                'user.profile:id,user_id,course,year,section',
                'appointment',
                'checkin.triage',
            ])
            ->when($id, function ($q) use ($id) { $q->where('user_id', $id); })
            ->where('status', 'completed')
            ->get()
            ->map(function ($item) use ($studentView, $dispensedByDay) {
                $dayKey = $item->created_at?->copy()->timezone('Asia/Manila')->toDateString() ?? '';
                $dayMeds = $dispensedByDay->get($dayKey, collect())
                    ->map(fn ($m) => trim(($m->medicine?->name ?: 'Medicine') . ' ×' . abs((int) $m->quantity) . ($m->medicine?->unit ? ' ' . $m->medicine->unit : '')))
                    ->values()
                    ->all();

                $record = [
                    'id' => $item->id,
                    'record_type' => 'consultation',
                    'occurred_at' => $item->created_at,
                    'status' => 'completed',
                    'chief_complaint' => $item->chief_complaint,
                    'vital_signs' => $item->vital_signs,
                    'general_remarks' => $item->general_remarks,
                    'diagnosis' => trim((string) $item->general_remarks) !== '' ? $item->general_remarks : $item->nursing_assessment,
                    'assessment' => $item->nursing_assessment ?: $item->general_remarks,
                    'medical_certificate' => $item->medical_certificate,
                    'medical_certificate_ref' => $item->medical_certificate_ref,
                    'liability_form' => $item->liability_form,
                    'liability_activity' => $item->liability_activity,
                    'ojt_certificate' => $item->ojt_certificate,
                    'ojt_certificate_ref' => $item->ojt_certificate_ref,
                    'ojt_company' => $item->ojt_company,
                    'sick_certificate' => $item->sick_certificate,
                    'sick_certificate_ref' => $item->sick_certificate_ref,
                    'sick_rest_days' => $item->sick_rest_days,
                    'follow_up_required' => $item->follow_up_required,
                    'follow_up_date' => $item->follow_up_date,
                    'dispensed_medicines' => $dayMeds,
                    'nurse' => $this->nurseInfo($item),
                    'appointment' => $item->appointment ? $item->appointment->only(['id', 'service', 'appointment_date', 'time_slot', 'status']) : null,
                    'checkin' => $item->checkin ? $item->checkin->only(['id', 'queue_number', 'status', 'check_in_time']) : null,
                    'triage' => $item->checkin && $item->checkin->triage ? $item->checkin->triage->only($studentView ? ['chief_complaint', 'severity', 'priority'] : ['chief_complaint', 'severity', 'priority', 'red_flags', 'notes']) : null,
                ];
                if ($item->medical_certificate || $item->sick_certificate || $item->ojt_certificate || $item->liability_form) {
                    $record['certificate_findings'] = trim((string) $item->general_remarks) !== ''
                        ? $item->general_remarks
                        : $item->nursing_assessment;
                }
                if (!$studentView) {
                    // The nurse's own clinical notes: shown to nurses, never to the student.
                    $record['history_present_illness'] = $item->history_present_illness;
                    $record['nursing_assessment'] = $item->nursing_assessment;
                    $record['nursing_interventions'] = $item->nursing_interventions;
                    $record['treatment_plan'] = $item->treatment_plan;
                    $record['sync_version'] = $item->sync_version;
                    $record['archived_at'] = $item->deleted_at;
                    $record['student'] = $item->user ? $this->studentData($item->user) : null;
                }
                return $record;
            });

        $emergencies = EmergencyEncounter::with([
            'nurse:id,first_name,last_name',
            'student:id,student_id,first_name,last_name,course,year,section',
            'student.profile:id,user_id,course,year,section',
        ])
            ->when($id, function ($q) use ($id) { $q->where('user_id', $id); })
            ->get()
            ->map(function ($item) use ($studentView) {
                $record = $item->only(['id', 'incident_datetime', 'reason', 'symptoms', 'assessment', 'intervention', 'disposition']);
                $record['record_type'] = 'emergency';
                $record['occurred_at'] = $item->incident_datetime;
                $record['status'] = 'completed';
                $record['nurse'] = $this->nurseInfo($item);
                if (!$studentView) {
                    $record['notes'] = $item->notes;
                    $record['student'] = $item->student ? $this->studentData($item->student) : null;
                }
                return $record;
            });

        return $visits->concat($emergencies)->sortByDesc(function ($row) {
            return $row['occurred_at']->getTimestamp();
        })->values();
    }

    private function studentData(\App\Models\User $student): array
    {
        return array_merge($student->only(['id', 'student_id', 'first_name', 'last_name']), [
            'course' => $student->profile->course ?? $student->course,
            'year' => $student->profile->year ?? $student->year,
            'section' => $student->profile->section ?? $student->section,
        ]);
    }
}
