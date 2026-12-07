<?php

namespace App\Services;

use App\Mail\PasswordResetMail;
use App\Mail\VerifyEmail;
use App\Models\PasswordReset;
use App\Models\PendingRegistration;
use App\Models\User;
use App\Repositories\Contracts\UserRepositoryInterface;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PHPOpenSourceSaver\JWTAuth\Facades\JWTAuth;

class AuthService
{
    protected UserRepositoryInterface $userRepository;

    private const OTP_EXPIRY_MINUTES = 10;
    private const DUMMY_LOGIN_HASH = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';

    public function __construct(
        UserRepositoryInterface $userRepository
    ) {
        $this->userRepository = $userRepository;
    }

    protected function register(array $data): array
    {
        $user = $this->userRepository->create([
            'student_id' => $data['student_id'],
            'first_name' => $data['first_name'],
            'middle_name' => $data['middle_name'] ?? null,
            'last_name' => $data['last_name'],
            'email' => $data['email'],
            'password' => $data['password_hash'],
            'role' => 'student',
            'birthday' => $data['birthday'] ?? null,
            'gender' => isset($data['gender']) ? strtolower($data['gender']) : null,
            'course' => $data['course'] ?? null,
            'year' => $data['year'] ?? null,
            'section' => $data['section'] ?? null,
            'mobile_number' => $data['mobile_number'] ?? null,
            'email_verified_at' => now(),
            'status' => null,
        ]);

        $this->generateQRCode($user);

        return [
            'user' => $user,
            'message' => 'Registration successful. You can now login.',
        ];
    }

    public function requestRegistrationOtp(array $data): array
    {
        // Expired pending rows must not block a corrected re-registration.
        PendingRegistration::where('expires_at', '<', now())
            ->where(function ($query) use ($data) {
                $query->where('email', $data['email'])
                    ->orWhere('student_id', $data['student_id']);
            })
            ->delete();

        // When the clinic turns it on, only students on the school masterlist can register.
        // Checked before the duplicate checks, so "already registered" is only shown to
        // someone who already gave a matching Student ID and last name.
        \App\Support\Masterlist::assertCanRegister($data);

        // Archived (soft-deleted) accounts still hold their email and Student ID
        // in the unique indexes, so they count as registered too.
        if (User::withTrashed()->where('email', $data['email'])->exists()) {
            throw ValidationException::withMessages([
                'email' => 'This email is already registered.',
            ]);
        }

        if (User::withTrashed()->where('student_id', $data['student_id'])->exists()) {
            throw ValidationException::withMessages([
                'student_id' => 'This Student ID is already registered.',
            ]);
        }

        // A double tap of the same form within seconds: the first submission already saved
        // the registration and sent the code, so do not send a second code that would
        // make the first one invalid.
        if (PendingRegistration::where('email', $data['email'])
            ->where('created_at', '>=', now()->subSeconds(10))
            ->exists()
        ) {
            return [
                'message' => 'A registration is already pending for this email. Enter your code or use Resend verification code to continue with the original details.',
            ];
        }

        // Nothing is recorded as an account until the code is verified. A pending row is only
        // a draft, so a student who closed the code screen or made a typo can register again:
        // the old draft (same email or same Student ID) is replaced by the new details and a
        // fresh code is sent.
        PendingRegistration::where('email', $data['email'])
            ->orWhere('student_id', $data['student_id'])
            ->delete();

        $otp = $this->generateOtp();

        $data['password_hash'] = Hash::make($data['password']);

        unset(
            $data['password'],
            $data['password_confirmation']
        );

        try {
            $pending = PendingRegistration::create(
                [
                    'email' => $data['email'],
                    'student_id' => $data['student_id'],
                    'payload' => $data,
                    'otp_hash' => Hash::make($otp),
                    'expires_at' => now()->addMinutes(self::OTP_EXPIRY_MINUTES),
                ]
            );
        } catch (\Illuminate\Database\QueryException $e) {
            // Two submissions of the same form at the same moment (a double
            // tap, or a retry on a slow connection): the first one already
            // saved the registration and sent the code.
            if (!in_array((string) $e->getCode(), ['23000', '23505'], true)) {
                throw $e;
            }

            return [
                'message' => 'A registration is already pending for this email. Enter your code or use Resend verification code to continue with the original details.',
            ];
        }

        $mailUser = new User([
            'first_name' => $data['first_name'],
            'last_name' => $data['last_name'],
            'email' => $data['email'],
        ]);

        try {
            Mail::to($data['email'])
                ->send(
                    new VerifyEmail(
                        $mailUser,
                        $otp
                    )
                );
        } catch (\Throwable $e) {
            // Retain the pending record: a timeout does not prove delivery failed.
            \Log::error('Registration OTP email delivery was not confirmed.', $this->mailFailureContext($e));

            throw new \App\Exceptions\RegistrationDeliveryException(
                'Email delivery was not confirmed. Your registration is pending. Enter your code if received, or use Resend verification code to try again.'
            );
        }

        return [
            'message' =>
                'A 6-digit verification code was sent to your email. It is valid for ' .
                self::OTP_EXPIRY_MINUTES .
                ' minutes.',
        ];
    }

