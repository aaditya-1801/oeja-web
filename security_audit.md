# SwasthSetu Backend — Security Audit Report

**Date:** June 2026  
**Scope:** `backend/` directory — controllers, middleware, models, routes, services, sockets, utils, config  
**Note:** This is a read-only audit. No code changes have been made.

---

## Severity Legend

| Badge | Meaning |
|---|---|
| 🔴 **CRITICAL** | Exploitable in production right now; fix immediately |
| 🟠 **HIGH** | Serious risk; fix before any public deployment |
| 🟡 **MEDIUM** | Real risk in certain conditions; fix in next sprint |
| 🔵 **LOW** | Best-practice violation; low immediate impact |

---

## 1. Authentication Risks

### 1.1 🔴 Weak, Hardcoded JWT Secret
**File:** [`backend/.env` (line 4)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/.env)
```
JWT_SECRET=swasthsetu_super_secret_key_2026
```
The JWT secret is a short, human-readable, easily-guessable string committed directly into the `.env` file. An attacker who obtains the secret (or guesses it) can forge valid tokens for any user, including Admins, bypassing all authentication entirely.

- **Risk:** Full account takeover, privilege escalation to Admin.
- **Standard:** JWT secrets should be at minimum 256 bits of cryptographically random data (e.g., generated via `openssl rand -hex 32`).

---

### 1.2 🟠 No Token Invalidation / Blacklisting Mechanism
**File:** [`utils/generateToken.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/utils/generateToken.js), [`middleware/auth.middleware.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/auth.middleware.js)

JWTs are issued with a **30-day expiry** and are stateless. There is no token blacklist, no refresh token mechanism, and no session revocation. Once a token is issued:
- A logged-out user's token remains valid for 30 days.
- A compromised token cannot be invalidated without rotating the global `JWT_SECRET` (which would log out every single user).
- Deleted or deactivated accounts can still make API calls using old tokens.

---

### 1.3 🟠 Silent Login by Phone Number — No Password Required
**File:** [`controllers/askdoc.controller.js` (lines 27–43)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/askdoc.controller.js)

The `initAskDoc` endpoint checks if a phone number belongs to a registered user. If it does, it **immediately issues a full auth token without any password check**:
```js
const existingUser = await User.findOne({ phone });
if (existingUser) {
  const token = generateToken(existingUser._id); // <-- no password verification!
  return res.status(200).json({ token, user: { ... } });
}
```
Any attacker who knows a victim's phone number can impersonate them and obtain their JWT, gaining full access to appointments, medical records, and payment history.

---

### 1.4 🟡 OTP Generated with `Math.random()` — Cryptographically Weak
**File:** [`controllers/askdoc.controller.js` (line 11)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/askdoc.controller.js)
```js
const generateOtp = () => Math.floor(100000 + Math.random() * 900000).toString();
```
`Math.random()` is **not cryptographically secure**. The OTP could be predicted given knowledge of timing and the PRNG seed. Use `crypto.randomInt(100000, 999999)` instead.

---

### 1.5 🟡 No OTP Brute-Force Protection on Verify-OTP Endpoint
**File:** [`controllers/askdoc.controller.js` (lines 74–122)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/askdoc.controller.js), [`routes/askdoc.routes.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/routes/askdoc.routes.js)

The `/api/askdoc/verify-otp` endpoint has **no rate limiting**. A 6-digit OTP has only 1,000,000 possible values. An attacker can brute-force all combinations in seconds with no throttling in place. The custom rate limiter in `rateLimit.middleware.js` is **only applied to emergency routes** — not to OTP verification.

---

### 1.6 🟡 Login Does Not Check Account Approval Status
**File:** [`controllers/auth.controller.js` (lines 66–87)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js)

The `loginUser` function only checks if password matches. It does **not verify** `user.status`. A Doctor or Partner with `status: 'Pending'` or `status: 'Rejected'` can log in successfully and receive a valid JWT. Their `status` field is never enforced at the login gate.

---

### 1.7 🔵 JWT Token Carries No Role Claim Used for Verification
**File:** [`utils/generateToken.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/utils/generateToken.js), [`middleware/auth.middleware.js` (line 20)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/auth.middleware.js)

