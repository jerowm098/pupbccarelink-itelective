# PUPBC CareLink — Nurse-Managed AI Chatbot Remedies Guide

> **Document Status:** Ready for Campus Nurse Review & Approval  
> **Last Updated:** 2026-12-02  
> **Module:** `MOD-06: AI Chatbot Assistant`  
> **Where to Manage in App:** `Nurse Portal → Settings → Chatbot Remedies`

---

## 1. How It Works (Simple & 100% Nurse-Controlled)

The PUPBC CareLink Student AI Chatbot (**Gemini**) is connected directly to the **Nurse-Managed Clinic Remedies Database** (`clinic_symptom_remedies`):

1. **Nurse Controls the Data:** The Campus Nurse can **Add, Edit, Verify, Disable, or Remove** symptom remedies anytime in **Nurse Portal → Settings → Chatbot Remedies**—changes take effect in the student chatbot immediately with no retraining or redeployment.
2. **Grounded Answers Only:** When a student describes a mild or moderate symptom (in English, Tagalog, or Taglish) that matches one of the active Nurse Remedies, the chatbot delivers the **exact nurse-approved first-aid / comfort guidance** in the student's language and highlights when to visit the clinic.
3. **Automatic Clinic Referral / Escalation:**
   - If the student's symptom is **not** in the Nurse Remedies list, the chatbot **does not invent home remedies**—it kindly advises the student to visit or book a Consultation at the **PUP Biñan Campus Clinic**.
   - If the student describes **severe or emergency red-flag symptoms** (such as difficulty breathing, chest pain, fainting, seizure, severe allergic swelling, or uncontrolled bleeding), the chatbot gives **no home remedies** and directs the student immediately to the **Campus Clinic or nearest Emergency Room / 911**.

---

## 2. Draft Top 15 Common Clinic Symptoms & Remedies (For Nurse Review & Approval)

> [!IMPORTANT]
> **For the Campus Nurse:** Items **#1–#11** are from your initial list of common campus clinic consultations; items **#12–#15** are suggested additions to complete the Top 15. You can edit any wording, add new symptoms, or mark each item **Nurse Verified** directly in **Settings → Chatbot Remedies**.

