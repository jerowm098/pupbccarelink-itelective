"""
PUPBC CareLink — Supervised ML Symptom Classifier Training & Evaluation Script
==============================================================================
Trains and evaluates two text classifiers on the bilingual (EN / TL / Taglish)
clinic symptom dataset (Top 15 Common Clinic Symptoms + out_of_scope) using
zero external dependencies (pure Python 3 standard library):

  1. Primary Model: TF-IDF (word 1-2 grams + char_wb 3-4 grams) +
     L2-Regularized Multinomial Logistic Regression (Softmax Cross-Entropy)
  2. Baseline Comparison: TF-IDF + Multinomial Naive Bayes (Laplace-smoothed)

Produces:
  - ml/evaluation_report.json                  (80/20 holdout + 5-fold CV metrics,
                                                per-class P/R/F1, confusion matrix)
  - backend/storage/app/ml/symptom_classifier.json (compact pure-PHP inference model)
"""

import csv
import json
import math
import random
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET_PATH = ROOT / "ml" / "dataset" / "clinic_symptoms_dataset.csv"
REPORT_PATH = ROOT / "ml" / "evaluation_report.json"
MODEL_EXPORT_PATH = ROOT / "backend" / "resources" / "ml" / "symptom_classifier.json"

CONFIDENCE_THRESHOLD = 0.50
RANDOM_SEED = 42

# Neutral bilingual stopwords (English + Tagalog filler words that appear across
# every symptom class and dilute discriminative symptom tokens).
STOPWORDS = {
    "a", "an", "the", "is", "am", "are", "was", "were", "be", "been", "to", "of",
    "in", "on", "at", "for", "with", "from", "by", "about", "as", "into", "or",
    "and", "but", "if", "it", "its", "this", "that", "these", "those", "my", "me",
    "i", "im", "i'm", "ive", "i've", "you", "your", "we", "our", "they", "have",
    "has", "had", "do", "does", "did", "can", "could", "should", "would", "will",
    "what", "how", "when", "where", "why", "any", "some", "very", "too", "so",
    "just", "right", "now", "today", "since", "earlier", "morning", "afternoon",
    "night", "yesterday", "last", "day", "hours", "two", "mild", "feel", "feeling",
    "feels", "got", "get", "getting", "help", "helps", "home", "remedy", "first",
    "aid", "nurse", "class", "campus",
    # Tagalog neutral fillers
    "ako", "ko", "po", "ang", "ng", "nang", "sa", "yung", "ung", "may", "meron",
    "ano", "anong", "paano", "bakit", "pwede", "pwedeng", "gagawin", "gawin",
    "kanina", "kaninang", "ngayon", "ngayong", "simula", "mula", "kagabi",
    "kahapon", "kasi", "dahil", "pero", "tapos", "parang", "yata", "lang", "din",
    "rin", "pa", "na", "ni", "si", "at", "o", "ba", "pag", "kapag", "tuwing",
    "medyo", "sobrang", "sobra", "grabe", "after", "during", "umaga", "hapon",
    "gabi", "araw", "nag", "na",
}


