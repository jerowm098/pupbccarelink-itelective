# PUPBC CareLink — Infrastructure, Deployment & System Workflow (Sprint 2 to Sprint 6)

**Last Updated:** December 4, 2026  
**Repository:** `jerowm098/pupbccarelink-itelective`  
**Active Architecture:** Render Blueprint (`render.yaml`) + Isolated Supabase PostgreSQL Databases + Brevo SMTP + Cerebras AI (OpenAI-Compatible)

---

## 1. Environment Overview

This document describes the current infrastructure, architecture, and deployment workflow of **PUPBC CareLink** as implemented from **Sprint 2 through Sprint 6**.

Unlike the earlier single-database hosting setup, CareLink now runs on a **fully separated 3-tier environment workflow**: **Local Development**, **Staging / Testing (`develop`)**, and **Production (`main`)** — each with its own isolated database, secrets, and SMTP keys.

Every push to `develop` automatically deploys to the **Staging / Testing** environment on Render, while every reviewed Pull Request merged to `main` automatically deploys to **Production**. Direct pushes to `main` are blocked by GitHub branch protection (`GH013`).

| Concern | Local Development | Staging / Testing (`develop`) | Production (`main`) |
|---|---|---|---|
| **App Hosting** | Local machine (WAMP/XAMPP: PHP 8.2 `artisan serve :8000` + Vite `:5173`) | Render Free: Static Site CDN (Frontend) + Docker Web Service (Backend, Singapore) | Render Free: Static Site CDN (Frontend) + Docker Web Service (Backend, Singapore) |
| **Frontend URL** | `http://localhost:5173` | `https://pupbccarelink-itelective-testing.onrender.com` | `https://pupbccarelink-itelective-prod.onrender.com` |
| **Backend API URL** | `http://127.0.0.1:8000/api` | `https://pupbccarelink-itelective-testing-api.onrender.com` (rewritten via `/api/*`) | `https://pupbccarelink-itelective-prod-api.onrender.com` (rewritten via `/api/*`) |
| **Database** | Local MySQL / MariaDB (`carelink`, test DB `carelink_stability_testing`) | Dedicated Supabase PostgreSQL (`pupbccarelink-itelective-testing`, Singapore, port `5432`) | Dedicated Supabase PostgreSQL (`pupbccarelink-itelective-production`, Singapore, port `5432`) |
| **Email (SMTP)** | Local `array` / `log` mailer (`EMAIL_TEST_MODE=true`) | Brevo SMTP relay port `2525` (`staging` key, `EMAIL_TEST_MODE=false` for real OTP verification testing) | Brevo SMTP relay port `2525` (`production` key, `EMAIL_TEST_MODE=false`) |
| **AI Clinic Assistant** | Optional local `.env` key (empty = graceful fallback) | Cerebras Free Tier (`https://api.cerebras.ai/v1`, `gpt-oss-120b` + `llama3.1-8b` fallback) | Cerebras Free Tier (`https://api.cerebras.ai/v1`, `gpt-oss-120b` + `llama3.1-8b` fallback; configured in Render Dashboard) |
| **Deployed From** | Feature branches (`feat/*`) | Auto-deployed on every push/merge to `develop` | Auto-deployed on PR merge into `main` (branch-protected) |
| **Who Can Deploy** | Any developer locally | Developers merging verified feature branches to `develop` | Team lead / authorized maintainers approving PRs to `main` |
| **Data** | Local seed / disposable dev data | Isolated staging/QA test data | Real student, nurse, and clinic records |
| **Monthly Cost** | `₱0` | `₱0` (Render Free + Supabase Free + Brevo Free + Cerebras Free) | `₱0` (Render Free + Supabase Free + Brevo Free + Cerebras Free) |

---

## 2. Sprint 2 to Sprint 6 System & Infrastructure Evolution

