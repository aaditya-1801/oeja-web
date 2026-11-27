# OejaScan — End-to-End System & Clinical Pipeline Diagrams

This document maps the complete **OejaScan** 11-step clinical second-opinion pipeline implemented on branch `feature/oeja-scan-blueprint`, aligned to all 40 slides of the **OejaScan Build Plan (v1.0)**.

---

## 1. Master 11-Step Pipeline (Patient Upload to Signed Report & Audit)

```mermaid
flowchart TD
    S1["Step 1: Login & Case Start\nSelf or Family (canBook) · 3 Intake Qs · 24h/1h SLA · Razorpay Hold · Optional ABHA M1"]
    S2["Step 2: Upload Scan\nPhone (.dcm/.zip) | CD Web Folder (No .exe) | Centre Link (Ops Task if viewer-only) | X-Ray Film Photo (+Warning)\n+ Optional Centre Report & Supporting Docs -> Clinical Bucket"]
    S3["Step 3: Consent Gate (DPDP 2023/2025)\n4 Unchecked Boxes (EN+HI): 2nd Opinion (Req) · Research · ABHA · Paid Vault\nHARD BLOCK: Zero processing before 2nd Opinion consent"]
    S4["Step 4: Safety, PCPNDT, Identity & Red-Flag Check\nClamAV / EICAR -> DICOM & Modality Check -> Block Pregnancy US (PCPNDT)\n-> Pre-Clean Fuzzy Identity Match (Mismatch => Pause & Ask)\n-> Red-Flag Keywords (EN+HI) => URGENT 1h Queue + Call 108 + Alert Family"]
    S5["Step 5: Three Copies & Random Codes\nSecure Random OP-XXXXXXXX (Clinical->Rad) & OR-XXXXXXXX (Research)\nIsolated ScanIdentityVault + Per-Patient Secret Date Shift"]
    S6["Step 6: PS3.15 Annex E Cleaning & Leak Check\nCopy 1: Originals (Clinical)\nCopy 2: Oeja Code, Real Dates, Strip IDs/Centre/Doc, Redact Burnt-In (Keep L/R), Keep Face\nCopy 3 (ONLY if Research Consent): OR-Code, Shifted Dates, Age >89->90+, Drop Private Tags, Quickshear Head MRI\n-> Automated Post-Clean PII Leak Check"]
    S7["Step 7: India Storage & RBAC\nAWS Mumbai (ap-south-1) + Hyderabad Backup (ap-south-2) · SSE-KMS · 10-min Signed URLs\n6 Roles: Patient, Family, Radiologist, Ops, Admin, Researcher"]
    S8["Step 8: Blind Radiologist Read & OTP Sign-Off\nUrgent-First Worklist (1h/24h SLA + Auto-Reassign) · Copy 2 Only (Zero Patient Name)\nCentre Report LOCKED (403) -> Report Template -> OTP Sign-Off (Name, Qual, Reg No, HPR)"]
    S9["Step 9: Compare with Centre Report (RADPEER)\nUnlock Redacted Centre Report -> Agrees / Small Diff / Major Diff + Note\nMajor Diff => Clinical Lead Second-Check + Patient 'Talk to a Doctor' CTA"]
    S10["Step 10: Return to Patient, Family & Oeja Vault\nPDF w/ Re-Hydrated Patient Name + Bilingual Summary + Disclaimer -> Oeja Vault\nZero-Medical-Detail Alert · Family Permission Check · Capture Razorpay Hold\nNext Steps (₹50 AskDoc, Hospital, Rekha Helper, Reminder) · Optional ABHA M2 FHIR R4"]
    S11["Step 11: Audit, Weekly Spot-Checks & Complaints\nAppend-Only ScanAuditEvent + WORM Lock (180d CERT-In)\nOps Panel · Weekly Random QA Spot-Checks · Grievance Officer & 6h CERT-In Desk"]

    S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7 --> S8 --> S9 --> S10 --> S11
```

---

## 2. Three-Copy Isolation & Retention Lifecycle

