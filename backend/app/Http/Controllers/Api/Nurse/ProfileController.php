<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;

class ProfileController extends Controller
{
    public function update(Request $request)
    {
        $data = $request->validate([
            'first_name' => ['required', 'string', 'max:100', 'regex:/^[\pL\s\-\'.]+$/u'],
            'last_name' => ['required', 'string', 'max:100', 'regex:/^[\pL\s\-\'.]+$/u'],
        ], [
            'first_name.required' => 'First name is required.',
            'first_name.regex' => 'First name may contain letters, spaces, apostrophes, periods, and hyphens only.',
            'last_name.required' => 'Last name is required.',
            'last_name.regex' => 'Last name may contain letters, spaces, apostrophes, periods, and hyphens only.',
        ]);
        $request->user()->update($data);
        return response()->json(['success' => true, 'data' => $request->user()->fresh(), 'message' => 'Profile updated.']);
    }

    /**
     * On duty / Off duty switch from the nurse account menu.
     */
    public function updateDutyStatus(Request $request)
    {
        $data = $request->validate(['on_duty' => 'required|boolean']);
        $user = $request->user();
        $user->forceFill(['on_duty' => (bool) $data['on_duty']])->save();

        return response()->json([
            'success' => true,
            'data' => $user->fresh(),
            'message' => $data['on_duty'] ? 'You are now on duty.' : 'You are now off duty.',
        ]);
    }

    /**
     * Get the authenticated nurse's (or active on-duty staff profile's) e-signature.
     */
    public function getEsignature(Request $request)
    {
        $user = $request->user();
        $staff = \App\Models\ClinicStaffProfile::onDuty();

        $type = $staff?->esignature_type ?? $user->esignature_type;
        $data = $staff?->esignature_data ?? $user->esignature_data;
        $updatedAt = $staff?->esignature_updated_at ?? $user->esignature_updated_at;

        return response()->json([
            'success' => true,
            'data' => [
                'type' => $type,
                'data' => $data,
                'updated_at' => $updatedAt?->toIso8601String(),
                'staff_profile_id' => $staff?->id,
                'staff_name' => $staff?->full_name ?? trim($user->first_name . ' ' . $user->last_name),
            ],
        ]);
    }

    /**
     * Save drawn (base64 PNG/JPEG/WebP data URL) or typed e-signature for the nurse portal.
     */
    public function updateEsignature(Request $request)
    {
        $validated = $request->validate([
            'type' => 'required|string|in:draw,text',
            'data' => 'required|string|max:450000',
            'staff_profile_id' => 'nullable|uuid',
        ]);

        $type = $validated['type'];
        $raw = trim($validated['data']);

        if ($type === 'draw') {
            abort_unless(
                preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=\r\n]+$/', $raw) === 1,
                422,
                'Invalid signature image format. Please draw your signature on the pad.'
            );
            $payload = preg_replace('/\s+/', '', $raw);
        } else {
            $payload = trim(strip_tags($raw));
            abort_if($payload === '' || mb_strlen($payload) > 120, 422, 'Typed signature must be between 1 and 120 characters.');
        }

        $now = now();
        $user = $request->user();
        $user->forceFill([
            'esignature_type' => $type,
            'esignature_data' => $payload,
            'esignature_updated_at' => $now,
        ])->save();

        $staff = ! empty($validated['staff_profile_id'])
            ? \App\Models\ClinicStaffProfile::find($validated['staff_profile_id'])
            : \App\Models\ClinicStaffProfile::onDuty();

        if ($staff) {
            $staff->forceFill([
                'esignature_type' => $type,
                'esignature_data' => $payload,
                'esignature_updated_at' => $now,
            ])->save();
        }

        \App\Models\AuditLog::create([
            'user_id' => $user->id,
            'action' => 'nurse_esignature_updated',
            'description' => "Updated nurse e-signature ({$type})" . ($staff ? " for {$staff->full_name}" : ''),
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'E-signature saved successfully.',
            'data' => [
                'type' => $type,
                'data' => $payload,
                'updated_at' => $now->toIso8601String(),
                'staff_profile_id' => $staff?->id,
                'staff_name' => $staff?->full_name ?? trim($user->first_name . ' ' . $user->last_name),
            ],
        ]);
    }

    /**
     * Clear saved e-signature.
     */
    public function deleteEsignature(Request $request)
    {
        $user = $request->user();
        $user->forceFill([
            'esignature_type' => null,
            'esignature_data' => null,
            'esignature_updated_at' => null,
        ])->save();

        $staff = \App\Models\ClinicStaffProfile::onDuty();
        if ($staff) {
            $staff->forceFill([
                'esignature_type' => null,
                'esignature_data' => null,
                'esignature_updated_at' => null,
            ])->save();
        }

        \App\Models\AuditLog::create([
            'user_id' => $user->id,
            'action' => 'nurse_esignature_removed',
            'description' => 'Removed nurse e-signature.',
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'E-signature removed.',
            'data' => [
                'type' => null,
                'data' => null,
                'updated_at' => null,
            ],
        ]);
    }
}
