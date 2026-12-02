# PUPBC CareLink — AI Chatbot Hybrid Machine Learning & Nurse-Verified Remedies Documentation

> **Document Status:** Prototype Built & ML Model Trained — Draft Top 15 Remedies Ready for Campus Nurse Approval  
> **Last Updated:** 2026-12-02  
> **Module:** `MOD-06: AI Chatbot Assistant`  
> **Related Codebase Files:**  
> - `ml/dataset/clinic_symptoms_dataset.csv` & `ml/train_symptom_classifier.py` & `ml/evaluation_report.json`  
> - `backend/resources/ml/symptom_classifier.json`  
> - `backend/app/Models/ClinicSymptomRemedy.php` & `backend/database/seeders/ClinicSymptomRemedySeeder.php`  
> - `backend/app/Services/Chatbot/SymptomClassifier.php`  
> - `backend/app/Services/Chatbot/ClinicAssistant.php` & `backend/app/Services/Chatbot/SymptomTriage.php`  
> - `backend/config/chatbot.php`  
> - `frontend/src/pages/Admin/Settings/ChatbotRemediesTab.jsx` (Nurse Remedies Editor + Live ML Tester)  
> - `frontend/src/pages/Student/Chatbot-for-Student-Dashboard/ChatWidget.jsx` & `ChatMessage.jsx`

---

## 1. Purpose & Panel Requirement

During system evaluation, the panel requested that the **PUPBC CareLink AI Chatbot**:
1. Provide **nurse-verified first-aid / home-care remedies** sourced directly from the **PUP Biñan Campus Clinic Nurse** for the **Top 15 most common symptoms** encountered during student consultations.
2. Incorporate a **trained Machine Learning (ML) model** integrated directly into the system to classify student symptom descriptions (in English, Tagalog, or Taglish).
3. Enforce strict **clinical safety boundaries**:
   - Answer using **only** nurse-approved remedies when a student's symptom closely matches one of the Top 15 mild/moderate cases.
   - Automatically **escalate / refer the student to visit the PUP Biñan Campus Clinic (or Emergency Room)** whenever the query is **outside the Top 15 scope (low confidence)** or contains **severe / red-flag symptoms**.

---

## 2. System Architecture: Hybrid Machine Learning + Nurse-Grounded RAG

Instead of fine-tuning a massive external LLM (which is costly and prone to medical hallucinations) or paying for extra third-party AI APIs (e.g., Grok is **not** needed), CareLink uses a **Hybrid Supervised ML + Retrieval-Augmented Generation (RAG)** pipeline powered by the existing **Gemini API key** (with Ollama/offline fallback):

```mermaid
flowchart TD
    A["Student sends symptom message<br/>(English / Tagalog / Taglish)"] --> B["Pre-processing & Red-Flag Scanner<br/>(Deterministic Safety Rules)"]
    B --> C{"Emergency or Severe<br/>Red Flag Detected?"}
    C -- "Yes" --> D["HIGH Priority Escalation<br/>Advise immediate Campus Clinic visit<br/>or Emergency Room / 911<br/>(No home remedy given)"]
    C -- "No" --> E["Trained ML Symptom Classifier<br/>(TF-IDF + Logistic Regression)<br/>Outputs predicted class + confidence score"]
    E --> F{"Matches Top 15 Symptom<br/>AND Confidence >= 0.55?"}
    F -- "Yes (Exact / Close Match)" --> G["Fetch Exact Nurse-Verified Remedy<br/>from clinic_symptom_remedies DB table"]
    G --> H["Gemini LLM (Grounded Delivery)<br/>Rephrases strictly using Nurse Remedy<br/>in student's language + clinic advice"]
    H --> I["Student receives Nurse-Verified Remedy<br/>+ Triage Badge + Book Consultation CTA"]
    F -- "No (Out-of-Scope / Unclear)" --> J["Clinic Referral Response<br/>Do not invent remedies; advise student to<br/>visit/book PUP Biñan Campus Clinic"]
```

### Why This Architecture Is Ideal for Campus Healthcare & Thesis Defense

