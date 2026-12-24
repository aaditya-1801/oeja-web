
import { useLiveRevision } from '../../services/useLiveRevision';
import { createElement, useEffect, useState } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import {
  Loader2,
  MapPin,
  ShieldCheck,
  Radio,
  Bell,
  MessageSquare,
  Mail,
  AlertTriangle
} from 'lucide-react';

const VolunteerHome = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [locationInput, setLocationInput] = useState('');

  const [retired, setRetired] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [loadError, setLoadError] = useState('');
  const liveRevision = useLiveRevision('emergency notifications');

  const loadData = async (isCurrent = () => true, background = false) => {
    const [profileRes, assignmentRes] = await Promise.all([
      api.get('/volunteers/profile'),
      api.get('/volunteers/active-assignment'),
    ]);

    if (!isCurrent()) return;
    setProfile(profileRes.data.volunteer);
    setAssignment(assignmentRes.data.assignment);

    if (!background && profileRes.data.volunteer?.location?.coordinates?.length === 2) {
      const [lng, lat] = profileRes.data.volunteer.location.coordinates;
      setLocationInput(`${lng},${lat}`);
    }
  };

  useEffect(() => {
    let current = true;
    async function read() {
      if (!retired) {
        try {
          await loadData(() => current, liveRevision > 0);
          return;
        } catch (error) {
          if (!current) return;
          if (error.response?.status !== 410) throw error;
          setRetired(true);
          return;
        }
      }
      // Legacy volunteer writes are retired. Only read alerts sent to this account.
      const { data } = await api.get('/notifications');
      if (current) setAlerts(data.filter(item => item.type === 'Emergency'));
    }
    setLoadError('');
    read().catch(() => { if (current) setLoadError('Could not refresh volunteer updates.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [liveRevision, retired]);

  const updateAvailability = async (next) => {
    setSaving(true);
    try {
      await api.put('/volunteers/availability', { isAvailable: next });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const updatePreferences = async (patch) => {
    if (!profile) return;
    setSaving(true);
    try {
      const next = {
        ...profile.notificationPreferences,
        ...patch,
      };
      await api.put('/volunteers/preferences', next);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const updateLocation = async () => {
    const [lngRaw, latRaw] = locationInput.split(',');
    const longitude = Number((lngRaw || '').trim());
    const latitude = Number((latRaw || '').trim());

    if (Number.isNaN(longitude) || Number.isNaN(latitude)) {
      return;
    }

    setSaving(true);
    try {
      await api.put('/volunteers/location', {
        type: 'Point',
        coordinates: [longitude, latitude],
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const respondToEmergency = async (action) => {
    if (!assignment?.emergencyId) return;
    setSaving(true);
    try {
      await api.post(`/emergencies/${assignment.emergencyId}/respond`, { action });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  if (!loading && (retired || loadError)) {
    return (
      <div className="flex min-h-screen bg-slate-50">
        <Sidebar />
        <main className="mx-auto w-full max-w-3xl p-6">
          <h1 className="text-2xl font-bold text-slate-900">Emergency alerts</h1>
          {retired && <p className="my-4 text-slate-600">The volunteer dashboard has closed. Visit requests now go to approved Rekha Helpers.</p>}
          {loadError && <p role="alert">{loadError}</p>}
          <section aria-live="polite" className="space-y-3">
            {alerts.map(item => (
              <article key={item._id} className="rounded-xl border bg-white p-4">
                <p>{item.message}</p>
                {item.createdAt && <time className="text-sm text-slate-500" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>}
              </article>
            ))}
            {!loadError && !alerts.length && <p>No recent emergency alerts.</p>}
          </section>
        </main>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
        <Sidebar />
        <div className="relative flex-1 overflow-hidden flex items-center justify-center">
          <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
          <Loader2 className="relative w-10 h-10 animate-spin" style={{ color: '#0047ab' }} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-8 overflow-y-auto">
          <div className="max-w-5xl mx-auto space-y-6">

            {/* Header */}
            <div>
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-4xl font-bold text-[#07112e]">
                Volunteer <span className="text-4xl font-bold text-[#07112e]">Operations</span>
              </h1>
              <p className="mt-2 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Control your emergency availability, channels, and location.
              </p>
            </div>

            {/* Status & Controls Card */}
            <div
              className="relative overflow-hidden bg-white/86 backdrop-blur rounded-2xl border p-8"
              style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
            >
              <div
                className="absolute w-32 h-32 rounded-full -right-10 -top-10 transition-colors"
                style={{ background: profile?.isAvailable ? 'rgba(20,163,151,0.1)' : 'rgba(0,71,171,0.05)' }}
              />

              <div className="relative z-10">
                <div className="flex items-center justify-between flex-wrap gap-4 mb-6">
                  <div className="flex items-center gap-3">
                    <span className="relative flex h-3 w-3">
                      {profile?.isAvailable && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ background: '#5eead4' }}></span>
                      )}
                      <span className="relative inline-flex rounded-full h-3 w-3" style={{ background: profile?.isAvailable ? '#14a397' : '#91a1b5' }}></span>
                    </span>
                    <span
                      className="text-[11px] font-bold uppercase tracking-widest"
                      style={{ fontFamily: "'DM Sans', sans-serif", color: profile?.isAvailable ? '#14a397' : '#60748f' }}
                    >
                      {profile?.isAvailable ? 'Available for Dispatch' : 'Currently Unavailable'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => updateAvailability(!profile?.isAvailable)}
                    disabled={saving}
                    className="px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-60"
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      background: profile?.isAvailable ? '#10265f' : '#0047ab',
                      color: '#fff',
                    }}
                  >
                    {profile?.isAvailable ? 'Go Offline' : 'Go Online'}
                  </button>
                </div>

                <div className="h-px bg-[#e9eefb] mb-6" />

                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                  Notification Channels
                </p>

                <div className="flex flex-wrap gap-3 mb-8">
                  {[
                    { key: 'inAppEnabled', label: 'In-App', icon: Bell },
                    { key: 'smsEnabled', label: 'SMS', icon: MessageSquare },
                    { key: 'emailEnabled', label: 'Email', icon: Mail },
                  ].map(({ key, label, icon }) => {
                    const active = profile?.notificationPreferences?.[key];

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updatePreferences({ [key]: !active })}
                        disabled={saving}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all disabled:opacity-60"
                        style={{
                          fontFamily: "'DM Sans', sans-serif",
                          borderColor: active ? '#0047ab' : '#cfe0f3',
                          background: active ? '#e8f2ff' : '#fff',
                          color: active ? '#0047ab' : '#60748f',
                        }}
                      >
                        {createElement(icon, { className: 'w-3.5 h-3.5' })}
                        {label}: {active ? 'On' : 'Off'}
                      </button>
                    );
                  })}
                </div>

                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                  Location (longitude, latitude)
                </p>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      value={locationInput}
                      onChange={(e) => setLocationInput(e.target.value)}
                      placeholder="77.5946,12.9716"
                      className="w-full pl-10 pr-4 py-3 bg-[#f4f8fd] border rounded-xl outline-none focus:ring-2 focus:ring-[#0047ab]/30 text-sm font-medium text-[#07112e]"
                      style={{ borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={updateLocation}
                    disabled={saving}
                    className="px-6 py-3 rounded-xl font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                    style={{ fontFamily: "'DM Sans', sans-serif", background: '#14a397', color: '#fff' }}
                  >
                    <MapPin className="w-4 h-4" /> Update Location
                  </button>
                </div>
              </div>
            </div>

            {/* Active Assignment Card */}
            <div
              className="relative overflow-hidden bg-white/86 backdrop-blur rounded-2xl border p-8"
              style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
            >
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-lg" style={{ background: 'rgba(225,29,72,0.08)' }}>
                  <Radio className="w-5 h-5" style={{ color: '#e11d48' }} />
                </div>
                <h2 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-2xl font-bold text-[#07112e]">
                  Active Assignment
                </h2>
              </div>

              {!assignment ? (
                <div className="text-center py-12">
                  <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                    No active emergency assignment right now.
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-5">
                  <div
                    className="rounded-xl p-5 border"
                    style={{ background: 'rgba(225,29,72,0.04)', borderColor: 'rgba(225,29,72,0.2)' }}
                  >
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest mb-3"
                      style={{ background: '#e11d48', color: '#fff', fontFamily: "'DM Sans', sans-serif" }}
                    >
                      <AlertTriangle className="w-3 h-3" /> {assignment.status}
                    </span>

                    <p className="text-[#07112e] font-semibold text-sm">{assignment.resolvedAddress}</p>

                    {assignment.medicalSummary && (
                      <p className="mt-2 text-sm text-[#49617f]">
                        Medical Summary: {assignment.medicalSummary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => respondToEmergency('acknowledge')}
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all disabled:opacity-60"
                      style={{ fontFamily: "'DM Sans', sans-serif", borderColor: '#cfe0f3', color: '#49617f' }}
                    >
                      Acknowledge
                    </button>

                    <button
                      type="button"
                      onClick={() => respondToEmergency('accept')}
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-all disabled:opacity-60"
                      style={{ fontFamily: "'DM Sans', sans-serif", background: '#14a397', color: '#fff' }}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Accept
                    </button>

                    <button
                      type="button"
                      onClick={() => respondToEmergency('decline')}
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-60"
                      style={{ fontFamily: "'DM Sans', sans-serif", background: '#b4831f', color: '#fff' }}
                    >
                      Decline
                    </button>

                    <button
                      type="button"
                      onClick={() => respondToEmergency('close')}
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-60"
                      style={{ fontFamily: "'DM Sans', sans-serif", background: '#07112e', color: '#fff' }}
                    >
                      Mark Closed
                    </button>
                  </div>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};

export default VolunteerHome;
