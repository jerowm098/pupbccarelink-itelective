<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Services\ClinicQueue;
use App\Services\NurseSync;
use App\Support\DatabaseSearch;
use App\Support\TextRules;
use App\Models\User;
use App\Models\Appointment;
use App\Models\Notification;
use App\Models\AuditLog;
use App\Models\HealthProfile;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;
use Illuminate\Http\Request;

class StudentController extends Controller
{
    /**
     * Shared filter query for directory listing and filter-wide bulk actions.
     */
    private function buildFilteredQuery(array $filters, bool $includeTrashed = false)
    {
        $query = User::query()->where('role', 'student');

        $tokens = array_slice(preg_split('/[\s,]+/u', (string) ($filters['search'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, 8);
        foreach ($tokens as $token) {
            $query->where(function ($q) use ($token) {
                $pattern = "%{$token}%";
                $operator = DatabaseSearch::like($q);
                $q->where('first_name', $operator, $pattern)
                  ->orWhere('middle_name', $operator, $pattern)
                  ->orWhere('last_name', $operator, $pattern)
                  ->orWhere('student_id', $operator, $pattern);
            });
        }

        $profileFilters = [];
        if (!empty($filters['course'])) {
            $profileFilters['course'] = $filters['course'];
        }
        foreach (['year', 'section'] as $field) {
            if (isset($filters[$field]) && $filters[$field] !== '' && $filters[$field] !== null) {
                $profileFilters[$field] = $filters[$field];
            }
        }
        if ($profileFilters !== []) {
            $query->whereHas('studentProfile', function ($q) use ($profileFilters) {
                foreach ($profileFilters as $column => $value) {
                    $q->where($column, $value);
                }
            });
        }

        $status = $filters['status'] ?? null;
        if ($status !== null && $status !== '') {
            if ($status === 'active') {
                $query->where(fn($q) => $q->whereNull('status')->orWhere('status', 'pending'));
            } else {
                $query->where('status', $status);
                if ($status === 'archived') {
                    $query->withTrashed();
                }
            }
        }

        if ($includeTrashed) {
            $query->withTrashed();
        }

        if (!empty($filters['date_from'])) {
            $query->where('created_at', '>=', Carbon::parse($filters['date_from'], 'Asia/Manila')->startOfDay());
        }
        if (!empty($filters['date_to'])) {
            $query->where('created_at', '<=', Carbon::parse($filters['date_to'], 'Asia/Manila')->endOfDay());
        }

        return $query;
    }

    /**
     * Resolve target student IDs for bulk operations (either explicit IDs or all matching a filter).
     */
    private function resolveBulkTargetIds(Request $request, bool $includeTrashed = false): array
    {
        $selectAll = $request->boolean('select_all_matching');
        if ($selectAll) {
            $filters = is_array($request->input('filters')) ? $request->input('filters') : [];
            $excluded = array_values(array_filter((array) $request->input('excluded_ids', []), 'is_string'));
            $query = $this->buildFilteredQuery($filters, $includeTrashed);
            if (!empty($excluded)) {
                $query->whereNotIn('id', $excluded);
            }
            return $query->orderBy('last_name')->pluck('id')->all();
        }

        $ids = array_values(array_unique(array_filter((array) $request->input('student_ids', []), 'is_string')));
        return $ids;
    }

    public function index(Request $request)
    {
        // Registered between the From / To dates (inclusive, clinic time).
        $dates = $request->validate([
            'date_from' => 'nullable|date_format:Y-m-d',
            'date_to' => 'nullable|date_format:Y-m-d|after_or_equal:date_from',
        ]);

        $query = $this->buildFilteredQuery([
            'search' => $request->input('search', ''),
            'course' => $request->input('course'),
            'year' => $request->input('year'),
            'section' => $request->input('section'),
            'status' => $request->input('status'),
            'date_from' => $dates['date_from'] ?? null,
            'date_to' => $dates['date_to'] ?? null,
        ])->with('studentProfile');

        $students = $query->orderBy('last_name')->paginate(20);

        return response()->json(['success' => true, 'data' => $students]);
    }

    public function search(Request $request)
    {
        $students = User::where('role', 'student')
            ->where(function ($q) use ($request) {
                $q->where('first_name', DatabaseSearch::like($q), "%{$request->q}%")
                  ->orWhere('last_name', DatabaseSearch::like($q), "%{$request->q}%")
                  ->orWhere('student_id', DatabaseSearch::like($q), "%{$request->q}%");
            })
            ->limit(10)->get();

        return response()->json(['success' => true, 'data' => $students]);
    }

    public function show($id)
    {
        $student = User::withTrashed()->where('role', 'student')
            ->with(['studentProfile', 'healthProfile'])
            ->findOrFail($id);

        return response()->json(['success' => true, 'data' => $student]);
    }

    public function archive(Request $request, $id)
    {
        $data = $request->validate(['reason' => 'required|string|max:500']);
        TextRules::check($data, ['reason' => TextRules::TEXT]);

        return DB::transaction(function () use ($data, $id) {
            ClinicQueue::lock();
            $student = User::where('role', 'student')->lockForUpdate()->findOrFail($id);
            abort_unless($student->status !== 'archived' && !$student->trashed(), 422, 'Student is already archived.');

            abort_if(Appointment::where('user_id', $student->id)
                ->whereIn('status', ['pending', 'approved'])
                ->whereDate('appointment_date', '>=', today('Asia/Manila')->toDateString())
                ->exists(), 422, 'Student cannot be archived with an upcoming appointment.');

            abort_if(ClinicQueue::ordered()
                ->where('appointment_checkins.user_id', $student->id)
                ->whereIn('appointment_checkins.status', ['waiting', 'called', 'serving', 'skipped', 'on_hold'])
                ->exists(), 422, 'Student cannot be archived with an active queue entry.');

            $student->update([
                'status' => 'archived',
                'archive_reason' => $data['reason'],
                'archived_by' => auth()->id(),
                'archived_at' => now(),
            ]);
            Notification::create([
                'user_id' => $student->id,
                'type' => 'student_archived',
                'title' => 'Student Account Archived',
                'message' => 'Your student account was archived: ' . $data['reason'],
                'data' => ['reason' => $data['reason']],
            ]);
            $student->delete();

            return response()->json(['success' => true, 'message' => 'Student archived.']);
        }, 3);
    }

    public function restore($id)
    {
        return DB::transaction(function () use ($id) {
            $student = User::withTrashed()->where('role', 'student')->lockForUpdate()->findOrFail($id);
            abort_unless($student->status === 'archived' || $student->trashed(), 422, 'Student is not archived.');
            $student->restore();
            $student->update([
                'status' => null,
                'archive_reason' => null,
                'archived_by' => null,
                'archived_at' => null,
            ]);

            return response()->json(['success' => true, 'message' => 'Student restored.', 'data' => $student->fresh()]);
        }, 3);
    }

    /*
     * Delete a student for good, with the admin (Developer Tools) password.
     * Removes the account and every record tied to it: profiles, appointments,
     * check-ins, consultations, certificates, QR code, notifications and uploaded
     * files. Clinic records that only point at the student (medicine stock history)
     * stay and lose the link. One audit line under the nurse keeps who did it.
     */
    public function destroy(Request $request, $id)
    {
        $data = $request->validate(['password' => 'required|string|max:255'], [
            'password.required' => 'Enter the admin password.',
        ]);

        $adminPassword = (string) config('dev_tools.password');
        if ($adminPassword === '' || !hash_equals($adminPassword, (string) $data['password'])) {
            return response()->json([
                'success' => false,
                'message' => 'Incorrect admin password.',
                'errors' => ['password' => ['Incorrect admin password.']],
            ], 422);
        }

        $files = [];
        $deleted = DB::transaction(function () use ($id, &$files) {
            ClinicQueue::lock();
            $student = User::withTrashed()->where('role', 'student')->lockForUpdate()->findOrFail($id);

            abort_if(ClinicQueue::ordered()
                ->where('appointment_checkins.user_id', $student->id)
                ->whereIn('appointment_checkins.status', ['waiting', 'called', 'serving'])
                ->exists(), 422, 'This student is in the clinic queue right now. Finish or close the visit first.');

            $files = DB::table('student_attachments')->where('user_id', $student->id)->pluck('path')->filter()->all();

            $checkinIds = DB::table('appointment_checkins')->where('user_id', $student->id)->pluck('id');
            DB::table('nurse_visit_claims')->whereIn('checkin_id', $checkinIds)->delete();
            // Soft-deleting models: remove the rows for real. The rest go with the
            // user row (foreign keys with cascade).
            \App\Models\Consultation::withTrashed()->where('user_id', $student->id)->forceDelete();
            Appointment::withTrashed()->where('user_id', $student->id)->forceDelete();
            DB::table('appointment_checkins')->where('user_id', $student->id)->delete();
            foreach (['appointments', 'consultations', 'queue', 'students'] as $topic) NurseSync::changed($topic); // Bulk deletes skip model events.

            $label = trim("{$student->first_name} {$student->last_name}") . " ({$student->student_id})";
            $student->forceDelete();

            AuditLog::create([
                'user_id' => auth()->id(),
                'action' => 'student_deleted',
                'description' => "Student deleted with all records: {$label}",
                'ip_address' => request()->ip(),
            ]);

            return $label;
        }, 3);

        // Files are removed only after the database delete is saved.
        if ($files) {
            \Illuminate\Support\Facades\Storage::disk('local')->delete($files);
        }
        \Illuminate\Support\Facades\Cache::forget('nurse_dashboard_stats');

        return response()->json(['success' => true, 'message' => "Deleted {$deleted} and all their records."]);
    }

    /**
     * Archive a batch of students (either explicit IDs or all matching the active filter).
     */
    public function bulkArchive(Request $request)
    {
        $data = $request->validate([
            'reason' => 'required|string|max:500',
            'student_ids' => 'nullable|array',
            'student_ids.*' => 'string',
            'select_all_matching' => 'nullable|boolean',
            'filters' => 'nullable|array',
            'excluded_ids' => 'nullable|array',
            'excluded_ids.*' => 'string',
        ]);
        TextRules::check($data, ['reason' => TextRules::TEXT]);

        $result = DB::transaction(function () use ($request, $data) {
            ClinicQueue::lock();
            $targetIds = $this->resolveBulkTargetIds($request, false);
            if (empty($targetIds)) {
                return ['archived_count' => 0, 'skipped_count' => 0, 'skipped' => []];
            }

            $students = User::where('role', 'student')
                ->whereIn('id', $targetIds)
                ->lockForUpdate()
                ->get();

            $ids = $students->pluck('id')->all();
            $upcomingApptIds = Appointment::whereIn('user_id', $ids)
                ->whereIn('status', ['pending', 'approved'])
                ->whereDate('appointment_date', '>=', today('Asia/Manila')->toDateString())
                ->pluck('user_id')
                ->flip();

            $activeQueueIds = ClinicQueue::ordered()
                ->whereIn('appointment_checkins.user_id', $ids)
                ->whereIn('appointment_checkins.status', ['waiting', 'called', 'serving', 'skipped', 'on_hold'])
                ->pluck('appointment_checkins.user_id')
                ->flip();

            $archivedCount = 0;
            $skipped = [];
            $now = now();
            $actorId = auth()->id();
            $reason = trim($data['reason']);

            foreach ($students as $student) {
                $label = trim("{$student->first_name} {$student->last_name}") . ($student->student_id ? " ({$student->student_id})" : '');
                if ($student->status === 'archived' || $student->trashed()) {
                    $skipped[] = "{$label} — already archived";
                    continue;
                }
                if ($upcomingApptIds->has($student->id)) {
                    $skipped[] = "{$label} — has an upcoming appointment";
                    continue;
                }
                if ($activeQueueIds->has($student->id)) {
                    $skipped[] = "{$label} — currently in clinic queue";
                    continue;
                }

                $student->update([
                    'status' => 'archived',
                    'archive_reason' => $reason,
                    'archived_by' => $actorId,
                    'archived_at' => $now,
                ]);
                Notification::create([
                    'user_id' => $student->id,
                    'type' => 'student_archived',
                    'title' => 'Student Account Archived',
                    'message' => 'Your student account was archived: ' . $reason,
                    'data' => ['reason' => $reason],
                ]);
                $student->delete();
                $archivedCount++;
            }

            if ($archivedCount > 0) {
                AuditLog::create([
                    'user_id' => $actorId,
                    'action' => 'student_bulk_archived',
                    'description' => "Bulk archived {$archivedCount} student(s). Reason: {$reason}",
                    'ip_address' => request()->ip(),
                ]);
            }

            return [
                'archived_count' => $archivedCount,
                'skipped_count' => count($skipped),
                'skipped' => array_slice($skipped, 0, 10),
            ];
        }, 3);

        \Illuminate\Support\Facades\Cache::forget('nurse_dashboard_stats');

        if ($result['archived_count'] === 0) {
            $msg = $result['skipped_count'] > 0
                ? "No students were archived ({$result['skipped_count']} skipped due to upcoming appointments, active queue, or already archived)."
                : 'No eligible active students found to archive.';
            return response()->json(['success' => false, 'message' => $msg, 'data' => $result], 422);
        }

        $unit = $result['archived_count'] === 1 ? 'student' : 'students';
        $message = "Archived {$result['archived_count']} {$unit}.";
        if ($result['skipped_count'] > 0) {
            $message .= " {$result['skipped_count']} skipped (active appointment or queue).";
        }

        return response()->json(['success' => true, 'message' => $message, 'data' => $result]);
    }

    /**
     * Restore a batch of archived students.
     */
    public function bulkRestore(Request $request)
    {
        $request->validate([
            'student_ids' => 'nullable|array',
            'student_ids.*' => 'string',
            'select_all_matching' => 'nullable|boolean',
            'filters' => 'nullable|array',
            'excluded_ids' => 'nullable|array',
            'excluded_ids.*' => 'string',
        ]);

        $result = DB::transaction(function () use ($request) {
            $targetIds = $this->resolveBulkTargetIds($request, true);
            if (empty($targetIds)) {
                return ['restored_count' => 0, 'skipped_count' => 0];
            }

            $students = User::withTrashed()
                ->where('role', 'student')
                ->whereIn('id', $targetIds)
                ->lockForUpdate()
                ->get();

            $restoredCount = 0;
            $skippedCount = 0;

            foreach ($students as $student) {
                if ($student->status !== 'archived' && !$student->trashed()) {
                    $skippedCount++;
                    continue;
                }
                if ($student->trashed()) {
                    $student->restore();
                }
                $student->update([
                    'status' => null,
                    'archive_reason' => null,
                    'archived_by' => null,
                    'archived_at' => null,
                ]);
                $restoredCount++;
            }

            if ($restoredCount > 0) {
                AuditLog::create([
                    'user_id' => auth()->id(),
                    'action' => 'student_bulk_restored',
                    'description' => "Bulk restored {$restoredCount} archived student(s).",
                    'ip_address' => request()->ip(),
                ]);
            }

            return ['restored_count' => $restoredCount, 'skipped_count' => $skippedCount];
        }, 3);

        \Illuminate\Support\Facades\Cache::forget('nurse_dashboard_stats');

        if ($result['restored_count'] === 0) {
            return response()->json(['success' => false, 'message' => 'No archived students found to restore.', 'data' => $result], 422);
        }

        $unit = $result['restored_count'] === 1 ? 'student' : 'students';
        return response()->json(['success' => true, 'message' => "Restored {$result['restored_count']} {$unit}.", 'data' => $result]);
    }

    /**
     * Permanently delete a batch of students (requires admin password).
     */
    public function bulkDelete(Request $request)
    {
        $data = $request->validate([
            'password' => 'required|string|max:255',
            'student_ids' => 'nullable|array',
            'student_ids.*' => 'string',
            'select_all_matching' => 'nullable|boolean',
            'filters' => 'nullable|array',
            'excluded_ids' => 'nullable|array',
            'excluded_ids.*' => 'string',
        ], [
            'password.required' => 'Enter the admin password.',
        ]);

        $adminPassword = (string) config('dev_tools.password');
        if ($adminPassword === '' || !hash_equals($adminPassword, (string) $data['password'])) {
            return response()->json([
                'success' => false,
                'message' => 'Incorrect admin password.',
                'errors' => ['password' => ['Incorrect admin password.']],
            ], 422);
        }

        $filesToDelete = [];
        $result = DB::transaction(function () use ($request, &$filesToDelete) {
            ClinicQueue::lock();
            $targetIds = $this->resolveBulkTargetIds($request, true);
            if (empty($targetIds)) {
                return ['deleted_count' => 0, 'skipped_count' => 0, 'skipped' => []];
            }

            $students = User::withTrashed()
                ->where('role', 'student')
                ->whereIn('id', $targetIds)
                ->lockForUpdate()
                ->get();

            $ids = $students->pluck('id')->all();
            $inQueueIds = ClinicQueue::ordered()
                ->whereIn('appointment_checkins.user_id', $ids)
                ->whereIn('appointment_checkins.status', ['waiting', 'called', 'serving'])
                ->pluck('appointment_checkins.user_id')
                ->flip();

            $eligibleIds = [];
            $labels = [];
            $skipped = [];

            foreach ($students as $student) {
                $label = trim("{$student->first_name} {$student->last_name}") . ($student->student_id ? " ({$student->student_id})" : '');
                if ($inQueueIds->has($student->id)) {
                    $skipped[] = "{$label} — currently in clinic queue";
                    continue;
                }
                $eligibleIds[] = $student->id;
                $labels[] = $label;
            }

            if (!empty($eligibleIds)) {
                $filesToDelete = DB::table('student_attachments')->whereIn('user_id', $eligibleIds)->pluck('path')->filter()->all();
                $checkinIds = DB::table('appointment_checkins')->whereIn('user_id', $eligibleIds)->pluck('id');
                if ($checkinIds->isNotEmpty()) {
                    DB::table('nurse_visit_claims')->whereIn('checkin_id', $checkinIds)->delete();
                }
                \App\Models\Consultation::withTrashed()->whereIn('user_id', $eligibleIds)->forceDelete();
                Appointment::withTrashed()->whereIn('user_id', $eligibleIds)->forceDelete();
                DB::table('appointment_checkins')->whereIn('user_id', $eligibleIds)->delete();
                User::withTrashed()->whereIn('id', $eligibleIds)->forceDelete();
                foreach (['appointments', 'consultations', 'queue', 'students'] as $topic) NurseSync::changed($topic); // Bulk deletes skip model events.

                $sample = implode(', ', array_slice($labels, 0, 5));
                if (count($labels) > 5) {
                    $sample .= ' and ' . (count($labels) - 5) . ' more';
                }
                AuditLog::create([
                    'user_id' => auth()->id(),
                    'action' => 'student_bulk_deleted',
                    'description' => 'Bulk deleted ' . count($eligibleIds) . " student(s) with all records: {$sample}",
                    'ip_address' => request()->ip(),
                ]);
            }

            return [
                'deleted_count' => count($eligibleIds),
                'skipped_count' => count($skipped),
                'skipped' => array_slice($skipped, 0, 10),
            ];
        }, 3);

        if (!empty($filesToDelete)) {
            \Illuminate\Support\Facades\Storage::disk('local')->delete($filesToDelete);
        }
        \Illuminate\Support\Facades\Cache::forget('nurse_dashboard_stats');

        if ($result['deleted_count'] === 0) {
            $msg = $result['skipped_count'] > 0
                ? "No students were deleted ({$result['skipped_count']} skipped because they are currently in the clinic queue)."
                : 'No students found to delete.';
            return response()->json(['success' => false, 'message' => $msg, 'data' => $result], 422);
        }

        $unit = $result['deleted_count'] === 1 ? 'student' : 'students';
        $message = "Deleted {$result['deleted_count']} {$unit} and all their records.";
        if ($result['skipped_count'] > 0) {
            $message .= " {$result['skipped_count']} skipped (currently in clinic queue).";
        }

        return response()->json(['success' => true, 'message' => $message, 'data' => $result]);
    }

    public function healthProfile($id)
    {
        $student = User::withTrashed()->where('role', 'student')->with('healthProfile')->findOrFail($id);
        return response()->json(['success' => true, 'data' => $student->healthProfile]);
    }

    public function updateMedicalRecord(Request $request, $id)
    {
        $data = $request->validate([
            'medical_history' => 'nullable|array',
            'medical_history.*' => 'string|max:255',
            'medications' => 'nullable|string|max:5000',
        ]);

        return DB::transaction(function () use ($data, $id) {
            $student = User::where('role', 'student')->findOrFail($id);
            $profile = HealthProfile::firstOrNew(['user_id' => $student->id]);
            TextRules::check($data, ['medical_history' => TextRules::TEXT, 'medications' => TextRules::TEXT], $profile);
            $before = [
                'medical_history' => $profile->medical_history,
                'medications' => $profile->medications,
            ];
            $profile->fill($data);
            $profile->save();

            AuditLog::create([
                'user_id' => auth()->id(),
                'action' => 'medical_record_updated',
                'description' => 'Updated medical history and/or medications for student ' . $student->id . ' from ' . json_encode($before) . ' to ' . json_encode([
                    'medical_history' => $profile->medical_history,
                    'medications' => $profile->medications,
                ]),
                'ip_address' => request()->ip(),
            ]);

            return response()->json(['success' => true, 'data' => $profile->fresh(), 'message' => 'Medical record updated.']);
        }, 3);
    }

    public function appointments($id)
    {
        $appointments = \App\Models\Appointment::where('user_id', $id)
            ->orderBy('appointment_date', 'desc')->get();
        return response()->json(['success' => true, 'data' => $appointments]);
    }

    public function consultations($id)
    {
        $consultations = \App\Models\Consultation::where('user_id', $id)
            ->with('nurse:id,first_name,last_name')
            ->orderBy('created_at', 'desc')->get();
        return response()->json(['success' => true, 'data' => $consultations]);
    }

    public function emergencyEncounters($id)
    {
        $encounters = \App\Models\EmergencyEncounter::with('nurse:id,first_name,last_name')
            ->where('user_id', $id)->latest('incident_datetime')->get();
        return response()->json(['success' => true, 'data' => $encounters]);
    }

    public function clinicHistory(Request $request, $id)
    {
        User::withTrashed()->where('role', 'student')->findOrFail($id);
        return response()->json([
            'success' => true,
            'data' => app(\App\Services\ClinicHistory::class)->forStudent($id, false, $request->boolean('include_archived')),
        ]);
    }

    /**
     * Batch-released clinic documents (e.g. Medical Clearances) that include this student.
     */
    public function issuedDocuments($id)
    {
        $student = User::withTrashed()->where('role', 'student')->findOrFail($id);

        $normalize = static fn (string $v): string => preg_replace('/\s+/', ' ', strtolower(trim($v))) ?? '';
        $studentId = strtoupper(trim((string) $student->student_id));
        $firstLast = $normalize(trim($student->first_name . ' ' . $student->last_name));
        $fullWithMiddle = $normalize(trim(implode(' ', array_filter([$student->first_name, $student->middle_name, $student->last_name]))));
        $lastFirst = $normalize(trim($student->last_name . ', ' . $student->first_name));

        $batchDocs = [];
        if (\Illuminate\Support\Facades\Schema::hasTable('batch_documents')) {
            $batchDocs = \App\Models\BatchDocument::with('issuer:id,first_name,last_name')
                ->orderByDesc('issued_date')
                ->orderByDesc('created_at')
                ->get()
                ->filter(function ($doc) use ($studentId, $firstLast, $fullWithMiddle, $lastFirst, $normalize) {
                    $entries = is_array($doc->students) ? $doc->students : [];
                    foreach ($entries as $entry) {
                        if (is_array($entry)) {
                            $entryId = strtoupper(trim((string) ($entry['student_id'] ?? '')));
                            $entryName = $normalize((string) ($entry['name'] ?? ''));
                            if ($studentId !== '' && $entryId === $studentId) return true;
                            if ($entryName !== '' && ($entryName === $firstLast || $entryName === $fullWithMiddle || $entryName === $lastFirst)) return true;
                        } elseif (is_string($entry)) {
                            $entryName = $normalize($entry);
                            if ($entryName === $firstLast || $entryName === $fullWithMiddle || $entryName === $lastFirst) return true;
                            if ($studentId !== '' && str_contains(strtoupper($entry), $studentId)) return true;
                        }
                    }
                    return false;
                })
                ->map(fn ($doc) => [
                    'id' => $doc->id,
                    'type' => $doc->type,
                    'title' => $doc->title ?: 'Batch Medical Clearance',
                    'fields' => $doc->fields ?? [],
                    'students' => $doc->students ?? [],
                    'issued_date' => $doc->issued_date?->toDateString() ?? $doc->created_at?->toDateString(),
                    'created_at' => $doc->created_at?->toIso8601String(),
                    'issuer_name' => $doc->issuer ? trim($doc->issuer->first_name . ' ' . $doc->issuer->last_name) : 'Clinic Staff',
                ])
                ->values()
                ->all();
        }

        return response()->json([
            'success' => true,
            'data' => [
                'batch_documents' => $batchDocs,
            ],
        ]);
    }
}