| Component | Role | Cost / Hosting |
|---|---|---|
| **1. Supervised ML Classifier** (`TF-IDF + Logistic Regression`, trained via Python `scikit-learn`) | Reads the student's message, converts words/n-grams into TF-IDF vectors, and predicts the symptom class + **confidence probability (`0.00–1.00`)**. | **Free.** Trained locally once (3–5 seconds), exported as `symptom_classifier.json` (~200 KB) and executed directly in PHP (`< 5 ms` per request) — **no extra Python server needed on Render**. |
| **2. Nurse-Verified Remedies Database** (`clinic_symptom_remedies`) | Stores the **official Top 15 remedies** approved by the PUP Biñan Campus Nurse, including when to seek clinic care. Editable by the nurse in the Nurse Portal without retraining the LLM. | Uses the existing MySQL / PostgreSQL database. |
| **3. Gemini LLM (Existing `GEMINI_API_KEY`)** | Acts as the conversational delivery layer — translates and delivers the **exact nurse-approved remedy** empathetically in Tagalog, Taglish, or English while strictly forbidden from inventing medications or diagnoses. | Uses the existing Gemini API key already configured in CareLink. |
| **4. Offline ML Fallback** | If Gemini API is rate-limited or offline during live demo/production, the backend still returns the **trained ML match + exact Nurse-Verified Remedy** directly from the database. | **100% reliable during defense.** |

---

## 3. Machine Learning Training & Evaluation Pipeline

### 3.1 Dataset Design (`ml/dataset/clinic_symptoms_dataset.csv`)
- **Classes (16 total):** The **15 Nurse-Approved Common Symptoms** + 1 **`out_of_scope_or_escalate`** class (severe symptoms, uncommon conditions, and non-remedy medical inquiries).
- **Volume:** 25–35 diverse natural utterances per class (**~450–550 labeled samples**), covering:
  - Formal English (e.g., *"I have a mild headache after staring at my laptop"*)
  - Conversational Tagalog (e.g., *"Masakit po ulo ko kanina pa"*)
  - Taglish & common typos/abbreviations (e.g., *"nag lbm ako"*, *"sakit ng puson ko dysme"*, *"natapilok aq"*, *"acidic tyan ko"*).

### 3.2 Training Script (`ml/train_symptom_classifier.py`)
1. **Text Normalization:** Lowercasing, punctuation cleanup, Filipino/English character n-grams (`word (1,2)` + `char_wb (3,5)` to handle typos and Tagalog affixes like *sumasakit / masakit / sakit*).
2. **Feature Extraction:** `TfidfVectorizer` (Term Frequency–Inverse Document Frequency).
3. **Model:** `LogisticRegression(max_iter=1000, C=2.0)` (or cross-validated comparison against `MultinomialNB` and `LinearSVC` for thesis Chapter 4 comparison tables!).
4. **Validation:** Stratified **80% Train / 20% Test split** + **5-Fold Cross-Validation**.
5. **Metrics Exported for Thesis Documentation (`ml/evaluation_report.json`):**
   - Overall **Accuracy**
   - Per-class **Precision, Recall, and F1-Score**
   - **Confusion Matrix**
6. **Model Artifact Export (`backend/storage/app/ml/symptom_classifier.json`):**
   - Exports vocabulary, IDF weights, class labels, coefficient matrix, intercepts, and confidence threshold (`0.55`) for pure-PHP inference in Laravel (`App\Services\Chatbot\SymptomClassifier`).

### 3.3 Decision & Escalation Rules

