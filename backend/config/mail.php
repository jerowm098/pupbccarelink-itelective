<?php

return [


    'default' => env('MAIL_MAILER', 'log'),

    // Explicit staging switch; independent of Railway's environment name.
    'test_mode' => env('EMAIL_TEST_MODE', false),
    'test_recipient' => env('EMAIL_TEST_RECIPIENT', 'delivered@resend.dev'),

    // Email nurses a copy of new bookings, student cancellations and medicine stock/expiry alerts.
    'nurse_notifications' => env('NURSE_EMAIL_NOTIFICATIONS', true),


    'mailers' => [
        'smtp' => [
            'transport' => 'smtp',
            'scheme' => env('MAIL_SCHEME'),
            'host' => env('MAIL_HOST', 'smtp.mailgun.org'),
            'port' => env('MAIL_PORT', 465),
            'encryption' => env('MAIL_ENCRYPTION', 'ssl'),
            'username' => env('MAIL_USERNAME'),
            'password' => env('MAIL_PASSWORD'),
            // Mas maikli sa 20s timeout ng frontend para hindi mag-error ang UI habang naghihintay sa SMTP.
            'timeout' => (int) env('MAIL_TIMEOUT', 10),
            'auth_mode' => null,
        ],

        'ses' => [
            'transport' => 'ses',
        ],

        'mailgun' => [
            'transport' => 'mailgun',
        ],

        'postmark' => [
            'transport' => 'postmark',
        ],

        'sendmail' => [
            'transport' => 'sendmail',
            'path' => env('MAIL_SENDMAIL_PATH', '/usr/sbin/sendmail -bs -i'),
        ],

        'log' => [
            'transport' => 'log',
            'channel' => env('MAIL_LOG_CHANNEL'),
        ],

        'array' => [
            'transport' => 'array',
        ],

        'failover' => [
            'transport' => 'failover',
            'mailers' => [
                'smtp',
                'log',
            ],
        ],
    ],


    'from' => [
        'address' => env('MAIL_FROM_ADDRESS', 'pupbinancarelink@gmail.com'),
        'name' => env('MAIL_FROM_NAME', 'PUPBC CareLink'),
    ],


    'markdown' => [
        'theme' => 'default',

        'paths' => [
            resource_path('views/vendor/mail'),
        ],
    ],

];
