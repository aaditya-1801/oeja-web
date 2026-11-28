# Auth and session foundation

Session-management additions: `GET /api/auth/devices` requires a user Bearer
token and returns active, unexpired refresh-family metadata without token hashes.
`POST /api/auth/logout-all` requires that Bearer token plus
`X-Requested-With: XMLHttpRequest`, revokes the authenticated user's refresh
families transactionally, clears the refresh cookie, and returns 204.
Neither endpoint accepts a caller-selected user ID. Existing access JWTs remain
valid until expiry; legacy stateless tokens are outside the refresh-family system.

New `TOKEN_REUSED`, `LOGOUT`, and `LOGOUT_ALL` events use the existing `AuditLog`
model (`action`, `performedBy`, `details`) in the revocation transaction. Previously
written `AuthAudit` records are preserved in their collection; they are not
automatically migrated or deleted. Medical-record audit behavior is unchanged.

This module adds independent phone OTP and staff 2FA routes. It does not replace
`POST /api/auth/login`, which remains the existing email/password login. Phone
sessions use a separate namespaced `/api/auth/phone` endpoint and frontend flow.

## Configuration and rollout

Copy the variables from `auth.env.example` into the backend environment. Keep
the existing `JWT_SECRET` and `JWT_REFRESH_SECRET` for the legacy patient/guest
flows. `OTP_SECRET`, `JWT_ACCESS_SECRET`, and `REDIS_URL` are mandatory at boot.
Use independent, cryptographically random secrets (at least 32 random bytes).
Production requires `NODE_ENV=production`, `APP_ENV=production`, and a configured
MSG91 driver. Console SMS is forbidden in production.

Set `AUTH_LEGACY_PHONE_COUNTRY_CODE=91` **only after confirming that historical
ten-digit phone values are Indian numbers**. This explicit setting also lets
the existing ten-digit registration form continue working. E.164 numbers need
no mapping. Startup backfills the additive `User.authPhone` identity field;
existing `phone` fields are preserved. Ambiguous/unsupported phone formats and
duplicate identities cause startup to fail, rather than merging patient records.
Resolve such data conflicts before rollout. Keep this country setting consistent
across all application instances.

MongoDB must support transactions (replica set or Atlas; MongoDB 5.0+ for index
migration compatibility). Startup builds unique phone/canonical-phone, patient
user, OejaID, and token-hash indexes. It builds a partial unique email index before
removing the old `email_1` index, retaining uniqueness for actual email values
while allowing multiple phone-only patients. Roll out with legacy writers
stopped so they cannot insert unindexed canonical identities during migration.
No migration or application startup was run against the project's database as
part of implementation.

Use a standalone Redis primary or a managed primary endpoint. This implementation
supports multiple application instances, **not Redis Cluster sharding**: its
atomic scripts touch both phone and IP keys, which must share one Redis server.
Configure persistence and an appropriate no-eviction policy for auth keys.
Set `TRUST_PROXY` only to trusted proxy IPs/subnets and restrict direct ingress;
the default does not trust client-supplied forwarding headers.

## Routes

All request bodies are JSON. Access JWTs are returned as `accessToken` and should
be kept in client memory and sent as `Authorization: Bearer ...`. Refresh tokens
are returned only as the `refreshToken` HTTP-only cookie, scoped to `/api/auth/phone`.

| POST route | Body | Success |
| --- | --- | --- |
| `/api/auth/phone/otp/send` | `{ "phone": "+919876543210" }` | Generic success message |
| `/api/auth/phone/otp/verify` | `{ "phone": "+919876543210", "otp": "123456" }` | `user`, `patient`, `accessToken`, refresh cookie |
| `/api/auth/phone/staff/login` | `{ "email": "staff@example.com", "password": "..." }` | `challengeToken`, `expiresIn: 300` |
| `/api/auth/phone/staff/otp` | `{ "challengeToken": "...", "otp": "123456" }` | `user`, `accessToken`, refresh cookie |
| `/api/auth/phone/refresh` | `{}` | `user`, `accessToken`, replacement refresh cookie |

Refresh requires `X-Requested-With: XMLHttpRequest` and the cookie. Browsers must
send credentials; production CORS must allow only trusted origins. The cookie
uses `SameSite=Lax`, so cross-site frontend hosting is not supported by this
cookie policy. `retryAfter` in JSON is milliseconds; `Retry-After` is seconds.
Invalid inputs return 400, lockouts/limits 429, credential failures 401, missing
refresh CSRF header 403, and unavailable Redis at admission 503. Infrastructure
failures during a request propagate to the existing Express error handler.

## Security behavior

- Send does not query accounts: unknown, known and staff phone numbers have
  identical send behavior. Invalid input and rate-limit failures are exceptions
  to the generic 200 response, as required by the endpoint contract.
- OTPs last five minutes. Phone/IP send quotas and the 30-second cooldown are
  committed atomically. A wrong fifth guess deletes the code and locks the phone
  for 15 minutes. Each freshly sent code starts its own five-attempt counter.
- HMAC comparison is constant-time in Node. Redis checks the observed hash and
  generation before consuming it or recording a failed attempt. Concurrent
  verification can consume a code only once; stale verifiers cannot delete or
  increment the attempts of a replacement code.
- Staff challenges bind to a specific user, canonical phone and OTP generation.
  Admin, Doctor, Partner and Volunteer cannot authenticate through patient OTP.
  They also cannot use the legacy password login to obtain an authenticated
  session. Staff registration no longer issues pre-2FA tokens. Existing legacy
  staff tokens are rejected by HTTP and socket authentication.
