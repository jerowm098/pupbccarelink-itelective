<?php

namespace App\Http\Middleware;

use App\Services\AppointmentExpiry;
use App\Services\AppointmentReminder;
use Closure;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class ExpireStaleAppointments
{
    // Request-triggered fallback; background processing needs a scheduler runner.
    public function handle($request, Closure $next)
    {
        // Public page reads, health probes, and authentication do not use appointments.
        // Leave expiry to clinic requests, avoiding maintenance during login.
        if ($request->is('api/health', 'api/auth/*', 'api/announcements', 'api/announcements/*', 'api/kiosk/session')) {
            return $next($request);
        }

        // Throttle request-triggered expiry to every 15s in non-testing environments
        // so concurrent polls do not stampede the queue lock on every HTTP request.
        if (app()->environment('testing') || Cache::add('appointments_expiry_last_run', 1, 15)) {
            try {
                app(AppointmentExpiry::class)->run();
            } catch (\Throwable $e) {
                Log::error('Lazy appointment expiry failed.', ['exception_class' => get_class($e)]);
            }
        }

        // Request-triggered reminder fallback for environments without a cron worker.
        if (Cache::add('appointments_reminder_last_run', 1, 300)) {
            try {
                app(AppointmentReminder::class)->run();
            } catch (\Throwable $e) {
                Log::error('Lazy appointment reminder failed.', ['exception_class' => get_class($e)]);
            }
        }

        return $next($request);
    }
}
