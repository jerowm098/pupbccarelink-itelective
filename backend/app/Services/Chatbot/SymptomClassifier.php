<?php

namespace App\Services\Chatbot;

use App\Models\ClinicSymptomRemedy;
use Illuminate\Support\Facades\Schema;

/**
 * Pure-PHP inference engine for the trained TF-IDF + L2 Multinomial Logistic
 * Regression clinic symptom classifier exported by ml/train_symptom_classifier.py.
 *
 * Also runs a deterministic emergency red-flag scanner before matching against
 * the Nurse-Verified Top 15 Clinic Symptom Remedies table.
 */
class SymptomClassifier
{
    /** @var array<string, mixed>|null */
    private static ?array $cachedModel = null;

    private static ?string $cachedPath = null;

    /**
     * Deterministic emergency red-flag rules (English + Tagalog/Taglish).
     * Never mis-trigger on mild nasal congestion ("hindi makahinga sa ilong")
     * or mild lightheadedness ("parang mahihimatay").
     */
    private const RED_FLAG_PATTERNS = [
        'difficulty_breathing' => '/\b(difficulty breathing|trouble breathing|can\'?t breathe|cannot breathe|shortness of breath|gasping|wheezing|hirap(?:\s+akong)?\s+huminga|nahihirapan(?:g)?\s+huminga|hindi\s+(?:ako\s+)?makahinga(?!\s+sa\s+ilong))\b/iu',
        'severe_chest_pain' => '/\b(chest pain|chest tightness|chest pressure|crushing chest|naninikip(?:\s+ang)?\s+dibdib|masakit(?:\s+ang)?\s+dibdib|sakit\s+ng\s+dibdib)\b/iu',
        'fainting' => '/\b(fainted|passed out|lost consciousness|unconscious|won\'?t wake up|hinimatay|nawalan\s+ng\s+malay)\b/iu',
        'seizure' => '/\b(seizure|seizures|convulsion|convulsions|kumbulsyon)\b/iu',
        'severe_allergic_reaction' => '/\b(anaphylaxis|throat closing|swollen lips|swollen tongue|swelling.{0,20}(lips|tongue|throat|face)|namamaga(?:\s+ang|\s+yung)?\s+(labi|dila|lalamunan|mukha))\b/iu',
        'heavy_uncontrolled_bleeding' => '/\b(won\'?t stop bleeding|heavy bleeding|uncontrolled bleeding|coughing\s+up\s+blood|coughed\s+up\s+blood|vomiting\s+blood|bloody\s+stool|blood\s+in\s+(my\s+)?stool|hindi\s+tumitigil\s+ang\s+(dugo|pagdurugo)|sumusuka\s+ng\s+dugo|umubo\s+ng\s+dugo|may\s+dugo\s+sa\s+dumi)\b/iu',
        'sudden_severe_headache' => '/\b(worst headache|thunderclap headache|sudden severe headache|pinakamatinding\s+(headache|sakit\s+ng\s+ulo)|head\s+injury|stiff\s+neck)\b/iu',
    ];

    /**
     * Classify a student's chat message and optionally resolve the matching
     * Nurse-Verified Remedy record from the database.
     *
     * @return array{
     *   available: bool,
     *   label: string,
     *   confidence: float,
     *   threshold: float,
     *   top_candidates: array<int, array{label: string, confidence: float}>,
     *   red_flags: array<int, string>,
     *   matched: bool,
     *   escalate: bool,
     *   remedy: array<string, mixed>|null,
     *   model_version: string|null
     * }
     */
    public function classify(string $text): array
    {
        $threshold = (float) config('chatbot.ml_remedies.confidence_threshold', 0.50);
        $redFlags = $this->detectRedFlags($text);
        $model = $this->loadModel();

        if ($model === null) {
            return [
                'available' => false,
                'label' => 'out_of_scope',
                'confidence' => 0.0,
                'threshold' => $threshold,
                'top_candidates' => [],
                'red_flags' => $redFlags,
                'matched' => false,
                'escalate' => $redFlags !== [],
                'remedy' => null,
                'model_version' => null,
            ];
        }

        $vec = $this->vectorize($text, $model['vocab'], $model['idf']);
        $labels = $model['labels'];
        $probs = $this->predictProba($vec, $model['weights'], $model['bias']);

        $ranked = [];
        foreach ($labels as $idx => $label) {
            $ranked[] = [
                'label' => $label,
                'confidence' => round($probs[$idx] ?? 0.0, 4),
            ];
        }
        usort($ranked, static fn ($a, $b) => $b['confidence'] <=> $a['confidence']);

        $best = $ranked[0] ?? ['label' => 'out_of_scope', 'confidence' => 0.0];
        $bestLabel = (string) $best['label'];
        $bestConf = (float) $best['confidence'];

        $matched = $redFlags === []
            && $bestLabel !== 'out_of_scope'
            && $bestConf >= $threshold;

        $remedyRecord = $matched ? $this->findActiveRemedy($bestLabel) : null;
        if ($matched && $remedyRecord === null) {
            $matched = false;
        }

        $escalate = $redFlags !== []
            || ($bestLabel === 'out_of_scope' && $this->looksLikeHealthConcern($text));

        return [
            'available' => true,
            'label' => $bestLabel,
            'confidence' => $bestConf,
            'threshold' => $threshold,
            'top_candidates' => array_slice($ranked, 0, 3),
            'red_flags' => $redFlags,
            'matched' => $matched,
            'escalate' => $escalate,
            'remedy' => $remedyRecord,
            'model_version' => $model['version'] ?? '1.0.0',
        ];
    }

