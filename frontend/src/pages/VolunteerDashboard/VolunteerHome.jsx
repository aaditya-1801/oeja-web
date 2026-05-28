import { useEffect, useState } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Loader2, MapPin, ShieldCheck } from 'lucide-react';

const VolunteerHome = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [locationInput, setLocationInput] = useState('');

  const loadData = async () => {
    const [profileRes, assignmentRes] = await Promise.all([
      api.get('/volunteers/profile'),
      api.get('/volunteers/active-assignment'),
    ]);

    setProfile(profileRes.data.volunteer);
    setAssignment(assignmentRes.data.assignment);

    if (profileRes.data.volunteer?.location?.coordinates?.length === 2) {
      const [lng, lat] = profileRes.data.volunteer.location.coordinates;
      setLocationInput(`${lng},${lat}`);
    }
  };

  useEffect(() => {
    const run = async () => {
      try {
        await loadData();
      } finally {
        setLoading(false);
      }
    };

    run();
  }, []);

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

  if (loading) {
    return (
      <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
        <Sidebar />
        <div className="flex-1 p-8 flex items-center justify-center">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-600" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
      <Sidebar />
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h1 className="text-2xl font-bold text-slate-900">Volunteer Operations</h1>
            <p className="mt-2 text-slate-600">Control your emergency availability, channels, and location.</p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => updateAvailability(!profile?.isAvailable)}
                disabled={saving}
                className={`px-4 py-2 rounded-lg text-sm font-bold ${profile?.isAvailable ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-800'}`}
              >
                {profile?.isAvailable ? 'Available' : 'Unavailable'}
              </button>

              <button
                type="button"
                onClick={() => updatePreferences({ inAppEnabled: !profile?.notificationPreferences?.inAppEnabled })}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-bold"
              >
                In-app: {profile?.notificationPreferences?.inAppEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => updatePreferences({ smsEnabled: !profile?.notificationPreferences?.smsEnabled })}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-bold"
              >
                SMS: {profile?.notificationPreferences?.smsEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => updatePreferences({ emailEnabled: !profile?.notificationPreferences?.emailEnabled })}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-bold"
              >
                Email: {profile?.notificationPreferences?.emailEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="mt-6">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Location (longitude,latitude)</label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                  placeholder="77.5946,12.9716"
                  className="flex-1 px-3 py-2.5 border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={updateLocation}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-lg bg-cyan-600 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4" /> Update Location
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-slate-900">Active Assignment</h2>

            {!assignment ? (
              <p className="mt-3 text-slate-600">No active emergency assignment.</p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4">
                  <p className="text-sm font-bold text-rose-700">Status: {assignment.status}</p>
                  <p className="mt-1 text-slate-700">{assignment.resolvedAddress}</p>
                  {assignment.medicalSummary && (
                    <p className="mt-2 text-sm text-slate-600">Medical Summary: {assignment.medicalSummary}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => respondToEmergency('acknowledge')}
                    disabled={saving}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-bold"
                  >
                    Acknowledge
                  </button>
                  <button
                    type="button"
                    onClick={() => respondToEmergency('accept')}
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold inline-flex items-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" /> Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => respondToEmergency('decline')}
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-amber-500 text-white text-sm font-bold"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => respondToEmergency('close')}
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-bold"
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
  );
};

export default VolunteerHome;