| Sprint | Key Functional & Infrastructure Deliverables |
|---|---|
| **Sprint 2 — Core Portal, Health Profile & Appointments** | Student registration with Masterlist ID check + 6-digit email OTP verification; 6-step Health Profile onboarding gate (emergency contact, medical history, allergies, medications, PWD/disability, consent signature); Appointment booking (`Consultation`, `Medical Certificate`, `Follow-up Checkup`, `Vaccination`, `Other`) with 30-min slots (`8:00 AM–11:30 AM`, `1:00 PM–4:30 PM`, max 10/slot); Brevo SMTP relay setup on port `2525`; automated `ExpireStaleAppointments` middleware. |
| **Sprint 3 — QR Code, Self-Service Kiosk & Priority Queue** | Personal Student QR Code generation/printing (active on approved appointment date); Self-Service Triage Kiosk (`/kiosk`) secured with `KIOSK_DEVICE_TOKEN` (`kiosk.device` middleware); dual QR decoder (`html5-qrcode` + `jsQR` fallback + manual Student ID lookup); symptom triage priority scoring (`HIGH` / `MEDIUM` / `LOW`); concurrency-safe `ClinicQueue::lock()`; real-time nurse polling (`useNurseSync`). |
| **Sprint 4 — Clinical Records, Certificates, Inventory & Faculty** | Full Nurse Consultation workflow (drafts, vitals, assessment, interventions, follow-up dates) + Emergency Encounters; printable Medical, Sick/Excuse, OJT Clearance, Liability Form, and Batch Documents; Medicine Inventory with batch-level FEFO expiry tracking (`medicine_batches`), stock movements (`medicine_stock_movements`), low-stock & expiry alerts; Faculty consultations & dispensing; Academic Course/Section/Masterlist management, Announcements, Calendar Notes, and Clinic Reports. |
| **Sprint 5 — AI Clinic Assistant, Nurse Remedies & Branded Emails** | CareLink AI Assistant (`backend/app/Services/Chatbot/`) with full per-student `StudentContext` (profile, health profile/allergies, appointments, queue rank, QR readiness, past clinic visits/certificates, on-duty nurse, announcements, notifications); Nurse-Managed Remedies database (`clinic_symptom_remedies`, editable in Nurse Settings → Chatbot Remedies); 2-step guided symptom flow with 3 on-topic follow-up chips; strict English / Tagalog / Taglish matching; live open/lunch/closed clinic awareness & hospital/ER escalation; switched Render AI provider to **Cerebras** (`gpt-oss-120b` + `reasoning_effort: low`) to bypass Render Singapore's Gemini region block; upgraded all 5 email templates to shared branded HTML layout (`emails/layouts/carelink.blade.php`) + appointment reminder tracking (`reminder_sent_at`). |
| **Sprint 6 — Security Hardening, Performance & QA** | Fixed 25 QA bugs across all portals; permanently retired Developer Tools & Demo Patients (`config/dev_tools.php` disabled, fail-closed guards on all dev/reset endpoints); locked Queue Options to `10 sec`, `30 sec`, `1 min`; OWASP security hardening (5-attempt OTP lockout, PHI/password log redaction in `Handler.php`, constant-time `nurseLogin`); performance fixes (eliminated N+1 `nearestExpiry()` under `ClinicQueue::lock()` + 60s throttle, 15s `AppointmentExpiry` throttle, 4 new hot-query DB indexes, 366-day report cap, removed eager `framer-motion` from root bundle `-28%`); UX/a11y fixes (chatbot degraded-reply lockup, `/nurse` index redirect, Kiosk camera/interval leak, double-submit guards, WCAG touch targets & ARIA labels). |

---

## 3. App Hosting (Render Blueprint)

Both Staging and Production are defined declaratively in [`render.yaml`](../render.yaml).