    /**
     * Return summary metadata and evaluation metrics from the exported model.
     */
    public function metadata(): array
    {
        $model = $this->loadModel();
        if ($model === null) {
            return ['available' => false];
        }

        return [
            'available' => true,
            'version' => $model['version'] ?? '1.0.0',
            'algorithm' => $model['algorithm'] ?? 'TF-IDF + L2 Multinomial Logistic Regression',
            'trained_at' => $model['trained_at'] ?? null,
            'dataset_size' => $model['dataset_size'] ?? 0,
            'num_classes' => count($model['labels'] ?? []),
            'confidence_threshold' => (float) config('chatbot.ml_remedies.confidence_threshold', $model['confidence_threshold'] ?? 0.50),
            'metrics' => $model['metrics_summary'] ?? [],
        ];
    }

    /**
     * @return array<int, string>
     */
    public function detectRedFlags(string $text): array
    {
        $found = [];
        foreach (self::RED_FLAG_PATTERNS as $code => $pattern) {
            if (preg_match($pattern, $text) === 1) {
                $found[] = $code;
            }
        }
        return $found;
    }

    /**
     * Rough heuristic to distinguish an out-of-scope health complaint
     * ("masakit umihi", "lumalabo mata") from a portal logistics question
     * ("what time is the clinic open?").
     */
    private function looksLikeHealthConcern(string $text): bool
    {
        return preg_match(
            '/\b(pain|ache|hurt|hurts|bleed|bleeding|swollen|swelling|blurry|dizzy|fever|vomit|vomiting|nausea|rash|infection|lump|broke|broken|fracture|urinate|chest|breathe|breathing|ear|eye|kidney|sakit|masakit|sumasakit|namamaga|dugo|lumalabo|bukol|bali|nabali|umihi|uti|nana|dibdib|hinga|sumusuka|kumbulsyon|hinimatay|remedy|gamot|antibiotic|reseta)\b/iu',
            $text
        ) === 1;
    }

