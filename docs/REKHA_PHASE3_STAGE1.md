# OejaRekha Phase 3 Stage 1

This stage installs versioned Rekha pricing, booking price snapshots, payment and ledger schemas, and a database readiness gate. It does not create Razorpay orders, process webhooks, capture payments, issue refunds, or pay Helpers.

## Required database

The payment foundation requires MongoDB transactions. Use a replica set or sharded cluster, not the standalone sample URI. Back up the target database and confirm the deployment URI before running the migration.

## Migration

Run the read-only preflight first against the same non-production database and URI intended for the migration:

```sh
MONGO_URI='mongodb://<replica-set-hosts>/<database>?replicaSet=<name>' npm run preflight:rekha-payment-foundation
```

The preflight inspects existing pricing, payment, webhook, refund, journal and ledger-entry records, checks cross-record balances/references, checks duplicate business keys, and reports conflicting existing indexes. It performs no writes. The migration repeats this preflight immediately before its first mutation and stops if any issue is found. Do not resolve reported financial-history issues by deleting or rewriting rows; investigate and use a separately reviewed, audited correction plan.

Run from `backend/` against the intended database:

```sh
MONGO_URI='mongodb://<replica-set-hosts>/<database>?replicaSet=<name>' npm run migrate:rekha-payment-foundation
```

Back up the database and verify a tested restore or point-in-time recovery path before migration. The migration creates only the Phase 3 collections/indexes, seeds pricing version 1 only when no pricing head exists, records the system seed audit event, and performs a real transaction probe. It uses explicit `createCollection`/`createIndex`; it does not use `syncIndexes()` or Mongoose production auto-indexing. Matching reruns are safe. Preflight, index conflicts, duplicate business keys, incompatible financial records, or unsupported topology stop the migration before writes. If interrupted after preflight, rerun the read-only preflight and migration; already-created matching collections/indexes are retained. If a restore is required, restore the complete database snapshot/PITR point to a separate recovery target, validate it, then perform the environment's approved recovery cutover. This migration has no automatic destructive rollback and never deletes or rewrites financial history.

The migration does not reprice old bookings. Phase 2 bookings without `priceSnapshot` remain ineligible for payment.

## Pricing API

- `GET /api/rekha/pricing` — read-only customer pricing. `REKHA_EXTRA_30` is shown but marked unavailable for booking until extension rules are approved.
- `GET /api/admin/rekha/pricing-config` — active configuration, including the optional commission configuration.
- `GET /api/admin/rekha/pricing-config/history?beforeVersion=<n>&limit=<1-100>` — immutable version history.
- `POST /api/admin/rekha/pricing-config` — publish a new version using `expectedVersion`, all three `pricesPaise` values, and optional `helperCommission`. Commission is initially unset; no rate is seeded.

Pricing writes and their Admin audit event commit together in a MongoDB transaction. Concurrent writes with a stale `expectedVersion` return a conflict.

## Readiness

Pricing API routes fail closed unless the expected payment indexes exist and a transactional probe succeeds. Production deployments must run this migration before enabling any future payment processing. The current application has no payment checkout route in this stage.

## Financial collection permissions

Use a least-privilege application role. Ledger journal and entry collections require `find` and `insert` only; do not grant `update` or `remove` to the application user. Restrict direct database/collection access and reserve administrative write privileges for controlled break-glass operations with independent audit. Payment, webhook, and refund lifecycle updates should be performed only by their narrowly scoped services; never grant broad write access to users or jobs that do not need it.

## Runtime support and Nodemailer

Stage 1.2 updates Nodemailer to the fixed 10.5.x line and establishes Node.js 22 as the minimum supported runtime. CI covers Node.js 22, 24, and 26. The mail service regression tests stub `sendMail` and do not contact SMTP.

All package manifests require Node.js `>=22`. Node.js 24 is the local development default; use Node.js 24 or 26 for production. Node.js 18 and 20 are unsupported. The CI runtime matrix runs backend tests, the OejaRekha frontend lint targets, and the production frontend build on Node.js 22, 24, and 26. The replica-set integration workflow runs the complete backend unit and integration suites for the same matrix.