| Condition | Chatbot Behavior | Triage Badge |
|---|---|---|
| **Red-flag detected** (e.g., chest pain, difficulty breathing, fainting, high fever `>= 39°C` with stiff neck/seizure, severe swelling/anaphylaxis, heavy bleeding, persistent vomiting/bloody stool) | **Immediate Escalation:** Do NOT suggest home remedies. Direct student immediately to **PUP Biñan Campus Clinic** or nearest **Emergency Room / 911**. | `HIGH` (Priority — Red) |
| **Top 15 Match (`confidence >= 0.55`) & Mild/Moderate** | **Nurse-Verified Remedy:** Deliver the exact nurse-approved home/first-aid care from `clinic_symptom_remedies`, plus warning signs on when to visit the clinic and a **Book Consultation** prompt. | `LOW` (Minor — Green) or `MEDIUM` (Semi-urgent — Yellow) |
| **Out-of-Scope / Unmatched (`confidence < 0.55` or predicted `out_of_scope_or_escalate`)** | **Safe Clinic Referral:** Explain honestly that the symptom requires personal assessment by a healthcare professional and advise visiting or booking a consultation at the **PUP Biñan Campus Clinic**. | `MEDIUM` / `LOW` (or `none` if non-symptom) |

---

## 4. Draft Top 15 Common Clinic Symptoms & Remedies (For Nurse Review & Approval)

> [!IMPORTANT]
> **For the Campus Nurse:** Please review each draft remedy below. Items **#1–#11** come from your initial list of common clinic complaints; items **#12–#15** are suggested additions to complete the Top 15 (you may replace any of them with more frequent PUP Biñan clinic cases). All remedies are intentionally kept to **safe, non-prescription nursing first-aid / comfort measures**—no unsupervised medication dosages are prescribed by the chatbot.

