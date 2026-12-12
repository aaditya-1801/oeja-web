# Oeja Rekha Phase 2 API

All paths below are mounted under `/api`.

## Hospitals

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /hospitals?search=` | Public | List Rekha-enabled hospitals. Optional case-insensitive partial search by name, department, city, state or PIN code. |
| `GET /hospitals/:hospitalId` | Public | Read an enabled hospital's operational details. |
| `GET /admin/rekha-hospitals` | Admin | List all configured hospitals. |
| `POST /admin/rekha-hospitals` | Admin | Create a hospital. |
| `PUT /admin/rekha-hospitals/:hospitalId` | Admin | Update hospital and booking configuration. |

The admin payload has `name`, `address`, `location` (`latitude`, `longitude`), `timeZone`, `departments`, weekly `opdHours` (`dayOfWeek` 0–6 and one or more `{start,end}` intervals), `gates`, `rekhaEnabled`, `bookingConfig`, and optional `hfrId` and `partner` Partner ID. `bookingConfig` defines `slotIntervalMinutes`, `defaultSlotCapacity`, optional department capacity overrides, and `visitDurations` keyed by `half_day` and/or `full_day`. The default capacity is shared across departments for the same hospital/time interval; a configured department override uses a separate department-specific capacity. Rekha cannot be enabled until the operational settings are valid. Partner is a reference, so one Partner can relate to many Hospital documents.

Example booking configuration (operational values must come from the hospital; these are illustrative only):

```json
{
  "bookingConfig": {
    "slotIntervalMinutes": 15,
    "defaultSlotCapacity": 8,
    "departmentCapacities": [{ "departmentName": "Cardiology", "capacity": 3 }],
    "visitDurations": [
      { "code": "half_day", "label": "Half day", "minutes": 120 },
      { "code": "full_day", "label": "Full day", "minutes": 240 }
    ]
  }
}
```

## Family booking access

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /patients/family-access` | Patient | List permissions granted on the caller's own Patient profile. |
| `POST /patients/family-access` | Patient | Grant `canBook` and/or `canTrack` to another active Patient account by email. |
| `DELETE /patients/family-access/:accessId` | Patient | Revoke a grant owned by the caller. |
| `GET /rekha/patients` | Patient | Return only the caller's own Patient profile and profiles with active `canBook` grants. |

Family permissions are scoped to booking and tracking. There is no access to medical records. Revocation removes both permissions immediately from booking and tracking authorization queries.

