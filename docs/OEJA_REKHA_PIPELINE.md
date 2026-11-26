# Oeja Rekha — End-to-End System & Business Pipeline Diagrams

This document maps the complete **Oeja Rekha** pipeline built on branch `feature/oeja-rekha-blueprint`, covering every business stage, API route, Socket.io event, MongoDB collection, financial rule, and safety guardrail from onboarding to ABHA sync and worker payout.

---

## 1. Master End-to-End Pipeline (Stages 01 to 08)

```mermaid
flowchart TD
    subgraph S1["Stage 01: Join & Verify"]
        F1["Family registers & adds Patient Profile (mobility, language, health notes, SMS phone)"]
        W1["Worker registers via HelperRegister (KYC + Police Verification + locality + skills + requested services)"]
        O1["Admin Ops reviews private signed docs & approves per service (AdminHelperReview)"]
        W2["Approved Worker toggles ONLINE (isOnline = true)"]
        W1 --> O1 --> W2
    end

    subgraph S2["Stage 02: Discover, Estimate & Book"]
        B1["Booker picks Service A (Hospital), B (Report Pickup + signed auth), or C (Park Walk)"]
        B2["Live Hourly Quote via POST /api/rekha/pricing/estimate (Day 100/80, Night 125/100, Grace 0/10/20m, Trip Cover 15)"]
        B3["Booker browses verified public Worker Cards via GET /api/rekha/workers (locality only, Police Verified, Hero badge)"]
        B4["POST /api/rekha/bookings with Idempotency-Key (creates immutable priceSnapshot + 10-min hold)"]
        F1 --> B1 --> B2 --> B3 --> B4
        W2 --> B3
    end

    subgraph S3["Stage 03: Match, Pay & Lock"]
        P1["Booker prepays via Razorpay (Full if <= 3h, or 3 hrs upfront if > 3h + Trip Protection Fee)"]
        P2["Server-to-server verify + Razorpay Webhook -> Double-Entry LedgerJournal + LedgerEntry"]
        P3["Selected Worker offered first -> Accepts job (4-digit meeting code generated, 4-min free cancel starts)"]
        P4["Booking LOCKED (Instant = no cancel; Scheduled = 100% refund before lockTimeAt)"]
        B4 --> P1 --> P2 --> P3 --> P4
    end

    subgraph S4["Stage 04: Start Trip & Insurance ON"]
        T1["Worker taps On the way + shares live GPS"]
        T2["Worker taps Met patient + logs Travel Mode (cab/auto/ambulance/own) & Vehicle Number"]
        T3["LIVE TRIP TIMER STARTS + Insurance API switches COVER ON (Worker Accident + Patient Liability)"]
        T4["Socket.io + SMS update pushed to Family, smartphone-free Patient & Ops Live Desk"]
        P4 --> T1 --> T2 --> T3 --> T4
    end

    subgraph S5["Stage 05: At Hospital (Live Collaboration)"]
        H1["Timestamped GPS taps: At hospital -> In queue -> Test done -> Leaving"]
        H2["In-App Booking Chat (Socket.io) + Masked Call Bridge (real phones hidden)"]
        H3["Worker sends UPI QR in chat -> Payee Name parsed -> Booker approves & pays hospital/lab directly (Worker pays 0)"]
        H4["Worker uploads slips, lab reports & receipts in chat"]
        T4 --> H1
        T4 --> H2
        H2 --> H3
        H2 --> H4
    end

    subgraph S6["Mid-Trip Safety Branches"]
        SH["Long Booking > 8 hrs: Shift Alert -> Booker picks Worker B -> 5-min Bedside Overlap -> Worker A 5-hr Break"]
        EM["Emergency Path: Call 108 FIRST -> Tap SOS -> Live GPS Alert to Family & Ops Safety Desk -> Resolve & Hero Nom"]
        FQ["Fake QR Flagged: Critical Complaint -> Ops Refunds Family FIRST -> Suspend / Penalize Worker"]
        H1 -.-> SH
        H1 -.-> EM
        H3 -.-> FQ
    end

    subgraph S7["Stage 07: Close, Final Bill & ABHA Loop"]
        C1["Worker drops patient & taps Service ended -> Timer STOPS + Insurance API switches COVER OFF"]
        C2["Auto Final Itemized Bill: actual mins, 0/10/20m grace, 30m blocks, Day/Night split, minus upfront prepayment"]
        C3["Booker settles balance in-app (POST /settle-balance)"]
        C4["One-Tap Consent Sync to ABHA & Oeja Vault (MedicalRecord source = rekha) + OejaScan queue"]
        H1 --> C1 --> C2 --> C3 --> C4
        H4 --> C4
    end

    subgraph S8["Stage 08: Ratings, Hero Badges & Worker Payouts"]
        E1["Two-Way Ratings (Booker <-> Worker) updates Worker ratingAvg"]
        E2["Admin Ops awards Oeja Hero badge for emergency / social-good service"]
        E3["Worker Payout Ledger: Gross - 15% Platform Fee - Penalties (30d / 7d cycle; Trip Cover never deducted)"]
        C4 --> E1 --> E2 --> E3
    end
```

