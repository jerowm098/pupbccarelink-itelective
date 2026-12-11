# PUPBC CareLink — System Turnover & Maintenance Runbook

**System:** PUPBC CareLink: A QR-Integrated Health Information System with Self-Service Triage Kiosk  
**Target Custodians:** PUP Biñan Campus Clinic (Operational Admin) & PUP Biñan IT / MIS Office (Technical Custodian)  
**Stack:** Laravel 13 (PHP 8.4 Docker), React 19 + Vite 8 + Tailwind CSS v4, PostgreSQL (Supabase) / MySQL, Brevo SMTP, Gemini AI

---

## 1. Governance & Ownership Matrix (No Single-Developer Dependency)

To ensure PUPBC CareLink runs continuously after student developer graduation, responsibilities are split into two clear roles:

| Role | Custodian | Responsibilities |
| :--- | :--- | :--- |
| **Operational Admin** | **PUP Biñan Campus Nurse** | Day-to-day clinic operations inside `/carelink-portal`: managing appointments, queue & arrival timers, consultations, medicine batches/write-offs, student/faculty records, adding/editing **Nurses & Doctors + E-Signatures**, updating **AI Chatbot Symptom Remedies**, academic courses/sections, and clinic announcements. |
| **Technical Custodian** | **PUP Biñan IT / MIS Office** | Infrastructure & security ownership: GitHub repository, Render / Campus Server hosting, Supabase / PostgreSQL database & automated backups, `.env` secrets (Brevo SMTP, Gemini API, `KIOSK_DEVICE_TOKEN`), uptime monitoring, and emergency Nurse account recovery. |

> **Important Turnover Rule:** Transfer ownership of the **GitHub repository**, **Render workspace**, **Supabase project**, **Brevo SMTP account**, and **Google AI (Gemini) API key** from personal student accounts to an official PUP Biñan Campus IT / Clinic email account before final handoff.

---

## 2. Built-In Reliability & Fault Tolerance

- **Health Check Endpoint (`/api/health`):** Returns HTTP `200 OK` when the Laravel API is healthy. Render and Docker use this endpoint to automatically restart unhealthy containers.
- **AI Chatbot Circuit Breaker & Graceful Degradation:** If the Gemini/Ollama API key expires, hits quota, or goes offline, the chatbot opens a 60-second circuit breaker and returns a polite fallback message. **Core clinic operations (Appointments, Kiosk, Queue, Consultations, Medicine Inventory) are never affected.**
- **Zero-Developer Daily Management:** Adding new nurses/doctors (with their own drawn/typed e-signatures), updating academic courses, or editing clinic remedies is done entirely through the Nurse Portal UI without touching code.

---

## 3. Key Configuration Files (Team & IT Custodian Reference)

| File | Purpose |
| :--- | :--- |
| `render.yaml` | Defines Staging (`develop` branch) and Production (`main` branch) services, Docker build context, `/api/health` check, and non-secret environment variables. |
| `backend/Dockerfile` | PHP 8.4 container definition (`php:8.4-cli`), Composer install, and startup command (`php artisan migrate --force` + server boot). |
| `backend/.env.example` | Complete reference of all backend environment variables (local MySQL vs. production Supabase PostgreSQL, Brevo SMTP, JWT, Kiosk, Chatbot). |
| `backend/config/chatbot.php` | AI chatbot guardrails: per-minute rate limit (`5/min`), daily limit (`15/day`), max history (`10`), circuit breaker, and RA 10173 data-minimization scope. |
| `backend/app/Support/PhilippineHolidays.php` | Official Philippine holidays automatically blocked on the appointment booking calendar. |
| `frontend/src/index.css` | Unified light clinical theme tokens (PUP Maroon, `Inter` self-hosted variable font, print layout rules, locked-out dark mode). |

### Critical Secrets (Managed in Render Dashboard / Server `.env` — Never Committed to Git)
- `APP_KEY` — Laravel encryption key (`php artisan key:generate --show`)
- `JWT_SECRET` — Signs student/nurse authentication tokens (`php artisan jwt:secret`)
- `SUPABASE_DB_PASSWORD` — Production PostgreSQL password (always use **Session Pooler port `5432`**, not `6543`)
- `KIOSK_DEVICE_TOKEN` — Authorizes the physical clinic tablet at `/kiosk`
- `MAIL_USERNAME` / `MAIL_PASSWORD` — Brevo SMTP credentials (port `2525`, TLS)
- `GEMINI_API_KEY` — Optional AI chatbot provider key (set `CHATBOT_ENABLED=false` to disable without redeploy)

---

## 4. Production Hosting & Uptime Recommendations