| Item | Frontend (Static Site) | Backend API (Docker Web Service) |
|---|---|---|
| **Provider & Plan** | Render Free Static Site (Global CDN) | Render Free Docker Web Service (`singapore` region) |
| **Runtime** | Node 22 (`cd frontend && npm ci && npm run build`) publishing `./frontend/dist` | Docker `php:8.2-cli` with **OPcache** (`opcache.validate_timestamps=0`, 128 MB) & `PHP_CLI_SERVER_WORKERS=4` ([`backend/Dockerfile`](../backend/Dockerfile)) |
| **Routing & Cookies** | Rewrites `/api/*` → Backend API URL, and `/*` → `/index.html`. Keeps frontend and `/api` on one origin so `SameSite=Strict` auth cookies work cleanly. | Serves Laravel 8 REST API via `php artisan serve --no-reload --host=0.0.0.0 --port=${PORT:-10000}` |
| **Security Headers** | Enforced in `render.yaml`: `X-Frame-Options: SAMEORIGIN`, strict `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy: camera=(self)`, immutable 1-year cache on `/assets/*`. | `SecurityHeaders` middleware (`nosniff`, `X-Frame-Options: DENY`, HSTS in production, `Cache-Control: no-store, private` on auth responses) + `expose_php=Off`. |
| **Sleep When Idle** | Never sleeps (static CDN). | Sleeps after **15 idle minutes** on Render Free; cold start takes ~50–60 seconds. |
| **Scaling** | Global CDN edge caching. | 1 free instance (`0.1 CPU`, `512 MB RAM`); no auto-scaling. |
| **Disk / Uploads** | Stateless build artifacts. | **Ephemeral disk** — local uploads in `backend/storage` (e.g. avatars/attachments) are wiped on redeploy or restart. Known Render Free limitation (`upload_max_filesize=12M`, `post_max_size=14M`). |

> **Runtime Support Note:** PHP 8.2 ends security support on **December 31, 2026**. Because Laravel 8 does not support PHP 8.4, upgrading to **Laravel 12/13 + PHP 8.4** is the next major platform upgrade (documented in `backend/Dockerfile`).

---

## 4. Database Hosting

| Item | CareLink Configuration |
|---|---|
| **Provider** | **Supabase PostgreSQL**, region Southeast Asia (`ap-southeast-1`, Singapore) — same region as Render backend for low latency. |
| **Environment Isolation** | **Two separate Supabase projects:**<br>• Staging (`develop`): `pupbccarelink-itelective-testing` (`aws-0-ap-southeast-1.pooler.supabase.com:5432`, user `postgres.nbffjmvsdnhatezjxqya`)<br>• Production (`main`): `pupbccarelink-itelective-production` (`aws-1-ap-southeast-1.pooler.supabase.com:5432`, user `postgres.joyunmoctiyxsmdaveie`) |
| **Engine Parity** | PostgreSQL (`pgsql`, `SUPABASE_DB_*`) in Staging/Production; MySQL/MariaDB (`mysql`, `DB_*`) locally. `DB_CONNECTION` switches cleanly between both. |
| **Connection Pooling** | **Session pooler on port `5432`** with `SUPABASE_DB_SSLMODE=require` and `SUPABASE_DB_PERSISTENT=true` on Render. Transaction pooler (`6543`) is avoided because it causes PDO prepared-statement errors in Laravel. |
| **Migrations** | Executed automatically on every Render container boot via `CMD`: `php artisan config:cache && php artisan migrate --force`. |
| **Schema Coverage** | **50+ Laravel migrations** in `backend/database/migrations/` covering users, student/health profiles, appointments & slots, reminders (`reminder_sent_at`), consultations & drafts, kiosk check-ins, triage assessments, emergency encounters, queue locks, notifications, audit logs, QR codes, OTPs & pending registrations, password resets, announcements, medicines with FEFO batches & stock movements, nurse sync, academic catalog/masterlist, faculty consultations/dispensing, student attachments, calendar notes, clinic settings, `clinic_symptom_remedies`, batch documents, and Sprint 6 hot-query indexes (`2026_12_03_000002_add_hot_query_indexes.php`). No AI conversation table is stored (chat stays session-only for privacy). |
| **Backups & Data Copy** | Local MySQL backups via `database/backup.sh` / `backup.bat`. Supabase backups follow the Supabase plan. `backend/scripts/copy_supabase.php` supports migrating/verifying data across databases. |

---

## 5. Integrated Services

