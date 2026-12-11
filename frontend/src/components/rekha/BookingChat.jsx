import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { createEmergencyStatusSocket } from '../../services/emergencyStatusSocket';
import {
  actOnRekhaQrPayment, getRekhaBookingChat, getRekhaChatFile, markRekhaChatRead, postRekhaBookingChat,
} from '../../services/rekha.service';

const events = ['rekha:chat_message', 'rekha:qr_updated', 'rekha:status_update', 'rekha:shift_handed_over'];
const statuses = { pending_approval: 'Awaiting approval', approved_paid: 'Approved', rejected: 'Rejected', flagged_fake_qr: 'Reported as suspicious' };
const updateTypes = ['Reached the hospital.', 'Waiting for the doctor.', 'Consultation completed.', 'Doctor suggested additional tests.', 'Reports are ready.', 'Leaving the hospital.'];
const replies = ['Please proceed.', 'Please share the receipt.', 'Please collect the reports.', 'Please wait for confirmation.', 'Keep me updated.'];
const accept = 'image/jpeg,image/png,application/pdf';
const control = 'min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 disabled:opacity-50';
const primary = 'min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const keyForSend = () => globalThis.crypto?.randomUUID?.() ?? `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const explain = (error) => error.response?.data?.message || 'Could not reach Rekha chat. Try again.';
const accessDenied = (error) => [401, 403, 404].includes(error.response?.status);
const paise = (amount) => Math.round(Number(amount) * 100);

