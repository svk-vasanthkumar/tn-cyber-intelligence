# Officer User Guide — TN Cyber Intelligence

This guide explains day-to-day workflows in connected API mode using plain operational terminology.

## 1. Signing In & Preferences

- Sign in with your assigned officer username and passphrase.
- Sessions stay in memory only and end automatically when you sign out or reload the page.
- Top utility bar controls let you adjust **text size** (`A- / A / A+`), **theme** (Light / Dark / System), **language** (English / Tamil), and **accessibility preferences** (reduced motion).

## 2. Navigation Overview

The sidebar displays only the destinations permitted for your role:
- **Dashboard** — Role-specific quick actions, key counts, charts, and recent cases.
- **Complaints** — Search, register, bulk import, and inspect complaints.
- **Investigations** — Start/resume cases, check risk assessment, and review website findings.
- **Intelligence** — Related complaints, extracted indicators, relationship graph, and intelligence repository.
- **Evidence** — Browse, upload (when eligible), verify integrity, and download case files.
- **Reviews** — Pending verification queue, review history, and classification verification.
- **Reports & Notices** — Reviewed/preliminary reports and draft Section 79(3)(b) notices.
- **Monitoring** — Configured targets, snapshots, and change alerts.
- **Administration** — Officer management, audit logs, system status, and risk configuration (administrators only).
- **Settings** & **Help** — Preferences and operational guidance.

Use the horizontal tabs inside each hub to jump between related views.

## 3. Guided Investigation Workflow

Every complaint and investigation shows a **7-stage progress bar** with a clear next action:

1. **Register or import** — Enter a complaint under **Complaints → New Complaint** (with Complaint info, Incident description, and optional Suspect details) or upload a CSV/XLSX batch via **Complaints → Bulk Import** using the 4-stage workflow (**Select File → Preview & Validate → Confirm Import → Results**). Preview never saves records to the database.
2. **Extract indicators** — Click **Extract indicators** on a complaint (or **Extract pending** from the complaints list) to pull phone numbers, URLs, domains, emails, social handles, and UPI IDs.
3. **Find connections** — Open **Intelligence → Related Complaints** to spot identifiers shared across multiple complaints.
4. **Start investigation** — Click **New Investigation**, search for the complaint (works cleanly across thousands of records), and start the background investigation.
5. **View findings** — Review results across the **7 investigation tabs**: `Overview`, `Related Complaints`, `Website Findings`, `Payment Findings`, `Risk Assessment`, `Evidence`, and `Activity`. Overall priority, payment risk, and analysis mode are shown separately.
6. **Officer review** — Reviewers open **Reviews → Pending verification**, check supporting evidence, and record **Approve** or **Return** with remarks. Investigators cannot approve their own cases.
7. **Report** — Open **Reports & Notices** to view JSON/PDF reports (marked **Preliminary** until reviewed) and create draft notices for verified non-benign classifications.

## 4. Officer Account Management (Administrators)

Under **Administration → Officers**:
- **Search & filter** by username, role, or account status.
- **Create Officer**: Choose username, role card with plain description, and password/passphrase (14+ characters) — use **Generate strong passphrase** for convenience.
- **Change Role**, **Activate/Deactivate**, or **Reset Password**: All actions update audit logs and immediately sign out active sessions for the affected officer.
- Safety guards prevent deactivating your own account, removing your own administrator role, or leaving zero active administrators.

## 5. Handling Warnings & Notices

- **Preliminary vs. Officer-Reviewed**: Automated risk scores, AI summaries, and classification suggestions assist triage only — they are never confirmed fraud findings.
- **Defanged Indicators**: Suspicious URLs and domains are displayed safely (`hxxps://`, `[.]`) so officers cannot accidentally open them.
- **Draft Legal Notices**: Generated notices are placeholder drafts requiring authorised legal review before issuance. No automated enforcement or submissions occur.
