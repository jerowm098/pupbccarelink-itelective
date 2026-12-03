<?php

namespace App\Services\Chatbot;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Minimal client for the Ollama OpenAI-compatible chat/completions API.
 *
 * Deliberately never throws: callers get a result object and decide how to
 * degrade. A chatbot outage must not turn into a 500 for the student.
 *
 * The client walks an ordered list of models (the configured primary followed
 * by its fallbacks). A rate limited (429), missing (404), or briefly overloaded
 * (5xx) model is skipped for the next one, so a single exhausted quota does not
 * take the assistant down.
 *
 * Failures are classified with a `reason` code so the caller can tell a blocked
 * prompt apart from a provider outage and answer accordingly.
 */
class OllamaClient
{
    private const FAILURE_COUNT_KEY = 'chatbot:ollama:failures';

    private const OPEN_UNTIL_KEY = 'chatbot:ollama:open_until';

    private const RATE_LIMIT_KEY_PREFIX = 'chatbot:ollama:rate_limited:';

    /**
     * Finish reasons that mean the model refused to answer.
     *
     * @var array<int, string>
     */
    private const BLOCKING_FINISH_REASONS = ['content_filter'];

    /**
     * Failures that are worth retrying on the next model in the chain: the
     * model is rate limited, gone, or briefly overloaded.
     *
     * @var array<int, string>
     */
    private const FAILOVER_REASONS = ['rate_limit', 'not_found', 'server_error', 'empty'];

    /**
     * A content refusal is not a provider outage: it must not trip the circuit
     * breaker, and every model would refuse the same prompt alike.
     *
     * @var array<int, string>
     */
    private const CONTENT_REFUSAL_REASONS = ['blocked', 'safety'];

    /**
     * @param  array<int, array{role: string, text: string}>  $messages
     * @param  bool  $json  Ask the provider for a JSON response body.
     * @return array{ok: bool, text: string, error: string|null, reason: string|null}
     */
    public function generate(string $systemPrompt, array $messages, bool $json = false): array
    {
        $key = trim((string) config('services.ollama.key'), " \t\n\r\0\x0B\"'");

        if ($key === '') {
            return $this->failure('unconfigured', 'Ollama API key is not configured.');
        }

        if ($this->circuitIsOpen()) {
            return $this->failure('circuit_open', 'Ollama circuit breaker is open.');
        }

        $timeout = (int) config('services.ollama.timeout', 30);
        $cooldown = (int) config('services.ollama.rate_limit_cooldown', 60);
        $lastFailure = null;

        foreach ($this->modelsToTry() as $model) {
            $result = $this->attempt($key, $model, $systemPrompt, $messages, $json, $timeout);

            if ($result['ok']) {
                Cache::forget($this->rateLimitKey($model));
                $this->recordSuccess();

                return $result;
            }

            if (in_array($result['reason'], self::CONTENT_REFUSAL_REASONS, true)) {
                return $result;
            }

            // A rejected credential is a configuration problem, not a provider
            // outage: retrying another model or tripping the breaker cannot fix
            // it, so surface it immediately and leave the breaker alone.
            if ($result['reason'] === 'auth') {
                Log::error('Chatbot Ollama credentials were rejected', [
                    'error' => $result['error'],
                ]);

                return $result;
            }

            if (in_array($result['reason'], self::FAILOVER_REASONS, true)) {
                $lastFailure = $result;

                if ($result['reason'] === 'rate_limit' && $cooldown > 0) {
                    Cache::put($this->rateLimitKey($model), time(), $cooldown);
                }

                Log::warning('Chatbot model failed; trying the next one', [
                    'model' => $model,
                    'reason' => $result['reason'],
                ]);

                continue;
            }

            // Any other failure (timeout, bad request, empty response, ...)
            // would repeat on every model, so count it and stop.
            $this->recordFailure((string) $result['reason'], (string) $result['error']);

            return $result;
        }

        $failure = $lastFailure ?? $this->failure('unavailable', 'No Ollama model could answer.');

        $this->recordFailure((string) $failure['reason'], (string) $failure['error']);

        return $failure;
    }