```mermaid
flowchart LR
    UP["Patient Upload\n(Scan + Centre Report + Docs)"] --> C1["Copy 1: CLINICAL\n(clinical bucket)\nAll originals + identity + consents + signed report"]

    C1 -->|"Always after Step 4"| C2["Copy 2: RADIOLOGIST\n(radiologist bucket + Orthanc)\nOP-Code · Real dates · L/R kept · Face kept\nNo name/ID/centre/doctor"]
    C2 -->|"Signed + 90 days"| D2["Auto-Deleted\n(90d post sign-off)"]

    C1 -->|"ONLY if Research Consent = YES"| C3["Copy 3: RESEARCH\n(research bucket)\nOR-Code · Shifted dates · Age >89 -> 90+\nAll private tags dropped · Face removed (Head MRI)"]
    C3 -->|"Consent Withdrawn in Settings"| D3["Deleted Immediately\n+ Added to Withdrawal Exclusion List"]

    C1 -->|"30 days hot"| LR["Legal Record (Mandatory)\nGlacier Deep Archive (~3 yrs)\nNot browsable by patient"]
    C1 -->|"Paid Vault Consent = YES"| PV["Patient Vault (Paid)\nFast viewing, sharing, family access\nKept while paid (+ grace + download)"]
    C1 -->|"ABHA Consent = YES"| AB["ABHA / ABDM M2 Link\nFHIR R4 DiagnosticReport\nData stays in Oeja · Per-view patient approval"]
```

---

## 3. Case State Machine

```mermaid
stateDiagram-v2
    [*] --> started : Step 1 Create Case + Razorpay Hold
    started --> uploaded : Step 2 Upload Files / CD / Link / Film Photo
    uploaded --> ops_download_pending : Centre Link is viewer-only (Ops Task created)
    ops_download_pending --> uploaded : Ops uploads retrieved DICOM
    uploaded --> consented : Step 3 Second-Opinion Consent Recorded
    consented --> rejected : Virus/EICAR, Invalid DICOM, or PCPNDT Pregnancy US
    consented --> mismatch_paused : Pre-Clean Identity Mismatch Detected
    mismatch_paused --> consented : Patient Confirms Identity
    mismatch_paused --> refunded : Patient Cancels (Auto-Refund)
    consented --> checked : Step 4 Safety, Identity & Red-Flag Passed
    checked --> queued : Steps 5-6 Three Copies Cleaned & Leak Check Passed
    queued --> reading : Step 8 Radiologist Claims / Assigned (1h Urgent / 24h Normal)
    reading --> queued : Auto-Reassigned on SLA Threshold
    reading --> signed : Radiologist OTP Sign-Off (Centre Report Unlocks)
    signed --> clinical_lead_review : Step 9 Major Difference Flagged
    clinical_lead_review --> delivered : Clinical Lead Reviewed & Released
    signed --> delivered : Step 9 Agrees / Small Diff + Step 10 Delivery & Capture
    rejected --> refunded : Auto-Refund Payment Hold
```

---

## 4. Blind-Read & Centre Comparison Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Rad as Partner Radiologist
    participant API as OejaScan API
    participant Vault as Clinical Bucket (Copy 1)
    participant RadStore as Radiologist Bucket (Copy 2)
    actor Lead as Clinical Lead
    actor Pat as Patient

    Rad->>API: GET /api/radiology/worklist
    API-->>Rad: Urgent-first queue (OP-Code, Modality, SLA Timer, NO Name)
    Rad->>API: GET /api/radiology/cases/:id/centre-report
    API-->>Rad: 403 BLIND_READ_LOCKED (Must sign before viewing centre report)
    Rad->>API: GET /api/radiology/cases/:id
    API->>RadStore: 10-min signed URL for Copy 2 only
    API-->>Rad: Copy 2 images + OP-Code + Age/Sex + 3 Intake Answers
    Rad->>API: POST /api/radiology/cases/:id/sign/request-otp
    API-->>Rad: OTP dispatched
    Rad->>API: POST /api/radiology/cases/:id/sign (OTP + Findings + Impression)
    API-->>Rad: Signed (Name, Qual, Reg No, HPR, SHA-256 stamped)
    Rad->>API: GET /api/radiology/cases/:id/centre-report
    API->>Vault: Fetch Centre Report (Patient Name Redacted)
    API-->>Rad: Redacted Centre Report unlocked
    Rad->>API: POST /api/radiology/cases/:id/compare (agrees | small_difference | major_difference)
    alt Major Difference
        API->>Lead: Escalate to Clinical Lead Review Queue
        Lead->>API: POST /api/admin/scan/clinical-lead/:id/approve
    end
    API->>Pat: Deliver Signed PDF (Name Re-Hydrated) + Vault + Zero-PHI Alert
```