---

## 2. Booking, Visit Lifecycle & Insurance State Machine

Every transition writes an immutable, append-only **`VisitStep`** document with `{ eventId, booking, step, actorUser, actorRole, occurredAt, gps, note }` and triggers `notifyRekhaMilestone` (Socket.io + SMS).

```mermaid
stateDiagram-v2
    [*] --> pending_payment : POST /api/rekha/bookings (10-min hold)
    pending_payment --> expired : Hold timeout (Expiry Worker)
    pending_payment --> cancelled : Booker cancels before payment
    pending_payment --> confirmed : Razorpay capture verified (Ledger posted)

    confirmed --> cancelled : Scheduled cancel (100% before lock / penalty after lock)
    confirmed --> unfulfilled : 3 Helper offers declined or expired (Full refund queued)

    state confirmed {
        [*] --> unassigned : Assignment queue started
        unassigned --> assigned : Selected Worker accepts (4-min free cancel starts)
        assigned --> unassigned : Worker cancels (<=4m free, >4m = 4h pay penalty)
        assigned --> on_the_way : Worker taps On the way (GPS ON)
        on_the_way --> met_patient : Met patient + Travel Mode & Vehicle # logged (Timer + Insurance COVER ON)
        assigned --> met_patient : Direct check-in / 4-digit meeting code verified
        met_patient --> at_hospital : Arrived at hospital (GPS logged)
        at_hospital --> in_queue : Joined OPD / Lab queue
        in_queue --> test_done : Consultation / Diagnostic tests done
        test_done --> leaving : Escorting patient to drop point
        leaving --> service_ended : Patient dropped safely (Timer OFF + Insurance COVER OFF + Final Bill)
        service_ended --> closed : Final balance settled + ABHA sync + Ratings
    }
```

---

## 3. Financial, Verified QR & Fake QR Refund-First Pipeline

Oeja Rekha strictly enforces **two isolated digital money tracks** with **zero cash** and **₹0 worker spend**.

