# OejaRekha Phase 3 Stage 2A — Backend Payments

This stage adds backend-only Razorpay order, verification and webhook processing. It is isolated from `/api/payments`, which continues to serve the existing appointment and AskDoc flows.

## API

- `POST /api/rekha/bookings/:bookingId/payment-orders` — authenticated Patient who created the booking; requires `Idempotency-Key`. The backend reads the booking's immutable price snapshot and returns the public Razorpay key ID, order ID, integer-paise amount and INR currency. It does not accept an amount.
- `POST /api/rekha/bookings/:bookingId/payments/verify` — authenticated booking owner; accepts only Razorpay order ID, payment ID and callback signature. A valid signature is followed by a server-to-server payment fetch. Callback data alone never confirms a booking.
- `GET /api/rekha/bookings/:bookingId/payment-status` — authenticated booking owner; returns booking and payment state without provider order/payment references.
- `POST /api/rekha/payments/webhook` — public provider endpoint; verify `X-Razorpay-Signature` over the exact raw JSON body and deduplicate using `X-Razorpay-Event-Id` plus provider environment.

## Configuration

Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and the separate `RAZORPAY_WEBHOOK_SECRET` through the deployment secret manager. Rekha rejects missing, placeholder and mock credentials. The webhook secret must match the secret configured for the webhook at Razorpay. Configure the provider webhook for `payment.authorized`, `payment.captured`, and `payment.failed` events.

Run the existing explicit `npm run migrate:rekha-payment-foundation` migration before enabling the routes. It creates the new receipt, webhook worker, and payment audit indexes/collection; the runtime readiness check fails closed if they are absent or transactions are unavailable. Run the migration first in a backed-up staging replica set and verify readiness before production rollout. Do not use Mongoose auto-indexing as a production migration method.

## Capture and late-capture behavior

Only authoritative Razorpay payment fetches with matching payment/order IDs, amount and INR currency are accepted. A normal capture confirms the still-held, unexpired booking and posts one `payment_capture` journal with exactly two balanced lines in the same MongoDB transaction. A capture after cancellation/expiry is still recorded in the ledger, is not allowed to confirm or reacquire capacity, and creates an audited `paid_unfulfilled` full-refund operation in `queued` state. This stage does not submit refund requests to Razorpay.

Webhook inbox documents contain only normalized payment identifiers, amount, currency and status, never raw bodies or signatures. The worker retries durable events with backoff. Provider/order ambiguity during order creation is marked `reconciliation_required`; the service does not blindly submit a second order.
