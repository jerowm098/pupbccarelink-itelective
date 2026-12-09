<?php

namespace App\Support;

use Carbon\Carbon;

/**
 * Philippine regular and special non-working holidays, mirrored from
 * frontend/src/utils/phHolidays.js so backend validation and frontend
 * calendar blocking stay strictly in sync.
 */
class PhilippineHolidays
{
    private const CHINESE_NEW_YEAR = [
        2024 => '02-10',
        2025 => '01-29',
        2026 => '02-17',
        2027 => '02-06',
        2028 => '01-26',
        2029 => '02-13',
        2030 => '02-03',
        2031 => '01-23',
        2032 => '02-11',
        2033 => '01-31',
    ];

    /** @var array<int, array<string, array{date: string, name: string, type: string}>> */
    private static array $cache = [];

    /**
     * @return array<string, array{date: string, name: string, type: string}>
     */
    public static function forYear(int $year): array
    {
        if (isset(self::$cache[$year])) {
            return self::$cache[$year];
        }

        $easter = self::easterSunday($year);
        $list = [
            ['date' => sprintf('%04d-01-01', $year), 'name' => "New Year's Day", 'type' => 'regular'],
            ['date' => sprintf('%04d-02-25', $year), 'name' => 'EDSA People Power Anniversary', 'type' => 'special'],
            ['date' => $easter->copy()->subDays(3)->format('Y-m-d'), 'name' => 'Maundy Thursday', 'type' => 'regular'],
            ['date' => $easter->copy()->subDays(2)->format('Y-m-d'), 'name' => 'Good Friday', 'type' => 'regular'],
            ['date' => $easter->copy()->subDay()->format('Y-m-d'), 'name' => 'Black Saturday', 'type' => 'special'],
            ['date' => sprintf('%04d-04-09', $year), 'name' => 'Araw ng Kagitingan', 'type' => 'regular'],
            ['date' => sprintf('%04d-05-01', $year), 'name' => 'Labor Day', 'type' => 'regular'],
            ['date' => sprintf('%04d-06-12', $year), 'name' => 'Independence Day', 'type' => 'regular'],
            ['date' => sprintf('%04d-08-21', $year), 'name' => 'Ninoy Aquino Day', 'type' => 'special'],
            ['date' => self::lastMondayOfAugust($year)->format('Y-m-d'), 'name' => 'National Heroes Day', 'type' => 'regular'],
            ['date' => sprintf('%04d-11-01', $year), 'name' => "All Saints' Day", 'type' => 'special'],
            ['date' => sprintf('%04d-11-02', $year), 'name' => "All Souls' Day", 'type' => 'special'],
            ['date' => sprintf('%04d-11-30', $year), 'name' => 'Bonifacio Day', 'type' => 'regular'],
            ['date' => sprintf('%04d-12-08', $year), 'name' => 'Feast of the Immaculate Conception', 'type' => 'special'],
            ['date' => sprintf('%04d-12-24', $year), 'name' => 'Christmas Eve', 'type' => 'special'],
            ['date' => sprintf('%04d-12-25', $year), 'name' => 'Christmas Day', 'type' => 'regular'],
            ['date' => sprintf('%04d-12-30', $year), 'name' => 'Rizal Day', 'type' => 'regular'],
            ['date' => sprintf('%04d-12-31', $year), 'name' => 'Last Day of the Year', 'type' => 'special'],
        ];

        if (isset(self::CHINESE_NEW_YEAR[$year])) {
            $list[] = [
                'date' => sprintf('%04d-%s', $year, self::CHINESE_NEW_YEAR[$year]),
                'name' => 'Chinese New Year',
                'type' => 'special',
            ];
        }

        $byDate = [];
        foreach ($list as $item) {
            $byDate[$item['date']] = $item;
        }

        return self::$cache[$year] = $byDate;
    }

    public static function getHoliday($date): ?array
    {
        $dateString = $date instanceof \DateTimeInterface
            ? Carbon::instance($date)->setTimezone('Asia/Manila')->format('Y-m-d')
            : substr(trim((string) $date), 0, 10);

        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateString)) {
            return null;
        }

        $year = (int) substr($dateString, 0, 4);
        $holidays = self::forYear($year);

        return $holidays[$dateString] ?? null;
    }

    public static function isHoliday($date): bool
    {
        return self::getHoliday($date) !== null;
    }

    public static function getHolidayName($date): ?string
    {
        return self::getHoliday($date)['name'] ?? null;
    }

    private static function easterSunday(int $year): Carbon
    {
        $a = $year % 19;
        $b = intdiv($year, 100);
        $c = $year % 100;
        $d = intdiv($b, 4);
        $e = $b % 4;
        $f = intdiv($b + 8, 25);
        $g = intdiv($b - $f + 1, 3);
        $h = (19 * $a + $b - $d - $g + 15) % 30;
        $i = intdiv($c, 4);
        $k = $c % 4;
        $l = (32 + 2 * $e + 2 * $i - $h - $k) % 7;
        $m = intdiv($a + 11 * $h + 22 * $l, 451);
        $month = intdiv($h + $l - 7 * $m + 114, 31);
        $day = (($h + $l - 7 * $m + 114) % 31) + 1;

        return Carbon::create($year, $month, $day, 0, 0, 0, 'Asia/Manila');
    }

    private static function lastMondayOfAugust(int $year): Carbon
    {
        $date = Carbon::create($year, 8, 31, 0, 0, 0, 'Asia/Manila');
        while (! $date->isMonday()) {
            $date->subDay();
        }

        return $date;
    }
}
