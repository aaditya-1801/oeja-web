import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { io } from 'socket.io-client';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FolderHeart,
  Loader2,
  Lock,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Paperclip,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Play,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  closeRekhaBookingChat,
  confirmRekhaTaskClosure,
  disputeRekhaTaskClosure,
  fetchRekhaCallRecordingBlob,
  getRekhaBookingChat,
  getRekhaChatFileUrl,
  postRekhaBookingChat,
  saveRekhaChatFileToVault,
  triggerRekhaEmergency,
  uploadRekhaCallRecording,
  uploadRekhaChatFile,
} from '../../services/rekha.service';
import { endRekhaJob, startRekhaJob } from '../../services/helper.service';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const getIceServers = () => {
  try {
    const raw = import.meta.env.VITE_WEBRTC_ICE_SERVERS_JSON;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Fall back to default public STUN servers
  }
  return DEFAULT_ICE_SERVERS;
};

const playConsentBeep = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
    window.setTimeout(() => ctx.close().catch(() => {}), 400);
  } catch {
    // Non-fatal in headless/test environments
  }
};

const formatCallDuration = (seconds = 0) => {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const rem = String(s % 60).padStart(2, '0');
  return `${m}:${rem}`;
};

const formatRupees = (paise) => (Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '—');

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
  const [assignedHelper, setAssignedHelper] = useState(() => booking?.helper?.name ? booking.helper : (booking?.selectedHelper?.name ? booking.selectedHelper : null));
  const [liveVisitStatus, setLiveVisitStatus] = useState(booking?.visitStatus || 'unassigned');
  const [liveJobClosure, setLiveJobClosure] = useState(booking?.jobClosure || null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(!initialMessages);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [jobActionBusy, setJobActionBusy] = useState('');
  const [savingVaultId, setSavingVaultId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  // Task Closure Confirmation / Dispute Modal (Booker)
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [closureBusy, setClosureBusy] = useState('');

  // In-Chat Internet Voice Call (WebRTC P2P + Encrypted Audit Recording)
  const [callState, setCallState] = useState('idle'); // idle | calling | incoming | active | uploading
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCallId, setActiveCallId] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [playingAudioMap, setPlayingAudioMap] = useState({}); // { [messageId]: { url, loading } }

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
  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioContextRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const callMetaRef = useRef({ callId: '', startedAt: null, callerConsentedAt: null, calleeConsentedAt: null, isCaller: false });
  const playingUrlsRef = useRef([]);

  const isClosed = readOnly || chatSession?.status === 'closed' || booking?.chatSession?.status === 'closed';
  const effectiveVisitStatus = liveVisitStatus || booking?.visitStatus || 'unassigned';
  const isJobRunning = Boolean(booking?.tripTimer?.startedAt && !booking?.tripTimer?.endedAt && effectiveVisitStatus !== 'pending_closure_confirmation');
  const isPendingClosure = effectiveVisitStatus === 'pending_closure_confirmation';
  const isClosureDisputed = effectiveVisitStatus === 'closure_disputed';
  const isJobEnded = Boolean(booking?.tripTimer?.endedAt || ['pending_closure_confirmation', 'closure_disputed', 'service_ended', 'completed', 'closed'].includes(effectiveVisitStatus));
  const helperClosed = Boolean(chatSession?.helperClosedAt || booking?.chatSession?.helperClosedAt);
  const bookerClosed = Boolean(chatSession?.bookerClosedAt || booking?.chatSession?.bookerClosedAt);
  const iAlreadyClosed = (viewerRole === 'Helper' && helperClosed) || (viewerRole === 'Patient' && bookerClosed);
  const canStartVoiceCall = !readOnly && !isClosed && (viewerRole === 'Patient' || viewerRole === 'Helper') && Boolean(booking?.helper || assignedHelper);

  useEffect(() => {
    if (booking?.chatSession) setChatSession(booking.chatSession);
    if (booking?.visitStatus) setLiveVisitStatus(booking.visitStatus);
    if (booking?.jobClosure) setLiveJobClosure(booking.jobClosure);
    if (booking?.helper?.name) setAssignedHelper(booking.helper);
    else if (booking?.selectedHelper?.name) setAssignedHelper(booking.selectedHelper);
  }, [booking]);

  // Cleanup any decrypted audio object URLs on unmount
  useEffect(() => () => {
    playingUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    playingUrlsRef.current = [];
  }, []);

  // Tick active voice call duration
  useEffect(() => {
    if (callState !== 'active') return undefined;
    const id = window.setInterval(() => setCallSeconds((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [callState]);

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
      if (data.assignedHelper) setAssignedHelper(data.assignedHelper);
      if (data.visitStatus) setLiveVisitStatus(data.visitStatus);
      if (data.jobClosure) setLiveJobClosure(data.jobClosure);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load chat messages.');
    } finally {
      setLoading(false);
    }
  }, [bookingId, initialMessages]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  const cleanupWebRtc = useCallback(() => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch { /* ignore */ }
    mediaRecorderRef.current = null;
    try {
      pcRef.current?.close();
    } catch { /* ignore */ }
    pcRef.current = null;
    try {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch { /* ignore */ }
    localStreamRef.current = null;
    try {
      audioContextRef.current?.close();
    } catch { /* ignore */ }
    audioContextRef.current = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    setIsMuted(false);
  }, []);

  const startMixedRecording = useCallback((localStream, remoteStream) => {
    try {
      if (typeof MediaRecorder === 'undefined') return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      let streamToRecord = localStream;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const dest = ctx.createMediaStreamDestination();
        if (localStream?.getAudioTracks().length) {
          ctx.createMediaStreamSource(localStream).connect(dest);
        }
        if (remoteStream?.getAudioTracks().length) {
          ctx.createMediaStreamSource(remoteStream).connect(dest);
        }
        audioContextRef.current = ctx;
        streamToRecord = dest.stream;
      }
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(streamToRecord, { mimeType }) : new MediaRecorder(streamToRecord);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.start(1000);
      mediaRecorderRef.current = recorder;
    } catch {
      // Recording best-effort if browser lacks MediaRecorder
    }
  }, []);

  const stopRecordingAndUpload = useCallback(async ({ status = 'completed', shouldUpload = true } = {}) => {
    const meta = { ...callMetaRef.current };
    const recorder = mediaRecorderRef.current;

    const blobPromise = new Promise((resolve) => {
      if (!recorder || recorder.state === 'inactive') {
        const existing = recordedChunksRef.current;
        resolve(existing.length > 0 ? new Blob(existing, { type: recorder?.mimeType || 'audio/webm' }) : null);
        return;
      }
      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        resolve(chunks.length > 0 ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null);
      };
      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });

    const audioBlob = await blobPromise;
    recordedChunksRef.current = [];
    cleanupWebRtc();

    if (!shouldUpload || !meta.callId) {
      setCallState('idle');
      setActiveCallId('');
      setCallSeconds(0);
      return;
    }

    setCallState('uploading');
    try {
      const endedAt = new Date();
      const startedAt = meta.startedAt ? new Date(meta.startedAt) : endedAt;
      const durationSeconds = Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000));
      const formData = new FormData();
      formData.append('callId', meta.callId);
      formData.append('status', status);
      formData.append('startedAt', startedAt.toISOString());
      formData.append('endedAt', endedAt.toISOString());
      formData.append('durationSeconds', String(durationSeconds));
      if (meta.callerConsentedAt) formData.append('callerConsentedAt', meta.callerConsentedAt);
      if (meta.calleeConsentedAt) formData.append('calleeConsentedAt', meta.calleeConsentedAt);
      if (audioBlob && audioBlob.size > 0) {
        formData.append('audio', audioBlob, `rekha-call-${meta.callId}.webm`);
        formData.append('mimeType', audioBlob.type || 'audio/webm');
      }
      const { data } = await uploadRekhaCallRecording(bookingId, formData);
      if (data?.message) {
        setMessages((prev) => (prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]));
      }
      setNotice(
        status === 'completed'
          ? 'Voice call ended. Recording AES-256-GCM encrypted & archived in chat for audit.'
          : 'Call log saved in chat for audit.',
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Call ended, but uploading the encrypted audit recording failed.');
    } finally {
      callMetaRef.current = { callId: '', startedAt: null, callerConsentedAt: null, calleeConsentedAt: null, isCaller: false };
      setCallState('idle');
      setActiveCallId('');
      setCallSeconds(0);
    }
  }, [bookingId, cleanupWebRtc]);

  const createPeerConnection = useCallback((callId, localStream) => {
    const pc = new RTCPeerConnection({ iceServers: getIceServers() });
    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('rekha:call:ice', { bookingId, callId, candidate: event.candidate });
      }
    };
    pc.ontrack = (event) => {
      const remoteStream = event.streams?.[0];
      if (remoteStream && remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play?.().catch(() => {});
      }
      if (remoteStream && callMetaRef.current.isCaller && !mediaRecorderRef.current) {
        startMixedRecording(localStream, remoteStream);
      }
    };
    pcRef.current = pc;
    return pc;
  }, [bookingId, startMixedRecording]);

  const handleStartVoiceCall = async () => {
    if (!canStartVoiceCall || callState !== 'idle') return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      setError('Internet voice calling requires microphone & WebRTC support in your browser.');
      return;
    }
    setError('');
    setNotice('');
    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = localStream;
      const callId = `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const nowIso = new Date().toISOString();
      callMetaRef.current = {
        callId,
        startedAt: nowIso,
        callerConsentedAt: nowIso,
        calleeConsentedAt: null,
        isCaller: true,
      };
      setActiveCallId(callId);
      setCallSeconds(0);
      setCallState('calling');

      const pc = createPeerConnection(callId, localStream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const myName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || viewerRole;
      socketRef.current?.emit('rekha:call:initiate', {
        bookingId,
        callId,
        callerName: myName,
        offer,
      });
    } catch (err) {
      cleanupWebRtc();
      setCallState('idle');
      setError(err.message || 'Microphone permission is required to place an internet voice call.');
    }
  };

  const handleAcceptIncomingCall = async () => {
    if (!incomingCall) return;
    setError('');
    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = localStream;
      const nowIso = new Date().toISOString();
      callMetaRef.current = {
        callId: incomingCall.callId,
        startedAt: nowIso,
        callerConsentedAt: incomingCall.initiatedAt || nowIso,
        calleeConsentedAt: nowIso,
        isCaller: false,
      };
      setActiveCallId(incomingCall.callId);
      setCallSeconds(0);
      const pc = createPeerConnection(incomingCall.callId, localStream);
      if (incomingCall.offer) {
        await pc.setRemoteDescription(new RTCSessionDescription(incomingCall.offer));
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socketRef.current?.emit('rekha:call:accept', {
        bookingId,
        callId: incomingCall.callId,
        callerUserId: incomingCall.callerUserId,
        answer,
        calleeConsentedAt: nowIso,
      });
      setIncomingCall(null);
      setCallState('active');
      playConsentBeep();
    } catch (err) {
      cleanupWebRtc();
      setCallState('idle');
      setIncomingCall(null);
      setError(err.message || 'Unable to accept voice call. Please allow microphone access.');
    }
  };

  const handleRejectIncomingCall = () => {
    if (!incomingCall) return;
    socketRef.current?.emit('rekha:call:reject', {
      bookingId,
      callId: incomingCall.callId,
      callerUserId: incomingCall.callerUserId,
      reason: 'declined',
    });
    setIncomingCall(null);
    setCallState('idle');
  };

  const handleEndVoiceCall = async () => {
    const cid = activeCallId || callMetaRef.current.callId;
    const wasCallingOnly = callState === 'calling';
    socketRef.current?.emit('rekha:call:end', {
      bookingId,
      callId: cid,
      durationSeconds: callSeconds,
      reason: wasCallingOnly ? 'missed' : 'hangup',
    });
    await stopRecordingAndUpload({
      status: wasCallingOnly ? 'missed' : 'completed',
      shouldUpload: callMetaRef.current.isCaller,
    });
  };

  const handleToggleMute = () => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const nextMuted = !isMuted;
    tracks.forEach((t) => { t.enabled = !nextMuted; });
    setIsMuted(nextMuted);
  };

  const handlePlayEncryptedCall = async (messageId) => {
    if (playingAudioMap[messageId]?.url) return;
    setPlayingAudioMap((prev) => ({ ...prev, [messageId]: { loading: true, url: '' } }));
    setError('');
    try {
      const { data: blob } = await fetchRekhaCallRecordingBlob(bookingId, messageId);
      const url = URL.createObjectURL(blob);
      playingUrlsRef.current.push(url);
      setPlayingAudioMap((prev) => ({ ...prev, [messageId]: { loading: false, url } }));
    } catch (err) {
      setPlayingAudioMap((prev) => ({ ...prev, [messageId]: { loading: false, url: '' } }));
      setError(err.response?.data?.message || 'Unable to decrypt and stream call recording.');
    }
  };

  // Real-time Socket.io subscription + WebRTC signaling + gentle fallback refresh
  useEffect(() => {
    if (!bookingId || readOnly || !token) return undefined;
    let socket;
    try {
      const socketUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/api\/?$/, '');
      socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        auth: { token },
      });
      socketRef.current = socket;
      socket.on('connect', () => {
        if (user?._id) socket.emit('join', String(user._id));
        socket.emit('join_rekha_booking', bookingId);
      });
      socket.on('rekha:chat_message', (msg) => {
        if (!msg?._id || String(msg.booking) !== String(bookingId)) return;
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
        if (msg.messageType === 'helper_identity' && msg.helperIdentity) {
          setAssignedHelper(msg.helperIdentity);
        }
      });
      socket.on('rekha:chat_message_updated', (msg) => {
        if (!msg?._id) return;
        setMessages((prev) => prev.map((m) => (m._id === msg._id ? msg : m)));
      });
      socket.on('rekha:chat_session_updated', (payload) => {
        if (payload?.chatSession) setChatSession(payload.chatSession);
        if (payload?.visitStatus) setLiveVisitStatus(payload.visitStatus);
        onBookingUpdated?.();
      });
      socket.on('rekha:closure_requested', (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        setLiveVisitStatus('pending_closure_confirmation');
        setLiveJobClosure((prev) => ({ ...(prev || {}), autoCloseAt: payload.autoCloseAt, requestedAt: new Date().toISOString() }));
        onBookingUpdated?.();
      });
      socket.on('rekha:closure_confirmed', (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        setLiveVisitStatus(payload.visitStatus || 'service_ended');
        onBookingUpdated?.();
      });
      socket.on('rekha:closure_disputed', (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        setLiveVisitStatus('closure_disputed');
        setLiveJobClosure((prev) => ({ ...(prev || {}), disputeReason: payload.disputeReason }));
        onBookingUpdated?.();
      });
      socket.on('rekha:status_update', () => onBookingUpdated?.());
      socket.on('rekha:job_accepted', () => {
        onBookingUpdated?.();
        loadChat();
      });

      // WebRTC Signaling listeners
      socket.on('rekha:call:incoming', (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        if (String(payload?.callerUserId) === String(user?._id)) return;
        setIncomingCall(payload);
        setCallState('incoming');
        playConsentBeep();
      });
      socket.on('rekha:call:accepted', async (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        if (payload?.answer && pcRef.current) {
          try {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.answer));
            callMetaRef.current.calleeConsentedAt = payload.calleeConsentedAt || new Date().toISOString();
            callMetaRef.current.startedAt = new Date().toISOString();
            setCallState('active');
            playConsentBeep();
            if (localStreamRef.current && !mediaRecorderRef.current) {
              startMixedRecording(localStreamRef.current, remoteAudioRef.current?.srcObject || null);
            }
          } catch { /* ignore */ }
        }
      });
      socket.on('rekha:call:rejected', (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        stopRecordingAndUpload({ status: 'declined', shouldUpload: callMetaRef.current.isCaller });
      });
      socket.on('rekha:call:ice', async (payload) => {
        if (String(payload?.bookingId) !== String(bookingId) || !payload?.candidate || !pcRef.current) return;
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch { /* ignore */ }
      });
      socket.on('rekha:call:ended', (payload) => {
        if (String(payload?.bookingId) !== String(bookingId)) return;
        stopRecordingAndUpload({
          status: payload?.reason === 'missed' ? 'missed' : 'completed',
          shouldUpload: callMetaRef.current.isCaller,
        });
      });
    } catch {
      // Socket optional in test environment
    }

    const poll = window.setInterval(() => {
      loadChat();
    }, 12_000);

    return () => {
      window.clearInterval(poll);
      cleanupWebRtc();
      if (socket) {
        socket.emit('leave_rekha_booking', bookingId);
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [bookingId, token, readOnly, user?._id, loadChat, onBookingUpdated, cleanupWebRtc, startMixedRecording, stopRecordingAndUpload]);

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
      setLiveVisitStatus('pending_closure_confirmation');
      setNotice('Job ended & billing timer frozen! Alert sent to Booker to confirm task closure (auto-confirms in 24h).');
      await onBookingUpdated?.();
      await loadChat();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not end job.');
    } finally {
      setJobActionBusy('');
    }
  };

  const handleConfirmTaskClosure = async () => {
    setClosureBusy('confirm');
    setError('');
    setNotice('');
    try {
      await confirmRekhaTaskClosure(bookingId);
      setLiveVisitStatus('service_ended');
      setNotice('Task closure confirmed! Trip Protection Cover is now OFF and your final bill is finalized.');
      await onBookingUpdated?.();
      await loadChat();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not confirm task closure.');
    } finally {
      setClosureBusy('');
    }
  };

  const handleDisputeTaskClosure = async (e) => {
    e.preventDefault();
    if (!disputeReason.trim()) {
      setError('Please describe the issue before submitting a dispute.');
      return;
    }
    setClosureBusy('dispute');
    setError('');
    try {
      await disputeRekhaTaskClosure(bookingId, { reason: disputeReason.trim() });
      setLiveVisitStatus('closure_disputed');
      setShowDisputeModal(false);
      setDisputeReason('');
      setNotice('Closure dispute submitted. Auto-closure is paused and Oeja Ops Desk has been alerted.');
      await onBookingUpdated?.();
      await loadChat();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not submit closure dispute.');
    } finally {
      setClosureBusy('');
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
              isClosed
                ? 'bg-slate-700 text-slate-200'
                : isClosureDisputed
                  ? 'bg-red-500/30 text-red-100 ring-1 ring-red-300/50'
                  : isPendingClosure
                    ? 'bg-amber-400/25 text-amber-100 ring-1 ring-amber-300/50'
                    : isJobRunning
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-300/40'
                      : 'bg-white/15 text-sky-100'
            }`}>
              {isClosed ? <Lock className="h-3 w-3" /> : <span className="h-2 w-2 rounded-full bg-emerald-400" />}
              {isClosed
                ? 'Closed (Audit Archive)'
                : isClosureDisputed
                  ? 'Closure Disputed'
                  : isPendingClosure
                    ? 'Awaiting Closure Confirmation'
                    : isJobRunning
                      ? 'Hourly Timer Running'
                      : isJobEnded
                        ? 'Job Completed'
                        : 'Live Chat Open'}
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

          {/* Internet Voice Call Button (WebRTC + AES-256-GCM Audit Recording) */}
          {canStartVoiceCall && callState === 'idle' && (
            <button
              type="button"
              onClick={handleStartVoiceCall}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-400"
              title="Internet Voice Call (Recorded & AES-256-GCM Encrypted for Audit)"
            >
              <Phone className="h-3.5 w-3.5" />
              Voice Call
            </button>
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

      {/* Hidden remote audio player for live WebRTC voice call */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* ── Verified Helper Photo & Oeja ID Banner (Always Visible in Chat) ── */}
      {assignedHelper && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe9f7] bg-white px-5 py-3">
          <div className="flex items-center gap-3">
            {assignedHelper.photoUrl ? (
              <img
                src={assignedHelper.photoUrl}
                alt={assignedHelper.name}
                className="h-11 w-11 rounded-full object-cover ring-2 ring-emerald-300"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#10265f] text-xs font-bold text-white ring-2 ring-emerald-300">
                {(assignedHelper.name || 'RH').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[#07112e]">{assignedHelper.name}</span>
                <span className="rounded-md bg-[#eaf3ff] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0047ab]">
                  {assignedHelper.helperCode || 'OEJA-RKH-VERIFIED'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {[
                  assignedHelper.gender || null,
                  assignedHelper.age ? `${assignedHelper.age} yrs` : null,
                  assignedHelper.locality || assignedHelper.city || null,
                ].filter(Boolean).join(' · ') || 'Verified Oeja Rekha Companion'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              <BadgeCheck className="h-3.5 w-3.5" /> KYC Verified
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-[#0047ab] ring-1 ring-sky-200">
              <ShieldCheck className="h-3.5 w-3.5" /> Police Verified
            </span>
          </div>
        </div>
      )}

      {/* ── Incoming / Active WebRTC Voice Call Control Bar ────────────────── */}
      {callState === 'incoming' && incomingCall && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-300 bg-teal-50 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 animate-pulse items-center justify-center rounded-full bg-teal-600 text-white">
              <PhoneIncoming className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-teal-950">Incoming Internet Voice Call from {incomingCall.callerName}</p>
              <p className="text-xs text-teal-800">
                This call will be recorded &amp; AES-256-GCM encrypted in chat for safety &amp; audit (DPDP Act 2023).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRejectIncomingCall}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500"
            >
              <PhoneOff className="h-3.5 w-3.5" /> Decline
            </button>
            <button
              type="button"
              onClick={handleAcceptIncomingCall}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <Phone className="h-3.5 w-3.5" /> Accept &amp; Consent
            </button>
          </div>
        </div>
      )}

      {(callState === 'calling' || callState === 'active' || callState === 'uploading') && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-300 bg-[#07112e] px-5 py-3 text-white">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-2.5 w-2.5 animate-ping rounded-full bg-red-500" />
            <div>
              <p className="text-xs font-bold tracking-wide">
                {callState === 'calling'
                  ? 'Ringing over Internet (WebRTC)…'
                  : callState === 'uploading'
                    ? 'Encrypting & archiving call recording (AES-256-GCM)…'
                    : `Connected · ${formatCallDuration(callSeconds)} · Recording Encrypted`}
              </p>
              <p className="text-[11px] text-sky-200/90">
                Personal phone numbers stay hidden · Saved encrypted in chat for audit
              </p>
            </div>
          </div>
          {callState !== 'uploading' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                  isMuted ? 'bg-amber-400 text-slate-950' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {isMuted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={handleEndVoiceCall}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-500"
              >
                <PhoneOff className="h-3.5 w-3.5" /> End Call
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Two-Step Job Closure Confirmation Alert Banner ────────────────── */}
      {isPendingClosure && (
        <div role="alert" className="border-b border-amber-300 bg-amber-50 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-2xl">
              <p className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                {viewerRole === 'Patient'
                  ? 'Action Required: Helper Ended Job — Please Confirm Task Closure'
                  : 'Job Ended — Waiting for Booker Confirmation'}
              </p>
              <p className="mt-1 text-xs text-amber-900">
                Billing timer is frozen at <strong>{booking?.tripTimer?.elapsedMinutes || booking?.finalBill?.actualMinutes || 0} mins</strong>
                {booking?.finalBill?.totalAmountPaise ? ` · Final Bill: ${formatRupees(booking.finalBill.totalAmountPaise)}` : ''}.
                {liveJobClosure?.autoCloseAt
                  ? ` Auto-confirms after 24 hours (${new Date(liveJobClosure.autoCloseAt).toLocaleString()}) if no issue is reported.`
                  : ' Auto-confirms after 24 hours if no issue is reported.'}
              </p>
            </div>
            {viewerRole === 'Patient' && !readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(closureBusy)}
                  onClick={handleConfirmTaskClosure}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-60"
                >
                  {closureBusy === 'confirm' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Confirm Task Closure
                </button>
                <button
                  type="button"
                  disabled={Boolean(closureBusy)}
                  onClick={() => setShowDisputeModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  Report Issue / Not Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {isClosureDisputed && (
        <div role="alert" className="border-b border-red-300 bg-red-50 px-5 py-3 text-xs text-red-900">
          <strong>Task Closure Disputed:</strong> {liveJobClosure?.disputeReason || 'Booker reported an issue.'} Auto-closure is paused and Oeja Ops Desk has been notified to review the chat &amp; encrypted call audit trail.
        </div>
      )}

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
            if (msg.messageType === 'helper_identity' && msg.helperIdentity) {
              const h = msg.helperIdentity;
              const hInitials = (h.name || 'RH').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
              return (
                <div key={msg._id} className="flex justify-center">
                  <div className="w-full max-w-md rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center gap-3">
                      {h.photoUrl ? (
                        <img src={h.photoUrl} alt={h.name} className="h-12 w-12 rounded-full object-cover ring-2 ring-emerald-300" />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#10265f] text-sm font-bold text-white ring-2 ring-emerald-300">
                          {hInitials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Verified Rekha Helper Identity</p>
                        <p className="truncate text-sm font-bold text-[#07112e]">{h.name}</p>
                        <p className="font-mono text-xs font-bold text-[#0047ab]">ID: {h.helperCode}</p>
                        <p className="text-[11px] text-slate-500">
                          {[h.gender || null, h.age ? `${h.age} yrs` : null, h.locality || h.city || null].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        <BadgeCheck className="h-3 w-3" /> KYC Verified
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#0047ab]">
                        <ShieldCheck className="h-3 w-3" /> Police Verified
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            if (msg.messageType === 'call_recording' && msg.callRecording) {
              const rec = msg.callRecording;
              const audioState = playingAudioMap[msg._id];
              return (
                <div key={msg._id} className="flex justify-center">
                  <div className="w-full max-w-lg rounded-2xl border border-[#c6dcf2] bg-white p-3.5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eaf3ff] text-[#0047ab]">
                          <PhoneCall className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-xs font-bold text-[#07112e]">
                            Internet Voice Call · {rec.status === 'completed' ? formatCallDuration(rec.durationSeconds) : rec.status}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {msg.senderName} · {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        <Lock className="h-3 w-3" /> AES-256-GCM Encrypted
                      </span>
                    </div>
                    {rec.encryption?.sha256 && (
                      <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                        Audit SHA-256: {rec.encryption.sha256.slice(0, 16)}…
                      </p>
                    )}
                    {rec.recordingObjectKey && (
                      <div className="mt-2.5">
                        {audioState?.url ? (
                          <audio controls src={audioState.url} className="h-9 w-full" />
                        ) : (
                          <button
                            type="button"
                            disabled={audioState?.loading}
                            onClick={() => handlePlayEncryptedCall(msg._id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0047ab] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#003a8c] disabled:opacity-60"
                          >
                            {audioState?.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
                            {audioState?.loading ? 'Decrypting…' : 'Decrypt & Play Audit Recording'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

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

      {/* ── Closure Dispute Modal (Booker) ────────────────────────────────── */}
      {showDisputeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form onSubmit={handleDisputeTaskClosure} className="w-full max-w-md rounded-3xl border border-amber-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-bold text-red-700">
                <AlertTriangle className="h-5 w-5" /> Report Issue / Dispute Closure
              </h3>
              <button type="button" onClick={() => setShowDisputeModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Submitting a dispute pauses the 24-hour auto-confirmation and alerts Oeja Ops Desk with the full chat &amp; encrypted call audit log.
            </p>
            <textarea
              rows={3}
              required
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Explain what went wrong (e.g., helper ended job early before drop-off, billing mismatch)…"
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-red-400"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowDisputeModal(false)} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                disabled={closureBusy === 'dispute'}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {closureBusy === 'dispute' ? 'Submitting…' : 'Submit Dispute & Alert Ops'}
              </button>
            </div>
          </form>
        </div>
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