- Staff password attempts are limited to 10 per email and 30 per IP per hour,
  including unknown accounts. A dummy bcrypt comparison handles unknown users.
  Generic errors and a dummy hash reduce enumeration signals; they do not claim
  constant-time behavior across network, database and SMS operations.
- All provisioning, rotation, device eviction, replay revocation and audit
  writes use MongoDB transactions. A write to the shared User document serializes
  concurrent session operations. At most five active refresh families remain;
  the oldest family is revoked before creating a sixth.
- Refresh tokens are 256 random bits; only SHA-256 hashes are persisted. A family
  has an absolute 30-day lifetime. Rotated/revoked records remain until family
  expiry so replay evidence is not lost during rotation. Replaying a known
  inactive token revokes **all refresh families for that user**, commits a
  `TOKEN_REUSED` audit record, clears the cookie and returns 401.
- Concurrent refreshes of the same token are treated as replay. Clients must
  serialize refresh attempts; there is no replay grace window. Already-issued
  access JWTs remain valid for their remaining 15-minute lifetime. Access checks
  do not require Redis, but still check the MongoDB account's approval/activity.
- Device listing and logout-all use MongoDB without checking Redis availability.
  Bearer authentication, account checks, logout-all CSRF protection, transactional
  revocation and audit writes remain required. MongoDB failures still propagate.
- Redis outages block admission to new OTP, staff and refresh operations. There
  is no in-memory production fallback. A Redis/database/SMS failure after OTP
  consumption requires requesting a fresh OTP; failures are never silently
  converted into successful sessions.
- Patient email/password login now creates the same MongoDB refresh families as phone login, including device metadata and the five-device cap. The response retains a token alias for compatibility, but the refresh token is cookie-only. The frontend uses in-memory access storage and the shared refresh helper. Existing legacy tokens and registration-issued tokens are not retroactively tracked; sign in again to create a managed session. Redis remains required for refresh and single-device logout.
- No recycled-number recovery policy is invented. This implementation does not
  invalidate or reassign patient records based on 90-day inactivity.

## SMS

`SMS_DRIVER=console` prints OTPs and keeps a capped five-minute development inbox.
Use the in-process `authModule.sms.getDevInbox()` for development tooling; there
is deliberately no public inbox HTTP route. Entries are copied on read.

`SMS_DRIVER=msg91` uses the Flow template API with `MSG91_AUTH_KEY`,
`MSG91_TEMPLATE_ID`, and `MSG91_OTP_VARIABLE`. No production delivery or DLT
approval was tested. Configure the approved template's exact OTP variable name;
provider errors/timeouts propagate without leaking provider response bodies.

## Tests

### Local Windows startup and recovery

Run `scripts/Install-AuthLocal.ps1` and `scripts/Start-AuthLocal.ps1` from
PowerShell on a supported MongoDB host. `scripts/Stop-AuthLocal.ps1` verifies
process ownership, requests database shutdown through MongoDB/Redis, and waits
for exit. It never force-kills a database or deletes its data. Stop services
before reinstalling backend dependencies, because graceful shutdown uses the
project's installed database clients.

The Celeron 3865U used for local verification has no AVX/AVX2. MongoDB 8.0.38
crashed during recovery with `0xC000001D`. The original `.local/auth/mongo-data`
was preserved, and all 114 files were hash-verified against
`.local/auth/mongo-backup-before-recovery`. MongoDB 8.3.17 was checked against
its official archive SHA-256, but even `--version` failed on this Windows host
with `0xC0000139`. No repair, journal deletion, downgrade, or in-place upgrade
was performed. Existing-data recovery still requires a supported host.

For disposable diagnostics only, both install/start scripts accept
`-IsolatedTest`. Startup uses `.local/auth/mongo-isolated-test` with journal
and collection compression disabled, leaving the original data directory
untouched. This is not a supported-hardware workaround for existing data.
On this CPU, even the uncompressed test database crashed on restart after a
clean shutdown. Use it only for a fresh disposable test run; do not store
valuable data in it. The successful integration run does not establish
restart reliability or recoverability on this host.
Both modes share local ports; stop owned services before switching modes.
The normal start rejects missing AVX when the PowerShell runtime exposes the
CPU capability check. Older PowerShell runtimes may still encounter a native
startup failure; the script reports the exit code and log locations.

References: [MongoDB restart crash SERVER-103289](https://jira.mongodb.org/browse/SERVER-103289)
and [MongoDB production requirements](https://www.mongodb.com/docs/v8.0/administration/production-notes/).

From `backend`, run
`node --test src/modules/auth/tests/auth.test.js src/modules/auth/tests/integration.test.js`.
Unit/HTTP tests need no running Redis or MongoDB. The real concurrency suite is
skipped unless **both** `AUTH_TEST_MONGO_URI` (replica set) and
`AUTH_TEST_REDIS_URL` are explicitly set to test services. It uses a random
database and Redis namespace and cleans up only those generated resources.
Never point test variables at production. Integration coverage includes OTP
single use, stale generations, lockout races, phone/IP quotas, staff isolation,
concurrent provisioning, device caps, rotation and user-wide replay revocation.

Implementation references: [Node crypto](https://nodejs.org/api/crypto.html),
[Redis Lua atomic execution](https://redis.io/docs/latest/develop/programmability/eval-intro/),
and [Mongoose transactions](https://mongoosejs.com/docs/transactions.html).