### Option A: Cloud Hosting (Render + Supabase — Current Setup)
1. Upgrade Render Backend API from **Free** to **Starter** (`~$7/month`) to eliminate 15-minute idle spin-downs (50s cold starts) and keep the clinic portal & kiosk responsive 24/7.
2. Enable **Supabase Daily Automated Backups** (or scheduled `pg_dump`) for patient and consultation records.
3. Configure free **UptimeRobot** monitoring pointing to `https://<your-api-domain>/api/health` (5-minute interval) with email alerts sent to the PUP Biñan IT Custodian.

### Option B: On-Premise PUP Campus Server (Zero Monthly Cloud Cost)
1. Install Docker on the campus Linux/Windows server.
2. Build and run the backend directly from `backend/Dockerfile` connected to the campus PostgreSQL/MySQL database.
3. Build static frontend assets (`cd frontend && npm ci && npm run build`) and serve `frontend/dist/` via Nginx or Apache with HTTPS.

---

## 5. Common Maintenance Procedures

### A. Database Backup & Restore
- **PostgreSQL (Supabase / Production):**
  ```bash
  pg_dump "postgresql://<user>:<password>@<host>:5432/postgres?sslmode=require" -F c -f carelink_backup_$(date +%Y%m%d).dump
  ```
- **MySQL (Local / On-Premise):**
  ```bash
  mysqldump -u root -p carelink > carelink_backup_$(date +%Y%m%d).sql
  ```

### B. Rotating Expired API Keys (Zero Code Changes)
- **Brevo SMTP (OTP & Appointment Emails):** Update `MAIL_USERNAME` and `MAIL_PASSWORD` in Render Dashboard → Environment → Save & Deploy.  
  *Note for students/nurses:* Automated verification/OTP emails from campus clinic mailers may occasionally land in the **Spam / Junk** folder; advise users to check Spam and mark `pupbinancarelink@gmail.com` as "Not Spam".
- **Gemini AI Key:** Update `GEMINI_API_KEY` in Render Dashboard → Environment. To temporarily pause the chatbot without touching code, set `CHATBOT_ENABLED=false`.
- **Kiosk Tablet Token:** Update `KIOSK_DEVICE_TOKEN` in Render Dashboard, then re-enter the new token once on the clinic kiosk tablet at `/kiosk`.

### C. Emergency Nurse Password Reset & Resigned Staff Offboarding
If a clinic nurse resigns or loses access, the IT Custodian can immediately revoke all access in under 1 minute:
1. **Reset the Nurse Account Password** (via Render Shell / server terminal):
   ```bash
   php artisan tinker --execute="App\Models\User::where('role', 'nurse')->first()->update(['password' => bcrypt('NewTemporaryPassword123!')]);"
   ```
   The incoming nurse should immediately change this temporary password under **Nurse Portal → Settings → Change Password**.
2. **Force-Logout All Active Sessions:** Rotate `JWT_SECRET` in the Render Dashboard / `.env` and redeploy — every previously issued token on the resigned nurse's devices is invalidated immediately.
3. **Destructive Action Safeguard (`DEV_TOOLS_PASSWORD`):** Permanent student deletion (`DELETE /api/nurse/students/{id}`) requires a separate `DEV_TOOLS_PASSWORD` held only by the IT Custodian in `.env`. Without it, regular nurse accounts can only **Archive (soft-delete)** records, which are 1-click reversible and logged in `audit_logs` with timestamp and IP address.

---

## 6. Data Privacy (RA 10173) & Security Summary

- **Role-Based Access Control:** Strict JWT role isolation between `student`, `nurse`, and `kiosk` routes (`KIOSK_DEVICE_TOKEN`).
- **Sensitive Data Protection:** Passwords, OTP hashes, and tokens are hidden from API responses (`$hidden`); sensitive endpoints enforce rate limiting (`throttle`).
- **AI Chatbot Privacy:** The AI assistant has **no database access** and strictly receives only the authenticated student's non-contact clinical summary (home address, mobile number, email, birthday, and emergency contact details are excluded). Chat history is session-only and never persisted in `localStorage` or the database.
- **Content Security Policy (CSP):** Enforced via `render.yaml` with self-hosted `Inter` fonts and zero third-party script CDNs.

---

## 7. Official Turnover Sign-Off Checklist

- [ ] GitHub repository transferred to official PUP Biñan IT / Clinic account
- [ ] Render / Hosting & Supabase / Database accounts transferred to IT Custodian
- [ ] Brevo SMTP & Gemini API keys transferred to official campus email
- [ ] Production Nurse account password rotated by Campus Nurse
- [ ] Kiosk tablet authorized with production `KIOSK_DEVICE_TOKEN`
- [ ] UptimeRobot alert configured on `/api/health`
- [ ] Automated database backup schedule verified

| Role | Name | Signature | Date |
| :--- | :--- | :--- | :--- |
| **Student Developer Representative** | ___________________________ | ___________________ | __________ |
| **PUP Biñan Campus Nurse (Operational Admin)** | ___________________________ | ___________________ | __________ |
| **PUP Biñan IT / MIS Custodian** | ___________________________ | ___________________ | __________ |
