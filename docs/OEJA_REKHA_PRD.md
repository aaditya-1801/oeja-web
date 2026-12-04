# Product Requirements Document (PRD): Oeja Rekha

- **Document Version:** 1.0
- **Status:** Draft for Review
- **Target Application:** OejaSwasthSetu Web Application (`backend/` + `frontend/`)
- **Source of Truth:** [Oeja Rekha Blueprint (Canva Multi-design, 11 Slides)](https://www.canva.com/design/DAHXptAXylQ/0LQzaTN4UH4hoR0yLwB60Q/edit)
- **Target Branch Strategy:** `feature/oeja-rekha-blueprint` → PR to `dev` → `rel` → `main`

---

## 1. Executive Summary & Vision

**Oeja Rekha** is OejaSwasthSetu's door-to-door hospital companion service — *"the family's trusted person inside the hospital."*

A police-verified, trained **Rekha Worker** meets the patient, escorts them through hospital registration, OPD queues, diagnostic tests, and pharmacy visits, sends live status updates and reports inside the Oeja app, and safely drops them home. Remote families can book, choose the exact companion, approve every hospital/test expense via verified QR codes, and pay 100% digitally — even from another city — while the patient needs **no smartphone** (receiving updates via SMS or phone calls).

Every trip concludes with a **one-tap ABHA health record save** (with user consent) and feeds into **Oeja Vault** and **OejaScan**, turning Rekha Workers into Oeja's on-ground ABHA onboarding and health-record capture network.

---

## 2. Core Principles (Non-Negotiable Invariants)

1. **100% In-App, Zero Cash:** Every booking, chat, masked call, ID check, and service payment happens inside the Oeja app. No cash handling, no direct bank transfers to workers, and strict penalties for off-app deals.
2. **₹0 Worker Out-of-Pocket Risk:** Rekha Workers **never** pay for travel, hospital registration, diagnostic tests, or medicines. Families pay third parties directly (or approve verified payee-name QRs sent in chat).
3. **Patient Never Left Alone:** Maximum **8-hour continuous shift** per worker, mandatory **5-hour break**, and a mandatory **5-minute bedside overlap** during shift handover. A worker never leaves until the replacement worker or a family member arrives.
4. **108 First in Emergencies:** In any medical emergency, the worker calls **108** first, then triggers in-app Emergency, alerting both Family and the Ops Safety Desk with live GPS location.
5. **Fraud-Proof Payments ("Refund First"):** Every third-party QR shows the verified payee name and requires explicit Booker approval. On any confirmed fake QR complaint, Oeja refunds the family **first**, then takes disciplinary/legal action on the worker.
6. **Privacy by Default:** All voice calls are masked. Worker home address and personal phone number are **never** shown to families — only their locality (e.g., *Lajpat Nagar, Delhi*).
7. **Live Trip Timer = Insurance Timer:** Trip insurance (Worker Accident + Patient Liability) activates automatically via API when the worker taps **`Met patient`** and deactivates at **`Service ended`**, funded by a transparent **Trip Protection Fee** paid by the family (never deducted from the worker).

---

## 3. Actors & Roles

| Actor | System Role (`User.role`) | Key Responsibilities |
|---|---|---|
| **Booker (Family)** | `Patient` (with `PatientFamilyAccess` for family members) | Creates patient profile, selects service & route, browses & chooses Rekha Worker (and replacement), pays service fees in-app, pays travel/hospital QRs directly, tracks live trip, triggers SOS, saves reports to ABHA, rates worker, raises complaints. |
| **Patient** | `Patient` profile (may have no smartphone) | Receives assisted door-to-door hospital care; receives SMS/call status notifications; shares meeting code (if enabled). |
| **Rekha Worker** | `Helper` *(strictly isolated from SOS `Volunteer`)* | Completes KYC + police verification + training, toggles services/area/hours & online/offline status, accepts jobs (4-min free cancel), logs travel mode & vehicle #, taps timestamped GPS statuses, shares QR codes/slips/reports in chat, executes 5-min bedside handovers, triggers 108/Emergency, rates family. |
| **Ops & Safety Team** | `Admin` (Ops & Safety Desk) | Verifies worker ID/police report & approves **per service**, configures linked hospitals & versioned pricing, monitors active trips on **Live Ops Map**, coordinates delays & >8 hr replacements, runs Emergency Safety Desk, handles complaints (Fake QR refund-first) & insurance claims, approves **Oeja Hero** badges, settles payouts. |

---

## 4. End-to-End Business Flow (8 Stages)

### Stage 01 — Join & Verify
- **Family Onboarding:**
  - Booker registers/logs in and creates or selects a **Patient Profile** containing: `age`, `mobilityNeeds` (e.g., wheelchair, walker, independent), `languagePreference`, `healthNotes`, `emergencyContact`, and `smsUpdatesPhone` (supports patients without smartphones).
  - Supports multi-member family access (`canBook`, `canTrack`) scoped strictly to Rekha booking/tracking (never exposing unauthorized medical records).
- **Worker Onboarding:**
  - Worker registers as `Helper`, uploads government ID (KYC), police verification certificate, and profile photo.
  - Completes training module / checklist and configures: `gender`, `locality` (public display only; full residential address kept private), `languages`, `skills` ("good at" tags: e.g., *Elderly care, Wheelchair help, OPD queues*), `serviceArea`, `workingHours`, and requested services (`A`, `B`, `C`).
  - Can toggle `isOnline` (online/offline availability) at any time once approved.
- **Ops Verification:**
  - Ops reviews KYC and police verification via short-lived signed private URLs (every view audited).
  - Ops approves/rejects the worker **and approves each requested service individually**.
  - **Hard Gate:** Unapproved workers receive zero jobs and do not appear in Booker discovery.

### Stage 02 — Book (Discovery & Worker Selection)
- **Service Catalog:**
  - **Service A — Core Hospital Visit:** Pickup → hospital registration, queues, tests, reports → drop point.
  - **Service B — Report Collection & Drop (Patient Not Present):** Requires family to upload a **signed authorisation letter + ID** in-app before booking locks.
  - **Service C — Oeja Approved Add-ons:** Curated extra services (e.g., *Park Walk*) with independent add-on pricing.
- **Booking Inputs:**
  - Service type (`A`, `B`, `C`), booking mode (`instant` vs. `scheduled`), patient profile, date, start time, expected hours (e.g., 1–18 hours), route (`pickupAddress`, `hospital` / destination, `dropAddress`), travel mode preference (`cab`, `auto`, `ambulance`, `own_vehicle`), and optional notes.
- **Worker Discovery & Selection:**
  - App displays available, verified workers matching service approval, locality/hospital corridor, and availability.
  - **Public Worker Profile Card:** Photo, full name, gender, **locality only**, rating (e.g., `4.8`), completed trips count (e.g., `128 trips`), languages, "good at" tags, **Police Verified** & **Background Checked** badges, **Oeja Hero** badge (if earned), and **upfront price breakdown** before booking.
  - Booker chooses their preferred worker directly.

### Stage 03 — Match & Lock
- **Prepayment:**
  - All payments happen strictly in-app via Razorpay with idempotency keys and server-computed immutable price snapshots.
  - Bookings **≤ 3 hours**: Booker prepays the full expected service fee (+ Trip Protection Fee + add-ons).
  - Bookings **> 3 hours**: Booker prepays **3 hours upfront** (at the >3 hr hourly rate) + Trip Protection Fee; remaining balance is billed at trip close.
- **Locking & Cancellation Rules:**
  - **Instant Booking:** Locks immediately upon payment capture & worker acceptance. **No cancellation** permitted after booking/accepting (except Ops-approved emergency exceptions).
  - **Scheduled Booking:** Booker and worker agree on a **lock time** (`lockTimeAt`, defaulting to configurable system default).
    - Cancel **before lock time** → **100% full refund** (including 3-hour prepayment).
    - Cancel **after lock time** → Penalty applies to cancelling party (family or worker) per versioned guidelines.
- **Worker Acceptance & 4-Minute Window:**
  - Selected worker receives job details and accepts/declines.
  - After accepting, worker has a **0–4 minute free cancellation window**.
  - If worker cancels **after 4 minutes**, **4 hours' pay** is deducted from worker earnings as a penalty, and Booker/Ops is immediately prompted to select a replacement worker (or trigger sequential fallback).

### Stage 04 — Start the Trip
- **Travel Coordination:** Family selects travel mode (`cab`, `auto`, `ambulance`, `own_vehicle`) and pays transport directly; worker pays ₹0.
- **On the Way & Arrival:** Worker taps **`Worker on the way`** (GPS sharing ON).
- **Meeting the Patient (`Met patient`):**
  - Worker taps **`Met patient`** (retaining 4-digit meeting-code verification as an optional/configurable anti-spoofing check).
  - Worker logs **`travelMode`** and **`vehicleNumber`** (required before moving to `At hospital`).
  - **Automatic Side Effects:**
    1. Live trip timer starts simultaneously on Booker & Worker screens.
    2. **Insurance API triggers `COVER ON`** (Worker Accident + Patient Liability).
    3. Family receives app push + SMS update (and patient receives SMS/call update).
    4. Trip appears live on the **Ops Live Map**.

### Stage 05 — At the Hospital
- **Live Status Pipeline:** Worker taps timestamped, GPS-tagged milestones pushed to Family via app & SMS:
  - `At hospital` → `In queue` → `Test done` → `Leaving`
- **In-App Chat & Masked Calls:**
  - Dedicated real-time booking chat room (Socket.io) between Booker and Worker (read-visible to Ops for safety monitoring).
  - Worker shares OPD slips, prescriptions, lab reports, and receipts directly in chat.
  - Masked voice calls bridge Booker and Worker without exposing real phone numbers.
- **Verified QR Payment Approval (Hospital, Labs, Medicines):**
  - Worker scans/uploads hospital/lab/chemist UPI QR photo + enters amount & description in chat.
  - App parses/displays the **Payee Name** (`pn`) and UPI VPA prominently on an approval card.
  - Booker reviews payee name, taps **Approve**, pays directly from their own phone/UPI app, and Worker uploads the official printed receipt photo in chat.
  - **Fake QR Protection:** Booker can flag any QR as suspicious/fake → creates high-priority Ops Safety ticket → Ops follows **Refund Family First**, then investigates/penalizes/suspends worker.

### Stage 06 — Long Bookings (>8 Hours) & Shift Handover
- **8-Hour Shift Cap:** No worker may stay on continuous duty past **8 hours**.
- **Advance Shift Alert:** At a configurable lead time before hour 8 (e.g., hour 6.5 / 90 mins prior), app sends a **Shift Handover Alert** to Booker and Ops.
- **Replacement Selection:** Booker picks **Worker B** from available verified workers (if only 1 eligible worker is available, that worker is assigned automatically; Ops assists to guarantee coverage).
- **5-Minute Bedside Overlap:**
  - Worker B arrives at hour 8 and checks in for handover (`handoverStartedAt`).
  - System enforces a **minimum 5-minute overlap** at the bedside so Worker A can brief Worker B on patient status, medicines, queue position, and receipts.
  - **Hard Lock:** Worker A cannot end their shift until Worker B checks in **or** Booker confirms family arrival at bedside.
- **Mandatory 5-Hour Break:**
  - Once handed over, Worker A enters a **5-hour cooldown (`breakUntil = handoverCompletedAt + 5h`)** during which they cannot be assigned new shifts.
  - After 5 hours, Worker A may rejoin for a subsequent shift (e.g., hours 13–18) if requested by the family.

### Emergency Path (Any Active Stage)
- Accessible via persistent **SOS / Emergency** button on both Worker and Booker screens.
- **Mandatory Sequence:**
  1. **Call 108 First:** Prominent one-tap `Call 108` (`tel:108`) action shown first.
  2. **Tap Emergency in App:** Logs an active `RekhaEmergencyIncident` with live GPS coordinates.
  3. **Instant Dual Alert:** Family and **Ops Safety Desk** receive critical real-time alerts (Socket.io + push/SMS) with live GPS link; in-app chat and masked calls stay open.
  4. **Ops Resolution:** Ops tracks incident on Live Map, logs coordination notes, and marks resolved once patient is safe (and can nominate worker for **Oeja Hero** badge).

### Stage 07 — Close, Bill & Save to ABHA
- **Ending the Service:** Worker drops patient at drop point and taps **`Dropped / Service ended`**.
  - Live trip timer stops.
  - **Insurance API triggers `COVER OFF`**.
- **Automated Final Itemized Bill:**
  - Engine computes final charges from actual elapsed time (`serviceEndedAt - metPatientAt`), applying:
    - Hourly rate tier from hour zero (Day vs. Night split at 8:00 PM)
    - Free grace period (`0 / 10 / 20 min`)
    - Extra time rounded up to full 30-minute blocks
    - Add-on prices
    - Transparent **Trip Protection Fee** (insurance)
    - Minus upfront prepayment already captured
  - Displays full bill breakdown, attached hospital receipts, and timestamped trip timeline.
  - Booker settles remaining balance in-app via Razorpay.
- **One-Tap ABHA & Oeja Vault Sync (with Consent):**
  - Booker reviews all reports/prescriptions shared in chat, grants explicit consent, and taps **Save to ABHA & Vault**.
  - Creates `MedicalRecord` entries (`source: 'rekha'`), pushes ABHA/ABDM link metadata, and optionally queues scans/reports into **OejaScan** for AI reading/structuring.

### Stage 08 — After the Trip (Ratings, Hero Badges & Payouts)
- **Two-Way Ratings:**
  - Booker rates Worker (1–5 stars + tags + optional review) and can raise a complaint on any trip (Fake QR, late arrival, off-app request, misconduct).
  - Worker rates Family (1–5 stars + feedback).
- **Oeja Hero Badge:** Ops reviews emergency/social-good trips and grants/revokes the **Oeja Hero** badge displayed on the worker's public profile.
- **Worker Payout Ledger:**
  - Net worker payout = `Gross Service Earnings − Platform Fee (~15% configurable) − Penalties (e.g., 4h late cancel, off-app deal penalty)`.
  - Trip Protection Fee is routed to insurer pool (never deducted from worker).
  - Settled in batches every **30 or 31 days** (configurable to **weekly** once business finalizes cycle).

---

## 5. Pricing, Grace Period & Billing Engine Specification

### 5.1 Hourly Rate Table (Applies from Hour Zero)

| Expected/Billed Duration | Day Rate (before 8:00 PM) | Night Rate (8:00 PM – Night End*) |
|---|---|---|
| **Up to 3 hours** (`≤ 3 hrs`) | **₹100 / hr** (10,000 paise) | **₹125 / hr** (12,500 paise) |
| **Over 3 hours** (`> 3 hrs`) | **₹80 / hr** (8,000 paise) | **₹100 / hr** (10,000 paise) |

*\*Night end time is configurable in `PricingConfig` (recommended default: `06:00` IST until business locks final value).*

### 5.2 Grace Minutes & Rounding Rules

| Booked Duration | Free Grace Period | Rounding Beyond Grace |
|---|---|---|
| **Up to 2 hours** (`≤ 2 hrs`) | **0 minutes (None)** | Extra minutes rounded **up** to nearest 30-min (0.5 hr) block |
| **2 to 6 hours** (`> 2 hrs` and `≤ 6 hrs`) | **10 minutes free** | Extra minutes beyond 10 min rounded **up** to nearest 30-min block |
| **Over 6 hours** (`> 6 hrs`) | **20 minutes free** | Extra minutes beyond 20 min rounded **up** to nearest 30-min block |

### 5.3 Mandatory Calculation Acceptance Tests (from Blueprint Slide 5)
1. **2h day booking ending at 2h 12m:** Grace = 0m → 12m excess → 0.5 hr block → `2.5 × ₹100 = ₹250`
2. **4h day booking ending at 4h 25m:** Grace = 10m → 15m excess → 0.5 hr block → `4.5 × ₹80 = ₹360`
3. **7h day booking ending at 7h 18m:** Grace = 20m → 0m excess (18m ≤ 20m) → `7.0 × ₹80 = ₹560`
4. **5h day booking upfront prepayment:** >3h rule → `3 × ₹80 = ₹240` upfront (+ Trip Protection Fee)
5. **Cross-boundary Day/Night split:** Hours before 8:00 PM billed at Day tier rate; hours at/after 8:00 PM billed at Night tier rate (using the booking's duration tier from hour zero).

---

## 6. Live Status State Machine

Every status transition creates an append-only `VisitStep` record with `{ step, occurredAt, gps: { lat, lng }, actorUser, actorRole, metadata }`, broadcasts via Socket.io, and dispatches SMS/app notification:

```
Booked
  → Locked (payment captured + worker accepted)
  → Worker on the way (GPS streaming ON)
  → Met patient (timer starts, Insurance COVER ON, travel mode & vehicle # logged)
  → At hospital
  → In queue
  → Test done
  → Leaving
  → Dropped, service ended (timer stops, Insurance COVER OFF, final bill generated)
  → Closed (balance paid, ABHA synced, ratings submitted)
```

*(Long bookings >8h insert `Shift handover alert` → `Replacement assigned` → `Bedside overlap started (5 min)` → `Shift handed over` between active hospital stages without stopping the overall patient trip timer.)*

---

## 7. Insurance & Worker Protection Requirements

1. **Automated Trip Cover (`rekhaInsurance.service.js`):**
   - Pluggable IRDAI broker/insurtech webhook/API adapter (with sandbox stub for dev/staging).
   - `activateTripCover(booking)` invoked atomically on `Met patient`.
   - `deactivateTripCover(booking)` invoked atomically on `Service ended`.
   - Tracks: `policyReference`, `coverStatus` (`inactive`, `active`, `closed`, `claim_open`), `coverOnAt`, `coverOffAt`.
2. **Coverage Types Supported in Claims Module:**
   - **Worker Accident Cover:** Death, permanent disability, accident hospitalisation during active trip.
   - **Patient Liability Cover:** Patient fall/injury in worker's care or trip damage (routed to insurer, protecting Oeja).
3. **Health Cover Beyond the Trip (Worker Welfare):**
   - Worker profile & Admin tracking for **e-Shram UAN** registration and **Ayushman Bharat (PM-JAY)** platform-worker enrollment status (with state/UP rollout tracker).
4. **Ops Claims Workflow:**
   - In-app claim submission with incident report, uploaded photos, and hospital papers; tracked by Ops through `submitted → under_review → insurer_filed → settled/closed`.

---

## 8. Non-Functional, Security & Compliance Requirements

- **Financial Integrity:** All amounts stored in integer **paise** (`Number.isSafeInteger`). All payments, refunds, penalties, and payouts recorded in append-only double-entry `LedgerJournal` / `LedgerEntry` inside MongoDB transactions.
- **Idempotency:** Booking creation, prepayment order, balance settlement order, refund creation, and webhook processing must remain strictly idempotent.
- **Data Privacy:**
  - Worker residential address, KYC docs, police certificate, and raw phone number never returned on public/Booker endpoints.
  - Private documents stored in private object storage and viewed only via short-lived signed URLs with `AdminAuditEvent` logging.
  - Masked call logs store call metadata only, never exposing raw counterparty phone numbers.
- **Accessibility & Low-Tech Resilience:** Patient requires zero smartphone interaction; SMS/call notification adapter pushes human-readable status milestones to patient's phone.
- **Testability:** Full unit test coverage for billing/grace/day-night/handover/cancellation rules + MongoDB replica-set integration tests + frontend Vitest regression tests.

---

## 9. Open Decisions (Configurable Parameters Before Production Launch)

All 8 open items from Blueprint Slide 11 **must be implemented as admin-configurable parameters in `PricingConfig` / system settings** rather than hardcoded constants, with the following recommended build defaults until business signs off:

| # | Open Decision (Blueprint Slide 11) | Configurable Field | Recommended Build Default |
|---|---|---|---|
| 1 | Night end time | `nightWindow.endHour` | `06:00` (6:00 AM IST) |
| 2 | Add-on prices (e.g., Park Walk, Report Pickup) | `addonPricesPaise` map | Report Pickup: ₹100 flat; Park Walk: ₹80/hr |
| 3 | Default lock time for scheduled bookings | `defaultLockLeadMinutes` | `120` minutes (2 hrs before start) |
| 4 | Emergency-cancel exception approved by Ops | Ops override endpoint + audit reason | Admin-only 100% refund waiver with mandatory reason |
| 5 | Final platform fee % (15% draft) | `platformFeeBps` | `1500` bps (15%) |
| 6 | Worker penalty size & payout cycle | `workerLateCancelPenaltyHours`, `payoutCycleDays` | `4` hours penalty; `30` days cycle (toggleable to `7` days weekly) |
| 7 | Overtime pay past 8 hours (delayed handover) | `overtimeMultiplierBps` | `12500` bps (1.25×) past 8h if handover delayed |
| 8 | Trip Protection Fee & gig-worker fund (1–2% SSC 2020) | `tripProtectionFeePaise`, `gigWorkerFundBps` | ₹15/trip (1,500 paise) + `0` bps until lawyer confirms |