    private function findActiveRemedy(string $slug): ?array
    {
        if (!Schema::hasTable('clinic_symptom_remedies')) {
            foreach (ClinicSymptomRemedy::defaultRemedies() as $item) {
                if ($item['slug'] === $slug) {
                    return [
                        'slug' => $item['slug'],
                        'name' => $item['name'],
                        'tagalog_name' => $item['tagalog_name'],
                        'triage_category' => $item['triage_category'],
                        'default_severity' => $item['default_severity'],
                        'remedy' => $item['remedy'],
                        'escalation_signs' => $item['escalation_signs'],
                        'is_nurse_verified' => false,
                    ];
                }
            }
            return null;
        }

        ClinicSymptomRemedy::ensureDefaultsSeeded();

        $row = ClinicSymptomRemedy::where('slug', $slug)
            ->where('is_active', true)
            ->first();

        if (!$row) {
            return null;
        }

        return [
            'id' => $row->id,
            'slug' => $row->slug,
            'name' => $row->name,
            'tagalog_name' => $row->tagalog_name,
            'triage_category' => $row->triage_category,
            'default_severity' => $row->default_severity,
            'remedy' => $row->remedy,
            'escalation_signs' => $row->escalation_signs,
            'is_nurse_verified' => (bool) $row->is_nurse_verified,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function loadModel(): ?array
    {
        $path = (string) config('chatbot.ml_remedies.model_path', resource_path('ml/symptom_classifier.json'));
        if (self::$cachedModel !== null && self::$cachedPath === $path) {
            return self::$cachedModel;
        }

        if (!is_file($path)) {
            return null;
        }

        $raw = @file_get_contents($path);
        if ($raw === false) {
            return null;
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded) || empty($decoded['labels']) || empty($decoded['vocab']) || empty($decoded['weights'])) {
            return null;
        }

        self::$cachedModel = $decoded;
        self::$cachedPath = $path;
        return self::$cachedModel;
    }

    private const STOPWORDS = [
        'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'to', 'of',
        'in', 'on', 'at', 'for', 'with', 'from', 'by', 'about', 'as', 'into', 'or',
        'and', 'but', 'if', 'it', 'its', 'this', 'that', 'these', 'those', 'my', 'me',
        'i', 'im', "i'm", 'ive', "i've", 'you', 'your', 'we', 'our', 'they', 'have',
        'has', 'had', 'do', 'does', 'did', 'can', 'could', 'should', 'would', 'will',
        'what', 'how', 'when', 'where', 'why', 'any', 'some', 'very', 'too', 'so',
        'just', 'right', 'now', 'today', 'since', 'earlier', 'morning', 'afternoon',
        'night', 'yesterday', 'last', 'day', 'hours', 'two', 'mild', 'feel', 'feeling',
        'feels', 'got', 'get', 'getting', 'help', 'helps', 'home', 'remedy', 'first',
        'aid', 'nurse', 'class', 'campus',
        'ako', 'ko', 'po', 'ang', 'ng', 'nang', 'sa', 'yung', 'ung', 'may', 'meron',
        'ano', 'anong', 'paano', 'bakit', 'pwede', 'pwedeng', 'gagawin', 'gawin',
        'kanina', 'kaninang', 'ngayon', 'ngayong', 'simula', 'mula', 'kagabi',
        'kahapon', 'kasi', 'dahil', 'pero', 'tapos', 'parang', 'yata', 'lang', 'din',
        'rin', 'pa', 'na', 'ni', 'si', 'at', 'o', 'ba', 'pag', 'kapag', 'tuwing',
        'medyo', 'sobrang', 'sobra', 'grabe', 'after', 'during', 'umaga', 'hapon',
        'gabi', 'araw', 'nag',
    ];

    private function normalizeText(string $text): string
    {
        $text = strtolower(trim($text));
        $text = preg_replace('/[^a-z0-9\'\s]/', ' ', $text) ?? '';
        $text = preg_replace('/\s+/', ' ', $text) ?? '';
        return trim($text);
    }

    /**
     * Mirrors ml/train_symptom_classifier.py::extract_features() exactly.
     *
     * @return array<int, string>
     */
    private function extractFeatures(string $text): array
    {
        $norm = $this->normalizeText($text);
        if ($norm === '') {
            return [];
        }

        $stopLookup = array_flip(self::STOPWORDS);
        $rawWords = explode(' ', $norm);
        $words = array_values(array_filter(
            $rawWords,
            static fn ($w) => strlen($w) >= 2 && !isset($stopLookup[$w])
        ));
        if ($words === []) {
            $words = array_values(array_filter($rawWords, static fn ($w) => strlen($w) >= 2));
        }

        $feats = [];

        foreach ($words as $w) {
            $feats[] = 'w:' . $w;
        }

        $wordCount = count($words);
        for ($i = 0; $i < $wordCount - 1; $i++) {
            $feats[] = 'b:' . $words[$i] . '_' . $words[$i + 1];
        }

        foreach ($words as $w) {
            $len = strlen($w);
            if ($len < 3) {
                continue;
            }
            $padded = '<' . $w . '>';
            $padLen = $len + 2;
            foreach ([3, 4] as $n) {
                for ($i = 0; $i <= $padLen - $n; $i++) {
                    $feats[] = 'c' . $n . ':' . substr($padded, $i, $n);
                }
            }
        }

        return $feats;
    }

    /**
     * @param  array<string, int>  $vocab
     * @param  array<int, float>  $idf
     * @return array<int, float>
     */
    private function vectorize(string $text, array $vocab, array $idf): array
    {
        $feats = $this->extractFeatures($text);
        if ($feats === []) {
            return [];
        }

        $counts = array_count_values($feats);
        $vec = [];
        $normSq = 0.0;

        foreach ($counts as $feat => $cnt) {
            if (!isset($vocab[$feat])) {
                continue;
            }
            $idx = $vocab[$feat];
            $weight = (1.0 + log((float) $cnt)) * (float) $idf[$idx];
            if (str_starts_with($feat, 'w:')) {
                $weight *= 1.4;
            } elseif (str_starts_with($feat, 'b:')) {
                $weight *= 1.25;
            }
            $vec[$idx] = $weight;
            $normSq += $weight * $weight;
        }

        if ($normSq > 0.0) {
            $invNorm = 1.0 / sqrt($normSq);
            foreach ($vec as $idx => $val) {
                $vec[$idx] = $val * $invNorm;
            }
        }

        return $vec;
    }

    /**
     * @param  array<int, float>  $vec
     * @param  array<int, array<string, float>>  $weights
     * @param  array<int, float>  $bias
     * @return array<int, float>
     */
    private function predictProba(array $vec, array $weights, array $bias): array
    {
        $logits = [];
        $nClasses = count($bias);

        for ($c = 0; $c < $nClasses; $c++) {
            $acc = (float) $bias[$c];
            $row = $weights[$c] ?? [];
            foreach ($vec as $idx => $val) {
                $key = (string) $idx;
                if (isset($row[$key])) {
                    $acc += (float) $row[$key] * $val;
                }
            }
            $logits[$c] = $acc;
        }

        $maxLogit = max($logits);
        $exps = [];
        $sum = 0.0;
        foreach ($logits as $c => $logit) {
            $e = exp($logit - $maxLogit);
            $exps[$c] = $e;
            $sum += $e;
        }

        $probs = [];
        foreach ($exps as $c => $e) {
            $probs[$c] = $sum > 0.0 ? $e / $sum : 0.0;
        }

        return $probs;
    }
}
