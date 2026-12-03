<?php

namespace App\Console\Commands;

use App\Services\AppointmentReminder;
use Illuminate\Console\Command;

class SendAppointmentReminders extends Command
{
    protected $signature = 'appointments:send-reminders';
    protected $description = 'Send email and in-app reminders for upcoming approved appointments';

    public function handle(AppointmentReminder $reminder): int
    {
        $count = $reminder->run();

        $this->info("Sent {$count} appointment reminder(s).");
        return self::SUCCESS;
    }
}