The token embeds a `role` field, but the auth middleware **ignores it** and re-fetches the role from the database on every request. While this is safer in isolation, it means there is extra DB overhead for every authenticated request. There is also no assertion that the token's embedded `role` matches the database role.

---

## 2. Authorization Risks

### 2.1 🟠 `GET /api/medical-records/patient/:patientId` — No Ownership Check
**File:** [`controllers/medicalRecord.controller.js` (lines 42–57)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/medicalRecord.controller.js)

```js
export const getPatientRecords = async (req, res) => {
  const { patientId } = req.params;
  const records = await MedicalRecord.find({ patient: patientId }); // no ownership check
  res.json(records);
};
```
Any authenticated user (any role) can call this endpoint with any `patientId` and receive all of that patient's medical records. There is **zero ownership validation** — no check that the caller is the patient, their doctor, or an admin.

---

### 2.2 🟠 `GET /api/doctors` — Returns All Doctors Including Unverified/Pending
**File:** [`controllers/doctor.controller.js` (lines 52–65)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/doctor.controller.js)

```js
const doctors = await Doctor.find().populate('user', 'firstName lastName email phone');
```
No filter for `verificationStatus: 'Approved'` or `isVerified: true`. This returns pending and rejected doctors, along with their personal data (email, phone), to any authenticated user.

---

### 2.3 🟠 Appointment Status Can Be Changed to Any Value by Any Authenticated Doctor
**File:** [`controllers/appointment.controller.js` (lines 122–248)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/appointment.controller.js)

The `updateAppointmentStatus` endpoint fetches the appointment by ID and updates its status, but there is **no check confirming this appointment belongs to the calling doctor**. Any verified doctor can change the status of any other doctor's appointments.

---

### 2.4 🟡 `respondToAccessRequest` — Patient Ownership Not Verified
**File:** [`controllers/medicalRecord.controller.js` (lines 179–221)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/medicalRecord.controller.js)

The endpoint looks up `MedicalRecordAccess` by `requestId` in the URL params and updates its status. There is **no check that the authenticated patient is the patient referenced by the access request**. Any authenticated patient can approve or reject any other patient's access requests.

---

### 2.5 🟡 Emergency Stop Can Be Triggered via Tracking Key With No Expiry
**File:** [`controllers/emergency.controller.js` (lines 281–338)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/emergency.controller.js)

Guest users receive a `trackingKey` that grants them access to view and stop an emergency request. This key is stored permanently and **never expires** — even after the emergency is closed. If the key is leaked (e.g., in browser history), anyone with it can interact with the emergency indefinitely.

---

### 2.6 🟡 `createMedicalRecord` — No Verification That Doctor Has Seen the Patient
**File:** [`controllers/medicalRecord.controller.js` (lines 12–37)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/medicalRecord.controller.js)

Any verified doctor can create a medical record for any `patientId` passed in the request body. There is no check that the doctor has an existing appointment or approved access for that patient.

---

### 2.7 🔵 Admin Approval Endpoint Returns Full Doctor Object Including Registration Documents
**File:** [`controllers/admin.controller.js` (lines 131–134)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/admin.controller.js)

The `approveDoctor` and `rejectDoctor` responses return the full `doctor` object, which includes `registrationDocuments` with Cloudinary URLs. While this is Admin-only, unnecessary sensitive data in responses violates the principle of least disclosure.

---

## 3. Injection Attacks

### 3.1 🟡 NoSQL Injection — `User.findOne({ phone })` in AskDoc
**File:** [`controllers/askdoc.controller.js` (line 27)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/askdoc.controller.js)

```js
const { name, phone } = req.body;
const existingUser = await User.findOne({ phone });
```
`phone` is taken directly from `req.body` without sanitization. If an attacker sends `{ "phone": { "$ne": null } }`, the query becomes `User.findOne({ phone: { $ne: null } })` which returns the first user in the database. This enables NoSQL injection.

