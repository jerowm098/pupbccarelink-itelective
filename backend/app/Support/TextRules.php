<?php

namespace App\Support;

use Illuminate\Support\Facades\Validator;

/*
 * Allowed characters for typed text, the same rules as frontend/src/utils/inputFilters.js.
 * A value is checked only when it is new or changed, so text saved before these rules still saves.
 */
class TextRules
{
    public const NAME = '/^[\pL\s\-\'.]*$/u';
    public const WORDS = '/^[\pL\s.,\'\-\/&]*$/u';
    public const CODE = '/^[\pL\d-]*$/u';
    // Also "·": the consultation page joins its dispensing reason with it ("Consultation (queue 3) · 1 tab").
    public const TEXT = '/^[\pL\d\s.,\'"\-\/&():;!?%#+°@_=×’“”–—·½¼¾]*$/u';

    /** @param array<string, string> $patterns field => pattern; $saved is the stored record (model, row or null). */
    public static function check(array $data, array $patterns, $saved = null): void
    {
        $rules = [];
        foreach ($patterns as $field => $pattern) {
            $value = $data[$field] ?? null;
            $old = data_get($saved, $field);
            if (is_array($value)) {
                foreach ($value as $i => $item) {
                    if (is_string($item) && !in_array($item, (array) $old, true)) $rules["$field.$i"] = ['regex:' . $pattern];
                }
            } elseif (is_string($value) && $value !== (string) $old) {
                $rules[$field] = ['regex:' . $pattern];
            }
        }
        if ($rules) {
            Validator::make($data, $rules, ['regex' => 'The :attribute has characters that are not allowed.'])->validate();
        }
    }
}
