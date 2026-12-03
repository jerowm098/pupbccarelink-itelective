<?php

namespace App\Console;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Console\Kernel as ConsoleKernel;

class Kernel extends ConsoleKernel
{
    /**
     * @param  \Illuminate\Console\Scheduling\Schedule  $schedule
     * @return void
     */
    protected function schedule(Schedule $schedule)
    {
        $schedule->command('appointments:expire')->everyMinute()->timezone('Asia/Manila')->withoutOverlapping();
        $schedule->command('appointments:send-reminders')->hourly()->timezone('Asia/Manila')->withoutOverlapping();
        $schedule->command('queue:expire-skipped')->everyMinute()->timezone('Asia/Manila')->withoutOverlapping();
        $schedule->command('medicines:notify-expiring')->dailyAt('08:00')->timezone('Asia/Manila');
    }

    /** @return void */
    protected function commands()
    {
        $this->load(__DIR__.'/Commands');

        require base_path('routes/console.php');
    }
}
