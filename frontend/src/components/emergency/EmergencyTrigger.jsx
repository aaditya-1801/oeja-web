import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { io } from 'socket.io-client';
import { createPortal } from 'react-dom';
import api from '../../services/api';
import { AlertTriangle, Loader2, MapPin, ShieldAlert, X } from 'lucide-react';

const STATUS_TEXT = {
    Created: 'Searching for nearby volunteers',
    Matched: 'Searching for nearby volunteers',
    Notified: 'Volunteers notified',
    Escalated: 'Escalation in progress',
    Accepted: 'Volunteer accepted',
    Closed: 'Emergency closed',
};

const buildSocketBaseUrl = () => {
    const apiBase = import.meta.env.VITE_API_URL || '/api';
    return apiBase.replace(/\/api\/?$/, '');
};

const createIdempotencyKey = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const EmergencyTrigger = ({ className = '', fullWidth = false, showServiceDisclaimer = false }) => {
    const { isAuthenticated, user, role, token } = useSelector((state) => state.auth);
    const [isOpen, setIsOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [cooldownUntil, setCooldownUntil] = useState(0);

    const [coords, setCoords] = useState(null);
    const [resolvedAddress, setResolvedAddress] = useState('');
    const [manualAddress, setManualAddress] = useState('');
    const [medicalSummary, setMedicalSummary] = useState('');
    const [guestName, setGuestName] = useState('');
    const [guestPhone, setGuestPhone] = useState('');

    const [statusInfo, setStatusInfo] = useState(null);

    const socketRef = useRef(null);
    const pollRef = useRef(null);

    const cooldownActive = useMemo(() => Date.now() < cooldownUntil, [cooldownUntil]);

    const triggerLabel = role === 'Volunteer' ? 'Report Nearby Emergency' : 'Emergency Help Now';

    const openModal = () => {
        setIsOpen(true);
        setError('');
    };

    const closeModal = () => {
        setIsOpen(false);
    };

    const resetLiveStatus = () => {
        if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
        }
        if (socketRef.current) {
            socketRef.current.disconnect();
            socketRef.current = null;
        }
    };

    useEffect(() => {
        return () => resetLiveStatus();
    }, []);

    useEffect(() => {
        if (!isOpen || coords) return;

        if (!navigator.geolocation) {
            setError('Geolocation is not supported. Please fill address manually.');
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const latitude = position.coords.latitude;
                const longitude = position.coords.longitude;
                setCoords({ latitude, longitude });
                setResolvedAddress(`Approximate location: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            },
            () => {
                setError('Location access denied. Please provide manual address to continue.');
            },
            { enableHighAccuracy: true, timeout: 12000 }
        );
    }, [isOpen, coords]);

    const startStatusTracking = (emergencyId, trackingKey) => {
        resetLiveStatus();

        if (isAuthenticated && user?._id) {
            const socket = io(buildSocketBaseUrl(), {
                transports: ['websocket', 'polling'],
                auth: { token },
            });
            socket.on('connect', () => {
                socket.emit('join', user._id);
            });
            socket.on('emergency.status', (payload) => {
                if (payload?.emergencyId !== emergencyId) return;
                setStatusInfo((prev) => ({
                    ...prev,
                    emergencyId,
                    status: payload.status || prev?.status,
                    message: STATUS_TEXT[payload.status] || payload.event || 'Emergency status updated',
                    currentTier: payload.currentTier ?? prev?.currentTier,
                    notifiedCount: payload.estimatedNotifiedCount ?? prev?.notifiedCount,
                }));
            });
            socketRef.current = socket;
        }

        pollRef.current = setInterval(async () => {
            try {
                const response = await api.get(`/emergencies/${emergencyId}/status`, {
                    headers: trackingKey ? { 'x-emergency-tracking-key': trackingKey } : {},
                });
                const data = response.data;
                setStatusInfo((prev) => ({
                    ...prev,
                    emergencyId,
                    status: data.status,
                    message: STATUS_TEXT[data.status] || 'Emergency status updated',
                    currentTier: data.currentTier,
                    notifiedCount: data.notifiedCount,
                    acceptedVolunteer: data.acceptedVolunteer,
                }));
            } catch {
                // Keep polling silent to avoid alert spam.
            }
        }, 8000);
    };

    const submitEmergency = async () => {
        setError('');

        if (cooldownActive) {
            setError('Please wait a few seconds before triggering again.');
            return;
        }

        if (!coords && !manualAddress.trim()) {
            setError('Provide either geolocation permission or a manual address.');
            return;
        }

        if (!isAuthenticated && (!guestName.trim() || !guestPhone.trim())) {
            setError('Guest name and phone are required.');
            return;
        }

        setIsSubmitting(true);
        setCooldownUntil(Date.now() + 4000);

        const latitude = coords?.latitude || 0;
        const longitude = coords?.longitude || 0;

        try {
            const response = await api.post('/emergencies', {
                actorType: isAuthenticated ? 'user' : 'guest',
                guestName: isAuthenticated ? undefined : guestName,
                guestPhone: isAuthenticated ? undefined : guestPhone,
                location: { latitude, longitude },
                resolvedAddress: resolvedAddress || manualAddress,
                manualAddress: manualAddress || '',
                medicalSummary,
                idempotencyKey: createIdempotencyKey(),
            });

            const data = response.data;

            setStatusInfo({
                emergencyId: data.emergencyId,
                status: data.status,
                currentTier: data.currentTier,
                notifiedCount: data.estimatedNotifiedCount,
                trackingKey: data.trackingKey || '',
                message: STATUS_TEXT[data.status] || 'Emergency created',
            });

            startStatusTracking(data.emergencyId, data.trackingKey || '');
            setIsOpen(false);
        } catch (submitError) {
            setError(submitError.response?.data?.message || 'Failed to trigger emergency. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const stopEmergency = async () => {
        setError('');

        if (!statusInfo?.emergencyId) return;
        if (!window.confirm('Do you want to stop this emergency request?')) return;

        setIsSubmitting(true);
        try {
            const response = await api.put(
                `/emergencies/${statusInfo.emergencyId}/stop`,
                {},
                {
                    headers: statusInfo?.trackingKey
                        ? { 'x-emergency-tracking-key': statusInfo.trackingKey }
                        : {},
                }
            );
            const nextStatus = response.data?.status || 'Closed';

            setStatusInfo((prev) => ({
                ...prev,
                status: nextStatus,
                message: 'Emergency stopped by requester',
            }));

            resetLiveStatus();
        } catch (stopError) {
            setError(stopError.response?.data?.message || 'Failed to stop emergency request.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className={className}>
            <button
                type="button"
                onClick={openModal}
                className={`${fullWidth ? 'w-full' : ''} inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-rose-500 text-white font-bold shadow-lg shadow-rose-300 hover:bg-rose-600 transition-colors`}
            >
                <ShieldAlert className="w-5 h-5" />
                {triggerLabel}
            </button>

            {statusInfo && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4">
                    <p className="text-sm font-bold text-rose-700">{statusInfo.message}</p>
                    <p className="mt-1 text-xs text-rose-600">Tier: {statusInfo.currentTier || 0} km · Notified: {statusInfo.notifiedCount || 0}</p>
                    {statusInfo.acceptedVolunteer && (
                        <p className="mt-2 text-sm text-rose-700">
                            Volunteer accepted: {statusInfo.acceptedVolunteer.firstName} {statusInfo.acceptedVolunteer.lastName}
                        </p>
                    )}
                    {((isAuthenticated && role === 'Patient') || (!isAuthenticated && Boolean(statusInfo?.trackingKey))) && statusInfo.status !== 'Closed' && statusInfo.emergencyId && (
                        <button
                            type="button"
                            onClick={stopEmergency}
                            disabled={isSubmitting}
                            className="mt-3 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-lg bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-60"
                        >
                            {isSubmitting ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                            Stop Emergency
                        </button>
                    )}
                </div>
            )}

            {isOpen && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[1200] flex items-center justify-center px-4 bg-slate-900/70 backdrop-blur-sm">
                    <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200">
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
                            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <AlertTriangle className="w-5 h-5 text-rose-600" /> Trigger Emergency
                            </h3>
                            <button type="button" onClick={closeModal} className="p-1 rounded-md hover:bg-slate-100">
                                <X className="w-5 h-5 text-slate-600" />
                            </button>
                        </div>

                        <div className="px-5 py-5 space-y-4">
                            {showServiceDisclaimer && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-800">
                                    This is a free service for both registered and unregistered patients. Please use it only when necessary.
                                </div>
                            )}

                            {!isAuthenticated && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <input
                                        value={guestName}
                                        onChange={(e) => setGuestName(e.target.value)}
                                        placeholder="Your name"
                                        className="w-full px-3 py-2.5 border border-slate-300 rounded-lg"
                                    />
                                    <input
                                        value={guestPhone}
                                        onChange={(e) => setGuestPhone(e.target.value)}
                                        placeholder="Phone number"
                                        className="w-full px-3 py-2.5 border border-slate-300 rounded-lg"
                                    />
                                </div>
                            )}

                            <div className="flex items-center gap-2 text-sm text-slate-600">
                                <MapPin className="w-4 h-4 text-cyan-600" />
                                {coords
                                    ? `Location captured (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`
                                    : 'Location unavailable. You can still submit using manual address.'}
                            </div>

                            <input
                                value={resolvedAddress}
                                onChange={(e) => setResolvedAddress(e.target.value)}
                                placeholder="Resolved address (or area)"
                                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg"
                            />

                            <input
                                value={manualAddress}
                                onChange={(e) => setManualAddress(e.target.value)}
                                placeholder="Manual fallback address (optional)"
                                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg"
                            />

                            <textarea
                                value={medicalSummary}
                                onChange={(e) => setMedicalSummary(e.target.value)}
                                rows={3}
                                placeholder="Medical summary (optional). Shared fully only after volunteer accepts."
                                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg resize-none"
                            />

                            {error && <p className="text-sm text-rose-600 font-semibold">{error}</p>}
                        </div>

                        <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={closeModal}
                                className="px-4 py-2.5 text-sm font-bold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={submitEmergency}
                                disabled={isSubmitting}
                                className="px-4 py-2.5 text-sm font-bold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-70 inline-flex items-center gap-2"
                            >
                                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                Trigger Now
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

export default EmergencyTrigger;