## Slots and bookings

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /rekha/slots?hospitalId=&date=YYYY-MM-DD&department=&duration=half_day\|full_day` | Patient | Return start times fitting the configured OPD hours and requested duration, with current remaining capacity. |
| `POST /rekha/bookings` | Patient | Create a pending booking. Package bookings also reserve their configured intervals for ten minutes. |
| `GET /rekha/bookings` | Patient with `canTrack` | List bookings for owned or actively authorized Patient records. |
| `GET /rekha/bookings/:bookingId` | Patient with `canTrack` | Read one authorized booking. |
| `POST /rekha/bookings/:bookingId/cancel` | Patient with `canBook` or `canTrack` | Cancel a pending/confirmed booking and release its own reserved intervals. |

The booking request accepts `patientId`, `hospitalId`, `department`, `date`, `slotStart`, `duration`, and optional `notes`. Actor identity, duration minutes, status, payment state, helper, and capacity are server controlled. New bookings use `pending_payment`; payment and confirmation transitions are not implemented in Phase 2.

For hourly hospital visits and report pickups, send `duration: "hourly"`, `expectedHours`, and either a listed `hospitalId` or `manualHospital`. A manually entered hospital requires `name` and an `address` with `line1`, `city`, `state`, and `pinCode`. The details are saved with the booking and appear in its `hospital` response. An hourly booking uses the requested start time and does not reserve hospital OPD capacity.

Example request body:

```json
{
  "patientId": "507f1f77bcf86cd799439011",
  "hospitalId": "507f1f77bcf86cd799439012",
  "department": "Cardiology",
  "date": "2026-11-12",
  "slotStart": "10:00",
  "duration": "half_day",
  "notes": "Please meet us at the north gate."
}
```

## Capacity and expiry behavior

There is no Redis/BullMQ deployment or dependency in this repository. Capacity uses unique MongoDB inventory documents for each hospital/date/department/time interval. MongoDB's conditional atomic update only adds a booking ID while the active reservation array is below configured capacity. Multi-interval reservations roll back earlier interval claims on failure. Each booking ID is removed with `$pull`, making release idempotent and unable to remove a later booking's capacity. A MongoDB-backed worker expires due holds and retries release for cancelled/expired records after a process interruption.

## Phase 2 exclusions

No payment processing, pricing, refunds, ledger, Helper assignment, SOS Volunteer access, meeting code, visit tracking, or payout endpoints are included.
# Phase 2.1 booking reliability and deployment notes

Booking creation requires an `Idempotency-Key` header (8–128 ASCII letters, digits, `.`, `_`, `:`, or `-`). Reusing the same key and payload returns the existing booking; using the same key with another payload returns HTTP 409. Keep the same key when retrying a request whose response may have been lost.

The reservation flow is a durable saga because the repository's default MongoDB URI is standalone. It stores a `reserving` booking and intended inventory keys, holds capacity with conditional atomic updates, and moves to `held` only after all intervals are reserved. Partial failure moves to `compensating`; a worker retries release by booking ID. Ten-minute expiry and cancellation first claim a state transition with a compare-and-set, then release only that booking's IDs. No MongoDB transaction is assumed. For production, use a replica set for failover and run the integration suite against it.

Booking configuration changes are fenced on the Hospital document. In-flight reservations are represented by leased reservation markers; Admin configuration edits also reject while pending or confirmed bookings exist. Audit events are committed to the Hospital's embedded outbox in the same document write as the corresponding Admin change. A background relay inserts immutable events by stable event ID and removes the outbox item only after insertion succeeds.

## Required index migration

Do not enable Rekha booking endpoints until this migration succeeds. The endpoints return HTTP 503 when required unique indexes are absent. Run the migration against the target database before deploying/enabling the updated application:

```sh
cd backend
MONGO_URI='mongodb://<deployment-host>/<database>' npm run migrate:rekha-indexes
```

The migration initializes Hospital booking-fence fields, backfills legacy slot offsets, aborts on DST-ambiguous legacy inventory requiring manual reconciliation, checks duplicate inventory/family/idempotency keys, creates schema-declared indexes without dropping unrelated indexes, replaces the old slot key with the offset-aware unique key, and verifies the required unique indexes. It is safe to rerun after resolving reported data conflicts. Back up the database and run the migration during a maintenance window before routing booking traffic. Do not use `syncIndexes()` for this migration.

Operational parameters remain hospital-configured: local timezone, OPD windows, slot interval, capacities, and visit durations. Worker timing is set through `REKHA_RESERVATION_LEASE_MS`, `REKHA_BOOKING_EXPIRY_INTERVAL_MS`, and `REKHA_AUDIT_OUTBOX_INTERVAL_MS`.

## Real MongoDB integration tests

The normal backend tests use mocks and do not establish MongoDB concurrency guarantees. Run real persistence tests against the disposable one-node replica set with:

```sh
docker compose -f docker-compose.rekha-test.yml up --build --abort-on-container-exit --exit-code-from integration-tests
docker compose -f docker-compose.rekha-test.yml down --volumes --remove-orphans
```

CI runs the same isolated suite. Compose pins the project name to `oeja-rekha-it`; cleanup therefore targets only that project. The test container copies backend source into its own filesystem while excluding host `node_modules` and `.env*` files, then runs `npm ci`. The integration database name must include `oeja_rekha_it` or `oeja_rekha_test`; the suite drops that database before seeding.

## Rekha visit workflow additions

Assignment acceptance is restricted to active, approved Helpers and backend-confirmed future bookings. Acceptance and the initial immutable `VisitStep` event share a MongoDB transaction. Set `REKHA_MEETING_CODE_SECRET` to a random secret of at least 32 bytes and install the required `visitsteps.eventId` unique index with `npm run migrate:rekha-visit-indexes` before enabling assignment/visit routes. Readiness fails closed if that index is absent.

The four-digit code is generated only at successful assignment, stored as a keyed HMAC for verification and AES-256-GCM ciphertext for authorized Patient/Family display. The code is available only from the ownership-checked meeting-code endpoint; Helper responses never include it. Five incorrect submissions lock verification. Helper transitions are checked_in (with valid code), in_progress, then completed; each accepted transition and audit event commit atomically. Visit updates require MongoDB replica-set or sharded-cluster transactions.

## Sequential Helper offers

Only a booking confirmed by the Rekha payment service with a held capacity reservation is queued for assignment. The MongoDB-backed worker (`REKHA_ASSIGNMENT_WORKER_INTERVAL_MS`, default 1000 ms) persists its queue state on the booking, so a process restart resumes pending work. It offers to one active, approved Helper at a time, in stable creation order, excluding Helpers already offered that booking. Each stored offer expires exactly 180,000 ms after `offeredAt`. The Helper sees only their own current offer through `GET /api/rekha/helpers/jobs`; `POST /api/rekha/helpers/jobs/:bookingId/accept` and `/decline` are protected by Helper approval checks and transactional state changes.

Decline or expiry advances to the next eligible Helper. If no eligible Helper exists yet, the booking remains pending and is retried; no offer is fabricated and this does not count as a failed offer. After three actual offers have been declined or expired, the booking becomes `unfulfilled`, its held capacity is queued for release, and an immutable Operations alert and payment audit determination are written. A full `paid_unfulfilled` RefundOperation is queued from the booking's captured amount and refund-policy snapshot. This stage does not call Razorpay to execute that refund; provider refund execution and reconciliation remain a separate operational capability.

Admin Rekha booking results include the offer history and any exhaustion alert. Before enabling these routes, run `npm run migrate:rekha-assignment-offers` after the general Rekha index and visit-step index migrations. The migration checks for duplicate/conflicting data before creating indexes, safely queues only already-captured legacy bookings that still hold capacity, and is safe to rerun. The partial unique active-offer index and booking compare-and-set prevent concurrent workers from creating two current offers; all assignment decisions require MongoDB transaction support.