The same pattern appears in:
- [`controllers/askdoc.controller.js` — `GuestUser.findOneAndUpdate({ phone }, ...)`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/askdoc.controller.js)
- [`controllers/auth.controller.js` — `User.findOne({ email })`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js) (login)

Mongoose does provide some protection when schemas define strict types, but these fields are `String` type, which is not immune.

---

### 3.2 🟡 Unvalidated JSON Parsing of User-Supplied Strings
**File:** [`controllers/auth.controller.js` (lines 96–119)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js)

`qualifications` and `availability` fields from the doctor registration form are parsed with `JSON.parse()`. While errors are caught, the parsed data structure is not schema-validated before use — only the top-level `doctorRegistrationValidation` runs *after* parsing. Malformed nested objects could slip through in edge cases.

---

### 3.3 🟡 Chat Messages Stored Unsanitized
**File:** [`controllers/chat.controller.js` (lines 101–104)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/chat.controller.js)

```js
const patientMessage = await ChatMessage.create({
  session: session._id,
  sender: 'patient',
  content: message.trim(), // only whitespace-trimmed, not sanitized
});
```
User-supplied chat messages are stored with only whitespace trimming. While the LLM service processes the content server-side, if the frontend ever renders these messages without escaping (and the frontend uses `innerHTML`), stored XSS is possible. There is no HTML-entity encoding or DOMPurify-equivalent on the backend.

---

## 4. Data Exposure Risks

### 4.1 🔴 Real Credentials in `.env` File Tracked in Project
**File:** [`backend/.env`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/.env)

The `.env` file contains **real, active credentials** including:
- `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` — active cloud storage credentials
- `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` — active Zoom OAuth credentials
- `JWT_SECRET` — token signing secret

If this repository is public or is ever accidentally pushed to a public Git host, all of these credentials will be immediately compromised. There is no `.gitignore` entry confirmed to exclude `.env`.

---

### 4.2 🟠 Stack Traces Exposed in Error Responses in Development Mode
**File:** [`middleware/error.middleware.js` (lines 7–13)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/error.middleware.js)

```js
stack: process.env.NODE_ENV === 'production' ? null : err.stack,
```
Stack traces are sent to clients in non-production environments. The current `.env` sets `NODE_ENV=development`, meaning anyone calling any endpoint that triggers an unhandled error will receive the full server-side stack trace — revealing file paths, library versions, and internal code structure.

---

### 4.3 🟠 `console.log` Leaks Sensitive Data to Server Logs
**File:** [`controllers/medicalRecord.controller.js` (lines 64–65)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/medicalRecord.controller.js)
```js
console.log("FILE RECEIVED:", req.file);
console.log("CLOUDINARY CONFIG:", process.env.CLOUDINARY_CLOUD_NAME);
```
These debug logs print the entire uploaded file object and cloud configuration to standard output on every file upload. In any environment with centralized logging (e.g., CloudWatch, Datadog), this leaks infrastructure details to log storage.

---

### 4.4 🟠 Error `message` from Internal Exceptions Returned Directly to Client
**Files:** Nearly every controller, e.g.:
- [`controllers/auth.controller.js` line 59](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js)
- [`controllers/appointment.controller.js` line 62](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/appointment.controller.js)

```js
} catch (error) {
  res.status(500).json({ message: error.message }); // raw internal error
}
```
All catch blocks return `error.message` verbatim. MongoDB errors, network errors, and Mongoose validation errors can contain table/collection names, field names, constraint details, and even parts of queries — all exposed directly to the API consumer.

---

### 4.5 🟡 Zoom Meeting `startUrl` (Host URL with Full Control) Stored and Returned in API
**File:** [`controllers/appointment.controller.js` (lines 168–184)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/appointment.controller.js)

The Zoom `startUrl` (which gives the meeting host full host control — muting participants, ending meetings, etc.) is stored in the `Appointment` model and returned in API responses alongside the patient-facing `joinUrl`. The `startUrl` should only ever be delivered to the doctor, not stored in a shared model field accessible to patients.

---

