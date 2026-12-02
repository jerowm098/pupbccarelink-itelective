# PUPBC CareLink — Progress Tracker & System Audit

> **Last Updated:** 2026-12-02  
> **Branch:** `feat/complete-tracker-gaps` (latest pushed commit `a4d85e4`, ready for PR into `develop` / Staging)  
> **Environments ([`render.yaml`](../render.yaml)):**
> - **Staging (`develop`):** `pupbccarelink-itelective-testing` / `pupbccarelink-itelective-testing-api`
> - **Production (`main`):** `pupbccarelink-itelective-prod` / `pupbccarelink-itelective-prod-api`

---

## 1. Executive Summary & Progress Scorecard

All **67 tracked sub-features** across **11 modules (`MOD-01` – `MOD-11`)** were audited against the codebase, automated test suites, and Git branches (`develop` vs `main`). **All 66 in-scope tracker sub-features (100%) are implemented**, plus extensive **Nurse & Student Portal UX Refinements, On-Duty Staff Sync, Auto-Stored Issued Documents, and Batch Student Management** (`4fde732` & `a4d85e4`).

- **In-Scope Sub-Features:** **66** (`MOD-08 #5` Walk-In Kiosk Check-In is **Out of Scope / Appointment-Only by Clinic Policy**, aligned with `MOD-07 #3`).
- **Development Completion:** **66 / 66 in-scope (100.0%)** + **Hybrid ML AI Chatbot Prototype (94.90% Holdout Accuracy / 91.51% 5-Fold CV)** ready for testing.
- **Panel Enhancement (`MOD-06` AI Chatbot Hybrid ML + Nurse-Verified Top 15 Remedies):** Built and testable locally! Includes labeled bilingual dataset (`512` samples, 16 classes), trained `TF-IDF + L2 Multinomial Logistic Regression` pure-PHP classifier, `clinic_symptom_remedies` DB table (Draft Top 15 remedies), **Nurse Portal → Settings → Chatbot AI** (Metrics Card, Live ML Tester, Remedy Editor & Nurse Verification), and Student chat Nurse Guide source badge — full documentation in [`docs/AI_CHATBOT_ML_REMEDIES_PLAN.md`](./AI_CHATBOT_ML_REMEDIES_PLAN.md).