    /**
     * Call one model once. Never touches the circuit breaker; the caller owns
     * the retry and accounting policy.
     *
     * @param  array<int, array{role: string, text: string}>  $messages
     * @return array{ok: bool, text: string, error: string|null, reason: string|null}
     */
    private function attempt(string $key, string $model, string $systemPrompt, array $messages, bool $json, int $timeout): array
    {
        $openAIMessages = $this->toOpenAIMessages($systemPrompt, $messages);

        $baseUrl = rtrim((string) config('services.ollama.base_url', 'https://ollama.com/v1'), '/');
        $isCerebras = str_contains(strtolower($baseUrl), 'cerebras.ai');
        $maxTokens = (int) config('services.ollama.max_output_tokens', 2048);
        if ($isCerebras && $maxTokens < 2048) {
            $maxTokens = 2048;
        }

        $payload = [
            'model' => $model,
            'messages' => $openAIMessages,
            'temperature' => 0.2,
            'max_tokens' => $maxTokens,
        ];

        // Reasoning models on Cerebras (e.g. gpt-oss-120b) spend max_tokens on
        // hidden thinking before writing `content`. Setting low reasoning_effort
        // keeps replies fast and prevents empty `content` responses.
        if ($isCerebras && str_contains(strtolower($model), 'gpt-oss')) {
            $payload['reasoning_effort'] = 'low';
        }

        if ($json) {
            $payload['response_format'] = ['type' => 'json_object'];
        }

        $endpoint = $baseUrl . '/chat/completions';

        $headers = [
            'Authorization' => 'Bearer ' . $key,
            'Content-Type' => 'application/json',
        ];
        if (str_contains(strtolower($baseUrl), 'openrouter.ai')) {
            $headers['HTTP-Referer'] = (string) config('app.url', 'https://pupbccarelink-itelective-prod.onrender.com');
            $headers['X-Title'] = 'PUPBC CareLink';
        }

        try {
            $response = Http::timeout($timeout)
                ->withHeaders($headers)
                ->post($endpoint, $payload);
        } catch (ConnectionException $e) {
            return $this->failure('timeout', 'Ollama request timed out: ' . $e->getMessage());
        } catch (Throwable $e) {
            return $this->failure('error', 'Ollama request failed: ' . $e->getMessage());
        }

        $status = $response->status();

        if ($status === 401 || $status === 403) {
            $message = $response->json('error.message');

            return $this->failure(
                'auth',
                'Ollama rejected the API key (HTTP ' . $status . '): '
                    . (is_string($message) && $message !== '' ? $message : 'authentication failed.')
            );
        }

        if ($status === 429) {
            return $this->failure('rate_limit', 'Ollama rate limited the request (HTTP 429).');
        }

        if ($status === 404) {
            return $this->failure('not_found', 'Ollama model was not found: ' . $model);
        }

        if ($status >= 500) {
            return $this->failure('server_error', 'Ollama reported a server error (HTTP ' . $status . ').');
        }

        if (! $response->successful()) {
            $detail = $response->json('error.message')
                ?? $response->json('0.error.message')
                ?? trim(mb_substr((string) $response->body(), 0, 200));

            if ($status === 400 && $json && is_string($detail) && preg_match('/json|response_format|mime/i', $detail)) {
                return $this->attempt($key, $model, $systemPrompt, $messages, false, $timeout);
            }

            return $this->failure(
                'http',
                'Ollama request failed (HTTP ' . $status . ')'
                    . (is_string($detail) && $detail !== '' ? ': ' . $detail : '.')
            );
        }

        $payload = $response->json();

        $finishReason = $payload['choices'][0]['finish_reason'] ?? null;
        $text = $this->extractOpenAIText($payload);

        if (is_string($finishReason) && in_array($finishReason, ['content_filter'], true)) {
            return $this->failure('safety', 'Ollama stopped the response: ' . $finishReason);
        }

        if ($text === '') {
            Log::warning('Chatbot Ollama returned empty content', [
                'model' => $model,
                'finish_reason' => $finishReason,
                'has_reasoning' => !empty($payload['choices'][0]['message']['reasoning'] ?? $payload['choices'][0]['message']['reasoning_content'] ?? null),
            ]);

            return $this->failure('empty', 'Ollama returned an empty response.');
        }

        return [
            'ok' => true,
            'text' => $text,
            'error' => null,
            'reason' => $finishReason === 'length' ? 'truncated' : null,
        ];
    }