### 4.6 🟡 Medical Record Upload Logs Cloudinary Cloud Name
**File:** [`controllers/medicalRecord.controller.js` (line 65)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/medicalRecord.controller.js)

While minor in isolation, logging `CLOUDINARY_CLOUD_NAME` via `console.log` during every medical file upload is unnecessary and may contribute to information leakage in logs.

---

## 5. Configuration Risks

### 5.1 🔴 CORS Allows All Origins (`*`)
**File:** [`server.js` (line 17)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/server.js)

```js
app.use(cors()); // allow all origins
```
The CORS policy is completely open — any website in the world can make cross-origin requests to this API. For a healthcare platform handling medical records and payments, this is critical. A malicious website can make credentialed API calls on behalf of logged-in users.

---

### 5.2 🔴 Socket.io Also Allows All Origins (`*`)
**File:** [`sockets/index.js` (line 8)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/sockets/index.js)

```js
io = new Server(server, {
  cors: { origin: "*", ... }
});
```
WebSocket connections (which carry real-time emergency alerts, medical notifications, and chat events) are open to all origins. Real-time events include sensitive data like volunteer locations and patient emergency status.

---

### 5.3 🟠 `.env` File Contains a Wrong Path Reference That Causes Silent Load Failure
**File:** [`server.js` (line 12)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/server.js)

```js
dotenv.config({ path: '../backend-.env' }); // unusual path
```
The configured path `../backend-.env` does not match the actual file `backend/.env`. The server is likely falling back to the `.env` in the working directory at runtime. This is a config fragility risk — if the working directory changes or the deployment environment doesn't have the fallback file, all secrets will be undefined and the server will silently run with no credentials, or crash.

---

### 5.4 🟠 No Helmet.js or Security Headers
**File:** [`server.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/server.js)

The Express app uses no security HTTP headers. Missing headers include:
- `X-Content-Type-Options: nosniff` — prevents MIME-type sniffing
- `X-Frame-Options` — prevents clickjacking
- `Strict-Transport-Security` — enforces HTTPS
- `Content-Security-Policy` — mitigates XSS
- `X-XSS-Protection`
- `Referrer-Policy`

The `helmet` npm package provides all of these with a single `app.use(helmet())` call.

---

### 5.5 🟠 MongoDB Connection Has No Auth — Local Only
**File:** [`backend/.env` (line 2)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/.env)

```
MONGO_URI=mongodb://localhost:27017/swasthsetu
```
The database connection uses no username or password. If the MongoDB port (27017) is accidentally exposed or the server is compromised, the database is entirely unprotected.

---

### 5.6 🟡 `express.json()` Has No Body Size Limit
**File:** [`server.js` (line 24)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/server.js)

```js
app.use(express.json()); // no limit set
```
Express defaults to a 100KB JSON body limit, but this is not explicitly set. If the default changes in a future Express version, or if a proxy strips the default, large JSON payloads could consume excessive memory.

---

### 5.7 🟡 AI Service URL Hardcoded to a Public ngrok URL
**File:** [`services/aiAnalysis.service.js` (line 6, line 22)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/services/aiAnalysis.service.js)

```js
// API: POST https://swell-edgy-unleveled.ngrok-free.dev/predict
const endpoint = process.env.AI_SERVICE_URL || 'http://localhost:8000/predict';
```
A public ngrok URL is hardcoded in a code comment and used as the fallback. ngrok free-tier URLs are temporary and public. If the ngrok session changes, the endpoint silently fails. Additionally, medical image data is transmitted to a free ngrok tunnel, which may log or intercept traffic.

---

## 6. Dependency Risks

### 6.1 🟡 Using `^` (caret) Version Ranges for All Dependencies
**File:** [`package.json`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/package.json)

All dependencies use `^` (compatible range), meaning minor and patch updates are automatically allowed during `npm install`. A compromised package release (supply-chain attack) could be automatically pulled in. For a healthcare application, dependencies should be pinned with exact versions or use a lock file strictly (`package-lock.json` should always be committed and `npm ci` used in CI/CD).

---

### 6.2 🟡 No Security Audit of Dependencies
**File:** [`package.json`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/package.json)

Key packages and their current versions:
| Package | Version | Notes |
|---|---|---|
| `express` | `^4.19.2` | Express 4.x; Express 5 (stable) has security improvements |
| `multer` | `^2.1.1` | Recent; verify CVE history |
| `bcryptjs` | `^3.0.3` | Latest bcryptjs is 2.4.x — `3.0.3` may be pre-release |
| `mongoose` | `^8.3.2` | Relatively recent |
| `socket.io` | `^4.8.3` | Recent |

Run `npm audit` to get the current vulnerability report. No evidence of a recent audit in the codebase.

---

## 7. DoS / DDoS Risks

### 7.1 🟠 Rate Limiting Only Applied to Emergency Routes
**File:** [`middleware/rateLimit.middleware.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/rateLimit.middleware.js), [`routes/emergency.routes.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/routes/emergency.routes.js)

The custom rate limiter (`createLimiter`) is **only applied to emergency-related endpoints**. All other endpoints — including login, registration, OTP, AI analysis, and payment — have **no rate limiting**. An attacker can:
- Spam the login endpoint to enumerate users or brute-force passwords.
- Flood the AI analysis endpoint, triggering expensive calls to the Gemini and FastAPI AI services.
- Exhaust Zoom API quotas by spamming appointment creation.

---

### 7.2 🟠 Custom In-Memory Rate Limiter Does Not Survive Restarts
**File:** [`middleware/rateLimit.middleware.js` (line 1)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/rateLimit.middleware.js)

```js
const counters = new Map(); // in-memory only
```
The rate limiter stores its counters in a JavaScript `Map`. On server restart (which nodemon does automatically on every file change), all counters reset. A DDoS attacker can trivially reset rate limiting by timing requests to coincide with restarts, or by making the server crash.

The limiter is also **not distributed** — if the app runs on multiple instances (load-balanced), each instance has its own counter, so the effective rate limit per user is `max * numberOfInstances`.

---

### 7.3 🟡 AI Analysis Endpoint Has No File Size Limit for In-Memory Buffer
**File:** [`routes/aiAnalysis.routes.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/routes/aiAnalysis.routes.js), [`controllers/aiAnalysis.controller.js` (line 22)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/aiAnalysis.controller.js)

