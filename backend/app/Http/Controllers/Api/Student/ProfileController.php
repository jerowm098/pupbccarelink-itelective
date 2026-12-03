<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Mail\EmailChangeOtpMail;
use App\Models\StudentProfile;
use App\Models\User;
use App\Services\AvatarStore;
use App\Support\ClinicSettings;
use App\Support\RegistrationAcademics;
use App\Support\TextRules;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    public function show()
    {
        $user = auth()->user()->load('profile');
        $profile = $this->profileData($user->profile);

        return response()->json([
            'success' => true,
            'data' => [
                'user' => $user,
                'profile' => $profile,
                'emergency_contact' => $this->emergencyContact($user),
                'allow_academic_updates' => ClinicSettings::allowAcademicUpdates(),
            ],
        ]);
    }

    public function update(Request $request)
    {
        $user = auth()->user()->load('profile', 'healthProfile');
        $allowAcademicUpdates = ClinicSettings::allowAcademicUpdates();

        $wantsYear = $request->has('year') && trim((string) $request->input('year')) !== '' && trim((string) $request->input('year')) !== (string) $user->year;
        $wantsSection = $request->has('section') && trim((string) $request->input('section')) !== '' && trim((string) $request->input('section')) !== (string) $user->section;
        if (($wantsYear || $wantsSection) && !$allowAcademicUpdates) {
            throw ValidationException::withMessages([
                'year' => ['Year level and section updates are currently closed. Ask the campus clinic during enrollment period.'],
            ]);
        }

        $rules = [
            'mobile_number' => ['required', 'string', 'max:20', 'regex:/^\+639\d{9}$/'],
            'address' => 'nullable|string|max:1000',
            'guardian_name' => ['nullable', 'string', 'max:255', 'regex:/^[\pL\s\-\'.]+$/u'],
            'guardian_relationship' => 'nullable|string|max:100',
            'guardian_contact' => ['nullable', 'string', 'max:20', 'regex:/^\+639\d{9}$/'],
        ];

        if ($allowAcademicUpdates && ($request->has('year') || $request->has('section'))) {
            $catalog = RegistrationAcademics::courses();
            $studentCourse = RegistrationAcademics::find($catalog, (string) ($user->course ?: $user->profile?->course));
            $allowedYears = $studentCourse ? RegistrationAcademics::yearsFor($studentCourse) : ['1st Year', '2nd Year', '3rd Year', '4th Year'];
            $selectedYear = trim((string) $request->input('year', $user->year));
            $allowedSections = $studentCourse ? RegistrationAcademics::sectionsFor($studentCourse, $selectedYear) : [];

            $rules['year'] = $allowedYears
                ? ['sometimes', 'required', 'string', 'max:20', Rule::in($allowedYears)]
                : ['sometimes', 'required', 'string', 'max:20'];
            $rules['section'] = $allowedSections
                ? ['sometimes', 'required', 'string', 'max:20', Rule::in($allowedSections)]
                : ['sometimes', 'required', 'string', 'max:20'];
        }

        $data = $request->validate($rules, [
            'mobile_number.required' => 'Mobile number is required.',
            'mobile_number.regex' => 'Use +639XXXXXXXXX for your mobile number.',
            'guardian_name.string' => 'Enter a valid name.',
            'guardian_name.regex' => 'Enter a valid name.',
            'guardian_contact.regex' => 'Use +639XXXXXXXXX for the guardian contact.',
            'year.in' => 'Please select a valid year level for your academic program.',
            'section.in' => 'Please select a valid section for your academic program and year level.',
        ]);
        TextRules::check($data, ['address' => TextRules::TEXT], $user->profile);

        $mobile = self::canonicalPhone($data['mobile_number'] ?? ($user->profile?->mobile_number ?? $user->mobile_number));
        $guardian = array_key_exists('guardian_contact', $data) ? $data['guardian_contact'] : $user->profile?->guardian_contact;
        $mobileChanged = array_key_exists('mobile_number', $data)
            && ($mobile !== self::canonicalPhone($user->mobile_number)
                || ($user->profile?->mobile_number !== null && $mobile !== self::canonicalPhone($user->profile->mobile_number)));
        $guardianChanged = array_key_exists('guardian_contact', $data)
            && self::canonicalPhone($guardian) !== self::canonicalPhone($user->profile?->guardian_contact);
        $savedContact = $user->healthProfile?->emergency_phone ?? $user->profile?->guardian_contact;
        if (($mobileChanged || $guardianChanged) && $mobile !== null
            && ($mobile === self::canonicalPhone($guardian)
                || ($mobileChanged && $mobile === self::canonicalPhone($savedContact)))) {
            throw ValidationException::withMessages(['guardian_contact' => ['Emergency contact number must be different from your mobile number.']]);
        }

        $userUpdates = [
            'mobile_number' => $data['mobile_number'] ?? $user->mobile_number,
        ];
        if ($allowAcademicUpdates) {
            if (array_key_exists('year', $data)) {
                $userUpdates['year'] = $data['year'];
            }
            if (array_key_exists('section', $data)) {
                $userUpdates['section'] = $data['section'];
            }
        }
        $user->update($userUpdates);

        $profileUpdates = array_filter([
                'mobile_number' => $data['mobile_number'] ?? null,
                'address' => $data['address'] ?? null,
                'guardian_name' => $data['guardian_name'] ?? null,
                'guardian_relationship' => $data['guardian_relationship'] ?? null,
                'guardian_contact' => $data['guardian_contact'] ?? null,
                'year' => $allowAcademicUpdates && array_key_exists('year', $data) ? $data['year'] : null,
                'section' => $allowAcademicUpdates && array_key_exists('section', $data) ? $data['section'] : null,
            ], static fn ($value) => $value !== null);
        // An explicitly blank optional contact clears the saved value.
        // Omitting the field preserves it for older clients.
        if (array_key_exists('guardian_contact', $data)) {
            $profileUpdates['guardian_contact'] = $data['guardian_contact'];
        }
        $profile = StudentProfile::updateOrCreate(['user_id' => $user->id], $profileUpdates);

        return response()->json([
            'success' => true,
            'message' => 'Profile updated successfully.',
            'data' => [
                'user' => $user->fresh()->load('profile'),
                'profile' => $this->profileData($profile->fresh()),
                'allow_academic_updates' => $allowAcademicUpdates,
            ],
        ]);
    }

    private static function canonicalPhone(?string $phone): ?string
    {
        if (preg_match('/^639[0-9]{9}$/', (string) $phone)) return '+' . $phone;
        return preg_match('/^\+639[0-9]{9}$/', (string) $phone) ? $phone : null;
    }

    public function uploadAvatar(Request $request)
    {
        $request->validate([
            'avatar' => 'required|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $user = auth()->user();
        $profile = StudentProfile::firstOrCreate(['user_id' => $user->id]);

        $previous = $profile->profile_picture;
        $path = AvatarStore::store($request->file('avatar'));
        $profile->update(['profile_picture' => $path]);
        AvatarStore::delete($previous);

        return response()->json([
            'success' => true,
            'message' => 'Profile picture updated successfully.',
            'data' => [
                'profile_picture' => AvatarStore::url($path),
            ],
        ]);
    }

    // Public: <img> tags cannot send the bearer token. Names are random hashes.
    public function avatar(string $path)
    {
        return AvatarStore::response(AvatarStore::DIRECTORY . '/' . $path);
    }

    private const EMAIL_OTP_MINUTES = 10;

    // Step 1: check the password, then send a code to the new address.
    public function requestEmailOtp(Request $request)
    {
        $user = auth()->user();
        $request->merge(['email' => strtolower(trim((string) $request->input('email')))]);
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'password' => ['required', 'string'],
        ]);
        if (!Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['password' => ['Your current password is incorrect.']]);
        }
        if ($data['email'] === strtolower((string) $user->email)) {
            throw ValidationException::withMessages(['email' => ['This is already your email address.']]);
        }

        $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        Cache::put($this->emailOtpKey($user->id), [
            'email' => $data['email'],
            'otp_hash' => Hash::make($otp),
            'attempts' => 0,
        ], now()->addMinutes(self::EMAIL_OTP_MINUTES));

        try {
            Mail::to($data['email'])->send(new EmailChangeOtpMail($user, $otp));
        } catch (\Throwable $e) {
            Cache::forget($this->emailOtpKey($user->id));
            Log::error('Email change code failed to send.', ['user_id' => $user->id, 'error' => $e->getMessage()]);
            return response()->json(['success' => false, 'message' => 'We could not send the code. Please try again later.'], 503);
        }

        return response()->json([
            'success' => true,
            'message' => 'We sent a 6-digit code to ' . $data['email'] . '. It is valid for ' . self::EMAIL_OTP_MINUTES . ' minutes.',
        ]);
    }

    // Step 2: the code from the new inbox confirms the change.
    public function updateEmail(Request $request)
    {
        $user = auth()->user();
        $data = $request->validate(['otp' => ['required', 'digits:6']]);
        $key = $this->emailOtpKey($user->id);
        $pending = Cache::get($key);
        if (!$pending) {
            throw ValidationException::withMessages(['otp' => ['The code has expired. Please request a new one.']]);
        }
        if (!Hash::check($data['otp'], $pending['otp_hash'])) {
            // Five wrong tries cancel the code.
            $pending['attempts']++;
            $tooMany = $pending['attempts'] >= 5;
            $tooMany ? Cache::forget($key) : Cache::put($key, $pending, now()->addMinutes(self::EMAIL_OTP_MINUTES));
            throw ValidationException::withMessages(['otp' => [$tooMany ? 'Too many incorrect codes. Please request a new one.' : 'The code is incorrect.']]);
        }
        Cache::forget($key);
        // Someone may have taken the address while the code was pending.
        if (User::where('email', $pending['email'])->where('id', '!=', $user->id)->exists()) {
            throw ValidationException::withMessages(['otp' => ['This email address is already in use.']]);
        }

        $user->update(['email' => $pending['email']]);
        return response()->json(['success' => true, 'message' => 'Email updated successfully.', 'data' => ['email' => $user->email]]);
    }

    private function emailOtpKey(string $userId): string
    {
        return 'student-email-change:' . $userId;
    }

    private function emergencyContact($user): array
    {
        $health = $user->healthProfile()->first(['emergency_name', 'emergency_relationship', 'emergency_phone']);
        if ($health) {
            return ['name' => $health->emergency_name, 'relationship' => $health->emergency_relationship,
                'phone' => $health->emergency_phone, 'source' => 'health_profile'];
        }
        // Preserve older contacts for accounts that have no health profile yet.
        return ['name' => $user->profile->guardian_name ?? null, 'relationship' => $user->profile->guardian_relationship ?? null,
            'phone' => $user->profile->guardian_contact ?? null, 'source' => 'legacy'];
    }

    public function removeAvatar()
    {
        $profile = StudentProfile::where('user_id', auth()->id())->first();

        if ($profile?->profile_picture) {
            AvatarStore::delete($profile->profile_picture);
            $profile->update(['profile_picture' => null]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Profile picture removed.',
            'data' => [
                'profile_picture' => null,
            ],
        ]);
    }

    private function profileData(?StudentProfile $profile): ?array
    {
        if (!$profile) {
            return null;
        }

        $data = $profile->toArray();

        if ($profile->profile_picture) {
            $data['profile_picture'] = AvatarStore::url($profile->profile_picture);
        }

        return $data;
    }
}