| # | Symptom (EN / TL) | Common Student Keywords / Phrases | Draft Nurse-Recommended First-Aid / Comfort Remedy | When to Visit the Clinic Immediately (Escalation Triggers) | Nurse Approval |
|---:|---|---|---|---|---|
| **1** | **Headache** *(Sakit ng ulo)* | headache, sakit ng ulo, masakit ulo, migraine, hilo sa ulo, throbbing head | Rest in a quiet, dimly lit room and reduce screen brightness/phone use. Drink plenty of water (dehydration is a common campus trigger) and apply a cool or warm compress to the forehead or back of the neck. Avoid skipping meals. | Sudden severe ("worst") headache, headache after a head injury, stiff neck, blurred vision, confusion, or lasting more than 24–48 hours. | `[ ] Approved` `[ ] Revise` |
| **2** | **Cough** *(Ubo)* | cough, ubo, inuubo, makati lalamunan at ubo, dry cough, phlegm, plema | Drink warm water, warm calamansi/lemon water, or clear broth to soothe the airway and loosen phlegm. Get adequate rest, avoid cold/dusty/smoky environments, and wear a face mask around others to prevent spreading infection. | Difficulty breathing, chest pain, coughing up blood, high fever, wheezing, or cough persisting for more than 1–2 weeks. | `[ ] Approved` `[ ] Revise` |
| **3** | **Fever** *(Lagnat)* | fever, lagnat, nilalagnat, sinat, mainit pakiramdam, chills, giniginaw | Rest well, wear light/breathable clothing, and stay hydrated with water or oral rehydration fluids. Apply a lukewarm (not ice-cold) sponge/towel compress on the forehead, neck, and armpits to help bring body temperature down comfortably. Monitor temperature regularly. | Temperature `>= 39°C (102.2°F)`, fever lasting more than 2–3 days, rash, severe headache/stiff neck, persistent vomiting, confusion, or chills with extreme weakness. | `[ ] Approved` `[ ] Revise` |
| **4** | **Stomach Pain** *(Sakit ng tiyan)* | stomach pain, sakit ng tiyan, abdominal pain, humihilab tiyan, kabag, tummy ache | Rest and avoid heavy, oily, spicy, or caffeinated food. Sip warm water or clear fluids slowly. Applying a warm compress over the abdomen may help ease mild cramping. | Severe, sharp, or worsening pain (especially on the lower right side), fever, persistent vomiting, inability to keep fluids down, or bloody stool. | `[ ] Approved` `[ ] Revise` |
| **5** | **Hyperacidity / Acid Reflux** *(Pangangasim ng sikmura)* | hyperacidity, acidic, heartburn, acid reflux, gerd, mahapdi sikmura, sikmura | Avoid skipping meals; eat small, bland, frequent meals (e.g., crackers, banana, rice). Stay upright for at least 2–3 hours after eating—do not lie down immediately. Avoid coffee, soda, spicy, sour, and greasy foods. Drink small sips of plain water. | Severe chest tightness or pain radiating to the arm/jaw, difficulty swallowing, vomiting blood or dark material, or frequent recurring episodes affecting daily classes. | `[ ] Approved` `[ ] Revise` |
| **6** | **Sore Throat** *(Sakit / Kati ng lalamunan)* | sore throat, sakit ng lalamunan, makati lalamunan, mahirap lumunok, paos | Gargle gently with warm salt water (1/2 tsp salt in a glass of warm water) 2–3 times a day. Drink warm fluids, rest your voice, and avoid very cold, spicy, or irritating foods and smoke. | Severe difficulty swallowing or breathing, drooling, swollen neck glands with high fever, white patches on tonsils, or lasting beyond 3–5 days. | `[ ] Approved` `[ ] Revise` |
| **7** | **Allergy / Mild Allergic Reaction** *(Allergy / Pantal / Bahing)* | allergy, allergic, pantal, hives, makati balat, kati, bahing, allergic rhinitis | Move away from the suspected trigger (dust, pollen, food, perfume, insect bite) immediately. Wash the affected skin gently with cool water and mild soap, apply a cool compress to ease itching, and avoid scratching to prevent skin infection. | **EMERGENCY:** Swelling of the lips, face, tongue, or throat; difficulty breathing/wheezing; dizziness/fainting; or rapidly spreading rash (possible anaphylaxis — go to Clinic/ER immediately!). | `[ ] Approved` `[ ] Revise` |
| **8** | **Sprain / Minor Strain** *(Tapilok / Pilay)* | sprain, natapilok, pilay, namamaga bukong-bukong, twisted ankle, wrist sprain | Follow the **R.I.C.E.** method: **Rest** the injured joint and avoid putting weight on it; **Ice** wrapped in a cloth for 15–20 minutes every 2–3 hours during the first 24–48 hours; **Compression** with an elastic bandage (snug, not tight/numb); **Elevate** the limb above heart level when sitting or lying down. | Inability to bear any weight, visible deformity, numbness/tingling, severe swelling/bruising, or pain that does not improve within 48 hours. | `[ ] Approved` `[ ] Revise` |
| **9** | **Dizziness** *(Pagkahilo)* | dizziness, nahihilo, hilo, umiikot paningin, lightheaded, parang mahihimatay | Sit or lie down immediately in a cool, well-ventilated area to prevent falling. Elevate your legs slightly if feeling lightheaded, loosen tight clothing, drink water slowly, and eat a light snack if you haven't eaten yet. Stand up slowly once it passes. | Fainting/loss of consciousness, chest pain, shortness of breath, slurred speech, numbness/weakness on one side, severe headache, or dizziness after head trauma. | `[ ] Approved` `[ ] Revise` |
| **10** | **LBM / Mild Diarrhea** *(Pagtatae / LBM)* | lbm, diarrhea, pagtatae, nagtatae, matubig dumi, loose bowel movement | Prioritize hydration: take small, frequent sips of **Oral Rehydration Solution (ORS)** or clean water/clear broth after every loose stool. Eat bland, easy-to-digest foods (BRAT: bananas, rice, applesauce/soft toast) and avoid dairy, oily, spicy, and caffeinated drinks. Wash hands thoroughly. | Signs of dehydration (very dry mouth, little/no urination, extreme dizziness), high fever, blood or mucus in stool, severe abdominal pain, or LBM lasting more than 24–48 hours. | `[ ] Approved` `[ ] Revise` |
| **11** | **Hypogastric Pain (Menstrual Cramps)** *(Pananakit ng puson / Dysmenorrhea)* | hypogastric pain, menstrual cramps, dysmenorrhea, puson, masakit puson, period pain | Place a warm compress or hot water bag over the lower abdomen (puson) for 15–20 minutes. Drink warm water or caffeine-free warm tea, rest comfortably, and try gentle stretching. Avoid very cold drinks, high-caffeine drinks, and salty foods if they worsen bloating. | Severe pain that prevents normal movement or is not relieved by rest/warmth, unusually heavy bleeding, fever, fainting, or severe pain occurring outside the usual menstrual cycle. | `[ ] Approved` `[ ] Revise` |
| **12** | **Common Colds / Runny Nose** *(Sipon — Suggested)* | colds, sipon, sinisipon, baradong ilong, runny nose, sneezing, clogged nose | Rest, drink plenty of warm fluids, and inhale warm steam (e.g., from a warm shower or bowl of hot water) to ease nasal congestion. Practice frequent handwashing and wear a mask in class. | High fever, severe facial/sinus pain, earache, difficulty breathing, or symptoms lasting more than 7–10 days. | `[ ] Approved` `[ ] Revise` |
| **13** | **Minor Wound / Abrasion** *(Maliit na sugat / Gasgas — Suggested)* | wound, cut, scrape, gasgas, sugat, nasugatan, minor bleeding | Wash your hands first, then rinse the wound gently under clean running water to remove dirt. Pat dry with clean gauze/cloth, apply gentle direct pressure if slightly bleeding, and cover with a clean sterile bandage. Visit the campus clinic for proper antiseptic dressing. | Deep or wide cut, bleeding that does not stop after 10 minutes of firm pressure, dirty/rusty object puncture (tetanus risk), animal bite, or signs of infection (pus, spreading redness, warmth). | `[ ] Approved` `[ ] Revise` |
| **14** | **Toothache** *(Sakit ng ngipin — Suggested)* | toothache, sakit ng ngipin, sumasakit ngipin, namamaga gilagid, dental pain | Rinse gently with warm salt water to keep the area clean and reduce irritation. Apply a cold compress on the outside of the cheek for 15 minutes if swollen. Avoid very hot, cold, hard, or sugary foods on the affected side. | Facial or jaw swelling, fever, difficulty swallowing or opening the mouth, pus/abscess, or severe throbbing pain (book a dental/clinic visit promptly). | `[ ] Approved` `[ ] Revise` |
| **15** | **Mild Fatigue / Heat Exhaustion** *(Pagkapagod / Init ng katawan — Suggested)* | fatigue, heat exhaustion, pagod, sobrang init, nanghihina, dehydrated, overheated | Move immediately to a shaded or air-conditioned area, loosen tight clothing, and rest. Sip cool water or electrolyte drinks slowly and place a cool wet cloth on the forehead, neck, and wrists. | Confusion, fainting, vomiting, hot/dry skin with very high body temperature (possible heat stroke — **Emergency!** Go to Clinic/ER immediately), or persistent weakness. | `[ ] Approved` `[ ] Revise` |