The AI analysis route uses `multer({ storage: memoryStorage() })` (in-memory). File uploads are held in RAM as `req.file.buffer`. If the file size limit is not set in the multer config for this route, a malicious user can upload a very large file (e.g., 500MB) to exhaust server memory and crash the process.

---

### 7.4 🟡 Emergency Dispatch Triggers Multiple External Notifications per Request
**File:** [`services/emergency.service.js` (lines 206–272)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/services/emergency.service.js)

A single emergency creation request can trigger up to `TOP_VOLUNTEER_CAP × 3` external calls (in-app + SMS + email) per tier, across up to 3 tiers. If an attacker can create many emergency requests (no strict rate limiting beyond `3 per minute`), they can exhaust third-party SMS/email quotas very rapidly.

---

## 8. Server-Side Request Forgery (SSRF)

### 8.1 🟠 AI Service URL Is User-Configurable via Environment, No URL Validation
**File:** [`services/aiAnalysis.service.js` (line 22)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/services/aiAnalysis.service.js)

```js
const endpoint = process.env.AI_SERVICE_URL || 'http://localhost:8000/predict';
```
While this is environment-variable driven (not user input), the value is used directly in `axios.post(endpoint, ...)` with no URL validation. If the environment is compromised and the variable is tampered with, the server could be made to issue requests to internal network resources, cloud metadata endpoints (e.g., `http://169.254.169.254`), or other internal services.

---

### 8.2 🟡 Zoom Service Makes Outbound HTTP with No Validation on URLs
**File:** [`services/zoom.service.js` (lines 24–30)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/services/zoom.service.js)

