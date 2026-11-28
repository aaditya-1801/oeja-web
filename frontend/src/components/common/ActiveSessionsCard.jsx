import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Monitor, Smartphone, ShieldCheck, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { logout } from '../../store/slices/authSlice';

function deviceLabel(agent = '') {
    const os = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /Windows/.test(agent) ? 'Windows' : /Macintosh/.test(agent) ? 'Mac' : /Linux/.test(agent) ? 'Linux' : '';

    const browser = /Edg\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Chrome|CriOS/.test(agent) ? 'Chrome' : /Safari/.test(agent) ? 'Safari' : '';
    return browser && os ? `${browser} on ${os}` : browser || os || 'Unknown Device';
}
const button = 'rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export default function ActiveSessionsCard() {
    const [devices, setDevices] = useState(null);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [pending, setPending] = useState(false);
    const [modalError, setModalError] = useState('');
    const dialog = useRef(null);
    const inFlight = useRef(false);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    useEffect(() => {
        const controller = new AbortController();
        api.get('/auth/devices', {
            signal: controller.signal
        }).then(({ data }) => {
            if (!Array.isArray(data?.devices) || data.devices.some(device =>
                !device || typeof device.familyId !== 'string' ||
                (device.deviceInfo?.userAgent != null && typeof device.deviceInfo.userAgent !== 'string') ||
                (device.deviceInfo?.ip != null && typeof device.deviceInfo.ip !== 'string')
            )) throw new Error('Invalid devices response');

            if (!controller.signal.aborted)
                setDevices(data.devices);
        }).catch(() => {
            if (!controller.signal.aborted)
                setError('We couldn’t load your active sessions. Please try again.');
        });

        return () => controller.abort();
    }, [attempt]);


    async function signOutAll() {
        if (inFlight.current)
            return;

        inFlight.current = true;
        setPending(true);
        setModalError('');

        try {
            await api.post('/auth/logout-all', {}, {
                withCredentials: true,
                timeout: 15000,
                headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json' }
            });

            dialog.current.close();
            dispatch(logout());
            navigate('/login', { replace: true });
        } catch (failure) {
            setModalError([401, 403].includes(failure.response?.status) ? 'Your request could not be authorized. Please sign in again and retry.' : 'We couldn’t log out your devices. Please try again.');

        } finally {
            inFlight.current = false;
            setPending(false);
        }
    }
    return <section className="mt-8 rounded-2xl border border-[#cfe0f3] bg-white p-6 text-[#07112e] sm:p-8" style={{ fontFamily: "'DM Sans', sans-serif" }} aria-labelledby="active-sessions-title">

        <div className="flex flex-wrap items-start justify-between gap-4">

            <div>
                <ShieldCheck className="mb-3 text-[#0047ab]" aria-hidden="true" />
                <h2 id="active-sessions-title" className="text-xl font-bold">Security &amp; Active Sessions</h2>
                <p className="mt-2 text-sm text-[#49617f]">Manage the devices currently logged into your account.</p>

            </div>

            {
                devices && <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{devices.length} of 5 active devices used</span>
            }
        </div>


        <div className="my-6" aria-live="polite">
            {
                error ? (
                    <div role="alert" className="text-sm text-red-700">
                        {error}
                        <button type="button" className={button} onClick={() => { setError(''); setDevices(null); setAttempt(value => value + 1); }}>
                            Retry
                        </button>
                    </div>) : !devices ? <p className="flex items-center gap-2 text-sm text-[#49617f]"><Loader2 className="animate-spin" aria-hidden="true" /> Loading active sessions…</p> : devices.length === 0 ? <p className="text-sm text-[#49617f]">No active device sessions found.</p> : <ul className="divide-y divide-blue-100">{devices.map(device => {
                        const agent = device.deviceInfo?.userAgent || '';
                        const Icon = /Mobile|Android|iPhone|iPad/.test(agent) ? Smartphone : Monitor;
                        const date = new Date(device.familyCreatedAt);
                        return <li key={device.familyId} className="flex gap-3 py-4"><Icon className="mt-1 shrink-0 text-[#0047ab]" aria-hidden="true" /><div className="min-w-0"><p className="font-semibold">{deviceLabel(agent)}</p>{device.isCurrent === true && <span className="rounded-full bg-green-50 px-2 py-1 text-xs text-green-800">Current Session</span>}<p className="mt-1 break-words text-sm text-[#49617f]">{device.deviceInfo?.ip && <>IP: {device.deviceInfo.ip} · </>}Signed in: {Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleString()}</p></div></li>;
                    })}</ul>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-blue-100 pt-5">
            <p className="text-sm text-[#49617f]">Logged in on a shared or lost device?</p>
            <button type="button" className={`${button} border-red-300 text-red-700 hover:bg-red-50`} onClick={() => { setModalError(''); dialog.current.showModal(); }}>
                Log out of all devices
            </button>
        </div>

        <dialog
            ref={dialog} aria-labelledby="logout-all-title" aria-describedby="logout-all-description"
            onCancel={event => {
                if (inFlight.current)
                    event.preventDefault();
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-[#cfe0f3] p-6 text-[#07112e] shadow-xl backdrop:bg-slate-950/50">

            <h3 id="logout-all-title" className="text-xl font-bold">
                Log out of all devices?
            </h3>

            <p id="logout-all-description" className="my-4 text-sm">
                This will immediately end your active session on all devices, including this one. You will need to sign in again with an OTP. Continue?
            </p>

            <p className="mb-4 text-sm text-[#49617f]">
                Session renewal will stop immediately. Already-issued access tokens on other devices may remain valid for up to 15 minutes.
            </p>

            {
                modalError &&
                <p role="alert" className="mb-4 text-sm text-red-700">{modalError}
                </p>
            }
            <div className="flex flex-wrap justify-end gap-3">
                <button
                    autoFocus type="button" disabled={pending}
                    className={`${button} border-slate-300`}
                    onClick={() => dialog.current.close()}>
                    Cancel
                </button>

                <button type="button" disabled={pending}
                    className={`${button} border-red-700 bg-red-700 text-white`} onClick={signOutAll}>
                    {
                        pending ? 'Logging out…' : 'Confirm Log Out'
                    }
                </button>
            </div>
            
        </dialog>
    </section>;
}