```mermaid
sequenceDiagram
    autonumber
    actor Booker as Booker (Family)
    participant App as Oeja Backend + Ledger
    participant RZP as Razorpay
    actor Worker as Rekha Worker (Pays 0 Ever)
    participant Hosp as Hospital / Lab / Chemist
    participant Ops as Ops & Safety Desk

    Note over Booker,RZP: Track 1 — Rekha Service Fee + Trip Protection Fee (100% In-App)
    Booker->>App: POST /api/rekha/bookings (Idempotency-Key)
    App-->>Booker: Immutable priceSnapshot (3h upfront if >3h + 15 INR Trip Protection)
    Booker->>App: POST /payment-orders + Razorpay Checkout
    App->>RZP: Create Order + Server-to-Server Fetch Verification
    RZP-->>App: Authoritative capture confirmed
    App->>App: Append LedgerJournal (DR RAZORPAY_CLEARING / CR CUSTOMER_FUNDS_HELD)

    Note over Booker,Hosp: Track 2 — Hospital, Tests, Medicines & Travel (Direct Family Payment)
    Worker->>App: POST /chat (qr_payment_request + UPI URI / Payee Name + amount)
    App->>App: parseUpiUri() extracts Payee Name & VPA
    App-->>Booker: Real-time QR Approval Card (Payee Name highlighted)

    alt Legitimate Hospital / Lab QR
        Booker->>Hosp: Pays hospital/lab directly from own UPI app
        Booker->>App: POST /chat/:messageId/qr-action (action = approve)
        Worker->>App: Uploads printed receipt photo in chat
    else Suspicious or Fake QR Detected
        Booker->>App: POST /chat/:messageId/qr-action (action = flag_fake_qr)
        App->>Ops: Creates CRITICAL RekhaComplaint (refundFirstRequired = true)
        Ops->>Booker: Refunds Family FIRST (required before ticket can close)
        Ops->>Worker: Suspends / penalizes Worker account
    end

    Note over Booker,Ops: Post-Trip Settlement & Payout Cycle (30/31d or 7d Weekly)
    Worker->>App: POST /visit-status (service_ended)
    App->>App: calculateFinalTripBill() (Grace 0/10/20m + 30m blocks + Day/Night split)
    Booker->>App: POST /settle-balance (remaining balance if any)
    Ops->>Worker: Payout = Gross - 15% Platform Fee - Penalties (Trip Protection Fee untouched)
```

---

## 4. Safety Pipelines: >8-Hour Shift Handover & 108-First Emergency Desk

```mermaid
flowchart LR
    subgraph Shift["Long Booking (>8 Hours) — Patient Never Left Alone"]
        A1["0h to 8h: Worker A on Duty (RekhaShift #1 active)"]
        A2["Pre-8h Alert to Family & Ops"]
        A3["Booker picks Replacement Worker B (POST /shifts/replacement)"]
        A4["Worker B arrives at bedside (POST /shifts/start-overlap)"]
        A5["HARD LOCK: 5-Minute Bedside Overlap Timer (or Family Arrival Confirmed)"]
        A6["POST /shifts/handover -> Shift #2 active (Worker B) + Worker A locked on 5-hr Mandatory Break (breakUntil)"]
        A1 --> A2 --> A3 --> A4 --> A5 --> A6
    end

    subgraph Emergency["Medical Emergency Path — 108 First"]
        E1["Step 1: Call 108 First (tel:108 CTA on Worker & Family apps)"]
        E2["Step 2: Tap Emergency SOS (POST /bookings/:id/emergency + Live GPS)"]
        E3["Step 3: Instant Socket.io Alert (rekha:emergency_alert) + Urgent SMS to Emergency Contact"]
        E4["Step 4: Ops Safety Desk (AdminRekhaOpsDesk) tracks live GPS, dispatches & coordinates"]
        E5["Resolve Incident + Nominate Worker for Oeja Hero Badge"]
        E1 --> E2 --> E3 --> E4 --> E5
    end
```

---

## 5. Technical System Architecture (Frontend → API → Services → MongoDB)

