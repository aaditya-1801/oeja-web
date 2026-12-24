# Auth and session foundation

This module verifies mailbox access during account registration and sign-in.
A password and an emailed verification code are required to start a session.

## Configuration and rollout

Set the backend's existing EMAIL_USER and EMAIL_PASS for Gmail SMTP. EMAIL_PASS
is the sender's app password. Registration, login, and password recovery use this SMTP
transport, including in development. Failed delivery stops the challenge.

Keep JWT_SECRET for AskDoc guest access and unexpired legacy access tokens.
OTP_SECRET, JWT_ACCESS_SECRET, and REDIS_URL are required at boot. Production
requires NODE_ENV=production, APP_ENV=production, and MSG91 for SMS features
such as AskDoc guest verification. Deploy with updated Android and web clients.
Pre-existing access tokens can run to expiry, then users sign in with email
verification. Refresh tokens from older login flows cannot mint access tokens.

Set `AUTH_LEGACY_PHONE_COUNTRY_CODE=91` **only after confirming that historical
ten-digit phone values are Indian numbers**. This explicit setting also lets
the existing ten-digit registration form continue working. E.164 numbers need
no mapping. Startup backfills the canonical `User.authPhone` contact field while preserving
`phone`. Accounts with different registered emails may share either contact value.
Ambiguous or unsupported phone formats still need to be corrected before rollout. Keep this country setting consistent
across all application instances.

MongoDB must support transactions (replica set or Atlas; MongoDB 5.0+ for index
migration compatibility). Startup removes the legacy unique single-field phone indexes and builds non-unique
contact indexes. Patient user, OejaID, and token-hash indexes remain unique. It builds a partial unique email index before
removing the old `email_1` index, retaining uniqueness for actual email values
while preserving historical patients without an email. Roll out with legacy backend instances stopped so they cannot recreate the old
unique contact indexes.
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
| `/api/auth/phone/email/login` | `{ "email": "user@example.com", "password": "..." }` | `challengeToken`, `expiresIn: 300` |
| `/api/auth/phone/email/login/verify` | `{ "challengeToken": "...", "otp": "123456" }` | `user`, `accessToken`, refresh cookie |
| `/api/auth/phone/email/registration` | `{ "email": "user@example.com", "kind": "patient" }` | `challengeToken`, `expiresIn: 300` |
| `/api/auth/phone/email/registration/verify` | `{ "challengeToken": "...", "otp": "123456" }` | `verificationToken` |
| `/api/auth/phone/password/forgot` | `{ "email": "user@example.com" }` | Always the same generic message; the reset code goes only to the registered email |
| `/api/auth/phone/password/reset` | `{ "email": "...", "otp": "123456", "newPassword": "..." }` | Password updated and all sessions revoked |
| `/api/auth/phone/refresh` | `{}` | `user`, `accessToken`, replacement refresh cookie |

The final registration request passes the verification token in
X-Registration-Verification. It must match the registration type (patient,
doctor, partner or helper) and the email saved to the account. Partner
registration uses contactEmail. The token expires in ten minutes and allows a
retry of the same submission when form validation or an upload fails.

Refresh requires `X-Requested-With: XMLHttpRequest` and the cookie. Browsers must
send credentials; production CORS must allow only trusted origins. The cookie
uses `SameSite=Lax`, so cross-site frontend hosting is not supported by this
cookie policy. `retryAfter` in JSON is milliseconds; `Retry-After` is seconds.
Invalid inputs return 400, lockouts/limits 429, credential failures 401, missing
refresh CSRF header 403, and unavailable Redis at admission 503. Infrastructure
failures during a request propagate to the existing Express error handler.

## Security behavior

- Email codes are six digits, expire after five minutes and are single use.
  The send cooldown is 30 seconds, and five wrong attempts lock verification for
  15 minutes. The backend stores a keyed hash and sends the code only by email.
- Registration and sign-in use separate challenges and quotas. Sign-in checks
  the password and approval status before sending a code to the account email.
  Verification also checks that the email and password have not changed.
- Failed passwords are limited to 10 per email and 30 per IP per hour,
  including unknown accounts.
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
- Redis outages block new challenges and refresh operations in production.
  If session creation fails after consuming the code, request a fresh code.

## SMS for AskDoc and other phone-based features

`SMS_DRIVER=console` prints OTPs and keeps a capped five-minute development inbox.
Use the in-process `authModule.sms.getDevInbox()` for development tooling; there
is deliberately no public inbox HTTP route. Entries are copied on read.

`SMS_DRIVER=msg91` uses the Flow template API with `MSG91_AUTH_KEY`,
`MSG91_TEMPLATE_ID`, and `MSG91_OTP_VARIABLE`. No production delivery or DLT
approval was tested. Configure the approved template's exact OTP variable name;
provider errors/timeouts propagate without leaking provider response bodies.

## Tests

From `backend`, run
`node --test src/modules/auth/tests/auth.test.js src/modules/auth/tests/integration.test.js`.
Unit/HTTP tests need no running Redis or MongoDB. The real concurrency suite is
skipped unless **both** `AUTH_TEST_MONGO_URI` (replica set) and
`AUTH_TEST_REDIS_URL` are explicitly set to test services. It uses a random
database and Redis namespace and cleans up only those generated resources.
Never point test variables at production. Integration coverage includes OTP
single use, stale generations, lockout races, phone/IP quotas, staff isolation,
concurrent two-factor sessions, device caps, rotation and user-wide replay revocation.

Implementation references: [Node crypto](https://nodejs.org/api/crypto.html),
[Redis Lua atomic execution](https://redis.io/docs/latest/develop/programmability/eval-intro/),
and [Mongoose transactions](https://mongoosejs.com/docs/transactions.html).