The Zoom service fetches an OAuth token from a URL built with `accountId` from environment:
```js
const tokenUrl = `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`;
```
`encodeURIComponent` prevents some injection, but the base domain (`zoom.us`) is hardcoded, which is good. However, if `ZOOM_ACCOUNT_ID` is user-controlled in any scenario, the encoded value could be used for parameter injection in the Zoom OAuth flow.

---

## 9. Cross-Site Scripting (XSS)

### 9.1 🟡 User-Supplied Content Stored Without Sanitization
**Files:**
- [`controllers/chat.controller.js` — `message.trim()` only](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/chat.controller.js)
- [`controllers/emergency.controller.js` — `medicalSummary: req.body.medicalSummary`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/emergency.controller.js)
- [`controllers/medicalRecord.controller.js` — `doctorNotes`, `diagnosis`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/medicalRecord.controller.js)
- [`controllers/auth.controller.js` — `firstName`, `lastName`, `bio`, `clinicName`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js)

None of these user-provided text fields are HTML-sanitized before storage. While the backend itself is a JSON API (and XSS is primarily a frontend concern), the backend is responsible for not persisting malicious data. If any frontend component renders these fields with `innerHTML` or `dangerouslySetInnerHTML`, stored XSS is achieved. The backend should sanitize or escape HTML entities before storage as a defense-in-depth measure.

---

### 9.2 🟡 Chat LLM Response Used Directly Without Re-Sanitization Before Storage
**File:** [`controllers/chat.controller.js` (lines 125–129)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/chat.controller.js), [`services/chat-llm.service.js` (lines 5–19)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/services/chat-llm.service.js)

The `serializeAssistantText` function strips markdown in the LLM service, but the result is stored and returned without HTML-entity encoding. Prompt injection attacks could craft a user message that causes the LLM to output HTML/JavaScript in its response, which would be stored and potentially rendered by the frontend.

---

## 10. File Upload Risks

### 10.1 🟠 File Type Validated Only by MIME Type — No Magic Byte Check
**Files:** 
- [`middleware/upload.js` (line 9)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/upload.js)
- [`middleware/upload.middleware.js` (line 9)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/upload.middleware.js)

```js
allowed_formats: ['jpg', 'jpeg', 'png', 'pdf']  // Cloudinary config
isPDF = file.mimetype === 'application/pdf'       // MIME check only
```
The MIME type (`Content-Type` header) is supplied by the client and can be spoofed. An attacker can rename a malicious file (e.g., a script or executable) to `.jpg`, set `Content-Type: image/jpeg`, and pass the filter. True file type validation requires reading the file's magic bytes (first N bytes), not the client-declared MIME. The `file-type` npm package can do this.

---