| # | Symptom (EN / TL) | Draft Nurse-Recommended First-Aid / Comfort Remedy | When to Visit the Clinic Immediately | Nurse Approval |
|---:|---|---|---|---|
| **1** | **Headache** *(Sakit ng ulo)* | Rest in a quiet, dimly lit room and reduce screen brightness/phone use. Drink plenty of water, avoid skipping meals, and apply a cool or warm compress to the forehead or back of the neck. | Sudden severe headache, head injury, stiff neck, blurred vision, confusion, or lasting > 24–48 hours. | `[ ] Approved` `[ ] Revise` |
| **2** | **Cough** *(Ubo)* | Drink warm water, warm calamansi/lemon water, or clear broth. Get adequate rest, avoid smoke/dust, and wear a face mask around classmates. | Difficulty breathing, chest pain, coughing up blood, high fever, wheezing, or lasting > 1–2 weeks. | `[ ] Approved` `[ ] Revise` |
| **3** | **Fever** *(Lagnat)* | Rest well, wear light breathable clothing, and drink plenty of water or oral rehydration fluids. Apply a lukewarm (not ice-cold) damp towel compress on the forehead, neck, and armpits, and monitor temperature. | Temperature `>= 39°C`, lasting > 2–3 days, rash, stiff neck, severe headache, persistent vomiting, or extreme weakness. | `[ ] Approved` `[ ] Revise` |
| **4** | **Stomach Pain** *(Sakit ng tiyan)* | Rest and avoid heavy, oily, spicy, or caffeinated food. Take slow sips of warm water or clear fluids, and apply a gentle warm compress over the abdomen. | Sharp/severe pain (especially lower right side), fever, persistent vomiting, inability to keep fluids down, or bloody stool. | `[ ] Approved` `[ ] Revise` |
| **5** | **Hyperacidity / Acid Reflux** *(Pangangasim ng sikmura)* | Avoid skipping meals; eat small, bland meals (crackers, banana, plain rice). Stay upright 2–3 hours after eating. Avoid coffee, soda, spicy, sour, and greasy foods. | Severe chest tightness/pain spreading to arm/jaw, difficulty swallowing, vomiting blood/dark material, or frequent episodes. | `[ ] Approved` `[ ] Revise` |
| **6** | **Sore Throat** *(Sakit / Kati ng lalamunan)* | Gargle gently with warm salt water (1/2 tsp salt in a glass of warm water) 2–3 times daily. Drink warm fluids, rest your voice, and avoid cold/spicy foods and smoke. | Severe difficulty swallowing or breathing, swollen neck glands with high fever, white patches on tonsils, or lasting > 3–5 days. | `[ ] Approved` `[ ] Revise` |
| **7** | **Allergy / Mild Allergic Reaction** *(Allergy / Pantal / Bahing)* | Move away from the suspected trigger immediately. Wash affected skin gently with cool water and mild soap, apply a cool compress, and avoid scratching. | **EMERGENCY:** Swelling of lips/face/tongue/throat, difficulty breathing, wheezing, dizziness, or rapidly spreading rash (Clinic/ER immediately). | `[ ] Approved` `[ ] Revise` |
| **8** | **Sprain / Minor Strain** *(Tapilok / Pilay)* | Follow **R.I.C.E.**: **Rest** the joint; **Ice** wrapped in cloth 15–20 mins every 2–3 hrs (first 24–48 hrs); snug elastic **Compression** bandage; **Elevate** above heart level. | Cannot bear weight, visible deformity, numbness/tingling, severe swelling/bruising, or no improvement within 48 hours. | `[ ] Approved` `[ ] Revise` |
| **9** | **Dizziness** *(Pagkahilo)* | Sit or lie down immediately in a cool, well-ventilated area. Loosen tight clothing, elevate legs slightly, sip water slowly, and eat a light snack if you skipped a meal. Stand up slowly. | Fainting, chest pain, shortness of breath, slurred speech, one-sided weakness/numbness, severe headache, or head trauma. | `[ ] Approved` `[ ] Revise` |
| **10** | **LBM / Mild Diarrhea** *(Pagtatae / LBM)* | Take small, frequent sips of **Oral Rehydration Solution (ORS)**, clean water, or clear broth after every loose stool. Eat bland foods (banana, rice, toast); avoid dairy, oily, spicy, and caffeinated drinks. | Dehydration signs (very dry mouth, little/no urine, severe dizziness), high fever, blood/mucus in stool, severe pain, or lasting > 24–48 hrs. | `[ ] Approved` `[ ] Revise` |
| **11** | **Hypogastric Pain (Menstrual Cramps)** *(Pananakit ng puson / Dysmenorrhea)* | Apply a warm compress/hot water bag over the lower abdomen (puson) for 15–20 minutes. Drink warm water or caffeine-free warm tea, rest comfortably, and try gentle stretching. | Severe pain stopping normal movement, unrelieved by rest/warmth, unusually heavy bleeding, fever, fainting, or pain outside cycle. | `[ ] Approved` `[ ] Revise` |
| **12** | **Common Colds / Runny Nose** *(Sipon — Suggested)* | Rest, drink warm fluids, and inhale warm steam to clear nasal congestion. Wash hands frequently and wear a face mask in class. | High fever, severe facial/sinus pain, earache, difficulty breathing, or lasting > 7–10 days. | `[ ] Approved` `[ ] Revise` |
| **13** | **Minor Wound / Abrasion** *(Maliit na sugat / Gasgas — Suggested)* | Wash hands first, rinse gently under clean running water, pat dry with clean gauze, apply gentle pressure if bleeding slightly, and cover with a clean bandage. Visit clinic for antiseptic dressing. | Deep/wide cut, bleeding not stopping after 10 mins pressure, rusty/dirty puncture, animal bite, or infection signs (pus, spreading redness). | `[ ] Approved` `[ ] Revise` |
| **14** | **Toothache** *(Sakit ng ngipin — Suggested)* | Rinse gently with warm salt water. Apply a cold compress on the outside of the cheek for 15 minutes if swollen; avoid very hot, cold, hard, or sugary foods on that side. | Facial/jaw swelling, fever, difficulty swallowing or opening mouth, pus, or severe throbbing pain. | `[ ] Approved` `[ ] Revise` |
| **15** | **Mild Fatigue / Heat Exhaustion** *(Pagkapagod / Init ng katawan — Suggested)* | Move immediately to a shaded/air-conditioned area, loosen tight clothing, and rest. Sip cool water or electrolytes slowly and place a cool wet cloth on forehead, neck, and wrists. | Confusion, fainting, vomiting, hot/dry skin with very high temperature (possible heat stroke — **Emergency!**), or persistent weakness. | `[ ] Approved` `[ ] Revise` |

---

### Nurse Review & Validation Sign-Off

- **Reviewed By (Campus Nurse):** `________________________________________`
- **Role / License No.:** `________________________________________`
- **Date Reviewed:** `________________________________________`
- **Revisions / Additional Symptoms:** `___________________________________________________________`