    // Sa resend, papalitan ang OTP hash kaya invalid na ang lumang code.
    public function resendRegistrationOtp(string $email): array
    {
        $pending = PendingRegistration::where('email', $email)->first();

        if (!$pending) {
            throw new \Exception(
                'No pending registration found for this email. Please register again.'
            );
        }

        $otp = $this->generateOtp();

        $pending->update([
            'otp_hash' => Hash::make($otp),
            'expires_at' => now()->addMinutes(self::OTP_EXPIRY_MINUTES),
        ]);

        $payload = $pending->payload;

        $mailUser = new User([
            'first_name' => $payload['first_name'] ?? '',
            'last_name' => $payload['last_name'] ?? '',
            'email' => $email,
        ]);

        try {
            Mail::to($email)
                ->send(
                    new VerifyEmail(
                        $mailUser,
                        $otp
                    )
                );
        } catch (\Throwable $e) {
            \Log::error(
                'Registration resend OTP email failed.',
                $this->mailFailureContext($e)
            );

            throw new \Exception(
                'We could not resend the verification code. Please try again later.'
            );
        }

        return [
            'message' =>
                'A new verification code was sent to your email. It is valid for ' .
                self::OTP_EXPIRY_MINUTES .
                ' minutes.',
        ];
    }

    public function verifyRegistration(string $email, string $otp): array
    {
        return DB::transaction(function () use ($email, $otp) {
            $pending = PendingRegistration::where('email', $email)
                ->lockForUpdate()
                ->first();

            if (!$pending) {
                throw new \Exception(
                    'No pending registration found. Please register again.'
                );
            }

            // I-compare ang expiry timestamp para tama ang expired-OTP error.
            if (
                !$pending->expires_at ||
                now()->greaterThanOrEqualTo(
                    Carbon::parse($pending->expires_at)
                )
            ) {
                throw new \Exception(
                    'Verification code has expired. Please request a new OTP.'
                );
            }

            $attemptKey = 'otp_attempts:register:' . $pending->id;
            if (!Hash::check($otp, $pending->otp_hash)) {
                $attempts = (int) \Illuminate\Support\Facades\Cache::get($attemptKey, 0) + 1;
                if ($attempts >= 5) {
                    \Illuminate\Support\Facades\Cache::forget($attemptKey);
                    $pending->delete();
                    throw new \Exception(
                        'Too many incorrect verification attempts. Please request a new OTP.'
                    );
                }
                \Illuminate\Support\Facades\Cache::put($attemptKey, $attempts, now()->addMinutes(self::OTP_EXPIRY_MINUTES));
                throw new \Exception(
                    'Invalid verification code.'
                );
            }
            \Illuminate\Support\Facades\Cache::forget($attemptKey);

            if (User::withTrashed()->where('email', $email)->exists()) {
                throw ValidationException::withMessages([
                    'email' => 'This email is already registered.',
                ]);
            }

            if (User::withTrashed()->where('student_id', $pending->student_id)->exists()) {
                throw ValidationException::withMessages([
                    'student_id' => 'This Student ID is already registered.',
                ]);
            }

            $user = $this->register(
                $pending->payload
            )['user'];

            $pending->delete();

            return [
                'user' => $user,
                'message' =>
                    'Registration successful. You can now login.',
            ];
        });
    }

    public function login(array $credentials): array
    {
        $user = User::withTrashed()
            ->where('role', 'student')
            ->where('student_id', $credentials['student_id'])
            ->first();

        // Unknown IDs still perform one password check, like archived IDs.
        if (!$user) {
            $this->verifyPassword($credentials['password'], self::DUMMY_LOGIN_HASH);
        }

        if ($user && $user->trashed() && $user->status === 'archived') {
            $this->verifyStudentLoginCredentials($user, $credentials);
            throw new \Symfony\Component\HttpKernel\Exception\HttpException(
                403,
                'Your student account has been archived. Please contact the clinic for assistance.'
            );
        }

        if (
            !$user ||
            $user->role !== 'student' ||
            in_array($user->status, ['inactive', 'archived'], true) ||
            $user->trashed()
        ) {
            throw new \Exception(
                'Invalid credentials.'
            );
        }

        $this->verifyStudentLoginCredentials($user, $credentials);

        $token = JWTAuth::fromUser($user);

        $ttl = JWTAuth::factory()
            ->getTTL();

        return [
            // The student shell reads the avatar from the stored user, so
            // include the profile (profile_picture) right at login.
            'user' => $user->load('profile'),
            'token' => $token,
            'token_type' => 'bearer',
            'expires_in' => $ttl * 60,
            'role' => $user->role,
        ];
    }

