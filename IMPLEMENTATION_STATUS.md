# SwasthSetu Implementation Status

Date: 2026-04-18
Prepared for: Current development handoff and progress tracking

## 1. Summary

This document captures what has been implemented so far for:
1. Real Zoom meeting integration.
2. Appointment acceptance communication updates.
3. Patient dashboard chatbot (LLM-based, no doctor escalation).
4. Chat data lifecycle controls (retention and auto-pruning).

## 2. Completed Work

### 2.1 Zoom Integration (Backend)

Status: Completed (code integrated).

Implemented:
1. Replaced mocked Zoom meeting generation with real Zoom Server-to-Server OAuth flow.
2. Added token caching to reduce repeated auth calls.
3. Added Zoom meeting creation request to Zoom API.
4. Standardized response payload from service:
   - meetingId
   - joinUrl
   - startUrl
   - password
   - provider

Primary file:
- backend/services/zoom.service.js

### 2.2 Appointment Model Enhancements

Status: Completed.

Added appointment fields to persist full meeting metadata:
1. meetingId
2. startUrl
3. password
4. provider

Primary file:
- backend/models/Appointment.js

### 2.3 Doctor Accept Appointment Flow (Registered Users)

Status: Completed.

Implemented behavior:
1. On appointment status change to Accepted, backend creates Zoom meeting if meetingLink is empty.
2. Saves meeting metadata to appointment.
3. Sends in-app notification.
4. Sends email to registered patient including Zoom join details.
5. Sends SMS to registered patient including Zoom join details.
6. Keeps idempotent behavior by not recreating meeting when already present.

Primary file:
- backend/controllers/appointment.controller.js

### 2.4 AskDoc Flow Preservation

Status: Completed.

Implemented behavior:
1. AskDoc flow remains active.
2. AskDoc appointment now stores richer Zoom metadata in addition to meetingLink.
3. Existing AskDoc user experience is preserved.

Primary file:
- backend/controllers/askdoc.controller.js

### 2.5 Chatbot Backend (LLM, Patient Scope)

Status: Completed.

Implemented modules:
1. Chat session model.
2. Chat message model.
3. LLM service for assistant response generation with healthcare safety prompt.
4. Chat controller endpoints for start, send message, history, close.
5. Route mounting under /api/chat.

Primary files:
- backend/models/ChatSession.js
- backend/models/ChatMessage.js
- backend/services/chat-llm.service.js
- backend/controllers/chat.controller.js
- backend/routes/chat.routes.js
- backend/routes/index.js

### 2.6 Chatbot Frontend (Patient Dashboard)

Status: Completed.

Implemented modules:
1. Chat API service for backend calls.
2. Redux chat slice and store registration.
3. Patient chatbot page UI with message list, input, send, close session.
4. Patient route registration.
5. Sidebar navigation entry for Health Assistant.

Primary files:
- frontend/src/services/chat.service.js
- frontend/src/store/slices/chatSlice.js
- frontend/src/store/index.js
- frontend/src/pages/PatientDashboard/ChatWithBot.jsx
- frontend/src/routes/AppRoutes.jsx
- frontend/src/components/common/Sidebar.jsx

### 2.7 Chat Data Retention Controls

Status: Completed.

Implemented behavior:
1. MongoDB TTL index for chat messages to auto-expire old records.
2. Per-session auto-prune on send to cap stored messages.
3. Closed-session prune policy to keep only the newest configured messages.
4. Session summary generation on close to preserve compact context.
5. Session-level `totalMessages` tracking.

Primary files:
- backend/models/ChatMessage.js
- backend/models/ChatSession.js
- backend/controllers/chat.controller.js

## 3. API Endpoints Added or Updated

### 3.1 Chat Endpoints

Base path: /api/chat

1. POST /start
   - Creates or resumes active patient chat session.
2. POST /:sessionId/message
   - Stores patient message and generates assistant reply.
3. GET /:sessionId/history
   - Returns session and ordered message history.
4. PUT /:sessionId/close
   - Closes active chat session.

Authorization:
1. Protected route.
2. Patient role only.

