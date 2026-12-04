<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Developer Tools (Permanently Disabled)
    |--------------------------------------------------------------------------
    |
    | Legacy staging developer tools are permanently disabled in production.
    | All dev-tools, demo-queue, and student reset-data endpoints fail closed
    | whenever `enabled` is false or `password` is empty.
    |
    */

    'enabled' => false,

    'password' => env('DEV_TOOLS_PASSWORD', ''),
];