    private function verifyStudentLoginCredentials(User $user, array $credentials): void
    {
        $birthday = $user->birthday instanceof \DateTime
            ? $user->birthday->format('Y-m-d')
            : Carbon::parse($user->birthday)
                ->format('Y-m-d');

        $passwordMatches = $this->verifyPassword(
            $credentials['password'],
            $user->password
        );

        if (
            $birthday !==
            $credentials['birthday']
        ) {
            throw new \Exception(
                'Invalid birthday.'
            );
        }

        if (!$passwordMatches) {
            throw new \Exception(
                'Invalid password.'
            );
        }
    }

    public function nurseLogin(
        string $email,
        string $password
    ): array {
        $user = User::where(
            'email',
            $email
        )
            ->where(
                'role',
                'nurse'
            )
            ->first();

        $passwordValid = $this->verifyPassword(
            $password,
            $user ? $user->password : self::DUMMY_LOGIN_HASH
        );

        if (
            !$user ||
            in_array($user->status, ['inactive', 'archived'], true) ||
            !$passwordValid
        ) {
            throw new \Exception(
                'Invalid credentials.'
            );
        }

        $this->attachOnDutyStaffAttributes($user);

        $token = JWTAuth::fromUser($user);

        $ttl = JWTAuth::factory()
            ->getTTL();

        return [
            'user' => $user,
            'token' => $token,
            'token_type' => 'bearer',
            'expires_in' => $ttl * 60,
            'role' => $user->role,
        ];
    }

    // Sa resend, i-invalidate muna ang dating unused OTP.
    public function forgotPassword(array $data): array
    {
        $user = $this->userRepository
            ->findByEmail(
                $data['email']
            );

        if (!$user || (isset($data['account_type']) && $user->role !== $data['account_type'])) {
            throw new \Exception(
                'Email not found.'
            );
        }

        PasswordReset::where(
            'user_id',
            $user->id
        )
            ->where(
                'is_used',
                false
            )
            ->update([
                'is_used' => true,
            ]);

        $otp = $this->generateOtp();

        $reset = PasswordReset::create([
            'user_id' => $user->id,
            'otp_hash' => Hash::make($otp),
            'expires_at' => now()
                ->addMinutes(
                    self::OTP_EXPIRY_MINUTES
                ),
            'is_used' => false,
        ]);

        try {
            Mail::to($user->email)
                ->send(
                    new PasswordResetMail(
                        $user,
                        $otp
                    )
                );
        } catch (\Throwable $e) {
            \Log::error(
                'Password reset email failed.',
                $this->mailFailureContext($e)
            );

            $reset->update([
                'is_used' => true,
            ]);

            throw new \Exception(
                'We could not send the password reset code. Please try again later.'
            );
        }

        return [
            'message' =>
                'A password reset code was sent to your email. It is valid for ' .
                self::OTP_EXPIRY_MINUTES .
                ' minutes.',
        ];
    }

    public function verifyPasswordResetOtp(array $data): array
    {
        $user = $this->userRepository->findByEmail($data['email']);
        if (!$user || (isset($data['account_type']) && $user->role !== $data['account_type'])) {
            throw new \Exception('Email not found.');
        }

        $reset = PasswordReset::where('user_id', $user->id)
            ->where('is_used', false)
            ->latest('created_at')
            ->first();

        if (!$reset || !$reset->expires_at || !$reset->expires_at->isFuture()) {
            throw new \Exception('Password reset code has expired. Please request a new OTP.');
        }

        $attemptKey = 'otp_attempts:reset:' . $reset->id;
        if (!Hash::check($data['otp'], $reset->otp_hash)) {
            $attempts = (int) \Illuminate\Support\Facades\Cache::get($attemptKey, 0) + 1;
            if ($attempts >= 5) {
                \Illuminate\Support\Facades\Cache::forget($attemptKey);
                $reset->update(['is_used' => true]);
                throw new \Exception('Too many incorrect attempts. Please request a new password reset code.');
            }
            \Illuminate\Support\Facades\Cache::put($attemptKey, $attempts, now()->addMinutes(self::OTP_EXPIRY_MINUTES));
            throw new \Exception('Invalid password reset code.');
        }

        return ['message' => 'OTP verified. You may now choose a new password.'];
    }