export default function BookingChat({ bookingId, worker = false }) {
  const { user, token } = useSelector((state) => state.auth);
  const userId = user?._id || user?.id;
  const [page, setPage] = useState();
  const [older, setOlder] = useState([]);
  const [error, setError] = useState('');
  const [stateError, setStateError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [formType, setFormType] = useState('message');
  const [progress, setProgress] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [preview, setPreview] = useState(null);
  const [receiptRequest, setReceiptRequest] = useState(null);
  const [unread, setUnread] = useState([]);
  const [retry, setRetry] = useState(null);
  const controller = useRef(null);
  const refresh = useRef(() => {});
  const operation = useRef(null);
  const thread = useRef(null);
  const atBottom = useRef(true);
  const readPending = useRef(new Set());
  const requestedPages = useRef(1);

  useEffect(() => {
    let mounted = true;
    const current = new AbortController();
    controller.current = current;
    requestedPages.current = 1;
    let loading = false;
    let followup = false;
    const load = async () => {
      if (document.hidden || !mounted) return;
      if (loading) { followup = true; return; }
      loading = true;
      try {
        const { data } = await getRekhaBookingChat(bookingId, { signal: current.signal });
        const history = [];
        let cursor = data.nextCursor;
        while (cursor && history.length + 1 < requestedPages.current) {
          const { data: previous } = await getRekhaBookingChat(bookingId, {
            params: { before: cursor }, signal: current.signal,
          });
          history.push(previous);
          cursor = previous.nextCursor;
        }
        if (!mounted) return;
        setPage(data);
        setOlder(history);
        setStateError('');
      } catch (failure) {
        if (!mounted) return;
        if (accessDenied(failure)) {
          setPage(undefined);
          setOlder([]);
          requestedPages.current = 1;
          setPreview(null);
          setDraft('');
          setRetry(null);
        }
        setStateError(explain(failure));
      } finally {
        loading = false;
        if (followup) { followup = false; void load(); }
      }
    };
    refresh.current = load;
    void load();
    const interval = window.setInterval(load, 12000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('online', load);
    return () => {
      mounted = false;
      current.abort();
      operation.current?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('online', load);
    };
  }, [bookingId, userId]);

  useEffect(() => {
    if (!userId || !token) return;
    const socket = createEmergencyStatusSocket(token, userId);
    const reload = () => { void refresh.current(); };
    const changed = (payload) => { if (payload?.bookingId === bookingId) reload(); };
    socket.on('connect', reload);
    events.forEach((event) => socket.on(event, changed));
    return () => {
      events.forEach((event) => socket.off(event, changed));
      socket.off('connect', reload);
      socket.disconnect();
    };
  }, [bookingId, token, userId]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  useEffect(() => {
    if (atBottom.current && thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [page]);

  useEffect(() => {
    if (!thread.current || !page || page.mode === 'waiting' || stateError) return;
    const ids = new Set([...page.unreadMessageIds, ...older.flatMap((batch) => batch.unreadMessageIds)]);
    const pending = readPending.current;
    const observer = new IntersectionObserver((entries) => {
      if (document.hidden) return;
      const visible = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target.dataset.messageId)
        .filter((id) => ids.has(id) && !pending.has(id)).slice(0, 50);
      if (!visible.length) return;
      visible.forEach((id) => pending.add(id));
      void markRekhaChatRead(bookingId, visible, controller.current?.signal).then(() => {
        setUnread((read) => [...read, ...visible]);
        void refresh.current();
      }).catch(() => visible.forEach((id) => pending.delete(id)));
    }, { root: thread.current, threshold: 0.35 });
    thread.current.querySelectorAll('[data-message-id]').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [bookingId, older, page, stateError]);

  const run = async (work) => {
    if (operation.current) return;
    const pending = new AbortController();
    operation.current = pending;
    setBusy(true);
    setError('');
    try { await work(pending.signal); }
    catch (failure) {
      if (!pending.signal.aborted) {
        setError(explain(failure));
        if (accessDenied(failure) || failure.response?.status === 409) void refresh.current();
      }
    } finally {
      if (operation.current === pending) operation.current = null;
      if (!pending.signal.aborted) { setBusy(false); setProgress(null); }
    }
  };

  const send = (request, form) => run(async (signal) => {
    setRetry(request);
    await postRekhaBookingChat(bookingId, request.body, {
      headers: { 'Idempotency-Key': request.key }, signal,
      onUploadProgress: (value) => { if (value.progress !== undefined) setProgress(Math.round(value.progress * 100)); },
    });
    if (signal.aborted) return;
    setRetry(null);
    setDraft('');
    form?.reset();
    setFormType('message');
    atBottom.current = true;
    void refresh.current();
  });

  const submit = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    for (const name of ['attachment', 'qrImage']) {
      const file = data.get(name);
      if (!file?.size) { data.delete(name); continue; }
      if (file.size > 10 * 1024 * 1024 || !accept.split(',').includes(file.type)
          || (name === 'qrImage' && !file.type.startsWith('image/'))) {
        setError('Choose a JPEG, PNG or PDF up to 10 MB. QR files must be images.');
        return;
      }
    }
    if (formType === 'qr') {
      data.set('messageType', 'qr_payment_request');
      data.set('qrPayment', JSON.stringify({
        payeeName: data.get('payee'), amountPaise: paise(data.get('amount')),
        purpose: data.get('purpose'), upiUri: data.get('upi'),
      }));
      ['payee', 'amount', 'purpose', 'upi'].forEach((name) => data.delete(name));
      if (!data.has('qrImage') && !JSON.parse(data.get('qrPayment')).upiUri.trim()) {
        setError('Add a QR image or the UPI payment URI.');
        return;
      }
    } else if (!draft.trim() && !data.has('attachment')) return;
    send({ key: keyForSend(), body: data }, form);
  };

  const openFile = (message, part) => run(async (signal) => {
    const { data, headers } = await getRekhaChatFile(bookingId, message._id, part, signal);
    if (signal.aborted) return;
    const name = /filename="([^"]+)"/.exec(headers['content-disposition'])?.[1] || 'Attachment';
    setPreview({ url: URL.createObjectURL(data), name, image: data.type.startsWith('image/') });
  });
  const decide = () => run(async (signal) => {
    await actOnRekhaQrPayment(bookingId, confirmation.id, { action: confirmation.action }, { signal });
    setConfirmation(null);
    void refresh.current();
  });
  const attachReceipt = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const receipt = data.get('receipt');
    if (!receipt?.size || receipt.size > 10 * 1024 * 1024 || !accept.split(',').includes(receipt.type)) {
      setError('Choose a JPEG, PNG or PDF up to 10 MB.');
      return;
    }
    data.append('action', 'attach_receipt');
    void run(async (signal) => {
      await actOnRekhaQrPayment(bookingId, receiptRequest, data, { signal });
      setReceiptRequest(null);
      void refresh.current();
    });
  };

  const active = page?.mode === 'active' && !stateError;
  const cursor = older.at(-1)?.nextCursor ?? (older.length ? null : page?.nextCursor);
  const all = [...new Map([...older.flatMap((batch) => batch.messages), ...(page?.messages ?? [])].map((msg) => [msg._id, msg])).values()]
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a._id.localeCompare(b._id));
  const unseen = new Set([...page?.unreadMessageIds ?? [], ...older.flatMap((batch) => batch.unreadMessageIds)].filter((id) => !unread.includes(id)));
  const reference = bookingId.slice(-8).toUpperCase();

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-base font-bold text-slate-900">Rekha chat · #{reference}</h2>
      {stateError && <p role="alert" className="text-sm text-rose-800">{stateError} <button type="button" className={control} onClick={() => refresh.current()}>Retry</button></p>}
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      {!page && !stateError && <p role="status" className="text-sm text-slate-600">Loading chat…</p>}
      {page?.mode === 'waiting' && <p className="text-sm text-slate-600">Chat opens after meeting code verification and service start.</p>}
      {page && page.mode !== 'waiting' && <>
        {page.mode === 'read_only' && <p className="text-sm text-slate-600">This conversation is read-only.</p>}
        {!!page.unreadCount && <p className="text-sm font-semibold text-blue-900">{page.unreadCount} unread</p>}
        {!!page.pendingQrCount && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950">{page.pendingQrCount} payment request(s) pending</p>}
        <div ref={thread} onScroll={(event) => {
          const element = event.currentTarget;
          atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 90;
        }} className="max-h-96 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3">
          {cursor && <button type="button" className={control} disabled={busy} onClick={() => void run(async () => {
            atBottom.current = false;
            requestedPages.current = older.length + 2;
            await refresh.current();
          })}>Load earlier messages</button>}
          {!all.length && <p className="text-sm text-slate-600">No messages yet.</p>}
          {all.map((message) => {
            const qr = message.qrPayment;
            return (
              <article data-message-id={message._id} key={message._id} className={`w-fit max-w-[90%] rounded-xl border p-3 text-sm ${message.senderUser === userId ? 'ml-auto border-blue-100 bg-blue-50' : 'border-slate-200 bg-white'}`}>
                <p className="text-xs text-slate-600"><strong>{message.senderName}</strong> · {new Date(message.createdAt).toLocaleString('en-IN')}{unseen.has(message._id) && ' · New'}</p>
                {message.text && <p className="mt-1 whitespace-pre-wrap break-words">{message.text}</p>}
                {message.hasAttachment && <button type="button" className={control} disabled={busy} onClick={() => openFile(message, 'attachment')}>{message.attachmentName || 'View attachment'}</button>}
                {qr && <div className="mt-2 space-y-2 rounded-lg border border-blue-100 bg-white p-3">
                  <p className="font-semibold">{qr.payeeName} · ₹{(qr.amountPaise / 100).toFixed(2)}</p>
                  <p>{qr.purpose} · #{reference}{qr.payeeVpa ? ` · ${qr.payeeVpa}` : ''}</p>
                  <p className="font-semibold">{statuses[qr.status] || qr.status}</p>
                  <p className="text-xs text-slate-600">Approval records a decision. Settlement is unverified.</p>
                  <div className="flex flex-wrap gap-2">
                    {qr.hasImage && <button type="button" className={control} disabled={busy} onClick={() => openFile(message, 'qr')}>View QR</button>}
                    {qr.hasReceipt && <button type="button" className={control} disabled={busy} onClick={() => openFile(message, 'receipt')}>View receipt</button>}
                    {worker && active && <button type="button" className={control} disabled={busy} onClick={() => setReceiptRequest(message._id)}>Attach receipt</button>}
                    {!worker && active && qr.status === 'pending_approval' && <>
                      {qr.canApprove && <button type="button" className={primary} disabled={busy} onClick={() => setConfirmation({ id: message._id, action: 'approve' })}>Approve</button>}
                      <button type="button" className={control} disabled={busy} onClick={() => setConfirmation({ id: message._id, action: 'reject' })}>Reject</button>
                      <button type="button" className={control} disabled={busy} onClick={() => setConfirmation({ id: message._id, action: 'flag_fake_qr' })}>Flag suspicious</button>
                    </>}
                  </div>
                </div>}
              </article>
            );
          })}
        </div>
        {preview && <div className="space-y-2 rounded-lg border p-3" aria-label={preview.name}>
          {preview.image && <img src={preview.url} alt={preview.name} className="max-h-72 max-w-full object-contain" />}
          <div className="flex flex-wrap gap-2">
            {!preview.image && <a href={preview.url} target="_blank" rel="noreferrer" className={control}>Preview PDF</a>}
            <a href={preview.url} download={preview.name} className={control}>Save {preview.name}</a>
            <button type="button" className={control} onClick={() => setPreview(null)}>Close preview</button>
          </div>
        </div>}
        {confirmation && active && <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm payment decision">
          <p>Confirm {confirmation.action === 'flag_fake_qr' ? 'reporting this request as suspicious' : confirmation.action === 'approve' ? 'approval' : 'rejection'}?</p>
          <button type="button" className={primary} disabled={busy} onClick={decide}>Confirm</button>
          <button type="button" className={control} onClick={() => setConfirmation(null)}>Back</button>
        </div>}
        {receiptRequest && active && <form onSubmit={attachReceipt} className="flex flex-wrap gap-2">
          <input name="receipt" type="file" accept={accept} aria-label="Choose receipt" required disabled={busy} />
          <button className={primary} disabled={busy}>Upload receipt</button>
          <button type="button" className={control} onClick={() => setReceiptRequest(null)}>Back</button>
        </form>}
        {active && <>
          <div className="flex flex-wrap gap-2">
            {(worker ? updateTypes : replies).map((text) => <button type="button" key={text} className={control} disabled={busy}
              onClick={() => { setFormType('message'); setDraft(text); setRetry(null); }}>{text}</button>)}
          </div>
          {worker && <button type="button" className={control} disabled={busy} onClick={() => {
            setFormType(formType === 'qr' ? 'message' : 'qr'); setRetry(null);
          }}>{formType === 'qr' ? 'Back to message' : 'New hospital QR request'}</button>}
          <form key={formType} onSubmit={submit} onChange={() => setRetry(null)} className="grid gap-2">
            {formType === 'qr' ? <>
              <label className="grid gap-1 text-sm">Hospital or payee<input name="payee" required maxLength={160} className={control} disabled={busy} /></label>
              <label className="grid gap-1 text-sm">Amount (₹)<input name="amount" required type="number" min="0.01" step="0.01" className={control} disabled={busy} /></label>
              <label className="grid gap-1 text-sm">Purpose<input name="purpose" required maxLength={200} className={control} disabled={busy} /></label>
              <label className="grid gap-1 text-sm">UPI payment URI<input name="upi" maxLength={1000} className={control} disabled={busy} /></label>
              <label className="grid gap-1 text-sm">QR image<input name="qrImage" type="file" accept="image/jpeg,image/png" disabled={busy} /></label>
            </> : <textarea name="text" aria-label="Message" placeholder="Message" value={draft} maxLength={2000} onChange={(event) => setDraft(event.target.value)} disabled={busy} className={control} />}
            <label className="grid gap-1 text-sm">{formType === 'qr' ? 'Supporting document' : 'Attach image or PDF'}<input name="attachment" type="file" accept={accept} disabled={busy} /></label>
            <div className="flex flex-wrap gap-2">
              <button className={primary} disabled={busy || !!retry}>{formType === 'qr' ? 'Send payment request' : 'Send message'}</button>
              {retry && <button type="button" className={control} disabled={busy} onClick={(event) => send(retry, event.currentTarget.form)}>Retry send</button>}
              {busy && <span role="status" className="text-sm">{progress === null ? 'Working…' : `Uploading ${progress}%`}</span>}
            </div>
          </form>
        </>}
      </>}
    </section>
  );
}