| Service | Purpose | Current Sprint 2–6 Configuration & Behavior |
|---|---|---|
| **Brevo SMTP** | Registration OTP, password reset OTP, appointment approvals/rejections/cancellations, queue-called alerts, reminders, and nurse low-stock/expiry alerts. | Port `2525` (`smtp-relay.brevo.com`, TLS) because Render Free blocks ports 25/465/587. Free plan: **300 emails/day**. Uses shared branded HTML email layout (`emails/layouts/carelink.blade.php`). Separate `staging` and `production` SMTP keys. |
| **AI Clinic Assistant (CareLink Assistant)** | Personalized student help desk, nurse-approved symptom guidance, and automatic symptom triage (`LOW` / `MEDIUM` / `HIGH`). | Located in `backend/app/Services/Chatbot/`. Uses `OllamaClient` (OpenAI-compatible) first, with `GeminiClient` fallback + circuit breaker (5 failures → 60s cooldown). **Live Render Setup:** Uses **Cerebras** (`https://api.cerebras.ai/v1`, `gpt-oss-120b` with `reasoning_effort: low` and `max_tokens >= 2048`, fallback `llama3.1-8b`) because Render Singapore IPs are region-blocked by Google AI Studio (`HTTP 400`). Strictly grounded in `StudentContext` + `clinic_symptom_remedies` (nurse-managed) + clinic reference data. Conversations are **not** persisted to DB. |
| **QR Code & Self-Service Kiosk** | Contactless student check-in and automated symptom triage. | Kiosk tablet unlocks via `KIOSK_DEVICE_TOKEN` (entered once in `sessionStorage`, never bundled in public JS). Supports live camera QR scanning (`html5-qrcode` + `jsQR` dual decoder), QR photo upload fallback, and manual Student ID entry. |
| **GitHub Repository** | Source control, PR reviews, and branch-driven deployments. | `jerowm098/pupbccarelink-itelective`. Feature work on `feat/*` → merged to `develop` (auto-deploys Staging) → reviewed PR to `main` (auto-deploys Production). |

---

## 6. Deployment Workflow

### 6.1 Feature & Staging Release (`feat/*` → `develop`)
1. Develop and test locally on WAMP/XAMPP (`php artisan serve` + `npm run dev`).
2. Run local checks:
   - Backend: `vendor/bin/phpunit` (syntax + feature tests)
   - Frontend: `npm run lint` (`oxlint`), `npm run build` (`vite build`), `npm run test` (`node --experimental-test-module-mocks --test --test-concurrency=1 src/**/*.test.js`)
3. Push to feature branch (`feat/*`), fetch `origin/develop`, merge cleanly into `develop`, and push `origin develop`.
4. **Render automatically builds & deploys** `pupbccarelink-itelective-testing` and `pupbccarelink-itelective-testing-api`, running `php artisan config:cache && php artisan migrate --force` on boot.
5. Perform smoke tests on `https://pupbccarelink-itelective-testing.onrender.com`.

### 6.2 Production Release (`develop` → `main`)
1. **Verify Pre-Deploy Checklist** (below).
2. **Sync Environment Variables:** Add any new non-secret keys to `render.yaml` and any secrets (`sync: false`) directly in the Render Production Dashboard **before** merging (a deploy does not auto-create missing secrets).
3. **Open & Review Pull Request** (`develop` → `main`):
   - `https://github.com/jerowm098/pupbccarelink-itelective/compare/main...develop?expand=1`
   - Direct push to `main` is blocked (`GH013`); team lead/maintainer reviews and merges the PR.
4. **Automated Render Production Deploy:**
   - Frontend Static Site builds with `NODE_VERSION=22` and `VITE_API_URL=/api`.
   - Backend Docker container builds on `php:8.2-cli`, caches config, runs `php artisan migrate --force`, and passes Render's `/api/health` readiness check before switching live traffic.
5. **Post-Deploy Verification:**
   - Confirm `GET https://pupbccarelink-itelective-prod-api.onrender.com/api/health` returns `"database": "connected"`.
   - Smoke-test Student login/booking/chatbot, Nurse portal (`/carelink-portal` & `/nurse/dashboard`), and Kiosk check-in.