def normalize_text(text: str) -> str:
    text = text.lower().strip()
    # Replace hyphens & punctuation with spaces so "nag-lbm" -> "nag lbm"
    text = re.sub(r"[^a-z0-9'\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def extract_features(text: str) -> list[str]:
    norm = normalize_text(text)
    if not norm:
        return []
    raw_words = norm.split(" ")
    words = [w for w in raw_words if len(w) >= 2 and w not in STOPWORDS]
    if not words:
        words = [w for w in raw_words if len(w) >= 2]

    feats = []
    # Word unigrams
    for w in words:
        feats.append(f"w:{w}")
    # Word bigrams
    for i in range(len(words) - 1):
        feats.append(f"b:{words[i]}_{words[i + 1]}")
    # Character 3-grams and 4-grams within word boundaries (handles Tagalog affixes & typos)
    for w in words:
        if len(w) < 3:
            continue
        padded = f"<{w}>"
        for n in (3, 4):
            for i in range(len(padded) - n + 1):
                feats.append(f"c{n}:{padded[i:i + n]}")
    return feats


class TfidfVectorizer:
    def __init__(self, min_df: int = 1, max_features: int = 6000):
        self.min_df = min_df
        self.max_features = max_features
        self.vocab: dict[str, int] = {}
        self.idf: list[float] = []

    def fit(self, texts: list[str]) -> "TfidfVectorizer":
        n_docs = len(texts)
        df: Counter[str] = Counter()
        tf_total: Counter[str] = Counter()
        for t in texts:
            feats = extract_features(t)
            tf_total.update(feats)
            for f in set(feats):
                df[f] += 1

        # Prefer word unigrams/bigrams + highest-df char n-grams up to max_features
        eligible = [f for f, count in df.items() if count >= self.min_df]
        eligible.sort(key=lambda f: (0 if f.startswith("w:") or f.startswith("b:") else 1, -df[f], -tf_total[f], f))
        eligible = eligible[: self.max_features]

        self.vocab = {f: idx for idx, f in enumerate(eligible)}
        self.idf = [math.log((1.0 + n_docs) / (1.0 + df[f])) + 1.0 for f in eligible]
        return self

    def transform_one(self, text: str) -> dict[int, float]:
        counts = Counter(extract_features(text))
        vec: dict[int, float] = {}
        norm_sq = 0.0
        for feat, cnt in counts.items():
            idx = self.vocab.get(feat)
            if idx is None:
                continue
            weight = (1.0 + math.log(cnt)) * self.idf[idx]
            # Slight boost for exact word/bigram signals over character fragments
            if feat.startswith("w:"):
                weight *= 1.4
            elif feat.startswith("b:"):
                weight *= 1.25
            vec[idx] = weight
            norm_sq += weight * weight
        if norm_sq > 0.0:
            inv_norm = 1.0 / math.sqrt(norm_sq)
            for idx in vec:
                vec[idx] *= inv_norm
        return vec

    def transform(self, texts: list[str]) -> list[dict[int, float]]:
        return [self.transform_one(t) for t in texts]


def softmax(logits: list[float]) -> list[float]:
    m = max(logits)
    exps = [math.exp(x - m) for x in logits]
    s = sum(exps)
    return [e / s for e in exps]


class SoftmaxLogisticRegression:
    """L2-regularized Multinomial Logistic Regression trained with Adam (sparse updates)."""

    def __init__(self, n_classes: int, n_features: int, l2: float = 1e-4, lr: float = 0.14, epochs: int = 55):
        self.n_classes = n_classes
        self.n_features = n_features
        self.l2 = l2
        self.lr = lr
        self.epochs = epochs
        self.W = [[0.0] * n_features for _ in range(n_classes)]
        self.b = [0.0] * n_classes

    def fit(self, X: list[dict[int, float]], y: list[int]) -> "SoftmaxLogisticRegression":
        n = len(X)
        if n == 0:
            return self
        counts = Counter(y)
        class_weight = {c: n / (self.n_classes * counts[c]) for c in counts}

        # Collect only feature indices that actually appear in training samples
        active_set = set()
        for vec in X:
            active_set.update(vec.keys())
        active_indices = sorted(active_set)

        mW = [[0.0] * self.n_features for _ in range(self.n_classes)]
        vW = [[0.0] * self.n_features for _ in range(self.n_classes)]
        mb = [0.0] * self.n_classes
        vb = [0.0] * self.n_classes
        beta1, beta2, eps = 0.9, 0.999, 1e-8
        inv_n = 1.0 / n

        for epoch in range(1, self.epochs + 1):
            gW = [defaultdict(float) for _ in range(self.n_classes)]
            gb = [0.0] * self.n_classes

            for vec, target in zip(X, y):
                logits = list(self.b)
                for c in range(self.n_classes):
                    Wc = self.W[c]
                    acc = logits[c]
                    for idx, val in vec.items():
                        acc += Wc[idx] * val
                    logits[c] = acc

                probs = softmax(logits)
                cw = class_weight[target] * inv_n
                for c in range(self.n_classes):
                    diff = (probs[c] - (1.0 if c == target else 0.0)) * cw
                    gb[c] += diff
                    gWc = gW[c]
                    for idx, val in vec.items():
                        gWc[idx] += diff * val

            lr_t = max(self.lr * 0.5 * (1.0 + math.cos(math.pi * (epoch - 1) / self.epochs)), self.lr * 0.05)
            bc1 = 1.0 - beta1 ** epoch
            bc2 = 1.0 - beta2 ** epoch

            for c in range(self.n_classes):
                gb_c = gb[c]
                mb[c] = beta1 * mb[c] + (1.0 - beta1) * gb_c
                vb[c] = beta2 * vb[c] + (1.0 - beta2) * (gb_c * gb_c)
                self.b[c] -= lr_t * (mb[c] / bc1) / (math.sqrt(vb[c] / bc2) + eps)

                Wc = self.W[c]
                gWc = gW[c]
                mWc = mW[c]
                vWc = vW[c]
                l2 = self.l2
                for j in active_indices:
                    g = gWc.get(j, 0.0) + l2 * Wc[j]
                    m_val = beta1 * mWc[j] + (1.0 - beta1) * g
                    v_val = beta2 * vWc[j] + (1.0 - beta2) * (g * g)
                    mWc[j] = m_val
                    vWc[j] = v_val
                    Wc[j] -= lr_t * (m_val / bc1) / (math.sqrt(v_val / bc2) + eps)

        return self

    def predict_proba(self, vec: dict[int, float]) -> list[float]:
        logits = list(self.b)
        for c in range(self.n_classes):
            Wc = self.W[c]
            acc = logits[c]
            for idx, val in vec.items():
                acc += Wc[idx] * val
            logits[c] = acc
        return softmax(logits)

    def predict(self, X: list[dict[int, float]]) -> list[int]:
        preds = []
        for vec in X:
            probs = self.predict_proba(vec)
            preds.append(max(range(self.n_classes), key=probs.__getitem__))
        return preds


class MultinomialNaiveBayes:
    """Laplace-smoothed Multinomial Naive Bayes baseline on TF-IDF features."""

    def __init__(self, n_classes: int, n_features: int, alpha: float = 0.25):
        self.n_classes = n_classes
        self.n_features = n_features
        self.alpha = alpha
        self.class_log_prior = [0.0] * n_classes
        self.feature_log_prob = [[0.0] * n_features for _ in range(n_classes)]

    def fit(self, X: list[dict[int, float]], y: list[int]) -> "MultinomialNaiveBayes":
        n = len(X)
        class_counts = [0] * self.n_classes
        feat_sums = [[0.0] * self.n_features for _ in range(self.n_classes)]
        totals = [0.0] * self.n_classes

        for vec, target in zip(X, y):
            class_counts[target] += 1
            for idx, val in vec.items():
                feat_sums[target][idx] += val
                totals[target] += val

        for c in range(self.n_classes):
            self.class_log_prior[c] = math.log((class_counts[c] + 1e-9) / n)
            denom = totals[c] + self.alpha * self.n_features
            for j in range(self.n_features):
                self.feature_log_prob[c][j] = math.log((feat_sums[c][j] + self.alpha) / denom)
        return self

    def predict(self, X: list[dict[int, float]]) -> list[int]:
        preds = []
        for vec in X:
            scores = list(self.class_log_prior)
            for c in range(self.n_classes):
                flp = self.feature_log_prob[c]
                s = scores[c]
                for idx, val in vec.items():
                    s += flp[idx] * val
                scores[c] = s
            preds.append(max(range(self.n_classes), key=scores.__getitem__))
        return preds


def stratified_split(rows: list[tuple[str, str]], test_ratio: float = 0.2, seed: int = RANDOM_SEED):
    rng = random.Random(seed)
    by_label = defaultdict(list)
    for text, label in rows:
        by_label[label].append((text, label))

    train, test = [], []
    for label in sorted(by_label.keys()):
        items = list(by_label[label])
        rng.shuffle(items)
        n_test = max(1, int(round(len(items) * test_ratio)))
        test.extend(items[:n_test])
        train.extend(items[n_test:])
    rng.shuffle(train)
    rng.shuffle(test)
    return train, test


def stratified_kfolds(rows: list[tuple[str, str]], k: int = 5, seed: int = RANDOM_SEED):
    rng = random.Random(seed)
    by_label = defaultdict(list)
    for text, label in rows:
        by_label[label].append((text, label))

    folds: list[list[tuple[str, str]]] = [[] for _ in range(k)]
    for label in sorted(by_label.keys()):
        items = list(by_label[label])
        rng.shuffle(items)
        for i, item in enumerate(items):
            folds[i % k].append(item)
    return folds


def compute_metrics(y_true: list[int], y_pred: list[int], labels: list[str]) -> dict:
    n = len(y_true)
    correct = sum(1 for a, b in zip(y_true, y_pred) if a == b)
    accuracy = correct / n if n else 0.0

    k = len(labels)
    cm = [[0] * k for _ in range(k)]
    for t, p in zip(y_true, y_pred):
        cm[t][p] += 1

    per_class = {}
    precisions, recalls, f1s = [], [], []
    for i, label in enumerate(labels):
        tp = cm[i][i]
        fp = sum(cm[r][i] for r in range(k) if r != i)
        fn = sum(cm[i][c] for c in range(k) if c != i)
        support = sum(cm[i])
        prec = tp / (tp + fp) if (tp + fp) else 0.0
        rec = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
        precisions.append(prec)
        recalls.append(rec)
        f1s.append(f1)
        per_class[label] = {
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "support": support,
        }

    return {
        "accuracy": round(accuracy, 4),
        "macro_precision": round(sum(precisions) / k, 4),
        "macro_recall": round(sum(recalls) / k, 4),
        "macro_f1": round(sum(f1s) / k, 4),
        "correct": correct,
        "total": n,
        "per_class": per_class,
        "confusion_matrix": cm,
    }


def evaluate_model(train_rows, test_rows, labels, model_type="logreg"):
    label_to_idx = {l: i for i, l in enumerate(labels)}
    vec = TfidfVectorizer(min_df=1, max_features=3000).fit([t for t, _ in train_rows])
    X_train = vec.transform([t for t, _ in train_rows])
    y_train = [label_to_idx[l] for _, l in train_rows]
    X_test = vec.transform([t for t, _ in test_rows])
    y_test = [label_to_idx[l] for _, l in test_rows]

    if model_type == "logreg":
        clf = SoftmaxLogisticRegression(len(labels), len(vec.vocab)).fit(X_train, y_train)
    else:
        clf = MultinomialNaiveBayes(len(labels), len(vec.vocab)).fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    return compute_metrics(y_test, y_pred, labels), vec, clf


def main():
    with DATASET_PATH.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        rows = [(r["text"], r["label"]) for r in reader]

    labels = sorted({label for _, label in rows})
    label_to_idx = {l: i for i, l in enumerate(labels)}

    print(f"Loaded {len(rows)} samples across {len(labels)} classes.")

    # 1. Holdout 80/20 evaluation
    train_rows, test_rows = stratified_split(rows, test_ratio=0.2, seed=RANDOM_SEED)
    logreg_holdout, _, _ = evaluate_model(train_rows, test_rows, labels, "logreg")
    nb_holdout, _, _ = evaluate_model(train_rows, test_rows, labels, "nb")

    # 2. 5-Fold Stratified Cross-Validation
    folds = stratified_kfolds(rows, k=5, seed=RANDOM_SEED)
    logreg_cv_scores = []
    nb_cv_scores = []
    for i in range(5):
        val_fold = folds[i]
        tr_fold = [item for j, f in enumerate(folds) if j != i for item in f]
        m_lr, _, _ = evaluate_model(tr_fold, val_fold, labels, "logreg")
        m_nb, _, _ = evaluate_model(tr_fold, val_fold, labels, "nb")
        logreg_cv_scores.append(m_lr["accuracy"])
        nb_cv_scores.append(m_nb["accuracy"])

    logreg_cv_mean = round(sum(logreg_cv_scores) / len(logreg_cv_scores), 4)
    nb_cv_mean = round(sum(nb_cv_scores) / len(nb_cv_scores), 4)

    print("\n=== 80/20 Holdout Evaluation ===")
    print(f"TF-IDF + Logistic Regression : Accuracy={logreg_holdout['accuracy']*100:.2f}% | Macro F1={logreg_holdout['macro_f1']*100:.2f}%")
    print(f"TF-IDF + Naive Bayes         : Accuracy={nb_holdout['accuracy']*100:.2f}% | Macro F1={nb_holdout['macro_f1']*100:.2f}%")
    print("\n=== 5-Fold Stratified Cross-Validation ===")
    print(f"TF-IDF + Logistic Regression : Mean Accuracy={logreg_cv_mean*100:.2f}% (folds: {[round(s*100, 1) for s in logreg_cv_scores]})")
    print(f"TF-IDF + Naive Bayes         : Mean Accuracy={nb_cv_mean*100:.2f}% (folds: {[round(s*100, 1) for s in nb_cv_scores]})")

    # 3. Train final production model on 100% of dataset & export compact JSON for PHP
    full_vec = TfidfVectorizer(min_df=1, max_features=3000).fit([t for t, _ in rows])
    X_all = full_vec.transform([t for t, _ in rows])
    y_all = [label_to_idx[l] for _, l in rows]
    final_clf = SoftmaxLogisticRegression(len(labels), len(full_vec.vocab)).fit(X_all, y_all)

    # Prune near-zero weights (< 0.005) to keep exported JSON super fast & lightweight in PHP
    sparse_weights = []
    total_nonzero = 0
    for c in range(len(labels)):
        row_map = {}
        for j, w in enumerate(final_clf.W[c]):
            if abs(w) >= 0.005:
                row_map[str(j)] = round(w, 4)
                total_nonzero += 1
        sparse_weights.append(row_map)

    exported_model = {
        "version": "1.0.0",
        "algorithm": "TF-IDF (word 1-2 grams + char 3-4 grams) + L2 Multinomial Logistic Regression",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_size": len(rows),
        "confidence_threshold": CONFIDENCE_THRESHOLD,
        "labels": labels,
        "vocab": full_vec.vocab,
        "idf": [round(v, 5) for v in full_vec.idf],
        "bias": [round(v, 5) for v in final_clf.b],
        "weights": sparse_weights,
        "metrics_summary": {
            "holdout_accuracy": logreg_holdout["accuracy"],
            "holdout_macro_f1": logreg_holdout["macro_f1"],
            "cv5_mean_accuracy": logreg_cv_mean,
            "baseline_nb_holdout_accuracy": nb_holdout["accuracy"],
            "baseline_nb_cv5_mean_accuracy": nb_cv_mean,
        },
    }

    MODEL_EXPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with MODEL_EXPORT_PATH.open("w", encoding="utf-8") as f:
        json.dump(exported_model, f, ensure_ascii=False, separators=(",", ":"))

    # 4. Run unseen realistic test probes to verify real-world generalization
    unseen_probes = [
        ("masakit po ulo ko kaka-review kagabi", "headache"),
        ("inuubo ako tapos may konting plema", "cough"),
        ("parang may sinat ako 38.0 temp ko", "fever"),
        ("humihilab tiyan ko after kumain", "stomach_pain"),
        ("nangangasim sikmura ko kasi nagkape ako", "hyperacidity"),
        ("mahirap lumunok masakit lalamunan ko", "sore_throat"),
        ("nagpapantal braso ko sobrang kati", "allergy"),
        ("natapilok ako sa court namamaga paa ko", "sprain"),
        ("nahihilo ako parang umiikot paligid", "dizziness"),
        ("nag lbm ako kanina pang umaga", "lbm"),
        ("sakit ng puson ko dysme today", "hypogastric_pain"),
        ("barado ilong ko sinisipon ako", "colds"),
        ("nagasgasan tuhod ko may konting dugo", "minor_wound"),
        ("sumasakit bagang ko pag uminom ng malamig", "toothache"),
        ("nanghihina ako sobrang init sa labas", "fatigue"),
        ("naninikip dibdib ko hirap ako huminga", "out_of_scope"),
        ("masakit umihi parang may uti ako", "out_of_scope"),
        ("anong oras bukas ang clinic?", "out_of_scope"),
    ]
    probe_results = []
    probe_correct = 0
    for text, expected in unseen_probes:
        probs = final_clf.predict_proba(full_vec.transform_one(text))
        best_idx = max(range(len(labels)), key=probs.__getitem__)
        pred = labels[best_idx]
        conf = round(probs[best_idx], 4)
        ok = pred == expected
        if ok:
            probe_correct += 1
        probe_results.append({
            "text": text,
            "expected": expected,
            "predicted": pred,
            "confidence": conf,
            "correct": ok,
        })

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "path": "ml/dataset/clinic_symptoms_dataset.csv",
            "total_samples": len(rows),
            "num_classes": len(labels),
            "classes": labels,
            "train_split": len(train_rows),
            "test_split": len(test_rows),
        },
        "primary_model": {
            "name": "TF-IDF + L2 Multinomial Logistic Regression",
            "holdout_80_20": logreg_holdout,
            "cv5_fold_accuracies": [round(s, 4) for s in logreg_cv_scores],
            "cv5_mean_accuracy": logreg_cv_mean,
            "vocab_size": len(full_vec.vocab),
            "nonzero_weights": total_nonzero,
            "confidence_threshold": CONFIDENCE_THRESHOLD,
        },
        "baseline_model": {
            "name": "TF-IDF + Multinomial Naive Bayes",
            "holdout_80_20": nb_holdout,
            "cv5_fold_accuracies": [round(s, 4) for s in nb_cv_scores],
            "cv5_mean_accuracy": nb_cv_mean,
        },
        "unseen_probes": {
            "passed": probe_correct,
            "total": len(unseen_probes),
            "results": probe_results,
        },
    }

    with REPORT_PATH.open("w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    size_kb = MODEL_EXPORT_PATH.stat().st_size / 1024
    print(f"\nExported PHP model -> {MODEL_EXPORT_PATH} ({size_kb:.1f} KB, {len(full_vec.vocab)} features, {total_nonzero} nonzero weights)")
    print(f"Exported evaluation report -> {REPORT_PATH}")
    print(f"Unseen realistic probes: {probe_correct}/{len(unseen_probes)} passed")
    for p in probe_results:
        mark = "OK" if p["correct"] else "MISS"
        print(f"  [{mark}] ({p['confidence']*100:5.1f}%) {p['predicted']:18s} | exp={p['expected']:18s} | {p['text']}")


if __name__ == "__main__":
    main()