    /**
     * The ordered models to try for this request.
     *
     * Models that recently returned a rate limit are skipped here, so traffic
     * cycles to the next one. If every model is cooling down we still try them
     * all rather than failing outright, because the cooldown is only a hint.
     *
     * @return array<int, string>
     */
    private function modelsToTry(): array
    {
        $primary = trim((string) config('services.ollama.model'));
        $fallbacks = array_map('trim', (array) config('services.ollama.fallback_models', []));

        $chain = array_values(array_filter(
            array_unique(array_merge([$primary], $fallbacks)),
            static fn (string $model): bool => $model !== ''
        ));

        $cooldown = (int) config('services.ollama.rate_limit_cooldown', 60);

        if ($cooldown <= 0) {
            return $chain;
        }

        $ready = array_values(array_filter(
            $chain,
            fn (string $model): bool => ! Cache::has($this->rateLimitKey($model))
        ));

        return $ready !== [] ? $ready : $chain;
    }

    private function rateLimitKey(string $model): string
    {
        return self::RATE_LIMIT_KEY_PREFIX . $model;
    }

    /*
    |--------------------------------------------------------------------------
    | Circuit breaker
    |--------------------------------------------------------------------------
    */

    /**
     * True while the breaker is tripped, meaning Ollama should not be called.
     */
    private function circuitIsOpen(): bool
    {
        if (!config('chatbot.circuit_breaker.enabled', true)) {
            return false;
        }

        $openUntil = Cache::get(self::OPEN_UNTIL_KEY);

        return is_numeric($openUntil) && (int) $openUntil > time();
    }

    /**
     * Count a provider failure and trip the breaker once the threshold is hit.
     *
     * @return array{ok: bool, text: string, error: string, reason: string}
     */
    private function recordFailure(string $reason, string $error): array
    {
        if (config('chatbot.circuit_breaker.enabled', true)) {
            $cooldown = (int) config('chatbot.circuit_breaker.cooldown_seconds', 60);
            $threshold = (int) config('chatbot.circuit_breaker.failure_threshold', 5);

            $failures = (int) Cache::get(self::FAILURE_COUNT_KEY, 0) + 1;

            Cache::put(self::FAILURE_COUNT_KEY, $failures, $cooldown);

            if ($failures >= $threshold) {
                Cache::put(self::OPEN_UNTIL_KEY, time() + $cooldown, $cooldown);

                Log::warning('Chatbot circuit breaker opened', [
                    'failures' => $failures,
                    'cooldown_seconds' => $cooldown,
                ]);
            }
        }

        return $this->failure($reason, $error);
    }

    /**
     * Clear the breaker state after a healthy response.
     */
    private function recordSuccess(): void
    {
        Cache::forget(self::FAILURE_COUNT_KEY);
        Cache::forget(self::OPEN_UNTIL_KEY);
    }

    /**
     * Map our internal message shape onto OpenAI-compatible `messages` payload.
     *
     * @param  array<int, array{role: string, text: string}>  $messages
     * @return array<int, array{role: string, content: string}>
     */
    private function toOpenAIMessages(string $systemPrompt, array $messages): array
    {
        $openAIMessages = [
            ['role' => 'system', 'content' => $systemPrompt],
        ];

        foreach ($messages as $message) {
            $text = trim((string) ($message['text'] ?? ''));

            if ($text === '') {
                continue;
            }

            $openAIMessages[] = [
                'role' => ($message['role'] ?? 'user') === 'assistant' ? 'assistant' : 'user',
                'content' => $text,
            ];
        }

        return $openAIMessages;
    }

    /**
     * Pull the answer text out of an OpenAI-compatible chat/completions response.
     *
     * @param  array<string, mixed>|null  $payload
     */
    private function extractOpenAIText(?array $payload): string
    {
        $content = $payload['choices'][0]['message']['content'] ?? '';

        if (is_string($content)) {
            return trim($content);
        }

        if (is_array($content)) {
            $parts = [];
            foreach ($content as $part) {
                if (is_string($part)) {
                    $parts[] = $part;
                } elseif (is_array($part) && is_string($part['text'] ?? null)) {
                    $parts[] = $part['text'];
                }
            }

            return trim(implode("\n", $parts));
        }

        return '';
    }

    /**
     * @return array{ok: bool, text: string, error: string, reason: string}
     */
    private function failure(string $reason, string $error): array
    {
        return ['ok' => false, 'text' => '', 'error' => $error, 'reason' => $reason];
    }
}