```mermaid
flowchart TD
    subgraph FE["Frontend React + Vite + Socket.io Client"]
        FE_F["Family Portal: RekhaBookingPage, RekhaBookingsPage, RekhaBookingDetailsPage"]
        FE_W["Worker Portal: HelperRegister, HelperHome (Online Toggle, 10-Step Console, QR Sender, Earnings, Welfare)"]
        FE_A["Admin / Ops Portal: AdminHelperReview, AdminRekhaOpsDesk, AdminRekhaHospitals, AdminRekhaBookings, AdminRekhaRefunds"]
    end

    subgraph API["Express API + Socket.io Server"]
        R_REKHA["/api/rekha/* (Pricing, Workers, Slots, Bookings, Payments, Timeline, Chat, QR, Masked Call, Shifts, Emergency, ABHA, Ratings, Claims)"]
        R_HELPER["/api/rekha/helpers/* (Profile, Availability, Earnings, Offers, Cancel-Accepted, Visit-Status, GPS, Shift Overlap)"]
        R_ADMIN["/api/admin/rekha-* (Helper Review, Per-Service Approval, Hero Badges, Live Desk, Emergencies, Complaints, Claims, Payouts, Pricing Config)"]
        SOCK["Socket.io Rooms: user:<id>, rekha:booking:<id>, ops:rekha"]
    end

    subgraph SVC["Domain Services & Workers"]
        S_PRICE["rekhaPricing.service (Hourly Day/Night, Grace, 30m Blocks, Prepay, Final Bill)"]
        S_VISIT["rekhaVisit.service + visitStep.service (10-Step FSM, GPS, 4-min Cancel Penalty)"]
        S_INS["rekhaInsurance.service (COVER ON / COVER OFF API Adapter)"]
        S_CHAT["rekhaChat.service (UPI QR Parser, Approvals, Masked Call Bridge)"]
        S_SHIFT["rekhaShift.service (8h Cap, 5m Overlap Lock, 5h Break)"]
        S_EMG["rekhaEmergency.service + rekhaNotification.service (108 Desk + SMS)"]
        S_PAY["rekhaPayment.service + rekhaRefund.service + ledger.service (Razorpay + Idempotency + Refund Workers)"]
    end

    subgraph DB["MongoDB Collections & External Bridges"]
        M_CORE["Core: RekhaBooking, Helper, Patient, Hospital, VisitStep, PricingConfig"]
        M_OPS["Ops & Care: RekhaChatMessage, RekhaShift, RekhaEmergencyIncident, RekhaInsuranceClaim, RekhaRating, RekhaComplaint, RekhaWorkerPayout"]
        M_FIN["Finance & Health: RekhaPayment, LedgerJournal, LedgerEntry, RefundOperation, MedicalRecord (Vault / ABHA / OejaScan)"]
        EXT["Adapters: Razorpay API, IRDAI Insurtech API, Masked Call Bridge, SMS Gateway, Cloudinary / S3 Private KYC"]
    end

    FE_F --> R_REKHA
    FE_W --> R_HELPER
    FE_W --> R_REKHA
    FE_A --> R_ADMIN
    FE_F -.-> SOCK
    FE_W -.-> SOCK
    FE_A -.-> SOCK

    R_REKHA --> S_PRICE & S_VISIT & S_CHAT & S_SHIFT & S_EMG & S_PAY
    R_HELPER --> S_VISIT & S_SHIFT & S_CHAT
    R_ADMIN --> S_PRICE & S_EMG & S_PAY

    S_VISIT --> S_INS
    S_PRICE & S_VISIT & S_SHIFT --> M_CORE
    S_CHAT & S_SHIFT & S_EMG & S_INS --> M_OPS
    S_PAY --> M_FIN
    S_INS & S_CHAT & S_EMG & S_PAY --> EXT
```

---

## 6. Stage-by-Stage Engineering Reference Table