### 3.2 Updated Appointment Behavior

Endpoint already existing:
- PUT /api/appointments/:id/status

New behavior when status is Accepted:
1. Auto-create Zoom meeting (if not already created).
2. Persist meeting details.
3. Notify registered patient by email and SMS with Zoom URL.

## 4. Configuration Requirements

### 4.1 Zoom Variables

Required in backend env:
1. ZOOM_ACCOUNT_ID
2. ZOOM_CLIENT_ID
3. ZOOM_CLIENT_SECRET

Optional but recommended:
1. ZOOM_USER_ID (default fallback: me)
2. ZOOM_TIMEZONE (default fallback: Asia/Kolkata)

### 4.2 LLM Variables

Required for chatbot generation:
1. OPENAI_API_KEY

Optional:
1. OPENAI_MODEL (default: gpt-4o-mini)

### 4.3 Chat Retention Variables

Optional in backend env:
1. CHAT_RETENTION_DAYS (default: 60)
2. CHAT_MAX_MESSAGES_PER_SESSION (default: 200)
3. CHAT_CLOSED_KEEP_MESSAGES (default: 20)

### 4.4 Existing Communication Services

Used in implementation:
1. SMS service (currently mock implementation in project).
2. Email service (existing nodemailer setup).

## 5. Dependency Updates

Backend:
1. axios added to backend/package.json for Zoom and LLM service calls.

## 6. Validation Performed

Completed:
1. Static error checks on modified/new backend files: no errors reported.
2. Static error checks on modified/new frontend files: no errors reported.

Not yet completed:
1. Full runtime E2E verification against real Zoom credentials.
2. Full runtime E2E verification against real LLM key.
3. Manual UI scenario testing in browser after environment setup.
4. Runtime verification for TTL pruning behavior after retention window.

## 7. Current Scope Decisions

Included:
1. LLM chatbot for patient dashboard.
2. Zoom links sent on doctor acceptance for registered users.
3. AskDoc retained.

Explicitly excluded in this iteration:
1. Doctor escalation from chatbot.
2. Real-time socket-powered chat streaming.
3. Advanced chat session management (multi-session UI/listing).

## 8. Known Risks and Notes

1. If Zoom env variables are missing or invalid, meeting creation fails with controlled error.
2. Chatbot returns fallback text if OPENAI_API_KEY is not configured or provider call fails.
3. SMS service is mocked in current codebase unless provider integration is added.
4. TTL deletion runs in background and is not immediate at exact expiry timestamp.
5. Existing unrelated repository diffs may still be present and should be reviewed separately.

## 9. Recommended Next Steps

1. Add socket-based real-time updates for chat.
2. Add chatbot session list/history navigation in patient dashboard.
3. Add audit logging for AI interactions (with privacy controls).
4. Add integration tests for:
   - Appointment accept -> Zoom + email + SMS path
   - Chat start/send/history/close path
5. Add production hardening:
   - rate limiting for chat endpoints
   - content moderation guardrails
   - retry/backoff policy for external APIs
6. Add periodic analytics export before TTL cleanup if long-term reporting is required.

## 10. Changed Files Snapshot

Backend changed:
- backend/services/zoom.service.js
- backend/models/Appointment.js
- backend/controllers/appointment.controller.js
- backend/controllers/askdoc.controller.js
- backend/routes/index.js
- backend/models/ChatSession.js
- backend/models/ChatMessage.js
- backend/models/ChatSession.js
- backend/services/chat-llm.service.js
- backend/controllers/chat.controller.js
- backend/routes/chat.routes.js
- backend/package.json
- backend/package-lock.json

Frontend changed:
- frontend/src/services/chat.service.js
- frontend/src/store/slices/chatSlice.js
- frontend/src/store/index.js
- frontend/src/pages/PatientDashboard/ChatWithBot.jsx
- frontend/src/routes/AppRoutes.jsx
- frontend/src/components/common/Sidebar.jsx

Other tracked changes (review separately if needed):
- frontend/package-lock.json
- package-lock.json
- backend/scripts/test-askdoc-patient-doctor.mjs