| Metric | Original Tracker | Initial Audit (Before Fixes) | Current (`feat/complete-tracker-gaps`) |
|---|---:|---:|---:|
| **Development (`Done`)** | 95.5% (64 / 67) | 74.6% (50 / 67) | **100.0% in-scope (66 / 66)** *(1 Out of Scope)* |
| **Development (`In Progress`)** | 4.5% (3 / 67) | 20.9% (14 / 67) | **0** |
| **Development (`To Do`)** | 0.0% (0 / 67) | 4.5% (3 / 67) | **0** *(MOD-08 #5 marked Out of Scope)* |
| **Testing (`Passed` — QA Verified)** | 56.7% (38 / 67) | 49.3% (33 / 67) | **51.5% in-scope (34 / 66)** *(32 pending Staging QA)* |
| **Deployed (`Production` — Live on `main`)** | 41.8% (28 / 67) | 74.6% (50 / 67) | **77.3% in-scope (51 / 66)** *(15 new/fixed items ready for `develop` → Staging)* |

> [!NOTE]
> **Branch Promotion Status:**  
> `origin/main` (`cfd400c`) already contains all previously completed application code from `develop` (via PR #1 & PR #4). Once `feat/complete-tracker-gaps` is merged into `develop`, all 15 newly completed/fixed features + 4 polish improvements will auto-deploy to **Render Staging** (`pupbccarelink-itelective-testing`) for QA verification before promoting `develop` → `main` (**Production**).

---

## 2. Changes Implemented on `feat/complete-tracker-gaps`

### Gaps Closed (15 Sub-Features → `Done`)

| ID | Sub-Feature | Implementation Summary |
|---|---|---|
| **MOD-02 #6** | Clinic personnel update student's illness/condition record | Added inline **Edit Medical Record** UI in `StudentDetailsModal.jsx` (`Health` tab) wired to `PATCH /api/nurse/students/{id}/medical-record` with `If-Match`. |
| **MOD-02 #9** | Clinic personnel archive old health records | Added per-consultation-record `PATCH /api/nurse/consultations/{id}/archive` & `/restore` endpoints (`SoftDeletes` + `AuditLog`), `?include_archived=1` support in `ClinicHistory`, and `Active / Archived` tabs + Archive/Restore actions in `NurseRecords.jsx` & `RecordDirectory.jsx` (alongside existing student account archiving). |
| **MOD-03 #5** | Clinic personnel approve, reject, or reschedule appointments | Added **Reschedule** action button + modal (date picker with Sunday guard + 16 time slots) in `NurseAppointments.jsx` wired to `PATCH /api/nurse/appointments/{id}/reschedule`. |
| **MOD-03 #7** | Students receive appointment reminder via email | Added `reminder_sent_at` migration on `appointments`, `reminder` event in `StudentAppointmentStatusMail`, `AppointmentReminder` service, `appointments:send-reminders` hourly scheduled command, and 5-min cached fallback in `ExpireStaleAppointments` middleware (for Render Free). |
| **MOD-03 #9** | Disable Sunday as selectable date when booking | Disabled Sunday buttons in `CalendarPicker` (`ApprovedAppointmentsView.jsx`) unless Developer Tools time-guard bypass is on, and removed fake clickable `"10/10 slots"` on closed Sundays. |
| **MOD-03 #10** | Display pending approval appointments at top in table format | Ordered `CASE WHEN status = 'pending' THEN 0 ELSE 1 END` first in `Nurse\AppointmentController::index()` before `created_at DESC`. |
| **MOD-03 #12** | Automatically archive unapproved pending appointments | Changed `AppointmentExpiry` post-clinic-hours cleanup from `forceDelete()` to soft-delete `delete()` (preserving records as archived) and added an **Archived** tab in `NurseAppointments.jsx`. |
| **MOD-04 #8** | Track medicine count dispensed per faculty member | Added `dispensings_count` + `total_units_dispensed` (`SUM(quantity)`) in `FacultyController::index()`, `total_units_dispensed` + per-medicine `medicine_totals` breakdown in `show()`, filtered `summary` in `dispensings()`, and displayed them in `FacultyDirectory.jsx`, `FacultyDetails.jsx`, and `DispensingHistory.jsx`. |
| **MOD-05 #3** | Generate consultation report | Upgraded `GET /api/nurse/reports/consultations` with date validation, course & top-complaint breakdowns, certificate count, and full visit rows + built `NurseReports.jsx` (`/nurse/reports`) with CSV/Excel/Print export. |
| **MOD-05 #4** | Generate appointment report | Upgraded `GET /api/nurse/reports/appointments` with date & status filters, status/service breakdowns, and full rows + `NurseReports.jsx` tab & CSV/Excel/Print export. |
| **MOD-05 #5** | Generate daily summary report | Upgraded `GET /api/nurse/reports/daily-summary` with date selector, emergencies, appointment & queue status breakdowns, student/faculty medicine dispensing totals, and daily lists + `NurseReports.jsx` tab & CSV/Excel/Print export. |
| **MOD-05 #6** | Clinic personnel print student's medical history | Added `frontend/public/templates/print/student-medical-history.html` and `medical_history` generator in `recordDocuments.js` combining demographics, Health Profile, and chronological consultations/emergencies + **Print medical history** button in `StudentDetailsModal.jsx`. |
| **MOD-08 #6** | Students receive queue number & email notification | Added `checked_in` event in `StudentAppointmentStatusMail` and triggered `AppointmentEventNotification::send($appointment, 'checked_in')` in `KioskController::checkin()` for new check-ins. |
| **MOD-08 #7** | Students view queue number in Appointments section | Rendered `queue.queue_number` + live status in `UpcomingAppointment`, Appointment History table & cards (`ApprovedAppointmentsView.jsx`), and the Appointment Details modal (`Appointments.jsx`). |
| **MOD-09 #3** | Clinic personnel search announcements by category | Added `category` and `search` filters in `AnnouncementController::index()` and a Category filter dropdown + category keyword matching in `NurseAnnouncements.jsx`. |

### Additional Polish & Safety Fixes (4 Items)
- **`MOD-03 #3`**: Enabled the student **Cancel Appointment** button for both `pending` and `approved` appointments (unless `called`/`serving`) in `Appointments.jsx`, matching backend rules.
- **`MOD-03 #13`**: Added `certificate_findings` fallback (`general_remarks ?: nursing_assessment`) in `ClinicHistory.php` & `HealthRecords.jsx` so student-downloaded medical certificates never print blank findings.
- **`MOD-06 #3`**: Strengthened emergency/ER guidance in `backend/config/chatbot.php` & `ClinicAssistant.php` offline fallback, and added a dedicated **Urgent Symptoms & Emergency Hotline (911 / Campus Clinic)** card on `/student/help` (`Help.jsx`).
- **`MOD-08 #9`**: Routed `appointment_called` and `appointment_checked_in` notifications in `StudentNotificationsMenu.jsx` directly to `/student/qr`.

### Additional Enhancements & Portal UX Updates (`4fde732` & `a4d85e4`)
- **PUP Webmail + OTP Registration (`MOD-01 #1, #2`):** Enforced `@iskolarngbayan.pup.edu.ph` student webmail validation + 6-digit OTP verification and removed the legacy Masterlist upload requirement from Students & Academic Programs.
- **Unified In-App + Gmail Notifications (`MOD-03 #7, #11`, `MOD-08 #6, #9`, `MOD-10`):** Every nurse/appointment action (booking received, approved, declined, rescheduled, reminder, check-in queue number, queue called) sends matching in-app + Gmail notifications.
- **Nurse Portal UI/UX Overhaul:**
  - **Consultation:** Moved Batch Release into a clean modal; Attending Nurse dropdown auto-fetches from saved **On-Duty Clinic Staff** profiles (`2026_12_01_000003_add_attending_nurse_name_to_consultations_table`).
  - **Appointments (Nurse & Student):** Nurse pending rows show **Approve** and **Decline** only (**Reschedule** inside the details popup modal with sticky footer); Student Appointment History rows show **View Details** only.
  - **Students Directory (`MOD-02 #9, #10`, `MOD-05 #6`):** Removed Masterlist; added **Batch Archive / Restore / Delete** (row checkboxes, page Select All, filter-wide *"Select all X matching"* across Course/Year/Section/Status, bulk modals with safety guards & audit logs); upgraded **Print Profile** to print the complete A4 student-filled form; upgraded **Print Medical History** with dispensed medicines & issued document references; added auto-stored **`Issued Clinic Documents`** section in each student's **Documents** tab (Consultation Forms, Emergency Forms, Medical Certificates, Liability Forms, Batch Clearances).
  - **Faculty & Medicine Inventory (`MOD-04 #7, #8`):** Cleaned modal flows for faculty consultations & dispensing; unified **Dispensing History** modal with **All (Overall) / Students / Faculty** filter, search bar on left, **Overall Summary** view, and **CSV / Excel export**.
  - **Academic Programs (`MOD-11 #1`), Reports (`MOD-05 #3–#5`), Announcements (`MOD-09`):** Renamed Courses → **Academic Programs**, moved forms into clean modals, streamlined navigation & readability.
  - **Settings & On-Duty Nurse Sync (`MOD-01 #6`):** Removed unused registration alerts; added DB-backed **Enrollment Period (Allow Year Level & Section Updates)** toggle; added **On-Duty Clinic Staff** CRUD (`clinic_staff_profiles`) that automatically syncs the active On-Duty nurse's name to the logged-in nurse profile (`/api/auth/me`), top-right avatar initials, greeting, consultation dropdown, and printed documents.

### Upcoming Panel Enhancement (Draft Ready for Nurse Sign-Off)
- **`MOD-06` AI Chatbot Hybrid ML + Nurse-Verified Top 15 Remedies:** Draft of Top 15 common clinic symptoms & nurse first-aid remedies + full Hybrid ML (`TF-IDF + Logistic Regression` + Gemini Nurse-Grounded RAG + Severe/Out-of-Scope Clinic Escalation) architecture and defense guide documented in [`docs/AI_CHATBOT_ML_REMEDIES_PLAN.md`](./AI_CHATBOT_ML_REMEDIES_PLAN.md). Ready for Campus Nurse review before dataset training & implementation.

### Scope Decisions Confirmed
- **`MOD-01 #5` (Login Redirect):** Confirmed **Done as Designed** — Nurses land on `/nurse/dashboard`; Students intentionally land on `/student/appointments` (or `/student/health-profile` if incomplete) since the legacy Student Dashboard was retired.
- **`MOD-08 #5` (Kiosk Walk-In Check-In):** Marked **Out of Scope (Appointment-Only by Clinic Policy)** — Kiosk check-in intentionally requires an approved appointment for today (consistent with `MOD-07 #3`).

---

## 3. Module-by-Module Summary

| Module | Name | In Scope | Dev Done | Testing Passed | Ready for Staging QA | Live on Prod (`main`) |
|---|---|---:|---:|---:|---:|---:|
| **MOD-01** | User Authentication & Account Management | 9 | 9 | 9 | 0 | 9 |
| **MOD-02** | Student Health Record Management | 10 | 10 | 7 | 3 | 8 |
| **MOD-03** | Appointment & Consultation Management | 13 | 13 | 0 | 13 | 8 |
| **MOD-04** | Medicine Inventory Management | 8 | 8 | 7 | 1 | 7 |
| **MOD-05** | Record Monitoring & Medical History | 6 | 6 | 0 | 6 | 2 |
| **MOD-06** | AI Chatbot Assistant | 3 | 3 | 3 | 0 | 3 |
| **MOD-07** | QR-based Identification | 3 | 3 | 3 | 0 | 3 |
| **MOD-08** | Self-Service Triage Kiosk *(1 Out of Scope)* | 8 | 8 | 0 | 8 | 6 |
| **MOD-09** | Announcements | 3 | 3 | 2 | 1 | 2 |
| **MOD-10** | Notifications | 2 | 2 | 2 | 0 | 2 |
| **MOD-11** | Course/Section Management | 1 | 1 | 1 | 0 | 1 |
| **TOTAL** | **All In-Scope Modules** | **66** | **66 (100%)** | **34 (51.5%)** | **32** | **51 (77.3%)** |

---

## 4. Detailed Feature Progress Tracker

Legend for **Deployed**:
- `Deployed` — Complete and live on Staging (`develop`) & Production (`main`), QA Passed.
- `Deployed (Pending QA)` — Complete and live on `develop` & `main`, awaiting manual QA sign-off.
- `Ready for Staging` — Implemented on `feat/complete-tracker-gaps`, ready to merge into `develop` for Staging QA.
- `Out of Scope` — Excluded by clinic policy.

### MOD-01: User Authentication and Account Management

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Students should be able to register a new account | **Done** | Passed | Ready for Staging | `AuthController::register`, `Register.jsx` — PUP Webmail (`@iskolarngbayan.pup.edu.ph`) + Student ID validation (Masterlist removed) |
| 2 | Verify a student's email via OTP during registration | **Done** | Passed | Deployed | Hashed 6-digit OTP (`PendingRegistration`), `VerifyEmail` |
| 3 | Registered users can log in with valid credentials | **Done** | Passed | Deployed | Student `/login` + Nurse `/carelink-portal`, httpOnly cookies |
| 4 | Restrict admin-level access based on user role | **Done** | Passed | Deployed | `NurseMiddleware`, `StudentMiddleware`, `ProtectedRoute.jsx` |
| 5 | Users directed to their portal home/dashboard upon login | **Done** | Passed | Deployed | Nurse → `/nurse/dashboard`; Student → `/student/appointments` or `/student/health-profile` (by design) |
| 6 | Users can view and edit their profile info | **Done** | Passed | Deployed | Student `/student/profile` & `/student/settings`; Nurse `/nurse/settings` |
| 7 | Users can recover their password | **Done** | Passed | Deployed | OTP reset flow for both student & nurse |
| 8 | Users can log out of their account | **Done** | Passed | Deployed | `POST /api/auth/logout` invalidates JWT & clears httpOnly cookie |
| 9 | Separate nurse/admin login portal | **Done** | Passed | Deployed | Dedicated `/carelink-portal` (`NurseLogin.jsx`, `/auth/nurse-login`) |

---

### MOD-02: Student Health Record Management

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Submit initial health profile (medical history, emergency contact, intake) | **Done** | Passed | Deployed | 6-step `HealthProfile.jsx` + `POST /student/health-profile` |
| 2 | Update existing health record | **Done** | Passed | Deployed | `PUT /student/health-profile` via `HealthProfile.jsx` & `Overview.jsx` |
| 3 | Students view their own health record | **Done** | Passed | Deployed | `Overview.jsx` (`/student/profile`) & `HealthRecords.jsx` |
| 4 | Clinic personnel view a student's health record | **Done** | Passed | Deployed | `StudentDetailsModal.jsx` (6 tabs) + `Nurse\StudentController` |
| 5 | Students indicate their illness/condition in health record | **Done** | Passed | Deployed | `medical_history`, `other_medical_history`, `allergy_details`, `medications` |
| 6 | Clinic personnel update a student's illness/condition record | **Done** | To Do | Ready for Staging | Added Edit Medical Record UI in `StudentDetailsModal.jsx` (`PATCH /nurse/students/{id}/medical-record`) |
| 7 | Students answer screening/intake questions during submission | **Done** | Passed | Deployed | Hospitalization, surgery, COVID-19, lifestyle, female health steps |
| 8 | Students provide family medical history | **Done** | Passed | Deployed | `family_history` array in Step 5 & inline edit |
| 9 | Clinic personnel archive old health records | **Done** | To Do | Ready for Staging | Per-consultation Archive/Restore (`NurseRecords.jsx`) + Single & **Batch Student Archive / Restore / Delete** (`NurseStudents.jsx`, `bulk-archive`, `bulk-restore`, `bulk-delete`) |
| 10 | Clinic personnel print a student's health information and profile | **Done** | In Progress | Ready for Staging | Complete A4 `Print profile` (all student-filled demographics & Health Profile fields) in `StudentDetailsModal.jsx` → `student-profile.html` |

---

### MOD-03: Appointment and Consultation Management

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Students book an appointment with the clinic | **Done** | To Do | Deployed (Pending QA) | `POST /student/appointments`, 3-step booking flow |
| 2 | Students view available appointment slots | **Done** | To Do | Deployed (Pending QA) | `GET /student/available-slots`, 16 slots × 10 capacity, 30s polling |
| 3 | Students cancel an appointment | **Done** | To Do | Ready for Staging | Supports cancelling both `pending` & `approved` appointments (unless `called`/`serving`) |
| 4 | Clinic personnel record consultation notes and diagnosis | **Done** | To Do | Deployed (Pending QA) | `ConsultationVisit.jsx` + `POST/PUT /nurse/consultations` + drafts |
| 5 | Clinic personnel approve, reject, or reschedule appointment requests | **Done** | To Do | Ready for Staging | Added Reschedule button + modal in `NurseAppointments.jsx` (`PATCH /nurse/appointments/{id}/reschedule`) |
| 6 | Clinic personnel update appointment status after a visit | **Done** | To Do | Deployed (Pending QA) | Completed on consultation save; `no_show` via queue; guarded `/complete` |
| 7 | Students receive an appointment reminder via email | **Done** | To Do | Ready for Staging | `AppointmentReminder` service, `appointments:send-reminders` command, `reminder_sent_at` migration, and middleware fallback |
| 8 | Clinic personnel generate downloadable/printable medical certificate or excuse slip | **Done** | To Do | Deployed (Pending QA) | `medical-certificate.html`, `medical-certificate-sick.html`, `medical-certificate-ojt.html`, `DocumentViewerModal` PDF/Print |
| 9 | Disable Sunday as a selectable date when booking | **Done** | To Do | Ready for Staging | Sundays disabled in `CalendarPicker` (`ApprovedAppointmentsView.jsx`) + backend 422 guard |
| 10 | Display pending approval appointments at the top, in table format | **Done** | To Do | Ready for Staging | `Nurse\AppointmentController::index()` sorts `status = 'pending'` first in default table view |
| 11 | Students receive email notification when appointment status changes | **Done** | To Do | Deployed (Pending QA) | `StudentAppointmentStatusMail` fires on booking, approve, reject, cancel, reschedule, expire, reminder, check-in, call |
| 12 | Automatically archive pending appointments left unapproved too long | **Done** | To Do | Ready for Staging | `AppointmentExpiry` soft-deletes (archives) expired appointments after 5:00 PM instead of `forceDelete()`; added Archived tab in `NurseAppointments.jsx` |
| 13 | Students download medical certificate/excuse slip directly from portal | **Done** | To Do | Ready for Staging | `HealthRecords.jsx` → `DocumentViewerModal` PDF download, with `certificate_findings` fallback |

---

### MOD-04: Medicine Inventory Management

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Add new medicine stock to inventory | **Done** | Passed | Deployed | `store`, `addStock`, `receiveBatch` + `NurseMedicine.jsx` |
| 2 | Update existing medicine stock | **Done** | Passed | Deployed | `update`, `RestockModal`, `MovementModal` with `If-Match` |
| 3 | Dispense medicine to a student | **Done** | Passed | Deployed | FEFO dispensing in `MovementModal` & `ConsultationVisit.jsx` |
| 4 | Remove medicine stock from inventory | **Done** | Passed | Deployed | Soft-delete `DELETE /nurse/medicines/{id}` + `wasted`/`expired`/`adjustment` movements |
| 5 | Search medicines by name/category | **Done** | Passed | Deployed | Debounced search (`name`, `generic_name`, `manufacturer`, `category`) + category dropdown |
| 6 | Filter medicines by status | **Done** | Passed | Deployed | Separate Stock Status & Expiry Status dropdowns |
| 7 | Dispense medicine to a specific faculty member | **Done** | Passed | Deployed | `POST /nurse/faculty/{id}/dispense` (FEFO) + `NurseFaculty.jsx` |
| 8 | Track medicine count dispensed per faculty member | **Done** | To Do | Ready for Staging | Unified Dispensing History (`All / Students / Faculty`) with Overall Summary, CSV/Excel export, `total_units_dispensed`, and per-medicine totals |

---

### MOD-05: Record Monitoring and Medical History

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Students view their own medical history | **Done** | To Do | Deployed (Pending QA) | `/student/health-records` (`GET /student/clinic-history`) & `/student/profile` |
| 2 | Clinic personnel view a student's medical history | **Done** | To Do | Deployed (Pending QA) | `StudentDetailsModal.jsx` + `NurseRecords.jsx` / `RecordDirectory.jsx` |
| 3 | Clinic personnel generate a consultation report | **Done** | To Do | Ready for Staging | Full `/api/nurse/reports/consultations` + `NurseReports.jsx` (`/nurse/reports`) with CSV/Excel/Print export |
| 4 | Clinic personnel generate an appointment report | **Done** | To Do | Ready for Staging | Full `/api/nurse/reports/appointments` + `NurseReports.jsx` tab with status/date filters & CSV/Excel/Print export |
| 5 | Clinic personnel generate a daily summary report | **Done** | To Do | Ready for Staging | Full `/api/nurse/reports/daily-summary` + `NurseReports.jsx` tab with date selector & CSV/Excel/Print export |
| 6 | Clinic personnel print a student's medical history | **Done** | To Do | Ready for Staging | Full `Print medical history` (Health Profile + visits + dispensed medicines + issued docs) + auto-stored **`Issued Clinic Documents`** in Student `Documents` tab |

---

### MOD-06: AI Chatbot Assistant

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Students ask AI chatbot common health-related questions | **Done** | Passed | Deployed | `POST /student/chatbot/message` (Ollama → Gemini fallback) + `ChatWidget.jsx` |
| 2 | Provide self-care recommendations for non-urgent symptoms | **Done** | Passed | Deployed | Comfort measures + `SymptomTriage` (`LOW`/`MEDIUM`); **Upcoming Panel Upgrade:** Nurse-Verified Top 15 Remedies + Trained ML Classifier (draft ready in `docs/AI_CHATBOT_ML_REMEDIES_PLAN.md`) |
| 3 | Advise in-person clinic or emergency care for urgent symptoms | **Done** | Passed | Deployed | Deterministic `HIGH` (`go_now`) red badge + prompt/fallback emergency guidance + 911/clinic guidance on `/student/help` + planned ML confidence threshold escalation |

---

### MOD-07: QR-based Identification

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Students scan QR code at kiosk to check in | **Done** | Passed | Deployed | Dual camera decoder (`html5-qrcode` + `jsQR`) + image upload + `POST /kiosk/lookup` & `/checkin` |
| 2 | Each student account generates a unique QR code automatically | **Done** | Passed | Deployed | SHA-256 `QRCode` auto-created at registration & `firstOrCreate` in `getQRCode()` |
| 3 | Display disclaimer that QR code can only be used with an appointment | **Done** | Passed | Deployed | Shown on `QR.jsx` (no-appointment state & printed card), `KioskOptions.jsx`, and `ApprovedAppointmentsView.jsx` |

---

### MOD-08: Self-Service Triage Kiosk

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Automatically assign queue priority based on check-in reason and health profile | **Done** | In Progress | Deployed (Pending QA) | `KioskController::triagePriority()` evaluates red flags, pain level (1–10), and `HealthProfile` condition matches |
| 2 | Categorize patients by urgency level | **Done** | In Progress | Deployed (Pending QA) | `Priority` (`HIGH`), `Medium` (`MEDIUM`), `Regular` (`LOW`) across kiosk & nurse queue |
| 3 | Clinic personnel call the next patient in queue | **Done** | In Progress | Deployed (Pending QA) | `call-next`, `arrived`, `serve`, `hold`, `no-show`, auto-skip timer, multi-device lock |
| 4 | Clinic personnel look up a student by student number at the kiosk | **Done** | In Progress | Deployed (Pending QA) | Manual keypad lookup (`POST /kiosk/lookup`, `method: 'manual'`) |
| 5 | Kiosk accepts walk-in check-ins | **Out of Scope** | N/A | Out of Scope | **Appointment-Only by Clinic Policy** (consistent with `MOD-07 #3` and `KioskOptions.jsx`) |
| 6 | Students receive queue number and notification by email | **Done** | In Progress | Ready for Staging | `KioskController::checkin()` sends `checked_in` in-app notification & email with queue number (+ `called` email on `callNext`) |
| 7 | Students view queue number in the Appointments section | **Done** | In Progress | Ready for Staging | Queue number rendered in Upcoming card, History table/cards (`ApprovedAppointmentsView.jsx`), and Details modal (`Appointments.jsx`) |
| 8 | Reflect current queue number in real time | **Done** | In Progress | Deployed (Pending QA) | 5s `NurseSync` revision polling (nurse) + 10s visible polling (student QR & kiosk) |
| 9 | Students receive notification when queue number is called | **Done** | In Progress | Ready for Staging | `callNext()` sends in-app & email notification with queue number; clicking routes directly to `/student/qr` |

---

### MOD-09: Announcements

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Clinic personnel post and manage clinic announcements | **Done** | Passed | Deployed | Full CRUD in `AnnouncementController` & `NurseAnnouncements.jsx` |
| 2 | Clinic personnel and students view announcements | **Done** | Passed | Deployed | Nurse page + Student header bell "Announcements" tab & `/student/announcements` |
| 3 | Clinic personnel search announcements by category | **Done** | To Do | Ready for Staging | Added Category dropdown & category keyword search in `NurseAnnouncements.jsx` + `AnnouncementController::index()` |

---

### MOD-10: Notifications

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Students and clinic personnel view notifications | **Done** | Passed | Deployed | `StudentNotificationsMenu.jsx` & `NurseNotificationsMenu.jsx` |
| 2 | Students and clinic personnel mark notifications as read | **Done** | Passed | Deployed | Per-item read & "Mark all as read" for both portals |

---

### MOD-11: Course/Section Management

| No. | Sub-Feature | Development | Testing (QA) | Deployed | Notes |
|---:|---|---|---|---|---|
| 1 | Admin manages (add/edit) the list of courses | **Done** | Passed | Ready for Staging | Renamed to **Academic Programs** with clean modal CRUD for Programs, Sections, and Academic Periods + Enrollment Period academic updates toggle (`CourseManagement.jsx`, `NurseSettings.jsx`) |