### 6.3 Pre-Deploy Checklist
- [ ] Backend PHPUnit suites pass (including `ChatbotTest`, `ChatbotNurseRemedyTest`, `ChatbotTriageTest`, `ChatbotFallbackTest`, `QaBugFixesTest`, `CareLinkWorkflowTest`)
- [ ] Frontend `npm run lint` (0 errors), `npm run build` (0 errors), and `npm run test` pass
- [ ] New migrations tested locally and verified compatible with PostgreSQL (`pgsql`) and zero-downtime rollback
- [ ] Required secrets and Cerebras AI env vars (`OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL`, `OLLAMA_FALLBACK_MODELS`, `OLLAMA_MAX_OUTPUT_TOKENS=2048`) verified in Render Dashboard
- [ ] `SEED_ON_BOOT` is **removed** after initial database seeding
- [ ] `EMAIL_TEST_MODE=false` and `APP_DEBUG=false` in Production
- [ ] No secrets committed in Git or placed in `VITE_*` variables
- [ ] Supabase database backup verified before major schema changes

---

## 7. Configuration & Secrets Management

### Environment Variables Matrix

| Variable | Local (`backend/.env`) | Staging (`develop` / Render) | Production (`main` / Render) | Notes |
|---|---|---|---|---|
| `APP_ENV` / `APP_DEBUG` | `local` / `true` | `production` / `false` | `production` / `false` | `APP_DEBUG` is never `true` on hosted services. |
| `APP_URL` | `http://127.0.0.1:8000` | `https://pupbccarelink-itelective-testing-api.onrender.com` | `https://pupbccarelink-itelective-prod-api.onrender.com` | Backend origin. |
| `FRONTEND_URL` | `http://localhost:5173` | `https://pupbccarelink-itelective-testing.onrender.com` | `https://pupbccarelink-itelective-prod.onrender.com` | Used for CORS & email links. |
| `DB_CONNECTION` | `mysql` (`DB_*`) | `pgsql` (`SUPABASE_DB_*` testing) | `pgsql` (`SUPABASE_DB_*` prod) | Session pooler port `5432`, SSL required. |
| `MAIL_MAILER` / `MAIL_PORT` | `array` / `587` | `smtp` / `2525` (Brevo) | `smtp` / `2525` (Brevo) | Port `2525` avoids Render Free SMTP blocks. |
| `EMAIL_TEST_MODE` | `true` | `false` (or `true` for dry runs) | `false` | Must be `false` in Production. |
| `APP_KEY` / `JWT_SECRET` | Local unique | Staging unique (`sync: false`) | Prod unique (`sync: false`) | Never shared across environments. `JWT_TTL=1440`. |
| `KIOSK_DEVICE_TOKEN` | Local unique (`>=32` chars) | Staging unique (`sync: false`) | Prod unique (`sync: false`) | Entered only on physical kiosk tablet. |
| `OLLAMA_BASE_URL` | `https://api.cerebras.ai/v1` | `https://api.cerebras.ai/v1` (Dashboard override) | `https://api.cerebras.ai/v1` (Dashboard override) | OpenAI-compatible AI endpoint (Cerebras). |
| `OLLAMA_API_KEY` | Local key | Staging key (`sync: false`) | Prod key (`sync: false`) | Empty = chatbot degrades gracefully. |
| `OLLAMA_MODEL` / `OLLAMA_FALLBACK_MODELS` | `gpt-oss-120b` / `llama3.1-8b` | `gpt-oss-120b` / `llama3.1-8b` | `gpt-oss-120b` / `llama3.1-8b` | `OLLAMA_MAX_OUTPUT_TOKENS=2048` prevents reasoning truncation. |
| `CHATBOT_RATE_LIMIT` / `CHATBOT_DAILY_LIMIT` | `5` / `15` | `5` / `15` | `5` / `15` | Per-student per-minute and 24-hour limits. |
| `DEV_TOOLS_ENABLED` | `false` (hardcoded) | `false` (hardcoded) | `false` (hardcoded) | Permanently retired in `config/dev_tools.php` (Sprint 6). |
| `VITE_API_URL` | `/api` | `/api` | `/api` | Public build-time var; never holds secrets. |

### Secrets Hygiene
- **Storage:** Stored exclusively in Render Dashboard (`sync: false`) for Staging/Production and in gitignored `backend/.env` locally. `.env.example` contains only empty secret placeholders.
- **Log Masking:** `Handler.php` redacts any field matching `/password|token|secret|otp|key/i` and never logs raw request PHI payloads. `/api/health` returns only `"Database unavailable."` without leaking DB credentials or internal errors, and omits `environment` exposure.