| Stage | Frontend View | Backend Endpoints | Core Services | Primary MongoDB Models | Key Enforced Invariants |
|---|---|---|---|---|---|
| **01. Join & Verify** | `HelperRegister.jsx`, `AdminHelperReview.jsx` | `POST /api/auth/register-helper`, `PUT /api/rekha/helpers/me/profile`, `PUT /api/rekha/helpers/me/availability`, `PUT /api/admin/rekha-helpers/:id/approve`, `PUT /services` | `helperDocumentUpload.service`, `privateObjectStorage.service`, `adminAuditEvent.service` | `User`, `Helper`, `Patient`, `AdminAuditEvent` | Private KYC/Police docs via signed short-lived URLs; per-service Ops approval; zero jobs before approval |
| **02. Discover & Book** | `RekhaBookingPage.jsx` | `POST /api/rekha/pricing/estimate`, `GET /api/rekha/workers`, `POST /api/rekha/bookings` | `rekhaPricing.service`, `rekhaSlot.service` | `PricingConfig`, `Helper`, `Hospital`, `RekhaBooking` | Locality-only worker cards (`privateAddress`/phone stripped); `Idempotency-Key`; mandatory signed auth for `report_pickup` |
| **03. Match & Lock** | `RekhaBookingDetailsPage.jsx`, `HelperHome.jsx` | `POST /payment-orders`, `POST /payments/verify`, `POST /payments/webhook`, `POST /jobs/:id/accept`, `POST /jobs/:id/cancel-accepted` | `rekhaPayment.service`, `rekhaAssignmentOffer.service`, `rekhaRefund.service` | `RekhaPayment`, `LedgerJournal`, `LedgerEntry`, `RekhaAssignmentOffer` | Server-only price snapshot; 3h prepayment for >3h; instant = no cancel; 0–4m free worker cancel, >4m = 4h pay penalty |
| **04. Start Trip** | `HelperHome.jsx`, `RekhaBookingDetailsPage.jsx` | `POST /jobs/:id/visit-status` (`on_the_way`, `met_patient`), `POST /jobs/:id/location` | `rekhaVisit.service`, `rekhaInsurance.service`, `rekhaNotification.service` | `RekhaBooking`, `VisitStep` | Logs travel mode & vehicle #; starts live timer; switches Insurance **`COVER ON`**; pushes Socket.io + SMS updates |
| **05. At Hospital** | `HelperHome.jsx`, `RekhaBookingDetailsPage.jsx` | `POST /bookings/:id/chat`, `POST /chat/:msgId/qr-action`, `POST /bookings/:id/masked-call` | `rekhaChat.service` | `RekhaChatMessage`, `RekhaComplaint` | UPI QR `pn=` payee-name extraction; worker pays ₹0 ever; masked calls hide phone numbers; Fake QR auto-creates critical refund-first ticket |
| **06. Shifts & 108 SOS** | `RekhaBookingDetailsPage.jsx`, `HelperHome.jsx`, `AdminRekhaOpsDesk.jsx` | `POST /shifts/replacement`, `POST /shifts/start-overlap`, `POST /shifts/handover`, `POST /emergency`, `PUT /admin/rekha-emergencies/:id` | `rekhaShift.service`, `rekhaEmergency.service` | `RekhaShift`, `RekhaEmergencyIncident` | 8h shift cap; 5-min bedside overlap lock (*patient never left alone*); 5-hr mandatory worker break; `108` called first |
| **07. Close & ABHA** | `RekhaBookingDetailsPage.jsx`, `HelperHome.jsx` | `POST /visit-status` (`service_ended`), `POST /settle-balance`, `POST /sync-abha` | `rekhaPricing.service`, `rekhaInsurance.service` | `RekhaBooking`, `MedicalRecord` | Switches Insurance **`COVER OFF`**; exact 0/10/20m grace + 30m blocks + Day/Night split; explicit consent required for ABHA/Vault + OejaScan sync |
| **08. Ratings, Claims & Payouts** | `AdminRekhaOpsDesk.jsx`, `AdminHelperReview.jsx`, `HelperHome.jsx` | `POST /ratings`, `POST /complaints`, `POST /insurance-claims`, `PUT /admin/rekha-helpers/:id/hero`, `GET /me/earnings`, `POST /admin/rekha-payouts` | `rekhaOperations.controller`, `adminHelper.controller` | `RekhaRating`, `RekhaComplaint`, `RekhaInsuranceClaim`, `RekhaWorkerPayout` | Fake QR blocks resolution until family refunded first; Trip Protection Fee never deducted from worker payout; configurable Slide 11 policy params |