### 10.2 🟠 No File Size Limit Set in Multer for Medical Record Uploads
**File:** [`middleware/upload.js` (lines 20–21)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/upload.js), [`middleware/upload.middleware.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/middleware/upload.middleware.js)

```js
const upload = multer({ storage }); // no limits: { fileSize: ... }
```
Both upload middlewares are configured without a `limits.fileSize` option. An attacker can upload arbitrarily large files, potentially consuming all available disk/memory on the server or exhausting Cloudinary free-tier bandwidth.

---

### 10.3 🟡 Doctor Registration Accepts Multiple Document Files Without Scanning
**File:** [`controllers/auth.controller.js` (lines 151–162)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js)

Uploaded medical license, degree certificate, and government ID files are passed directly to Cloudinary without any antivirus or malware scanning. While Cloudinary provides some protection, server-side malware scanning (e.g., ClamAV) is a recommended defense for a healthcare application.

---

### 10.4 🟡 Uploaded Files Served Statically Without Authentication
**File:** [`server.js` (line 26)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/server.js)

```js
app.use("/uploads", express.static("uploads"));
```
A local `uploads/` directory is served publicly without any authentication middleware. Any file placed in this directory (e.g., if a fallback local storage is ever added) would be publicly accessible at `http://server/uploads/filename` with no auth required.

---

## 11. Cryptographic Risks

### 11.1 🟡 bcrypt Salt Rounds Set to 10 — Acceptable But Low for Healthcare
**File:** [`models/User.js` (line 65)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/models/User.js)

```js
const salt = await bcrypt.genSalt(10);
```
A cost factor of 10 is the bcrypt library default. OWASP recommends **12 or higher** for healthcare/sensitive applications to increase resistance to offline password cracking. Modern hardware can compute ~100 hashes/second at cost 10.

---

### 11.2 🟡 Payment Verification Bypassed Entirely for Mock Orders
**File:** [`controllers/payment.controller.js` (lines 83–91)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/payment.controller.js)

```js
const isMock = razorpay_order_id && razorpay_order_id.startsWith('mock_order_');
if (isMock) {
  await Payment.findByIdAndUpdate(paymentId, { status: 'Completed' });
  return res.status(200).json({ message: 'Payment verified successfully (Mock Mode)' });
}
```
The HMAC-SHA256 signature verification (which is the only cryptographic proof that a payment actually happened) is **completely skipped** when the order ID starts with `mock_order_`. Any user can send a payment ID with `razorpay_order_id: "mock_order_anything"` to mark any payment as `Completed` without actually paying.

---

### 11.3 🟡 Zoom Mock Password Generated with `Math.random()`
**File:** [`services/zoom.service.js` (line 104)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/services/zoom.service.js)

```js
const mockPassword = Math.random().toString(36).substring(2, 8).toUpperCase();
```
Mock Zoom meeting passwords use `Math.random()`, which is not cryptographically random. Meeting IDs are also predictable floor-random integers. Even in mock mode, meeting credentials should use `crypto.randomBytes()`.

---

### 11.4 🔵 JWT Algorithm Not Explicitly Specified
**File:** [`utils/generateToken.js`](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/utils/generateToken.js)

`jwt.sign()` is called without specifying the `algorithm` option. The default is HS256 (HMAC-SHA256), which is acceptable, but explicitly specifying `{ algorithm: 'HS256' }` makes the intent clear and prevents an attacker from exploiting the "algorithm confusion" vulnerability where the `alg` header is tampered to switch to `none` or a weaker algorithm (some older library versions were vulnerable to this).

---

## 12. Additional Miscellaneous Risks

### 12.1 🟡 `approve-partner` GET Route Is Apparently Accessible Without Auth (Observed in Logs)
From the running server terminal output:
```
GET /api/admin/approve-partner 401 1.479 ms - 47
GET /api/admin/pending-approvals 401 0.261 ms - 47
```
The 401 responses confirm the auth middleware is correctly blocking these. However, the fact that a GET request was made to `/api/admin/approve-partner` (which should be a PUT, not a GET) suggests either a misconfigured client or a route enumeration attempt against the admin API.

---

### 12.2 🟡 `GuestUser` Model Stores OTP in Plaintext in Database
**File:** [`controllers/askdoc.controller.js` (lines 51–55)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/askdoc.controller.js)

```js
let guest = await GuestUser.findOneAndUpdate(
  { phone },
  { name, otp, otpExpiresAt, isVerified: false }, // OTP stored raw
  ...
);
```
The OTP value is stored in plaintext in MongoDB. Anyone with database read access can see current OTP codes and use them to impersonate users. OTPs should be stored as bcrypt hashes (or PBKDF2 hashes) and compared using constant-time comparison.

---

### 12.3 🔵 No `isActive` Status Checked on Login
**File:** [`controllers/auth.controller.js` (line 71)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/controllers/auth.controller.js), [`models/User.js` (line 51)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/models/User.js)

The `User` model has an `isActive` boolean field (default `true`), but the login function never checks it. A deactivated account (`isActive: false`) can still log in successfully.

---

### 12.4 🔵 `EMAIL_USER` is Empty — Silent Email Failure
**File:** [`backend/.env` (line 13)](file:///c:/Users/singey%20Dorje/Desktop/coding_everything/SwasthSetu/backend/.env)

```
EMAIL_USER = 
```
The email credential is blank. Email sending (appointment confirmations, emergency alerts, doctor approvals) will silently fail or throw errors that are caught and logged but not surfaced to users. This is a reliability risk, and in an emergency context, a missed email notification can have real patient safety implications.

---

## Summary Table

| # | Risk | Severity | File(s) |
|---|---|---|---|
| 1.1 | Weak hardcoded JWT secret | 🔴 CRITICAL | `.env` |
| 4.1 | Real credentials in `.env` | 🔴 CRITICAL | `.env` |
| 5.1 | CORS allows all origins | 🔴 CRITICAL | `server.js` |
| 5.2 | Socket.io allows all origins | 🔴 CRITICAL | `sockets/index.js` |
| 1.3 | Silent login by phone, no password | 🟠 HIGH | `askdoc.controller.js` |
| 1.2 | No token invalidation/blacklisting | 🟠 HIGH | `auth.middleware.js` |
| 2.1 | Medical records — no ownership check | 🟠 HIGH | `medicalRecord.controller.js` |
| 2.3 | Appointment status — no doctor ownership check | 🟠 HIGH | `appointment.controller.js` |
| 4.2 | Stack traces exposed in error responses | 🟠 HIGH | `error.middleware.js` |
| 4.4 | Raw error messages returned to client | 🟠 HIGH | All controllers |
| 5.3 | Wrong `.env` path — silent config failure | 🟠 HIGH | `server.js` |
| 5.4 | No Helmet.js / security headers | 🟠 HIGH | `server.js` |
| 5.5 | MongoDB has no authentication | 🟠 HIGH | `.env` |
| 7.1 | Rate limiting only on emergency routes | 🟠 HIGH | All routes |
| 7.2 | In-memory rate limiter — resets on restart | 🟠 HIGH | `rateLimit.middleware.js` |
| 10.1 | File type validated by MIME only (spoofable) | 🟠 HIGH | `upload.js` |
| 10.2 | No file size limit in Multer | 🟠 HIGH | `upload.js`, `upload.middleware.js` |
| 11.2 | Payment verification bypassed for mock orders | 🟡 MEDIUM | `payment.controller.js` |
| 1.4 | OTP generated with `Math.random()` | 🟡 MEDIUM | `askdoc.controller.js` |
| 1.5 | No rate limit on OTP verify endpoint | 🟡 MEDIUM | `askdoc.controller.js` |
| 1.6 | Login doesn't check account status | 🟡 MEDIUM | `auth.controller.js` |
| 2.2 | All doctors returned including unverified | 🟡 MEDIUM | `doctor.controller.js` |
| 2.4 | `respondToAccessRequest` — no patient ownership | 🟡 MEDIUM | `medicalRecord.controller.js` |
| 3.1 | NoSQL injection via phone/email fields | 🟡 MEDIUM | `askdoc.controller.js`, `auth.controller.js` |
| 4.3 | Debug `console.log` leaks sensitive data | 🟡 MEDIUM | `medicalRecord.controller.js` |
| 4.5 | Zoom host `startUrl` exposed in shared model | 🟡 MEDIUM | `appointment.controller.js` |
| 8.1 | SSRF risk via configurable AI service URL | 🟡 MEDIUM | `aiAnalysis.service.js` |
| 9.1 | User content stored without HTML sanitization | 🟡 MEDIUM | Multiple controllers |
| 11.3 | Zoom mock password uses `Math.random()` | 🟡 MEDIUM | `zoom.service.js` |
| 12.2 | OTP stored in plaintext in DB | 🟡 MEDIUM | `askdoc.controller.js` |
| 5.6 | JSON body size limit not explicit | 🔵 LOW | `server.js` |
| 5.7 | AI service URL hardcoded to ngrok | 🔵 LOW | `aiAnalysis.service.js` |
| 11.1 | bcrypt cost factor 10 — low for healthcare | 🔵 LOW | `User.js` |
| 11.4 | JWT algorithm not explicitly specified | 🔵 LOW | `generateToken.js` |
| 12.3 | `isActive` not checked on login | 🔵 LOW | `auth.controller.js` |
| 12.4 | `EMAIL_USER` empty — silent email failure | 🔵 LOW | `.env` |

---

*End of Security Audit Report — SwasthSetu Backend*