    public function resetPassword(array $data): array
    {
        return DB::transaction(function () use ($data) {
            $user = $this->userRepository
                ->findByEmail(
                    $data['email']
                );

            if (!$user) {
                throw new \Exception(
                    'Email not found.'
                );
            }

            if (isset($data['account_type']) && $user->role !== $data['account_type']) {
                throw new \Exception('Email not found.');
            }

            $pr = PasswordReset::where(
                'user_id',
                $user->id
            )
                ->where(
                    'is_used',
                    false
                )
                ->latest('created_at')
                ->lockForUpdate()
                ->first();

            if (!$pr) {
                throw new \Exception(
                    'No active password reset request found.'
                );
            }

            if (
                !$pr->expires_at ||
                now()->greaterThanOrEqualTo(
                    Carbon::parse(
                        $pr->expires_at
                    )
                )
            ) {
                $pr->update([
                    'is_used' => true,
                ]);

                throw new \Exception(
                    'Password reset code has expired. Please request a new OTP.'
                );
            }

            if (
                !Hash::check(
                    $data['otp'],
                    $pr->otp_hash
                )
            ) {
                throw new \Exception(
                    'Invalid password reset code.'
                );
            }

            $pr->update([
                'is_used' => true,
            ]);

            $this->userRepository->update(
                $user,
                [
                    'password' =>
                        Hash::make(
                            $data['password']
                        ),
                ]
            );

            return [
                'message' =>
                    'Password reset successfully.',
            ];
        });
    }

    public function changePassword(array $data): array
    {
        $user = auth()->user();

        if (
            !$user ||
            !$this->verifyPassword(
                $data['current_password'],
                $user->password
            )
        ) {
            throw new \Exception(
                'Current password is incorrect.'
            );
        }

        $this->userRepository->update(
            $user,
            [
                'password' =>
                    Hash::make(
                        $data['new_password']
                    ),
            ]
        );

        return [
            'message' =>
                'Password updated successfully.',
        ];
    }

    public function logout(): bool
    {
        JWTAuth::invalidate(
            JWTAuth::getToken()
        );

        return true;
    }

    public function refreshToken(): array
    {
        $token = JWTAuth::refresh(
            JWTAuth::getToken()
        );

        $ttl = JWTAuth::factory()
            ->getTTL();

        return [
            'token' => $token,
            'token_type' => 'bearer',
            'expires_in' => $ttl * 60,
        ];
    }

    public function getAuthenticatedUser()
    {
        $user = auth()->user();
        if ($user) {
            $this->attachOnDutyStaffAttributes($user);
        }

        return $user->load(
            'profile',
            'qrCode'
        );
    }

    private function attachOnDutyStaffAttributes(User $user): void
    {
        if ($user->role !== 'nurse') {
            return;
        }
        $onDuty = \App\Models\ClinicStaffProfile::onDuty();
        if (!$onDuty) {
            return;
        }
        if (trim((string) $onDuty->full_name) !== '') {
            $parts = preg_split('/\s+/', trim($onDuty->full_name)) ?: [];
            $lastName = count($parts) > 1 ? array_pop($parts) : '';
            $firstName = implode(' ', $parts) ?: $onDuty->full_name;
            if ($user->first_name !== $firstName || $user->last_name !== $lastName) {
                $user->forceFill(['first_name' => $firstName, 'last_name' => $lastName])->save();
            }
        }
        $user->setAttribute('license_number', $onDuty->license_number ?: null);
        $user->setAttribute('role_title', $onDuty->role_title ?: 'Campus Nurse');
    }

    protected function verifyPassword(
        string $input,
        string $stored
    ): bool {
        return Hash::check(
            $input,
            $stored
        );
    }

    protected function generateOtp(): string
    {
        return str_pad(
            (string) random_int(
                0,
                999999
            ),
            6,
            '0',
            STR_PAD_LEFT
        );
    }

    protected function generateQRCode(
        User $user
    ): void {
        $hash = hash(
            'sha256',
            $user->id .
            Str::random(32)
        );

        $user->qrCode()->create([
            'qr_code_hash' => $hash,
            'is_active' => true,
        ]);
    }

    // Transport errors explain SMTP failures; email addresses are redacted from the log.
    private function mailFailureContext(\Throwable $e): array
    {
        return [
            'exception_class' => get_class($e),
            'error' => preg_replace('/[^\s<>"\']+@[^\s<>"\']+/', '[email]', mb_substr($e->getMessage(), 0, 300)),
        ];
    }
}
