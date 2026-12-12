import { useState, useEffect, useRef } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import {
  Brain, UploadCloud, Loader2, CheckCircle2, XCircle,
  AlertTriangle, ChevronDown, ChevronUp, Clock,
  Info, Microscope, ShieldAlert, Stethoscope, Activity,
} from 'lucide-react';

// ─── Risk configuration (kept as semantic clinical colors — not brand colors) ──
const RISK_CONFIG = {
  Low:      { text: 'text-emerald-600', bg: 'bg-emerald-50',  border: 'border-emerald-200', bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
  Moderate: { text: 'text-amber-600',   bg: 'bg-amber-50',    border: 'border-amber-200',   bar: 'bg-amber-500',   badge: 'bg-amber-100   text-amber-700   border-amber-300'   },
  High:     { text: 'text-orange-600',  bg: 'bg-orange-50',   border: 'border-orange-200',  bar: 'bg-orange-500',  badge: 'bg-orange-100  text-orange-700  border-orange-300'  },
  Critical: { text: 'text-red-600',     bg: 'bg-red-50',      border: 'border-red-200',     bar: 'bg-red-600',     badge: 'bg-red-100     text-red-700     border-red-300'     },
  Unknown:  { text: 'text-slate-500',   bg: 'bg-slate-50',    border: 'border-slate-200',   bar: 'bg-slate-400',   badge: 'bg-slate-100   text-slate-600   border-slate-300'   },
};
const risk = (level) => RISK_CONFIG[level] || RISK_CONFIG.Unknown;

// ─── Confidence arc (SVG) ────────────────────────────────────────────────────
const ConfidenceRing = ({ value, riskLevel }) => {
  const r = 52, c = 2 * Math.PI * r;
  const offset = c - (value / 100) * c;
  const cfg = risk(riskLevel);
  const barColor = riskLevel === 'Low' ? '#10b981' : riskLevel === 'Moderate' ? '#f59e0b' : riskLevel === 'High' ? '#f97316' : '#ef4444';

  return (
    <div className="relative w-36 h-36 flex items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" width="144" height="144" viewBox="0 0 144 144">
        <circle cx="72" cy="72" r={r} fill="none" stroke="#e2e8f0" strokeWidth="12" />
        <circle
          cx="72" cy="72" r={r} fill="none"
          stroke={barColor} strokeWidth="12"
          strokeDasharray={c} strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s ease-in-out' }}
        />
      </svg>
      <div className="text-center z-10">
        <p className={`text-3xl font-black ${cfg.text}`}>{value.toFixed(1)}%</p>
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Confidence</p>
      </div>
    </div>
  );
};

// ─── Single analysis result card ─────────────────────────────────────────────
const AnalysisCard = ({ analysis, defaultOpen = false }) => {
  const [open, setOpen]       = useState(defaultOpen);
  const [rawOpen, setRawOpen] = useState(false);
  const cfg = risk(analysis.riskLevel);

  const date = new Date(analysis.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  return (
    <div
      className="bg-white/86 backdrop-blur rounded-2xl border overflow-hidden transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
      style={{ borderColor: analysis.status === 'failed' ? 'rgba(225,29,72,0.25)' : '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
    >
      {/* Header ─── click to expand */}
      <button
        onClick={() => setOpen((p) => !p)}
        className="w-full flex items-center justify-between p-5 text-left hover:bg-[#f8fafd] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="shrink-0 p-2 rounded-xl"
            style={{ background: analysis.status === 'failed' ? 'rgba(225,29,72,0.07)' : undefined }}
          >
            <div className={analysis.status === 'failed' ? '' : cfg.bg + ' p-0 rounded-xl'}>
              {analysis.status === 'completed'
                ? <CheckCircle2 className={`w-5 h-5 ${cfg.text}`} />
                : analysis.status === 'failed'
                ? <XCircle className="w-5 h-5" style={{ color: '#e11d48' }} />
                : <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />}
            </div>
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-[#07112e] truncate text-sm">{analysis.fileName}</p>
            <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3" /> {date}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          {analysis.status === 'completed' && analysis.prediction && (
            <span className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${cfg.badge}`}>
              <Microscope className="w-3 h-3" />
              {analysis.prediction}
            </span>
          )}
          {analysis.status === 'failed' && (
            <span
              className="text-xs font-bold px-2 py-1 rounded-full border"
              style={{ color: '#e11d48', background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.25)' }}
            >
              Failed
            </span>
          )}
          {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {/* Body */}
      {open && (
        <div className="px-5 pb-6 border-t pt-5" style={{ borderColor: '#e9eefb' }}>
          {analysis.status === 'failed' ? (
            <div
              className="flex items-start gap-3 p-4 rounded-xl border"
              style={{ background: 'rgba(225,29,72,0.05)', borderColor: 'rgba(225,29,72,0.2)' }}
            >
              <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0" style={{ color: '#e11d48' }} />
              <div>
                <p className="font-semibold text-sm" style={{ color: '#e11d48' }}>Analysis Failed</p>
                <p className="text-sm mt-1" style={{ color: '#b91c1c' }}>{analysis.errorMessage || 'The AI service could not process this file. Please try again.'}</p>
              </div>
            </div>
          ) : analysis.status === 'completed' ? (
            <div className="space-y-4">
              {/* Prediction + Confidence row */}
              <div
                className="flex flex-col sm:flex-row items-center gap-6 p-5 rounded-2xl border"
                style={{ background: 'linear-gradient(135deg, #e8f2ff, #ddf7f4)', borderColor: '#a9c8ef' }}
              >
                <ConfidenceRing value={analysis.confidence || 0} riskLevel={analysis.riskLevel} />
                <div className="flex-1 text-center sm:text-left">
                  <p className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: '#0047ab' }}>AI Prediction</p>
                  <p className="text-3xl font-black text-[#07112e]" style={{ fontFamily: "'Cormorant Garamond', serif" }}>{analysis.prediction}</p>
                  <p className="text-base font-semibold text-slate-600 mt-0.5">{analysis.predictionFull}</p>
                  <div className="mt-3">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${cfg.badge}`}>
                      <ShieldAlert className="w-3 h-3" />
                      {analysis.riskLevel || 'Unknown'} Risk
                    </span>
                  </div>
                </div>
              </div>

              {/* Description */}
              {analysis.description && (
                <div className="p-4 rounded-xl border" style={{ borderColor: '#e9eefb', background: '#f8fafd' }}>
                  <p className="flex items-center text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
                    <Activity className="w-3.5 h-3.5 mr-1.5" /> About this Condition
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">{analysis.description}</p>
                </div>
              )}

              {/* Recommendations — keeps risk-level color since it's a clinical signal */}
              {analysis.recommendations && (
                <div className={`p-4 rounded-xl border ${cfg.border} ${cfg.bg}`}>
                  <p className={`flex items-center text-[10px] font-bold uppercase tracking-widest mb-1.5 ${cfg.text}`}>
                    <Stethoscope className="w-3.5 h-3.5 mr-1.5" /> What to do next
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">{analysis.recommendations}</p>
                </div>
              )}

              {/* Raw JSON toggle */}
              <div>
                <button
                  onClick={() => setRawOpen((p) => !p)}
                  className="text-xs font-semibold flex items-center gap-1 transition-colors"
                  style={{ color: '#0047ab' }}
                >
                  {rawOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  {rawOpen ? 'Hide' : 'Show'} raw AI response
                </button>
                {rawOpen && (
                  <pre className="mt-2 p-3 rounded-xl text-xs overflow-x-auto" style={{ background: '#0a1628', color: '#5eead4' }}>
                    {JSON.stringify(analysis.analysisResult, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Analysis in progress…
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ─── Main Page ────────────────────────────────────────────────────────────────
const AiAnalysis = () => {
  const [file, setFile]           = useState(null);
  const [dragging, setDragging]   = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [error, setError]         = useState('');
  const [latestResult, setLatest] = useState(null);
  const [history, setHistory]     = useState([]);
  const [histLoading, setHistLoad]= useState(true);
  const fileInputRef              = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/ai-analysis/my-analyses');
        setHistory(res.data || []);
      } catch (e) {
        console.error('History load error:', e);
      } finally {
        setHistLoad(false);
      }
    })();
  }, []);

  const validateFile = (f) => {
    if (!f) return false;
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
    if (!allowed.includes(f.type)) { setError('Only JPG, PNG, or PDF files are supported.'); return false; }
    if (f.size > 10 * 1024 * 1024) { setError('File must be smaller than 10 MB.'); return false; }
    setError('');
    return true;
  };

  const handleFile = (f) => { if (validateFile(f)) setFile(f); };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  };

  const canAnalyse = !!file && !analysing;

  const handleAnalyse = async () => {
    if (!file) { setError('Please select a file first.'); return; }
    setError('');
    setAnalysing(true);
    setLatest(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post('/ai-analysis/analyze', formData);
      const result = res.data.analysis;
      setLatest(result);
      setHistory((prev) => [result, ...prev]);
      setFile(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Analysis failed. Please try again.');
    } finally {
      setAnalysing(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-6 md:p-10 overflow-y-auto">
          <div className="max-w-3xl mx-auto">

            {/* Header */}
            <div className="mb-8">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2.5 rounded-xl" style={{ background: '#e8f2ff' }}>
                  <Brain className="w-6 h-6" style={{ color: '#0047ab' }} />
                </div>
                <div>
                  <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
                    AI Medical <span className="ext-3xl font-bold text-[#07112e]" >Analysis</span>
                  </h1>
                  <p className="text-slate-400 text-xs font-medium mt-0.5">Powered by Deep Learning · Skin condition detection</p>
                </div>
              </div>
            </div>

            {/* Disclaimer — solid gold card instead of translucent amber over the
                blue gradient background, which was muddying into a dull khaki tone */}
            <div
              className="flex items-start gap-3 p-4 rounded-xl border mb-6"
              style={{ background: '#fdf3e0', borderColor: 'rgba(180,131,31,0.3)' }}
            >
              <Info className="w-4 h-4 mt-0.5 shrink-0" style={{ color: '#9a6c14' }} />
              <p className="text-xs leading-relaxed" style={{ color: '#9a6c14' }}>
                <strong>Medical Disclaimer:</strong> AI results are for informational purposes only and do not constitute medical advice.
                Always consult a qualified dermatologist or healthcare professional for a proper diagnosis.
              </p>
            </div>

            {/* Upload Zone */}
            <div
              className="bg-white/86 backdrop-blur rounded-2xl border p-6 mb-6"
              style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
            >
              <h2 className="text-base font-bold text-[#07112e] mb-4 flex items-center gap-2">
                <UploadCloud className="w-5 h-5" style={{ color: '#0047ab' }} /> Upload Skin Image or Report
              </h2>

              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                onClick={() => !analysing && fileInputRef.current?.click()}
                className={`relative flex flex-col items-center justify-center p-10 rounded-xl border-2 border-dashed cursor-pointer transition-all duration-200 ${analysing ? 'opacity-60 cursor-not-allowed' : ''}`}
                style={
                  dragging
                    ? { borderColor: '#0047ab', background: '#e8f2ff' }
                    : { borderColor: '#cfe0f3', background: '#f8fafd' }
                }
              >
                <UploadCloud className="w-10 h-10 mb-3 transition-colors" style={{ color: dragging ? '#0047ab' : '#cbd5e1' }} />
                {file ? (
                  <div className="text-center">
                    <p className="font-semibold text-[#07112e] text-sm">{file.name}</p>
                    <p className="text-xs text-slate-400 mt-1">{(file.size / 1024).toFixed(1)} KB · {file.type}</p>
                    <span className="mt-2 inline-block text-xs font-semibold" style={{ color: '#0047ab' }}>Click to change file</span>
                  </div>
                ) : (
                  <div className="text-center">
                    <p className="font-semibold text-slate-600 text-sm">Drag & drop your image or file here</p>
                    <p className="text-xs text-slate-400 mt-1">or click to browse</p>
                    <p className="text-xs text-slate-300 mt-2 font-medium">JPG · PNG · PDF · Max 10 MB</p>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => { if (e.target.files[0]) handleFile(e.target.files[0]); }}
                  disabled={analysing}
                />
              </div>

              {error && (
                <div
                  className="flex items-center gap-2 mt-3 p-3 rounded-lg border"
                  style={{ background: 'rgba(225,29,72,0.05)', borderColor: 'rgba(225,29,72,0.2)' }}
                >
                  <XCircle className="w-4 h-4 shrink-0" style={{ color: '#e11d48' }} />
                  <p className="text-sm" style={{ color: '#e11d48' }}>{error}</p>
                </div>
              )}

              <button
                onClick={handleAnalyse}
                disabled={!canAnalyse}
                className="mt-4 w-full flex items-center justify-center gap-2 px-6 py-3.5 font-bold rounded-xl transition-colors duration-200 disabled:cursor-not-allowed"
                style={{ background: canAnalyse ? '#0047ab' : '#a9c8ef', color: '#fff' }}
                onMouseEnter={(e) => canAnalyse && (e.currentTarget.style.background = '#003a8c')}
                onMouseLeave={(e) => (e.currentTarget.style.background = canAnalyse ? '#0047ab' : '#a9c8ef')}
              >
                {analysing ? (
                  <><Loader2 className="w-5 h-5 animate-spin" /> Analysing — please wait…</>
                ) : (
                  <><Brain className="w-5 h-5" /> Analyse with AI</>
                )}
              </button>
            </div>

            {/* Latest result (freshly analysed) */}
            {latestResult && (
              <div className="mb-6">
                <h2 className="text-base font-bold text-[#07112e] mb-3 flex items-center gap-2">
                  <Microscope className="w-5 h-5" style={{ color: '#0047ab' }} /> Latest Result
                </h2>
                <AnalysisCard analysis={latestResult} defaultOpen={true} />
              </div>
            )}

            {/* History */}
            <div>
              <h2 className="text-base font-bold text-[#07112e] mb-3 flex items-center gap-2">
                <Clock className="w-5 h-5 text-slate-400" /> Analysis History
              </h2>
              {histLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-7 h-7 animate-spin" style={{ color: '#0047ab' }} />
                </div>
              ) : history.length === 0 ? (
                <div className="bg-white/86 backdrop-blur border-2 border-dashed rounded-2xl py-16 text-center" style={{ borderColor: '#cfe0f3' }}>
                  <Brain className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                  <p className="font-semibold text-[#07112e]">No analyses yet</p>
                  <p className="text-slate-400 text-sm mt-1">Upload a skin image above to get your first AI prediction.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {history.map((a) => <AnalysisCard key={a._id} analysis={a} />)}
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};

export default AiAnalysis;