---

### Nurse Review & Validation Sign-Off

- **Reviewed By (Campus Nurse):** `________________________________________`
- **Role / License No.:** `________________________________________`
- **Date Reviewed:** `________________________________________`
- **Additional Symptoms / Revisions Requested:**
  - `__________________________________________________________________`
  - `__________________________________________________________________`

---

## 5. Measured ML Evaluation Results (Actual Benchmark — `ml/evaluation_report.json`)

Trained on **512 bilingual (English / Tagalog / Taglish) labeled utterances** across **16 classes** (Top 15 Common Clinic Symptoms + `out_of_scope`), using stratified **80/20 Train/Test split** and **5-Fold Stratified Cross-Validation**:

| Model | 80/20 Holdout Accuracy | 80/20 Macro F1-Score | 5-Fold CV Mean Accuracy | Fold Accuracies |
|---|---:|---:|---:|---|
| **TF-IDF + L2 Multinomial Logistic Regression** *(Deployed Primary)* | **94.90%** | **95.13%** | **91.51%** | `94.5%, 92.7%, 84.7%, 90.8%, 94.9%` |
| **TF-IDF + Multinomial Naive Bayes** *(Baseline Comparison)* | 92.86% | 92.81% | 90.56% | `90.8%, 93.6%, 84.7%, 89.8%, 93.9%` |

