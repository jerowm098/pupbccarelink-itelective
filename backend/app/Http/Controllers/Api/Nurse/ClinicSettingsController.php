<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ClinicStaffProfile;
use App\Models\ClinicSymptomRemedy;
use App\Models\User;
use App\Support\ClinicSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ClinicSettingsController extends Controller
{
    /**
     * Split a full name ("Paul Vincent Vierneza") into [first_name, last_name]
     * and keep the logged-in nurse User record in sync with the active On-Duty staff.
     */
    private function syncNurseUserWithOnDuty(?User $user): ?User
    {
        if (!$user || $user->role !== 'nurse') {
            return $user;
        }

        $onDuty = ClinicStaffProfile::onDuty();
        if (!$onDuty || trim((string) $onDuty->full_name) === '') {
            return $user;
        }

        $parts = preg_split('/\s+/', trim($onDuty->full_name)) ?: [];
        $lastName = count($parts) > 1 ? array_pop($parts) : '';
        $firstName = implode(' ', $parts) ?: $onDuty->full_name;

        if ($user->first_name !== $firstName || $user->last_name !== $lastName) {
            $user->forceFill([
                'first_name' => $firstName,
                'last_name' => $lastName,
            ])->save();
        }

        $fresh = $user->fresh();
        if ($fresh) {
            $fresh->setAttribute('license_number', $onDuty->license_number ?: null);
            $fresh->setAttribute('role_title', $onDuty->role_title ?: 'Campus Nurse');
            $fresh->setAttribute('esignature_type', $onDuty->esignature_type ?: null);
            $fresh->setAttribute('esignature_data', $onDuty->esignature_data ?: null);
        }

        return $fresh;
    }

    /**
     * Validate and normalize optional drawn or typed e-signature payload for a staff profile.
     *
     * @return array<string, mixed>
     */
    private function extractStaffEsignatureFields(array $data): array
    {
        if (!empty($data['clear_esignature'])) {
            return [
                'esignature_type' => null,
                'esignature_data' => null,
                'esignature_updated_at' => null,
            ];
        }

        $type = $data['esignature_type'] ?? null;
        $raw = isset($data['esignature_data']) ? trim((string) $data['esignature_data']) : '';
        if (!$type || $raw === '') {
            return [];
        }

        if ($type === 'draw') {
            if (preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=\r\n]+$/', $raw) !== 1) {
                throw ValidationException::withMessages([
                    'esignature_data' => 'Invalid signature image format. Please draw the signature on the pad.',
                ]);
            }
            $payload = preg_replace('/\s+/', '', $raw);
        } else {
            $payload = trim(strip_tags($raw));
            if ($payload === '' || mb_strlen($payload) > 120) {
                throw ValidationException::withMessages([
                    'esignature_data' => 'Typed signature must be between 1 and 120 characters.',
                ]);
            }
        }

        return [
            'esignature_type' => $type,
            'esignature_data' => $payload,
            'esignature_updated_at' => now(),
        ];
    }

    public function general(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => ClinicSettings::general(),
        ]);
    }

    public function updateGeneral(Request $request): JsonResponse
    {
        $data = $request->validate([
            'allow_academic_updates' => 'sometimes|boolean',
            'email_notifications' => 'sometimes|boolean',
            'appointment_alerts' => 'sometimes|boolean',
        ]);

        $userId = auth()->id();

        if (array_key_exists('allow_academic_updates', $data)) {
            ClinicSettings::setBool(
                ClinicSettings::ALLOW_ACADEMIC_UPDATES,
                (bool) $data['allow_academic_updates'],
                $userId
            );
        }
        if (array_key_exists('email_notifications', $data)) {
            ClinicSettings::setBool(
                ClinicSettings::EMAIL_NOTIFICATIONS,
                (bool) $data['email_notifications'],
                $userId
            );
        }
        if (array_key_exists('appointment_alerts', $data)) {
            ClinicSettings::setBool(
                ClinicSettings::APPOINTMENT_ALERTS,
                (bool) $data['appointment_alerts'],
                $userId
            );
        }

        return response()->json([
            'success' => true,
            'message' => 'Settings updated.',
            'data' => ClinicSettings::general(),
        ]);
    }

    public function staffIndex(Request $request): JsonResponse
    {
        ClinicStaffProfile::ensureDefaultExists($request->user());
        $syncedUser = $this->syncNurseUserWithOnDuty($request->user());

        return response()->json([
            'success' => true,
            'data' => ClinicStaffProfile::orderBy('created_at')->get(),
            'user' => $syncedUser,
        ]);
    }

    // A nurse name (case-insensitive, trimmed) or a license number belongs to one profile only.
    // On edit only a changed value is checked, so profiles that are already duplicates can still be saved.
    private function rejectDuplicateStaff(array $data, ?ClinicStaffProfile $profile = null): void
    {
        $errors = [];
        $name = mb_strtolower(trim($data['full_name']));
        if ((!$profile || $name !== mb_strtolower(trim((string) $profile->full_name)))
            && ClinicStaffProfile::whereRaw('LOWER(TRIM(full_name)) = ?', [$name])->exists()) {
            $errors['full_name'] = 'A nurse with this name already exists.';
        }
        $license = trim((string) ($data['license_number'] ?? ''));
        if ($license !== '' && (!$profile || $license !== trim((string) $profile->license_number))
            && ClinicStaffProfile::whereRaw('TRIM(license_number) = ?', [$license])->exists()) {
            $errors['license_number'] = 'A nurse with this license number already exists.';
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }
    }

    public function staffStore(Request $request): JsonResponse
    {
        $data = $request->validate([
            'full_name' => ['required', 'string', 'max:150', 'regex:/^[\pL\s\-\'.]+$/u'],
            'role_title' => ['nullable', 'string', 'max:100'],
            'clinic_name' => ['nullable', 'string', 'max:150'],
            'room' => ['nullable', 'string', 'max:60'],
            'license_number' => ['nullable', 'string', 'max:64'],
            'is_on_duty' => ['sometimes', 'boolean'],
            'esignature_type' => ['nullable', 'string', 'in:draw,text'],
            'esignature_data' => ['nullable', 'string', 'max:450000'],
        ], [
            'full_name.required' => 'Staff name is required.',
            'full_name.regex' => 'Name may contain letters, spaces, apostrophes, periods, and hyphens only.',
        ]);
        $this->rejectDuplicateStaff($data);
        $esignFields = $this->extractStaffEsignatureFields($data);

        $profile = DB::transaction(function () use ($data, $esignFields) {
            $hasAny = ClinicStaffProfile::query()->exists();
            $makeOnDuty = !$hasAny || (bool) ($data['is_on_duty'] ?? false);

            if ($makeOnDuty) {
                ClinicStaffProfile::query()->update(['is_on_duty' => false]);
            }

            return ClinicStaffProfile::create(array_merge([
                'full_name' => trim($data['full_name']),
                'role_title' => trim((string) ($data['role_title'] ?? '')) ?: 'Campus Nurse',
                'clinic_name' => trim((string) ($data['clinic_name'] ?? '')) ?: 'Campus Clinic · Medical Clinic',
                'room' => trim((string) ($data['room'] ?? '')) ?: 'Room 101',
                'license_number' => trim((string) ($data['license_number'] ?? '')) ?: null,
                'is_on_duty' => $makeOnDuty,
            ], $esignFields));
        });

        $syncedUser = $this->syncNurseUserWithOnDuty($request->user());

        return response()->json([
            'success' => true,
            'message' => 'Nurse profile added.',
            'data' => $profile,
            'profiles' => ClinicStaffProfile::orderBy('created_at')->get(),
            'user' => $syncedUser,
        ], 201);
    }

    public function staffUpdate(Request $request, string $id): JsonResponse
    {
        $profile = ClinicStaffProfile::findOrFail($id);

        $data = $request->validate([
            'full_name' => ['required', 'string', 'max:150', 'regex:/^[\pL\s\-\'.]+$/u'],
            'role_title' => ['nullable', 'string', 'max:100'],
            'clinic_name' => ['nullable', 'string', 'max:150'],
            'room' => ['nullable', 'string', 'max:60'],
            'license_number' => ['nullable', 'string', 'max:64'],
            'is_on_duty' => ['sometimes', 'boolean'],
            'esignature_type' => ['nullable', 'string', 'in:draw,text'],
            'esignature_data' => ['nullable', 'string', 'max:450000'],
            'clear_esignature' => ['sometimes', 'boolean'],
        ], [
            'full_name.required' => 'Staff name is required.',
            'full_name.regex' => 'Name may contain letters, spaces, apostrophes, periods, and hyphens only.',
        ]);
        $this->rejectDuplicateStaff($data, $profile);
        $esignFields = $this->extractStaffEsignatureFields($data);

        DB::transaction(function () use ($profile, $data, $esignFields) {
            if (!empty($data['is_on_duty'])) {
                ClinicStaffProfile::where('id', '!=', $profile->id)->update(['is_on_duty' => false]);
            }

            $profile->update(array_merge([
                'full_name' => trim($data['full_name']),
                'role_title' => trim((string) ($data['role_title'] ?? '')) ?: 'Campus Nurse',
                'clinic_name' => trim((string) ($data['clinic_name'] ?? '')) ?: 'Campus Clinic · Medical Clinic',
                'room' => trim((string) ($data['room'] ?? '')) ?: 'Room 101',
                'license_number' => array_key_exists('license_number', $data) ? (trim((string) $data['license_number']) ?: null) : $profile->license_number,
                'is_on_duty' => array_key_exists('is_on_duty', $data) ? (bool) $data['is_on_duty'] : $profile->is_on_duty,
            ], $esignFields));
        });

        $syncedUser = $this->syncNurseUserWithOnDuty($request->user());

        return response()->json([
            'success' => true,
            'message' => 'Nurse profile updated.',
            'data' => $profile->fresh(),
            'profiles' => ClinicStaffProfile::orderBy('created_at')->get(),
            'user' => $syncedUser,
        ]);
    }

    public function staffSetOnDuty(Request $request, string $id): JsonResponse
    {
        $profile = ClinicStaffProfile::findOrFail($id);

        DB::transaction(function () use ($profile) {
            ClinicStaffProfile::query()->update(['is_on_duty' => false]);
            $profile->update(['is_on_duty' => true]);
        });

        $syncedUser = $this->syncNurseUserWithOnDuty($request->user());

        return response()->json([
            'success' => true,
            'message' => $profile->full_name . ' is now on duty.',
            'data' => $profile->fresh(),
            'profiles' => ClinicStaffProfile::orderBy('created_at')->get(),
            'user' => $syncedUser,
        ]);
    }

    public function staffDestroy(Request $request, string $id): JsonResponse
    {
        $profile = ClinicStaffProfile::findOrFail($id);

        if (ClinicStaffProfile::query()->count() <= 1) {
            return response()->json([
                'success' => false,
                'message' => 'At least one clinic staff profile must remain.',
            ], 422);
        }

        DB::transaction(function () use ($profile) {
            $wasOnDuty = (bool) $profile->is_on_duty;
            $profile->delete();

            if ($wasOnDuty) {
                $next = ClinicStaffProfile::orderBy('created_at')->first();
                if ($next) {
                    $next->update(['is_on_duty' => true]);
                }
            }
        });

        $syncedUser = $this->syncNurseUserWithOnDuty($request->user());

        return response()->json([
            'success' => true,
            'message' => 'Nurse profile removed.',
            'profiles' => ClinicStaffProfile::orderBy('created_at')->get(),
            'user' => $syncedUser,
        ]);
    }

    /**
     * List all Nurse-Managed Chatbot Symptom Remedies.
     */
    public function chatbotRemediesIndex(): JsonResponse
    {
        ClinicSymptomRemedy::ensureDefaultsSeeded();

        $remedies = ClinicSymptomRemedy::orderBy('sort_order')->orderBy('name')->get();

        return response()->json([
            'success' => true,
            'data' => $remedies,
        ]);
    }

    /**
     * Add a new Nurse-Managed Symptom Remedy to the chatbot knowledge base.
     */
    public function chatbotRemediesStore(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:120',
            'tagalog_name' => 'nullable|string|max:120',
            'keywords' => 'nullable|string|max:1000',
            'remedy' => 'required|string|max:3000',
            'escalation_signs' => 'required|string|max:2000',
            'is_active' => 'sometimes|boolean',
            'is_nurse_verified' => 'sometimes|boolean',
        ]);

        $baseSlug = Str::slug($data['name'], '_') ?: 'symptom';
        $slug = $baseSlug;
        $suffix = 2;
        while (ClinicSymptomRemedy::where('slug', $slug)->exists()) {
            $slug = $baseSlug . '_' . $suffix++;
        }

        $nextOrder = ((int) ClinicSymptomRemedy::max('sort_order')) + 1;

        $remedy = ClinicSymptomRemedy::create([
            'slug' => $slug,
            'name' => trim($data['name']),
            'tagalog_name' => trim((string) ($data['tagalog_name'] ?? '')) ?: null,
            'keywords' => trim((string) ($data['keywords'] ?? '')) ?: null,
            'remedy' => trim($data['remedy']),
            'escalation_signs' => trim($data['escalation_signs']),
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : true,
            'is_nurse_verified' => array_key_exists('is_nurse_verified', $data) ? (bool) $data['is_nurse_verified'] : true,
            'sort_order' => $nextOrder,
            'updated_by' => auth()->id(),
        ]);

        AuditLog::create([
            'user_id' => auth()->id(),
            'action' => 'chatbot_remedy_created',
            'description' => "Added chatbot remedy for {$remedy->name}",
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'success' => true,
            'message' => "{$remedy->name} added to Chatbot Remedies.",
            'data' => $remedy,
        ], 201);
    }

    /**
     * Update a clinic symptom remedy and optionally mark it Nurse-Verified.
     */
    public function chatbotRemediesUpdate(Request $request, string $id): JsonResponse
    {
        $remedy = ClinicSymptomRemedy::findOrFail($id);

        $data = $request->validate([
            'name' => 'sometimes|required|string|max:120',
            'tagalog_name' => 'nullable|string|max:120',
            'keywords' => 'nullable|string|max:1000',
            'remedy' => 'sometimes|required|string|max:3000',
            'escalation_signs' => 'sometimes|required|string|max:2000',
            'is_active' => 'sometimes|boolean',
            'is_nurse_verified' => 'sometimes|boolean',
        ]);

        $remedy->fill($data);
        $remedy->updated_by = auth()->id();
        $remedy->save();

        AuditLog::create([
            'user_id' => auth()->id(),
            'action' => 'chatbot_remedy_updated',
            'description' => "Updated chatbot remedy for {$remedy->name} (verified=" . ($remedy->is_nurse_verified ? 'yes' : 'no') . ')',
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'success' => true,
            'message' => "{$remedy->name} remedy saved.",
            'data' => $remedy->fresh(),
        ]);
    }

    /**
     * Delete a clinic symptom remedy.
     */
    public function chatbotRemediesDestroy(Request $request, string $id): JsonResponse
    {
        $remedy = ClinicSymptomRemedy::findOrFail($id);
        $name = $remedy->name;
        $remedy->delete();

        AuditLog::create([
            'user_id' => auth()->id(),
            'action' => 'chatbot_remedy_deleted',
            'description' => "Deleted chatbot remedy for {$name}",
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'success' => true,
            'message' => "{$name} removed from Chatbot Remedies.",
        ]);
    }
}