---

## 8. Monitoring, Health & Rollback

| Signal | Current Implementation |
|---|---|
| **Liveness / Health** | `GET /api/health` checks `SELECT 1` on PostgreSQL and returns `"database": "connected"` or `"down"`. Used by Render health checks before routing traffic. |
| **AI Assistant State** | Decoupled from core app health. If the primary AI provider fails, it fails over across fallback models, then `GeminiClient`, then returns a graceful clinic-guidance fallback reply (`degraded: true`) without crashing the portal. |
| **Logs** | Render streams `LOG_CHANNEL=stderr` directly to the Render Dashboard Logs tab (searchable by keyword, e.g., `Chatbot`). Local logs write to `backend/storage/logs/laravel-*.log`. |
| **Rollback Strategy** | **Application rollback:** Render Dashboard → Deploys → **Rollback** to the previous green deploy (or `git revert` + PR to `main`).<br>**Database rollback:** Because `migrate --force` runs on boot, migrations are additive and backward-compatible; schema bugs are fixed forward with a new corrective migration rather than destructive rollbacks. |

---

## 9. Access Control, Limits & Cost Summary

### Role Access Matrix
| Role | Staging (`develop`) | Production (`main`) |
|---|---|---|
| **Developers** | Push/merge verified feature branches to `develop`, view Render staging logs | Merge only via reviewed Pull Request to `main` (enforced by branch protection) |
| **QA / Testers** | Full testing on Staging site & Staging DB | Read-only smoke verification |
| **DevOps / Maintainers** | Full access (Render, Supabase Staging, Brevo Staging) | Full access (Render, Supabase Production, Brevo Production, GitHub branch rules) |
| **PM / BA / Adviser** | Review Staging demos | Review & approve Production PR releases |

### Operational Limits
| Resource | Limit / Policy | Behavior at Limit |
|---|---|---|
| **Render Free API** | `0.1 CPU`, `512 MB RAM`, sleeps after 15 min idle | Cold start waits ~50–60s; subsequent requests served fast via OPcache + 4 PHP workers. |
| **API Rate Limits** | Auth `10/min` (plus 5-attempt OTP lockout); General API `60/min`; Kiosk `120/min`; Nurse `180/min` (live sync `30/min`); Student ID check `20/min`; Data reset `5/min` (disabled) | Returns `HTTP 429` until window resets. |
| **AI Chatbot Limits** | `5 requests/min` and `15 requests/day` per student (`CHATBOT_RATE_LIMIT`, `CHATBOT_DAILY_LIMIT`) | Returns `HTTP 429` with friendly wait notice; circuit breaker opens after 5 consecutive provider errors for 60s. |
| **Brevo Email** | `300 emails/day` (Free tier) | OTP and notification emails queue/fail past daily cap; monitor Brevo Transactional Logs during enrollment peaks. |
| **File Uploads** | `10 MB` max student attachment (`12 MB` PHP cap); `200 KB` compressed avatar | Oversized files rejected with `422`. Ephemeral disk on Render Free resets uploads on redeploy. |
| **Clinic Scheduling** | `10 students` per 30-min slot (`8:00 AM–11:30 AM`, `1:00 PM–4:30 PM`, Mon–Sat, closed Sunday & 12:00–1:00 PM lunch) | Full slots automatically disabled in portal; stale appointments auto-expire via `ExpireStaleAppointments` (15s cache throttle). |

### Current Monthly Cost
- **Render Free** (2 Static Sites + 2 Docker APIs): **`₱0`**
- **Supabase Free** (2 isolated PostgreSQL projects — Testing & Production): **`₱0`**
- **Brevo Free** (300 transactional emails/day): **`₱0`**
- **Cerebras Free Tier** (AI Clinic Assistant): **`₱0`**
- **Total Current Academic Deployment Cost:** **`₱0 / month`** *(upgrading to persistent storage / always-on API later would only require Render Starter `$7/mo` + cloud object storage such as Supabase Storage or S3/R2 for persistent avatars/attachments).*