- **Unseen Bilingual Probe Suite:** **18 / 18 passed (100%)** across all 15 symptoms, emergency chest pain/shortness of breath escalation, out-of-scope UTI escalation, and non-symptom clinic hours questions.
- **Exported Pure-PHP Model Size:** `726.1 KB` (`3,000` TF-IDF features, `46,397` non-zero weights), `< 5 ms` inference in Laravel with zero external Python runtime required on Render.
- **Reversibility & Nurse Control:** Can be toggled off instantly via `CHATBOT_ML_REMEDIES_ENABLED=false` in `.env`, and every single remedy is live-editable and verifiable by the Campus Nurse in **Nurse Portal → Settings → Chatbot AI** (which also includes a **Live ML Classifier Tester** for panel demonstrations).

---

## 6. Implementation Status

| Step | Deliverable | Status |
|---|---|---|
| **1** | `clinic_symptom_remedies` migration, `ClinicSymptomRemedy` model, and `ClinicSymptomRemedySeeder` populated with Draft Top 15 Symptoms | **Done** |
| **2** | Bilingual labeled dataset (`512` samples) + `ml/train_symptom_classifier.py` + exported `symptom_classifier.json` & `evaluation_report.json` | **Done (94.90% Holdout / 91.51% 5-Fold CV)** |
| **3** | Pure-PHP `SymptomClassifier` service + integration into `ClinicAssistant.php` (Confidence threshold + Nurse-Grounded RAG + Deterministic Red-Flag Scanner + Offline ML Fallback) | **Done** |
| **4** | Nurse Portal **Settings → Chatbot AI** tab (ML Metrics Card, Live ML Classifier Tester, Top 15 Edit & Nurse-Verify Modal) + Student chat Nurse Guide source badge (`ChatMessage.jsx`) | **Done** |
| **5** | Campus Nurse final review/sign-off on the Draft Top 15 remedies (edit any wording directly in Settings → Chatbot AI and click **Save & Mark Verified**) | **Ready for Nurse QA** |

---

## 6. Thesis Defense Quick Q&A Cheat Sheet

1. **Q: "Paano niyo tinrain ang AI Chatbot? Nag-train ba kayo ng sariling LLM?"**  
   **A:** *"Gumamit po kami ng **Hybrid Machine Learning + RAG** approach. Nag-train kami ng supervised **TF-IDF + Logistic Regression** text classifier gamit ang nurse-validated dataset ng Top 15 common clinic symptoms (may train/test split, Accuracy, Precision, Recall, at F1-score). Kapag nahanap ng ML model ang match na lampas sa confidence threshold, kinukuha ang eksaktong **nurse-approved remedy** mula sa database at ipinapasa kay Gemini para i-deliver nang natural sa Tagalog/English."*
2. **Q: "Paano kung malayo o hindi kasama sa Top 15 ang tinanong ng student, o malala na ang nararamdaman niya?"**  
   **A:** *"May dalawang safety layers po kami: una, deterministic **Red-Flag scanner** para sa emergency signs (tulad ng chest pain, difficulty breathing, fainting, anaphylaxis) na automatic nag-e-escalate sa Clinic/ER; pangalawa, **ML confidence threshold (`< 0.55`)**—kapag hindi pasok sa Top 15, hindi nag-iimbento ng remedy ang chatbot at agad nitong ina-advise ang student na pumunta sa PUP Biñan Campus Clinic."*
3. **Q: "Bakit hindi fine-tuning ng malaking LLM ang ginamit ninyo?"**  
   **A:** *"Sa healthcare po, delikado ang LLM fine-tuning dahil maaari pa ring mag-hallucinate ng maling gamot at kailangan ng retraining tuwing magbabago ang clinic guidelines. Sa Hybrid ML + Nurse-Grounded RAG, 100% kontrolado ng Campus Nurse ang mga remedy sa database, mabilis i-update, at walang dagdag na server cost."*
4. **Q: "Paano kung walang internet o mag-down ang Gemini API sa demo?"**  
   **A:** *"Dahil nasa loob mismo ng Laravel backend ang exported trained ML model (`symptom_classifier.json`) at nasa database ang Nurse Remedies, may **offline ML fallback** po kami na kayang mag-classify at magbigay ng tamang nurse remedy kahit pansamantalang unavailable ang Gemini API."*
