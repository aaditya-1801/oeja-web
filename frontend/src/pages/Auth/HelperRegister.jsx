import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { AlertCircle, ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import Footer from '../../components/common/Footer';
import { setCredentials } from '../../store/slices/authSlice';
import { registerHelper } from '../../services/helper.service';

const HelperRegister = () => {
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
    gender: 'Female',
    dateOfBirth: '',
    locality: '',
    city: '',
    privateAddress: '',
    languages: 'Hindi, English',
    skills: 'Elderly care, Wheelchair help, OPD queues',
  });
  const [requestedServices, setRequestedServices] = useState(['hospital_visit', 'report_pickup']);
  const [kycDocument, setKycDocument] = useState(null);
  const [policeDocument, setPoliceDocument] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const handleChange = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const toggleService = (code) => {
    setRequestedServices((cur) => cur.includes(code) ? cur.filter((item) => item !== code) : [...cur, code]);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!kycDocument || !policeDocument) {
      setError('Upload both a KYC document and a police-verification document.');
      return;
    }

    const payload = new FormData();
    Object.entries(form).forEach(([key, value]) => payload.append(key, value));
    payload.append('requestedServices', requestedServices.join(','));
    payload.append('kycDocument', kycDocument);
    payload.append('policeVerificationDocument', policeDocument);

    setLoading(true);
    try {
      const { data } = await registerHelper(payload);
      dispatch(setCredentials({ user: data.user, token: data.token, refreshToken: data.refreshToken }));
      localStorage.setItem('token', data.token);
      navigate('/rekha/helper');
    } catch (submitError) {
      const apiErrors = submitError.response?.data?.errors;
      const detailedMessage = Array.isArray(apiErrors) && apiErrors.length
        ? apiErrors.map((item) => item.message).join(' ')
        : submitError.response?.data?.message;
      setError(detailedMessage || 'Unable to submit your Helper application.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass = 'w-full rounded-xl border border-[#d4e2ef] bg-[#f4f8fd] px-4 py-3 text-sm text-[#07112e] outline-none focus:border-[#0047ab]';
  const fileClass = 'block w-full rounded-xl border border-dashed border-[#b9cde2] bg-[#f8fbff] px-4 py-4 text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-[#e8f2ff] file:px-3 file:py-2 file:font-semibold file:text-[#0047ab]';

  return (
    <div className="flex min-h-screen flex-col bg-[#edf2f7]">
      <main className="flex flex-1 items-center justify-center px-5 py-12 pt-24">
        <div className="w-full max-w-2xl rounded-3xl border border-[#d4e2ef] bg-white p-8 shadow-xl sm:p-10">
          <div className="mb-8 flex items-start gap-4">
            <div className="rounded-2xl bg-[#e8f2ff] p-3 text-[#0047ab]"><ShieldCheck /></div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-[#14a397]">OejaRekha</p>
              <h1 className="mt-1 text-3xl font-bold text-[#07112e]">Join as a Rekha Worker</h1>
              <p className="mt-2 text-sm text-slate-500">Flexible gig work · ₹0 money risk (never pay out of pocket) · Insured on every active trip · Home address &amp; phone kept private.</p>
            </div>
          </div>

          {error && <div role="alert" className="mb-6 flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={18} />{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">First name<input className={inputClass} name="firstName" required maxLength={100} value={form.firstName} onChange={handleChange} /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Last name<input className={inputClass} name="lastName" required maxLength={100} value={form.lastName} onChange={handleChange} /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Email<input className={inputClass} type="email" name="email" required maxLength={254} value={form.email} onChange={handleChange} /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Phone (10 digits · masked)<input className={inputClass} type="tel" name="phone" required pattern="[0-9]{10}" value={form.phone} onChange={handleChange} /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Gender
                <select className={inputClass} name="gender" value={form.gender} onChange={handleChange}>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Date of birth (18+ required)
                <input className={inputClass} type="date" name="dateOfBirth" required value={form.dateOfBirth} onChange={handleChange} max={new Date(Date.now() - 18 * 365.25 * 86_400_000).toISOString().slice(0, 10)} />
              </label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Public locality (e.g. Lajpat Nagar)<input className={inputClass} name="locality" maxLength={120} value={form.locality} onChange={handleChange} placeholder="Shown to families" /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">City<input className={inputClass} name="city" maxLength={100} value={form.city} onChange={handleChange} placeholder="e.g. Delhi" /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Languages (comma separated)<input className={inputClass} name="languages" value={form.languages} onChange={handleChange} /></label>
            </div>
            <label className="block space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Private home address (never shown to families)
              <input className={inputClass} name="privateAddress" maxLength={300} value={form.privateAddress} onChange={handleChange} placeholder="Kept strictly private with Oeja Ops" />
            </label>
            <label className="block space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Good at (skills shown on your card)
              <input className={inputClass} name="skills" value={form.skills} onChange={handleChange} />
            </label>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Services to request (Ops approves each service)</p>
              <div className="flex flex-wrap gap-3 text-sm">
                {[
                  { code: 'hospital_visit', label: 'Core hospital visit' },
                  { code: 'report_pickup', label: 'Report collection & drop' },
                  { code: 'park_walk', label: 'Park walk add-on' },
                ].map((svc) => (
                  <label key={svc.code} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2">
                    <input type="checkbox" checked={requestedServices.includes(svc.code)} onChange={() => toggleService(svc.code)} />
                    {svc.label}
                  </label>
                ))}
              </div>
            </div>
            <label className="block space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Password<input className={inputClass} type="password" name="password" required minLength={8} maxLength={128} value={form.password} onChange={handleChange} autoComplete="new-password" /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">KYC document (PDF, JPG, PNG)<input className={fileClass} type="file" accept="application/pdf,image/jpeg,image/png" required onChange={(event) => setKycDocument(event.target.files?.[0] || null)} /></label>
              <label className="space-y-2 text-xs font-bold uppercase tracking-wider text-slate-500">Police verification document<input className={fileClass} type="file" accept="application/pdf,image/jpeg,image/png" required onChange={(event) => setPoliceDocument(event.target.files?.[0] || null)} /></label>
            </div>
            <p className="text-xs leading-5 text-slate-500">Documents are stored privately and only made available to authorized Admin reviewers through temporary links.</p>
            <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0047ab] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#003987] disabled:opacity-60">
              {loading ? <Loader2 size={18} className="animate-spin" /> : <>Submit application <ArrowRight size={17} /></>}
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">Already registered? <Link to="/login" className="font-bold text-[#0047ab]">Sign in</Link></p>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default HelperRegister;
