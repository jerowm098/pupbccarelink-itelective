<?php

namespace App\Models;

use App\Support\PhilippineHolidays;
use App\Support\TimeGuard;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class AppointmentSlot extends Model
{
    use HasFactory;

    private const TIMEZONE = 'Asia/Manila';

    private const MAX_SLOTS = 10;

    public const TIME_SLOTS = [
        '8:00 AM',
        '8:30 AM',
        '9:00 AM',
        '9:30 AM',
        '10:00 AM',
        '10:30 AM',
        '11:00 AM',
        '11:30 AM',
        '12:00 PM',
        '12:30 PM',
        '1:00 PM',
        '1:30 PM',
        '2:00 PM',
        '2:30 PM',
        '3:00 PM',
        '3:30 PM',
        '4:00 PM',
        '4:30 PM',
        '5:00 PM',
    ];

    protected $fillable = [
        'date',
        'time_slot',
        'max_slots',
        'booked_count',
    ];

    protected $casts = [
        'date' => 'date:Y-m-d',
    ];

    public static function getAvailableSlots($date, ?string $excludeAppointmentId = null, ?bool $bypassTimeGuard = null): array
    {
        $date = self::normalizeDate($date);
        $bypass = $bypassTimeGuard ?? TimeGuard::bypassed();

        if (self::isClosed($date, $bypass)) {
            return [];
        }

        $slots = [];
        // One round trip for all 16 slots. Booking still revalidates under ClinicQueue's lock.
        $bookings = Appointment::whereDate('appointment_date', $date)
            ->whereIn('status', ['pending', 'approved'])
            ->where(fn ($q) => $q->where('no_show', false)->orWhereNull('no_show'))
            ->when($excludeAppointmentId, fn ($q) => $q->where('id', '!=', $excludeAppointmentId))
            ->selectRaw('time_slot, COUNT(*) AS booked')
            ->groupBy('time_slot')->pluck('booked', 'time_slot');

        foreach (self::TIME_SLOTS as $time) {
            $bookedCount = (int) ($bookings[$time] ?? 0);

            $isPast = self::isPastSlot(
                $date,
                $time,
                $bypass
            );

            /*
             * "full" is about capacity only. A slot that already
             * passed is reported separately via is_past so the UI
             * can label it distinctly from a genuinely full slot.
             */
            $isFull =
                $bookedCount >= self::MAX_SLOTS;

            $slots[] = [
                'time' => $time,

                'max' =>
                    self::MAX_SLOTS,

                'booked' =>
                    $bookedCount,

                'available' =>
                    $isPast
                        ? 0
                        : max(
                            0,
                            self::MAX_SLOTS -
                            $bookedCount
                        ),

                'is_past' =>
                    $isPast,

                /*
                 * Keep both formats temporarily
                 * because older and newer frontend
                 * code use different property names.
                 */
                'is_full' =>
                    $isFull,

                'isFull' =>
                    $isFull,
            ];
        }

        return $slots;
    }

    public static function isSlotAvailable(
        $date,
        $timeSlot,
        ?string $excludeAppointmentId = null
    ): bool {
        $date = self::normalizeDate($date);

        if (
            self::isClosed($date) ||
            !in_array(
                $timeSlot,
                self::TIME_SLOTS,
                true
            ) ||
            self::isPastSlot(
                $date,
                $timeSlot
            )
        ) {
            return false;
        }

        $query = self::bookingQuery(
            $date,
            $timeSlot
        );

        if ($excludeAppointmentId) {
            $query->where(
                'id',
                '!=',
                $excludeAppointmentId
            );
        }

        return $query->count() <
            self::MAX_SLOTS;
    }

    public static function remainingSlots(
        $date,
        $timeSlot,
        ?string $excludeAppointmentId = null
    ): int {
        $date = self::normalizeDate($date);

        if (
            self::isClosed($date) ||
            !in_array(
                $timeSlot,
                self::TIME_SLOTS,
                true
            ) ||
            self::isPastSlot(
                $date,
                $timeSlot
            )
        ) {
            return 0;
        }

        $query = self::bookingQuery(
            $date,
            $timeSlot
        );

        if ($excludeAppointmentId) {
            $query->where(
                'id',
                '!=',
                $excludeAppointmentId
            );
        }

        $bookedCount =
            $query->count();

        return max(
            0,
            self::MAX_SLOTS -
            $bookedCount
        );
    }

    /**
     * Sunday or Philippine holiday closure, unless the Developer Tools time guard is off.
     */
    public static function isClosed($date, ?bool $bypassTimeGuard = null): bool
    {
        $bypass = $bypassTimeGuard ?? TimeGuard::bypassed();
        if ($bypass) {
            return false;
        }

        return self::isSunday($date) || self::isHoliday($date);
    }

    public static function isHoliday($date): bool
    {
        $date = self::normalizeDate($date);

        return PhilippineHolidays::isHoliday($date);
    }

    public static function holidayName($date): ?string
    {
        $date = self::normalizeDate($date);

        return PhilippineHolidays::getHolidayName($date);
    }

    public static function closedReason($date, ?bool $bypassTimeGuard = null): ?string
    {
        if (! self::isClosed($date, $bypassTimeGuard)) {
            return null;
        }

        if (self::isSunday($date)) {
            return 'The clinic is closed on Sundays. Please select a date from Monday to Saturday.';
        }

        $holiday = self::holidayName($date);
        if ($holiday) {
            return "The clinic is closed on {$holiday} (Holiday). Please select another date.";
        }

        return 'The clinic is closed on the selected date.';
    }

    public static function isSunday(
        $date
    ): bool {
        $date = self::normalizeDate(
            $date
        );

        return Carbon::createFromFormat(
            'Y-m-d',
            $date,
            self::TIMEZONE
        )->isSunday();
    }

    private static function isPastSlot(
        $date,
        $timeSlot,
        ?bool $bypassTimeGuard = null
    ): bool {
        // Developer Tools → Remove time Guard: past slots stay bookable.
        if ($bypassTimeGuard ?? TimeGuard::bypassed()) {
            return false;
        }

        $date = self::normalizeDate(
            $date
        );

        $slot =
            Carbon::createFromFormat(
                'Y-m-d g:i A',
                $date .
                ' ' .
                $timeSlot,
                self::TIMEZONE
            );

        return $slot->lessThanOrEqualTo(
            Carbon::now(
                self::TIMEZONE
            )
        );
    }

    private static function bookingQuery(
        string $date,
        string $timeSlot
    ) {
        return Appointment::whereDate(
            'appointment_date',
            $date
        )
            ->where(
                'time_slot',
                $timeSlot
            )
            ->whereIn(
                'status',
                [
                    'pending',
                    'approved',
                ]
            )
            ->where(fn ($q) => $q->where('no_show', false)->orWhereNull('no_show'));
    }

    private static function normalizeDate(
        $date
    ): string {
        if (
            $date instanceof
            \DateTimeInterface
        ) {
            return Carbon::instance(
                $date
            )
                ->setTimezone(
                    self::TIMEZONE
                )
                ->format(
                    'Y-m-d'
                );
        }

        return Carbon::parse(
            $date,
            self::TIMEZONE
        )->format(
            'Y-m-d'
        );
    }
}
