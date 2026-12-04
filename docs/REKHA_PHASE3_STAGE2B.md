# OejaRekha Phase 3 Stage 2B — Family Booking and Checkout

The Patient Rekha screens use the existing authenticated booking and payment APIs. The browser previews public server pricing, creates a booking through `POST /api/rekha/bookings`, then displays the immutable `priceSnapshot` returned by the booking API. Payment orders are created without a client-supplied amount through `POST /api/rekha/bookings/:bookingId/payment-orders` and an `Idempotency-Key` header.

Razorpay Checkout is loaded through the existing browser SDK helper. Its callback is submitted to `POST /api/rekha/bookings/:bookingId/payments/verify`; the UI displays success only after `GET /api/rekha/bookings/:bookingId/payment-status` reports a confirmed booking. The same per-booking order idempotency key is held in session storage so retries resume the same server order. An uncertain order or verification response never creates a new order automatically.

Older bookings without a price snapshot are shown as unpayable. Extra-time pricing remains unavailable for selection. Cancellation messaging states that this screen does not execute refunds. AskDoc and appointment payment screens and APIs are unchanged.

## Production launch gates

The Stage 2A audit conditions remain open and must be completed before live payments:

1. Persist a verified webhook inbox event and acknowledge promptly; move provider fetch and transaction processing to a monitored worker.
2. Add monitoring, dead-letter recovery and a safe replay/reconciliation procedure for webhook events.
3. Document and operate a receipt-based procedure for ambiguous Razorpay order creation outcomes.
4. Restrict production database permissions for financial collections and ensure all ledger writes go through the transaction-enforcing service.
5. Verify and document Razorpay automatic capture behavior for the production account.
6. Verify production payment indexes and the public HTTPS webhook URL, TLS, ingress, body limit and timeout configuration.

Automated checkout tests mock both API responses and Razorpay Checkout. They do not perform real provider transactions.
