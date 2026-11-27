# Product Requirements Document (PRD): OejaScan

- **Document Version:** 1.0
- **Status:** Approved Implementation Blueprint
- **Target Application:** OejaSwasthSetu Web Application (`backend/` + `frontend/`)
- **Source of Truth:** [OejaScan Build Plan (Canva Multi-design, 40 Slides, v1.0 — 17 Oct 2026)](https://www.canva.com/design/DAHYNi-jUpc/FWGKgIxnm2_dn05haEvKoA/edit)
- **Target Branch Strategy:** `feature/oeja-scan-blueprint` → PR to `dev` → `rel` → `main`

---

## 1. Executive Summary & Scope

**OejaScan** is OejaSwasthSetu's clinical second-opinion teleradiology platform — *"from patient upload to signed report, with every step controlled, de-identified, blind-read first, and audited."*

### In Scope
- Patient (or authorised family member with `canBook`) submits a diagnostic scan via **Phone/File upload (`.dcm`, `.zip`, folders)**, **CD Web Uploader** (reads CD folders in browser; never runs `.exe` viewers), **Diagnostic Centre Link**, or **X-Ray Film Photo** (with explicit quality warning).
- Explicit, versioned, bilingual (English & Hindi) **DPDP Act 2023 / DPDP Rules 2025** consents — never pre-ticked.
- Automated **Safety, Malware (ClamAV/EICAR), DICOM Validity, PCPNDT Block, Pre-Clean Identity Matching, and Red-Flag Triage**.
- **Three-Copy Isolation** (`Clinical`, `Radiologist`, `Research`) using cryptographically random Oeja codes (`OP-...` / `OR-...`) and DICOM PS3.15 Annex E cleaning + post-clean leak verification.
- **India-Only Storage & Access Control** (AWS Mumbai `ap-south-1`, Hyderabad backups `ap-south-2`, SSE-KMS, S3 Object Lock for audit logs, 10-minute signed URLs, strict RBAC).
- **Blind-First Partner Radiologist Reading & OTP Sign-Off** (radiologist reads Copy 2 without patient name and signs before seeing the diagnostic centre's report).
- **Post-Sign Centre Report Comparison** (RADPEER-adapted: `Agrees` / `Small difference` / `Major difference`, with Clinical Lead review & patient "Talk to a doctor" escalation on Major difference).
- **Report Return to Patient, Family & Oeja Vault** with zero-medical-detail alerts, Razorpay hold capture/auto-refund, next steps (₹50 AskDoc, partner hospital, Rekha helper, reminder), and optional **ABHA / ABDM (M1/M2 FHIR R4)** link.
- **Two-Layer Storage & Retention** (non-optional ~3-year Legal Record in Glacier Deep Archive vs. optional Paid Patient Vault; 90-day Copy 2 deletion; research copy deletion on consent withdrawal).
- **Audit, Weekly QA Spot-Checks, Complaints & CERT-In 6-Hour Incident Tracking**.

### Out of Scope
- **AI model building, training, and testing** (separate plan — legacy AI Registry/Mock AI components remain isolated from the clinical second-opinion pipeline).
- **Oeja Box hardware at diagnostic centres** (separate plan).
- **Pregnancy / obstetric ultrasound** (blocked at ingestion pending PCPNDT legal review).

---

## 2. Six Non-Negotiable Ground Rules

1. **Consent First:** Nothing is processed before mandatory `second_opinion` consent is recorded; no research copy or use without clear optional `research` consent.
2. **India Only:** All clinical files, cleaned copies, databases, logs (180-day CERT-In retention), email, and backups stay in India (`ap-south-1` Mumbai / `ap-south-2` Hyderabad).
3. **Least Access:** Strict RBAC across 6 roles (`patient`, `family`, `radiologist`, `ops`, `admin`, `researcher` + Clinical Lead). Researchers never access Clinical data or the Identity Vault; Radiologists only access Copy 2.
4. **Blind First:** Radiologists **must** digitally sign their report via OTP **before** the centre's report (with patient name blacked out) is unlocked for comparison.
5. **Trace Everything:** Every clinical view, identity lookup, consent change, sign-off, download, override, and break-glass access writes an append-only `ScanAuditEvent` mirrored to immutable WORM storage.
6. **Human Check:** Automation assists triage, cleaning, and leak checks; named clinicians, Clinical Leads, QA analysts, and Grievance Officers own final decisions.

---

## 3. Actors & RBAC Mapping

| Build Plan Role | System Representation | Permitted Scope |
|---|---|---|
| **Patient** | `User.role = 'Patient'` | Starts cases, uploads scans/centre report/docs, manages consents & research withdrawal, views own signed report & Vault, approves ABHA doctor views, raises complaints. |
| **Family** | `User.role = 'Patient'` + `PatientFamilyAccess` (`canBook`, `canTrack`) | Books for linked member if `canBook = true`; views report only with explicit permission (`canTrack = true`). |
| **Radiologist** | `User.role = 'Doctor'` + verified `RadiologistProfile` (`MD`/`DNB`/`DMRD`, NMC/State Reg, ABDM HPR) | Urgent-first Copy 2 worklist, zero patient name/ID/centre/doctor, OTP sign-off, post-sign redacted centre report comparison. |
| **Clinical Lead** | `RadiologistProfile.isClinicalLead = true` | Reviews all `major_difference` comparisons, approves escalations, oversees clinical quality & red flags. |
| **Ops / Admin** | `User.role = 'Admin'` | Ops panel (case search, SLA alerts, re-assignment, refunds, viewer-only centre-link tasks), partner onboarding, weekly QA spot-checks, complaints/CERT-In desk, audited break-glass Identity Vault lookup. |
| **Researcher** | `User.role = 'Researcher'` | Strictly restricted to Copy 3 (`research` bucket) & withdrawal-filtered research dataset exports. Zero access to Copy 1, Copy 2, or Identity Vault. |

---

## 4. Three Copies of Every Scan (Never Mixed)

| Copy | Bucket | Created When | Identifiers & Cleaning Rules | Retention / Deletion |
|---|---|---|---|---|
| **Copy 1 — Clinical** | `clinical` | Always on upload | Full original DICOM, upload package + SHA-256 checksum, centre report, patient documents, intake answers, identity, consents, signed report, comparison, audit log. | 30 days hot → ~3 years Legal Record in Glacier Deep Archive; Paid Vault while subscribed (+ grace period + download before delete). |
| **Copy 2 — Radiologist** | `radiologist` (+ Orthanc ref) | After Step 4 checks pass | `PatientName` → random Oeja code (`OP-XXXXXXXX`). Keeps age, sex, clinical intake answers, real dates, face. Strips IDs, centre, doctor, accession, serial. Replaces UIDs. Burnt-in text blacked out (**L/R markers kept**). | **Deleted 90 days after radiologist sign-off.** |
| **Copy 3 — Research** | `research` | **ONLY if optional `research` consent = granted** | `PatientName` → random Research code (`OR-XXXXXXXX`). Dates shifted by per-patient secret offset (from Identity Vault). All private tags removed. New UIDs. Burnt-in text blacked out. Face removed on head MRI (`quickshear` adapter). Age > 89 clamped to `90+`. | Kept while consent stands; **deleted immediately upon withdrawal** & excluded from all future exports (earlier lawful use cannot be undone). |

---

## 5. Eleven-Step Controlled Pipeline

### Step 1 — Patient Login & Case Start
- Patient authenticates (mobile OTP / session), selects **Self** or linked **Family Member** (`canBook` verified).
- Answers **3 structured intake questions** + symptoms, selects turnaround (`24h` normal vs. `1h` urgent), optionally links **ABHA (ABDM M1)**, and creates a Razorpay **payment hold** (captured on delivery or auto-refunded on rejection/failure).
- Status progression: `started → uploaded → consented → checked → queued → reading → signed → delivered / refunded`.

### Step 2 — Upload the Scan
- Supports 4 channels:
  1. **Phone / Local files:** `.dcm`, `.zip`, folders (resumable/chunked upload support).
  2. **CD Web Uploader:** Reads CD folder directly in browser (pure-JS DICOM parser), **strictly rejecting `.exe` viewers**.
  3. **Centre Link:** Server attempts download; if link is a viewer-only web page, auto-creates a `ScanOpsTask` for manual ops retrieval.
  4. **Film Photo:** Allowed for **X-Ray only**, displaying a mandatory quality-limitation warning.
- Also accepts optional **Centre Report** (PDF/photo) and **Supporting Patient Documents** (prescription, referral, old reports).
- Everything lands in encrypted India storage (`clinical` bucket); **nothing is processed before Step 3 consent**.

### Step 3 — Consent (DPDP Act 2023 & Rules 2025)
- 4 separate checkboxes, **never pre-ticked**:
  1. `second_opinion` (**Required**) — blocks all processing until granted.
  2. `research` (**Optional**) — includes mandatory line: *"If your scan has already been used in research, that use cannot be undone."*
  3. `abha_link` (**Optional**) — never blocks service if declined.
  4. `paid_vault` (**Optional**) — never bundled with clinical service.
- Stored with `textVersion`, SHA-256 `textHash`, `language` (`en`/`hi`), timestamp, `device`, `ipAddress`, and `givenBy` (self / guardian / family).
- Patient can withdraw `research` or `abha_link` consent anytime in **Settings**.

### Step 4 — Safety, PCPNDT, Identity Match & Red-Flag Triage
- **Virus Scan:** ClamAV adapter + EICAR test signature detection (catches EICAR in all environments).
- **DICOM & Modality Check:** Magic-byte & tag validation (`dciodvfy` adapter), Phase 2 accepted modalities (Chest X-Ray, CT, MRI), and **hard rejection of pregnancy/obstetric ultrasound (PCPNDT)**.
- **Pre-Clean Identity Match:** Fuzzy match (normalized similarity) of DICOM `PatientName`, age, and sex against Oeja profile **BEFORE cleaning**. Mismatch transitions case to `mismatch_paused` until patient confirms or cancels.
- **Red-Flag Triage:** Scans intake answers & symptoms against bilingual (EN + HI) red-flag terms (bleed, pneumothorax, stroke, spine fracture, severe breathlessness, chest pain) → sets `urgent = true`, **1-hour turnaround queue**, shows **"Call 108"** banner, and alerts family.

### Step 5 — Three Copies & Random Oeja Codes
- Generates cryptographically random `oejaCode` (`OP-XXXXXXXX`) and `researchCode` (`OR-XXXXXXXX`) via `crypto.randomBytes` (never derived from name, phone, DOB, or Aadhaar).
- Stores mapping + per-patient secret `dateShiftDays` in isolated `ScanIdentityVault` collection (zero researcher access; every lookup audited with mandatory reason).

### Step 6 — Cleaning Personal Details (PS3.15 Annex E)
- Builds Copy 2 (Radiologist) and Copy 3 (Research, only if consented) per DICOM PS3.15 Annex E Basic Confidentiality Profile.
- Burnt-in text redaction hook (Presidio / PaddleOCR / OpenCV adapter) preserving **L/R orientation markers**.
- Research head-MRI face-removal hook (`quickshear` adapter; avoids commercial FSL licence of `pydeface`).
- **Automated Post-Clean Leak Check:** Verifies zero patient name, phone, ID, DOB, centre, or doctor tokens remain in Copy 2 and Copy 3 before queuing.

### Step 7 — India Storage & Access Control
- AWS Mumbai (`ap-south-1`) primary, Hyderabad (`ap-south-2`) backup, SSE-KMS, separate buckets per copy, 10-minute signed links, S3 Object Lock / WORM audit mirror, 180-day CERT-In logs, and logged break-glass access.

### Step 8 — Blind Radiologist Reading & OTP Sign-Off
- Urgent-first worklist (1h urgent / 24h normal countdown timers + auto-reassignment worker on approaching SLA breach).
- Radiologist views Copy 2 via OHIF/Orthanc DICOMweb adapter with Oeja code, age, sex, and 3 intake answers — **never patient name** and **never centre report**.
- Uses modality report template and signs with **OTP verification**, stamping name, qualification (`MD`/`DNB`/`DMRD`), NMC/State reg no., HPR ID, and SHA-256 cryptographic signature (Aadhaar eSign adapter ready).

### Step 9 — Post-Sign Centre Report Comparison (RADPEER-Adapted)
- Centre report (with patient name redacted) unlocks **only after** the radiologist signs (`403 BLIND_READ_LOCKED` before sign-off).
- Radiologist records category: `agrees`, `small_difference` (unlikely to change care), or `major_difference` (likely to change care) + short note.
- `major_difference` automatically escalates to the **Clinical Lead** review queue and enables a **"Talk to a doctor"** CTA for the patient.

### Step 10 — Return Report to Patient, Family & Oeja Vault
- Generates official signed PDF re-hydrating patient name from Clinical copy + branding, case code, radiologist credentials, findings, bilingual simple summary, comparison status, and approved disclaimer.
- Saves to Clinical bucket & properly links to patient's **Oeja Vault** (`MedicalRecord` using `Patient._id`, `source: 'scan'`, `type: 'Report'`).
- Sends zero-medical-detail notification (*"Your report is ready"*). Family sees report only with explicit permission.
- Displays Next Steps: **₹50 AskDoc**, partner hospital, **Oeja Rekha** helper, follow-up reminder.
- Captures Razorpay payment hold and links FHIR R4 `DiagnosticReport` to ABHA (ABDM M2) if consented.

### Step 11 — Audit, Weekly Spot-Checks & Complaints
- Append-only `ScanAuditEvent` + WORM mirror for every action.
- Ops panel: case search, turnaround SLA alerts, manual re-assignment, refunds, viewer-only centre-link tasks.
- Weekly QA Spot-Check tool: samples random cleaned Copy 2/3 files, tracks leak findings (stop → fix → re-clean → reportable incident decision).
- Complaints & Grievance Officer panel with **CERT-In 6-hour incident** tracking.
- KPI dashboard: total cases, turnaround met %, urgent cases, rejected files, leaks found, concordance breakdown, open complaints.

---

## 6. Configurable Parameters (`ScanConfig`)

All Research-team handover items are stored in admin-configurable `ScanConfig` (versioned) with approved Phase 2 defaults:

| Parameter | Default Value |
|---|---|
| Accepted Modalities (Phase 2) | `['CR', 'DX', 'CT', 'MR']` (Chest X-Ray, CT, MRI; Pregnancy Ultrasound always blocked) |
| Normal / Urgent Turnaround | `24 hours` (1440 min) / `1 hour` (60 min) |
| Default Pricing (Normal 24h) | Chest X-Ray `₹299`, CT `₹999`, MRI `₹1,199` |
| Urgent 1h Surcharge | `₹200` (configurable; waived/auto-upgraded if clinical red flag detected on intake) |
| Paid Vault Subscription Add-on | `₹99 / year` (optional, never bundled) |
| Retention Windows | Hot copy: `30 days` · Radiologist copy: `90 days` post-sign · Legal record: `1095 days` (~3 years) · Audit logs: `180 days` minimum (CERT-In) |
| Signed Link TTL | `10 minutes` (600 seconds) |
| Auto-Reassign Warning / Trigger | `70%` SLA elapsed alert / `80%` SLA elapsed auto-reassign if unread |
