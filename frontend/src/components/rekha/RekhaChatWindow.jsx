import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { io } from 'socket.io-client';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FolderHeart,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  Paperclip,
  PhoneCall,
  Play,
  Send,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import {
  closeRekhaBookingChat,
  getRekhaBookingChat,
  getRekhaChatFileUrl,
  postRekhaBookingChat,
  saveRekhaChatFileToVault,
  triggerRekhaEmergency,
  uploadRekhaChatFile,
} from '../../services/rekha.service';
import { endRekhaJob, startRekhaJob } from '../../services/helper.service';

const rupees = (paise) => (Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '₹0.00');

const formatElapsed = (startedAt, endedAt, nowMs) => {
  if (!startedAt) return '00:00:00';
  const start = new Date(startedAt).getTime();
  const end = endedAt ? new Date(endedAt).getTime() : nowMs;
  const totalSec = Math.max(0, Math.floor((end - start) / 1000));
  const hrs = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
};

const parseCoordsFromText = (raw = '') => {
  const match = String(raw).match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) return { lat, lng };
  return null;
};

export default function RekhaChatWindow({
  booking,
  viewerRole = 'Patient', // 'Patient' | 'Helper' | 'Admin'
  readOnly = false,
  initialMessages = null,
  onBookingUpdated = null,
}) {
  const { token, user } = useSelector((state) => state.auth);
  const bookingId = booking?._id;
  const [messages, setMessages] = useState(initialMessages || []);
  const [chatSession, setChatSession] = useState(booking?.chatSession || { status: 'open' });
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(!initialMessages);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [jobActionBusy, setJobActionBusy] = useState('');
  const [savingVaultId, setSavingVaultId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  // Pin Location Popover
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinLabel, setPinLabel] = useState('Pickup / Hospital Gate');
  const [pinAddress, setPinAddress] = useState('');
  const [pinLat, setPinLat] = useState('');
  const [pinLng, setPinLng] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);

  // SOS Modal
  const [showSosModal, setShowSosModal] = useState(false);
  const [sosNote, setSosNote] = useState('');
  const [sosBusy, setSosBusy] = useState(false);

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  const isClosed = readOnly || chatSession?.status === 'closed' || booking?.chatSession?.status === 'closed';
  const isJobRunning = Boolean(booking?.tripTimer?.startedAt && !booking?.tripTimer?.endedAt);
  const isJobEnded = Boolean(booking?.tripTimer?.endedAt || ['service_ended', 'completed', 'closed'].includes(booking?.visitStatus));
  const helperClosed = Boolean(chatSession?.helperClosedAt || booking?.chatSession?.helperClosedAt);
  const bookerClosed = Boolean(chatSession?.bookerClosedAt || booking?.chatSession?.bookerClosedAt);
  const iAlreadyClosed = (viewerRole === 'Helper' && helperClosed) || (viewerRole === 'Patient' && bookerClosed);

  useEffect(() => {
    if (booking?.chatSession) setChatSession(booking.chatSession);
  }, [booking?.chatSession]);

  // Live ticking timer while job is running
  useEffect(() => {
    if (!isJobRunning) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isJobRunning]);

  const loadChat = useCallback(async () => {
    if (!bookingId || initialMessages) return;
    try {
      const { data } = await getRekhaBookingChat(bookingId);
      setMessages(data.messages || []);
      if (data.chatSession) setChatSession(data.chatSession);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load chat messages.');
    } finally {
      setLoading(false);
    }
  }, [bookingId, initialMessages]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  // Real-time Socket.io subscription + gentle fallback refresh
  useEffect(() => {
    if (!bookingId || readOnly || !token) return undefined;
    let socket;
    try {
      const socketUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/api\/?$/, '');
      socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        auth: { token },
      });
      socket.on('connect', () => {
        socket.emit('join_rekha_booking', bookingId);
      });
      socket.on('rekha:chat_message', (msg) => {
        if (!msg?._id || String(msg.booking) !== String(bookingId)) return;
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
      });
      socket.on('rekha:chat_message_updated', (msg) => {
        if (!msg?._id) return;
        setMessages((prev) => prev.map((m) => (m._id === msg._id ? msg : m)));
      });
      socket.on('rekha:chat_session_updated', (payload) => {
        if (payload?.chatSession) setChatSession(payload.chatSession);
        onBookingUpdated?.();
      });
      socket.on('rekha:status_update', () => onBookingUpdated?.());
      socket.on('rekha:job_accepted', () => onBookingUpdated?.());
    } catch {
      // Socket optional in test environment
    }

    const poll = window.setInterval(() => {
      loadChat();
    }, 12_000);

    return () => {
      window.clearInterval(poll);
      if (socket) {
        socket.emit('leave_rekha_booking', bookingId);
        socket.disconnect();
      }
    };
  }, [bookingId, token, readOnly, loadChat, onBookingUpdated]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const sendText = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending || isClosed) return;
    setSending(true);
    setError('');
    try {
      const { data } = await postRekhaBookingChat(bookingId, { messageType: 'text', text: text.trim() });
      setText('');
      if (data?.message) {
        setMessages((prev) => (prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const grabCurrentGps = () => {
    if (!navigator.geolocation) {
      setError('GPS is not supported in this browser. You can paste coordinates or a Google Maps link below.');
      return;
    }
    setLocatingGps(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPinLat(pos.coords.latitude.toFixed(6));
        setPinLng(pos.coords.longitude.toFixed(6));
        setLocatingGps(false);
      },
      () => {
        setError('Could not read GPS automatically. Please allow location access or paste coordinates / Google Maps link.');
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const handleAddressPaste = (val) => {
    setPinAddress(val);
    const parsed = parseCoordsFromText(val);
    if (parsed) {
      setPinLat(String(parsed.lat));
      setPinLng(String(parsed.lng));
    }
  };

  const sendLocationPin = async (e) => {
    e.preventDefault();
    const lat = Number(pinLat);
    const lng = Number(pinLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setError('Tap "Use My GPS" or enter valid Latitude & Longitude to pin a location on the map.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const { data } = await postRekhaBookingChat(bookingId, {
        messageType: 'location',
        text: pinAddress.trim() || pinLabel.trim(),
        locationPin: {
          lat,
          lng,
          label: pinLabel.trim() || 'Pinned Location',
          addressText: pinAddress.trim(),
        },
      });
      if (data?.message) {
        setMessages((prev) => (prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]));
      }
      setShowPinForm(false);
      setPinAddress('');
      setNotice('Location pin saved to chat and audit log.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not pin location.');
    } finally {
      setSending(false);
    }
  };

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isClosed) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('messageType', 'document');
      formData.append('caption', text.trim() || file.name);
      const { data } = await uploadRekhaChatFile(bookingId, formData);
      setText('');
      if (data?.message) {
        setMessages((prev) => (prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]));
      }
      setNotice(`Shared "${file.name}" securely in chat.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Only PDF, JPG, or PNG files up to 15 MB are supported.');
    } finally {
      setUploading(false);
    }
  };

  const openChatFile = async (messageId) => {
    setError('');
    try {
      const { data } = await getRekhaChatFileUrl(bookingId, messageId, true);
      if (data?.url) window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to open attachment.');
    }
  };

  const handleSaveToVault = async (messageId) => {
    setSavingVaultId(messageId);
    setError('');
    setNotice('');
    try {
      const { data } = await saveRekhaChatFileToVault(bookingId, messageId, 'Report');
      if (data?.message) {
        setMessages((prev) => prev.map((m) => (m._id === messageId ? data.message : m)));
      }
      setNotice('Document saved straight to your Oeja Vault!');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save file to Oeja Vault.');
    } finally {
      setSavingVaultId('');
    }
  };

  const handleStartJob = async () => {
    setJobActionBusy('start');
    setError('');
    setNotice('');
    try {
      await startRekhaJob(bookingId);
      setNotice('Job started! Hourly timer is now running.');
      await onBookingUpdated?.();
      await loadChat();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not start job.');
    } finally {
      setJobActionBusy('');
    }
  };

  const handleEndJob = async () => {
    setJobActionBusy('end');
    setError('');
    setNotice('');
    try {
      await endRekhaJob(bookingId);
      setNotice('Job ended! Hourly timer stopped and final bill calculated.');
      await onBookingUpdated?.();
      await loadChat();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not end job.');
    } finally {
      setJobActionBusy('');
    }
  };

  const handleConfirmClose = async () => {
    setJobActionBusy('close');
    setError('');
    setNotice('');
    try {
      const { data } = await closeRekhaBookingChat(bookingId);
      if (data?.chatSession) setChatSession(data.chatSession);
      setNotice(
        data?.fullyClosed
          ? 'Chat closed by both Helper and Booker. Preserved as a read-only audit log.'
          : 'Your closure is confirmed! Waiting for the other party to confirm.',
      );
      await onBookingUpdated?.();
      await loadChat();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not close chat.');
    } finally {
      setJobActionBusy('');
    }
  };

  const handleSendSos = async () => {
    setSosBusy(true);
    setError('');
    try {
      await triggerRekhaEmergency(bookingId, {
        called108First: true,
        description: sosNote.trim() || 'Emergency SOS triggered from Rekha live chat',
        gps: booking?.tripTimer?.lastKnownGps?.lat
          ? { lat: booking.tripTimer.lastKnownGps.lat, lng: booking.tripTimer.lastKnownGps.lng }
          : undefined,
      });
      setShowSosModal(false);
      setSosNote('');
      setNotice('Emergency alert dispatched to Oeja Safety Desk and family contact.');
      await onBookingUpdated?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to trigger emergency alert.');
    } finally {
      setSosBusy(false);
    }
  };

  const headerTitle = useMemo(
    () => booking?.hospitalName || booking?.hospital?.name || 'Oeja Rekha Visit',
    [booking],
  );

  return (
    <section className="flex flex-col overflow-hidden rounded-3xl border border-[#c8dcf2] bg-white shadow-[0_12px_40px_rgba(16,38,95,0.08)]">
      {/* ── Top Header: Title, Live Timer, 2-Button Job Controls & SOS ────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2edf8] bg-gradient-to-r from-[#10265f] via-[#0c356a] to-[#0e5a78] px-5 py-4 text-white">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-bold tracking-tight">{headerTitle}</h2>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
              isClosed ? 'bg-slate-700 text-slate-200' : isJobRunning ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-300/40' : 'bg-white/15 text-sky-100'
            }`}>
              {isClosed ? <Lock className="h-3 w-3" /> : <span className="h-2 w-2 rounded-full bg-emerald-400" />}
              {isClosed ? 'Closed (Audit Archive)' : isJobRunning ? 'Hourly Timer Running' : isJobEnded ? 'Job Ended' : 'Live Chat Open'}
            </span>
          </div>
          <p className="mt-1 text-xs text-sky-100/90">
            {booking?.pickupAddress?.locality ? `Area: ${booking.pickupAddress.locality} · ` : ''}
            {booking?.date} at {booking?.slotStart} · Expected {booking?.expectedHours || 2}h
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live Hourly Timer Pill */}
          {(isJobRunning || isJobEnded) && (
            <div className="flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-mono text-sm font-bold text-white backdrop-blur">
              <Clock className="h-4 w-4 text-emerald-300" />
              <span>{formatElapsed(booking?.tripTimer?.startedAt, booking?.tripTimer?.endedAt, nowMs)}</span>
            </div>
          )}

          {/* Helper 2-Button Timer Controls */}
          {!readOnly && viewerRole === 'Helper' && !isClosed && !isJobRunning && !isJobEnded && (
            <button
              type="button"
              disabled={Boolean(jobActionBusy)}
              onClick={handleStartJob}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {jobActionBusy === 'start' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Start Job
            </button>
          )}
          {!readOnly && viewerRole === 'Helper' && !isClosed && isJobRunning && (
            <button
              type="button"
              disabled={Boolean(jobActionBusy)}
              onClick={handleEndJob}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:opacity-60"
            >
              {jobActionBusy === 'end' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
              End Job
            </button>
          )}

          {/* Dual Close Chat Button (Helper & Booker) */}
          {!readOnly && (viewerRole === 'Helper' || viewerRole === 'Patient') && !isClosed && (
            <button
              type="button"
              disabled={Boolean(jobActionBusy) || iAlreadyClosed}
              onClick={handleConfirmClose}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                iAlreadyClosed
                  ? 'bg-white/20 text-sky-100 cursor-default'
                  : 'bg-white text-[#10265f] hover:bg-sky-50 shadow-sm'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {iAlreadyClosed ? 'You Confirmed Close' : 'Confirm & Close'}
            </button>
          )}

          {/* Compact SOS / 108 Button */}
          {!readOnly && viewerRole !== 'Admin' && (
            <button
              type="button"
              onClick={() => setShowSosModal(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-red-500"
              title="Emergency SOS / Call 108"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              SOS / 108
            </button>
          )}
        </div>
      </div>

      {/* ── Consent & Dual-Closure Status Strip ───────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5effa] bg-[#f4f9ff] px-5 py-2.5 text-xs text-[#3b5578]">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck className="h-4 w-4 text-[#0e7490]" />
          Recorded & auditable with patient consent — addresses, pinned maps & documents are saved safely in Oeja database.
        </span>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${helperClosed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200/80 text-slate-600'}`}>
            Helper {helperClosed ? 'Closed ✓' : 'Open'}
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${bookerClosed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200/80 text-slate-600'}`}>
            Booker {bookerClosed ? 'Closed ✓' : 'Open'}
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" className="mx-5 mt-3 flex items-center justify-between rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {notice && (
        <div className="mx-5 mt-3 flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* ── Message Feed ──────────────────────────────────────────────────── */}
      <div className="h-[440px] space-y-3 overflow-y-auto bg-[#f8fbff] px-5 py-4">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading live chat…
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
            <MapPin className="mb-2 h-8 w-8 text-[#4a7ab5]" />
            <p className="text-sm font-semibold text-[#10265f]">Your live Rekha chat is ready</p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Share your exact flat/house address, drop a map pin, or upload prescriptions and OPD slips right here. Everything is safely logged for your protection.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.senderRole === 'System' || msg.messageType === 'system') {
              return (
                <div key={msg._id} className="flex justify-center">
                  <div className="max-w-xl rounded-2xl border border-[#d6e6f7] bg-white px-4 py-2 text-center text-xs font-medium text-[#355276] shadow-sm">
                    {msg.text}
                  </div>
                </div>
              );
            }

            const isMine = !readOnly && (
              String(msg.senderUser) === String(user?._id)
              || msg.senderRole === viewerRole
            );
            const hasFile = Boolean(msg.attachmentFileKey || msg.attachmentUrl);
            const isLocation = msg.messageType === 'location' && msg.locationPin;

            return (
              <div key={msg._id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                <span className="mb-1 px-1 text-[11px] font-semibold text-slate-500">
                  {msg.senderName || msg.senderRole} · {msg.senderRole} · {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <div className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                  isMine
                    ? 'rounded-tr-sm bg-[#0047ab] text-white'
                    : 'rounded-tl-sm border border-[#d9e7f6] bg-white text-slate-800'
                }`}>
                  {/* Map Pin Card */}
                  {isLocation && (
                    <div className={`mb-2 rounded-xl p-3 ${isMine ? 'bg-white/15 text-white' : 'bg-[#eef6ff] text-[#10265f]'}`}>
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <MapPin className="h-4 w-4 shrink-0 text-rose-400" />
                        <span>{msg.locationPin.label || 'Pinned Location'}</span>
                      </div>
                      {msg.locationPin.addressText && (
                        <p className="mt-1 text-xs opacity-90">{msg.locationPin.addressText}</p>
                      )}
                      <p className="mt-1 font-mono text-[11px] opacity-80">
                        {Number(msg.locationPin.lat).toFixed(5)}, {Number(msg.locationPin.lng).toFixed(5)}
                      </p>
                      <a
                        href={msg.locationPin.mapUrl || `https://www.google.com/maps?q=${msg.locationPin.lat},${msg.locationPin.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                          isMine ? 'bg-white text-[#0047ab]' : 'bg-[#0047ab] text-white'
                        }`}
                      >
                        <Navigation className="h-3 w-3" /> Open in Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  {/* Document / Photo Card */}
                  {hasFile && (
                    <div className={`mb-2 rounded-xl p-3 ${isMine ? 'bg-white/15 text-white' : 'bg-slate-50 text-slate-800 border border-slate-200'}`}>
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0" />
                        <span className="truncate text-xs font-bold">{msg.attachmentName || 'Shared Document'}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openChatFile(msg._id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                            isMine ? 'bg-white text-[#0047ab]' : 'bg-[#0047ab] text-white'
                          }`}
                        >
                          Open File <ExternalLink className="h-3 w-3" />
                        </button>
                        {viewerRole === 'Patient' && !readOnly && (
                          msg.savedToVault ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                              <Check className="h-3.5 w-3.5" /> Saved in Vault
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={savingVaultId === msg._id}
                              onClick={() => handleSaveToVault(msg._id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                            >
                              {savingVaultId === msg._id ? <Loader2 className="h-3 w-3 animate-spin" /> : <FolderHeart className="h-3.5 w-3.5" />}
                              Save to Oeja Vault
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Message Text */}
                  {msg.text && !isLocation && <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* ── Pin Location Popover Panel ────────────────────────────────────── */}
      {showPinForm && !isClosed && (
        <form onSubmit={sendLocationPin} className="border-t border-[#d8e7f7] bg-[#eef6ff] px-5 py-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#10265f]">
              <MapPin className="h-4 w-4 text-rose-600" /> Pin Location to Chat (Saved for Audit)
            </h3>
            <button type="button" onClick={() => setShowPinForm(false)} className="text-slate-500 hover:text-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              placeholder="Label (e.g., Home Gate / Hospital OPD)"
              className="rounded-xl border border-[#c3d8ef] bg-white px-3 py-2 text-xs text-slate-800"
            />
            <button
              type="button"
              disabled={locatingGps}
              onClick={grabCurrentGps}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0e7490] px-3 py-2 text-xs font-bold text-white hover:bg-[#0c627a] disabled:opacity-60"
            >
              {locatingGps ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
              Use My Current GPS Location
            </button>
            <input
              type="text"
              value={pinAddress}
              onChange={(e) => handleAddressPaste(e.target.value)}
              placeholder="Full address / flat # / landmark (or paste Google Maps link)"
              className="rounded-xl border border-[#c3d8ef] bg-white px-3 py-2 text-xs text-slate-800 sm:col-span-2"
            />
            <input
              type="number"
              step="any"
              value={pinLat}
              onChange={(e) => setPinLat(e.target.value)}
              placeholder="Latitude (e.g., 28.5672)"
              className="rounded-xl border border-[#c3d8ef] bg-white px-3 py-2 text-xs text-slate-800"
              required
            />
            <input
              type="number"
              step="any"
              value={pinLng}
              onChange={(e) => setPinLng(e.target.value)}
              placeholder="Longitude (e.g., 77.2100)"
              className="rounded-xl border border-[#c3d8ef] bg-white px-3 py-2 text-xs text-slate-800"
              required
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowPinForm(false)} className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600">
              Cancel
            </button>
            <button type="submit" disabled={sending} className="rounded-xl bg-[#0047ab] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#003a8c]">
              Drop Pin in Chat
            </button>
          </div>
        </form>
      )}

      {/* ── Bottom Composer (or Read-Only Archive Banner) ─────────────────── */}
      {isClosed ? (
        <div className="flex items-center justify-center gap-2 border-t border-[#e2edf8] bg-slate-100 px-5 py-3.5 text-xs font-semibold text-slate-600">
          <Lock className="h-4 w-4" />
          {readOnly
            ? 'Read-Only Admin Audit View — all messages, pinned locations & shared documents are preserved.'
            : 'This chat session is closed by both Helper and Booker. Preserved read-only in your Booking History.'}
        </div>
      ) : (
        <form onSubmit={sendText} className="flex items-center gap-2 border-t border-[#e2edf8] bg-white px-4 py-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/jpeg,image/png"
            className="hidden"
            onChange={handleFileSelected}
          />
          <button
            type="button"
            onClick={() => setShowPinForm((v) => !v)}
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#c8dcf2] bg-[#f3f8ff] px-3 text-xs font-bold text-[#0047ab] transition hover:bg-[#e5f0ff]"
            title="Share Location Pin"
          >
            <MapPin className="h-4 w-4 text-rose-500" />
            <span className="hidden sm:inline">Pin Map</span>
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#c8dcf2] bg-[#f3f8ff] px-3 text-xs font-bold text-[#0047ab] transition hover:bg-[#e5f0ff] disabled:opacity-60"
            title="Upload Address, Prescription, Slip or Photo (PDF/JPG/PNG)"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
            <span className="hidden sm:inline">Attach</span>
          </button>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type address, hospital gate, instructions, or message…"
            className="h-10 flex-1 rounded-xl border border-[#d2e2f3] bg-[#f8fbff] px-3.5 text-sm text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0047ab] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#003a8c] disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send
          </button>
        </form>
      )}

      {/* ── Emergency SOS / Call 108 Modal ────────────────────────────────── */}
      {showSosModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-bold text-red-700">
                <AlertTriangle className="h-5 w-5" /> Emergency Support (108 First)
              </h3>
              <button type="button" onClick={() => setShowSosModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              In any medical emergency, please call ambulance helpline <strong>108</strong> immediately, then alert Oeja Safety Ops.
            </p>
            <a
              href="tel:108"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-red-700"
            >
              <PhoneCall className="h-4 w-4" /> Step 1: Call 108 Ambulance Now
            </a>
            <textarea
              rows={2}
              value={sosNote}
              onChange={(e) => setSosNote(e.target.value)}
              placeholder="Optional note (location, floor, emergency details)…"
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowSosModal(false)} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600">
                Cancel
              </button>
              <button
                type="button"
                disabled={sosBusy}
                onClick={handleSendSos}
                className="rounded-xl bg-[#10265f] px-4 py-2 text-sm font-bold text-white hover:bg-[#0b1c47] disabled:opacity-60"
              >
                {sosBusy ? 'Alerting…' : 'Step 2: Alert Oeja Safety Desk'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
