import { useState, useEffect } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Layers,
  Loader2,
  Plus,
  Play,
  Power,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  FileCode,
  Sliders,
  FolderArchive,
  BarChart3,
  HelpCircle,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const AdminOejaScanPage = () => {
  const [activeTab, setActiveTab] = useState('registry'); // 'registry' | 'rules' | 'unroutable' | 'runs'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Tab 1: AI Services
  const [services, setServices] = useState([]);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [manifestJson, setManifestJson] = useState(
    JSON.stringify(
      {
        code: 'doc-pathology',
        name: 'Oeja Pathology & Document Engine',
        version: '1.0.0',
        status: 'active',
        mode: 'mock',
        accepts: [
          {
            dataType: 'pdf',
            modality: ['DOCUMENT'],
            bodyPart: ['UNSPECIFIED'],
            maxFiles: 5,
            maxSizeMB: 100,
          },
        ],
        prepare: ['qc', 'strip-metadata'],
        delivery: {
          mode: 'http-sync',
          endpoint: '/api/mock-ai/generic',
          dataAccess: 'signed-url',
        },
        reviewer: 'radiologist',
        slaMinutes: 360,
        priceItem: 'SCAN_DOC',
        consents: ['scan_review'],
        region: 'IN',
        owner: 'Oeja Lab Diagnostics',
      },
      null,
      2
    )
  );

  // Tab 2: Routing Rules
  const [rules, setRules] = useState([]);
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [newRule, setNewRule] = useState({
    priority: 30,
    serviceCode: 'xray-chest',
    description: 'Custom routing policy',
    dataType: 'dicom',
    modality: 'CR',
    bodyPart: 'CHEST',
    active: true,
  });

  // Tab 3: Unroutable Queue & Overrides
  const [unroutableCases, setUnroutableCases] = useState([]);
  const [demandSummary, setDemandSummary] = useState({});
  const [overrideModalCase, setOverrideModalCase] = useState(null);
  const [overrideServiceCode, setOverrideServiceCode] = useState('xray-chest');
  const [overrideReason, setOverrideReason] = useState('');

  // Tab 4: AI Runs & Metrics
  const [runs, setRuns] = useState([]);
  const [metrics, setMetrics] = useState({
    totalRuns: 0,
    completedRuns: 0,
    failedRuns: 0,
    avgLatencyMs: 0,
    disagreementRatePercent: '0%',
  });

  useEffect(() => {
    loadData();
  }, [activeTab]);

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      if (activeTab === 'registry') {
        const res = await oejaScanService.getAiServices();
        setServices(res.data.services || []);
      } else if (activeTab === 'rules') {
        const res = await oejaScanService.getRoutingRules();
        setRules(res.data.rules || []);
      } else if (activeTab === 'unroutable') {
        const res = await oejaScanService.getUnroutableQueue();
        setUnroutableCases(res.data.cases || []);
        setDemandSummary(res.data.demandSummary || {});
      } else if (activeTab === 'runs') {
        const res = await oejaScanService.getAiRuns();
        setRuns(res.data.runs || []);
        setMetrics(res.data.metrics || {});
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load console data');
    } finally {
      setLoading(false);
    }
  };

  // Service Actions
  const handleTestService = async (code) => {
    setError('');
    setSuccessMsg('');
    try {
      const res = await oejaScanService.testAiService(code);
      setSuccessMsg(`Contract test for '${code}' passed (${res.data.latencyMs}ms). Output verified.`);
      loadData();
    } catch (err) {
      setError(`Contract test failed: ${err.response?.data?.message || err.message}`);
    }
  };

  const handleActivateService = async (code) => {
    try {
      await oejaScanService.activateAiService(code);
      setSuccessMsg(`Service '${code}' is now ACTIVE.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleDisableService = async (code) => {
    try {
      await oejaScanService.disableAiService(code);
      setSuccessMsg(`KILL SWITCH TRIGGERED: Service '${code}' retired from active routing.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleRegisterService = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const parsed = JSON.parse(manifestJson);
      await oejaScanService.registerAiService(parsed);
      setSuccessMsg(`AI Service '${parsed.name}' (${parsed.code}) registered successfully!`);
      setShowRegisterModal(false);
      loadData();
    } catch (err) {
      setError(`Failed to register manifest: ${err.message}`);
    }
  };

  // Rule Actions
  const handleCreateRule = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        priority: Number(newRule.priority),
        serviceCode: newRule.serviceCode,
        description: newRule.description,
        conditions: {
          dataType: newRule.dataType,
          modality: newRule.modality ? [newRule.modality] : [],
          bodyPart: newRule.bodyPart ? [newRule.bodyPart] : [],
        },
        active: newRule.active,
      };
      await oejaScanService.createRoutingRule(payload);
      setSuccessMsg('Routing rule created successfully.');
      setShowRuleModal(false);
      loadData();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleDeleteRule = async (id) => {
    try {
      await oejaScanService.deleteRoutingRule(id);
      setSuccessMsg('Routing rule deleted.');
      loadData();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  // Admin Override
  const handleAdminOverride = async (e) => {
    e.preventDefault();
    if (!overrideModalCase) return;
    try {
      await oejaScanService.adminOverrideRoute(overrideModalCase._id, {
        targetServiceCode: overrideServiceCode,
        overrideReason,
      });
      setSuccessMsg(`Case ${overrideModalCase.caseNo} manually routed to ${overrideServiceCode}.`);
      setOverrideModalCase(null);
      setOverrideReason('');
      loadData();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        {/* Console Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-[#0047ab]/10 text-[#0047ab] text-xs font-bold uppercase tracking-wider">
                Platform Admin Console
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 font-semibold">Zero-Code AI Service Registry & Rules</span>
            </div>
            <h1 className="text-3xl font-serif font-bold text-[#07112e]">OejaScan Control Cockpit</h1>
          </div>

          <button
            onClick={loadData}
            className="p-2.5 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab] transition-all shadow-sm self-start"
            title="Refresh Console Data"
          >
            <RefreshCw size={16} className={loading ? "animate-spin text-[#0047ab]" : ""} />
          </button>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertTriangle size={18} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 size={18} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-[#c2d6ec] mb-6 overflow-x-auto pb-1">
          <button
            onClick={() => setActiveTab('registry')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'registry'
                ? 'bg-white border-t-2 border-x border-[#c2d6ec] border-t-[#0047ab] text-[#0047ab] shadow-sm'
                : 'text-slate-600 hover:text-[#0047ab]'
            }`}
          >
            <Cpu size={15} /> 1. AI Service Registry
          </button>
          <button
            onClick={() => setActiveTab('rules')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'rules'
                ? 'bg-white border-t-2 border-x border-[#c2d6ec] border-t-[#0047ab] text-[#0047ab] shadow-sm'
                : 'text-slate-600 hover:text-[#0047ab]'
            }`}
          >
            <Sliders size={15} /> 2. Routing Rules
          </button>
          <button
            onClick={() => setActiveTab('unroutable')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'unroutable'
                ? 'bg-white border-t-2 border-x border-[#c2d6ec] border-t-[#0047ab] text-[#0047ab] shadow-sm'
                : 'text-slate-600 hover:text-[#0047ab]'
            }`}
          >
            <FolderArchive size={15} /> 3. Unroutable Queue & Overrides
          </button>
          <button
            onClick={() => setActiveTab('runs')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'runs'
                ? 'bg-white border-t-2 border-x border-[#c2d6ec] border-t-[#0047ab] text-[#0047ab] shadow-sm'
                : 'text-slate-600 hover:text-[#0047ab]'
            }`}
          >
            <BarChart3 size={15} /> 4. AI Runs & Disagreement Metrics
          </button>
        </div>

        {/* TAB 1: AI SERVICE REGISTRY */}
        {activeTab === 'registry' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">
                Plug in new AI models purely via JSON manifest without code modification (BR-07).
              </p>
              <button
                type="button"
                onClick={() => setShowRegisterModal(true)}
                className="px-4 py-2 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-all flex items-center gap-2"
              >
                <Plus size={16} /> Register New AI Service
              </button>
            </div>

            <div className="bg-white border border-[#c2d6ec] rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f8fafd] border-b border-[#c2d6ec] text-slate-500 uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3.5 px-4">Service</th>
                      <th className="py-3.5 px-4">Status / Mode</th>
                      <th className="py-3.5 px-4">Accepts Manifest</th>
                      <th className="py-3.5 px-4">SLA / Price</th>
                      <th className="py-3.5 px-4">Health</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {services.map((s) => (
                      <tr key={s.code} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-[#07112e] block">{s.name}</span>
                          <span className="text-[11px] font-mono text-slate-400">
                            {s.code} · v{s.version}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                              s.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : s.status === 'sandbox'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {s.status}
                          </span>
                          <span className="text-[10px] text-slate-400 block font-mono mt-0.5">Mode: {s.mode}</span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {s.accepts?.map((a, i) => (
                            <div key={i}>
                              <span className="font-semibold text-slate-800">{a.dataType?.toUpperCase()}</span>:{' '}
                              {a.modality?.join(', ') || 'ANY'} ({a.bodyPart?.join(', ') || 'ANY'})
                            </div>
                          ))}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-slate-800 block">{s.priceItem}</span>
                          <span className="text-slate-400 text-[11px]">{s.slaMinutes / 60}h SLA</span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              s.health?.status === 'healthy' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {s.health?.status || 'Unknown'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleTestService(s.code)}
                            className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px]"
                            title="Run schema contract test"
                          >
                            Test
                          </button>
                          {s.status !== 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleActivateService(s.code)}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px]"
                            >
                              Activate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDisableService(s.code)}
                              className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[11px]"
                              title="Engage emergency kill switch"
                            >
                              Kill Switch
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ROUTING RULES */}
        {activeTab === 'rules' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">
                Ordered priority rules for matching detected scan items to active AI services.
              </p>
              <button
                type="button"
                onClick={() => setShowRuleModal(true)}
                className="px-4 py-2 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-all flex items-center gap-2"
              >
                <Plus size={16} /> Add Routing Rule
              </button>
            </div>

            <div className="bg-white border border-[#c2d6ec] rounded-2xl shadow-sm overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafd] border-b border-[#c2d6ec] text-slate-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3.5 px-4">Priority</th>
                    <th className="py-3.5 px-4">Target Service</th>
                    <th className="py-3.5 px-4">Match Criteria</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rules.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-[#0047ab]">#{r.priority}</td>
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-[#07112e] block">{r.serviceCode}</span>
                        <span className="text-[11px] text-slate-400">{r.description}</span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px]">
                        {r.conditions?.dataType || 'ANY'} / {r.conditions?.modality?.join(',') || 'ANY'} / {r.conditions?.bodyPart?.join(',') || 'ANY'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${r.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {r.active ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(r._id)}
                          className="text-rose-600 hover:underline font-semibold"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: UNROUTABLE QUEUE & OVERRIDES */}
        {activeTab === 'unroutable' && (
          <div className="space-y-6">
            {/* Demand Analytics Counter */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <h3 className="font-serif font-bold text-[#07112e] text-base mb-2 flex items-center gap-2">
                <TrendingUp size={18} className="text-[#0d9488]" /> Platform Demand Counter (Unsupported Uploads)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Identifies user demand for new modalities and file formats to prioritize AI partner partnerships.
              </p>
              <div className="flex flex-wrap gap-3">
                {Object.entries(demandSummary).map(([key, count]) => (
                  <div key={key} className="p-3 bg-[#f8fafd] border border-slate-200 rounded-xl text-xs">
                    <span className="text-slate-400 block font-mono text-[10px] uppercase">{key}</span>
                    <span className="text-lg font-bold text-[#0047ab]">{count} scan(s)</span>
                  </div>
                ))}
                {Object.keys(demandSummary).length === 0 && (
                  <span className="text-xs text-slate-400">No unroutable demand recorded yet.</span>
                )}
              </div>
            </div>

            {/* Unroutable Cases Table */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl shadow-sm overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafd] border-b border-[#c2d6ec] text-slate-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3.5 px-4">Case #</th>
                    <th className="py-3.5 px-4">Patient</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Vault Kept</th>
                    <th className="py-3.5 px-4 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unroutableCases.map((c) => (
                    <tr key={c._id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-[#07112e] font-mono">{c.caseNo}</td>
                      <td className="py-3.5 px-4">
                        <span className="font-semibold block">{c.patient?.firstName} {c.patient?.lastName}</span>
                        <span className="text-slate-400 text-[11px]">{c.patient?.email}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                          Unroutable (₹0 Charged)
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {c.savedToVault ? '✓ Saved to Vault' : 'Not saved'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setOverrideModalCase(c)}
                          className="px-3 py-1 rounded-lg bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-[11px] uppercase tracking-wider"
                        >
                          Manual Override
                        </button>
                      </td>
                    </tr>
                  ))}
                  {unroutableCases.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                        No unroutable cases in queue.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: AI RUNS & METRICS */}
        {activeTab === 'runs' && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm">
                <span className="text-slate-400 text-xs font-semibold block mb-1">Total Dispatches</span>
                <span className="text-2xl font-serif font-bold text-[#07112e]">{metrics.totalRuns || 0}</span>
              </div>
              <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm">
                <span className="text-slate-400 text-xs font-semibold block mb-1">Avg Execution Latency</span>
                <span className="text-2xl font-serif font-bold text-[#0047ab]">{metrics.avgLatencyMs || 0} ms</span>
              </div>
              <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm">
                <span className="text-slate-400 text-xs font-semibold block mb-1">Failed Runs</span>
                <span className="text-2xl font-serif font-bold text-rose-600">{metrics.failedRuns || 0}</span>
              </div>
              <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm">
                <span className="text-slate-400 text-xs font-semibold block mb-1">Reviewer Disagreement</span>
                <span className="text-2xl font-serif font-bold text-amber-600">
                  {metrics.disagreementRatePercent || '0%'}
                </span>
              </div>
            </div>

            {/* Run Logs Table */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl shadow-sm overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafd] border-b border-[#c2d6ec] text-slate-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3.5 px-4">Request ID</th>
                    <th className="py-3.5 px-4">Case #</th>
                    <th className="py-3.5 px-4">Service</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Latency</th>
                    <th className="py-3.5 px-4 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {runs.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-600">{r.requestId?.substring(0, 8)}...</td>
                      <td className="py-3.5 px-4 font-bold text-[#07112e] font-mono">{r.case?.caseNo}</td>
                      <td className="py-3.5 px-4 font-semibold text-[#0047ab]">{r.serviceCode}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : r.status === 'failed'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 font-mono">{r.latencyMs ? `${r.latencyMs}ms` : '—'}</td>
                      <td className="py-3.5 px-4 text-right text-slate-400">
                        {new Date(r.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {runs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No AI dispatch runs recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MODAL 1: REGISTER NEW AI SERVICE (JSON MANIFEST) */}
        {showRegisterModal && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl border border-slate-200">
              <h3 className="text-xl font-serif font-bold text-[#07112e] mb-1">
                Register New AI Service (JSON Manifest)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Registers an AI service adhering to the unified contract. Zero code change required (BR-07).
              </p>

              <form onSubmit={handleRegisterService} className="space-y-4">
                <textarea
                  rows={14}
                  value={manifestJson}
                  onChange={(e) => setManifestJson(e.target.value)}
                  className="w-full p-3 font-mono text-xs rounded-xl border border-slate-200 bg-slate-900 text-emerald-400 focus:outline-none focus:ring-2 focus:ring-[#0047ab]"
                />

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRegisterModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold uppercase tracking-wider shadow-sm"
                  >
                    Register Service
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: ADD ROUTING RULE */}
        {showRuleModal && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200">
              <h3 className="text-xl font-serif font-bold text-[#07112e] mb-1">Add Routing Rule</h3>
              <p className="text-xs text-slate-500 mb-4">Defines priority match condition for incoming scans.</p>

              <form onSubmit={handleCreateRule} className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold block mb-1">Priority (Lowest number = highest priority)</label>
                  <input
                    type="number"
                    value={newRule.priority}
                    onChange={(e) => setNewRule({ ...newRule, priority: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Target Service Code</label>
                  <input
                    type="text"
                    value={newRule.serviceCode}
                    onChange={(e) => setNewRule({ ...newRule, serviceCode: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Data Type</label>
                  <select
                    value={newRule.dataType}
                    onChange={(e) => setNewRule({ ...newRule, dataType: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  >
                    <option value="dicom">dicom</option>
                    <option value="image">image</option>
                    <option value="pdf">pdf</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Modality</label>
                  <input
                    type="text"
                    placeholder="e.g. CR, DX, MR"
                    value={newRule.modality}
                    onChange={(e) => setNewRule({ ...newRule, modality: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Body Part</label>
                  <input
                    type="text"
                    placeholder="e.g. CHEST, BRAIN"
                    value={newRule.bodyPart}
                    onChange={(e) => setNewRule({ ...newRule, bodyPart: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Description</label>
                  <input
                    type="text"
                    value={newRule.description}
                    onChange={(e) => setNewRule({ ...newRule, description: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowRuleModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase shadow-sm"
                  >
                    Save Rule
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 3: ADMIN ROUTE OVERRIDE */}
        {overrideModalCase && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200">
              <h3 className="text-xl font-serif font-bold text-[#07112e] mb-1">Admin Route Override (BR-06)</h3>
              <p className="text-xs text-slate-500 mb-4">
                Manually assign case <strong className="font-mono text-slate-800">{overrideModalCase.caseNo}</strong> to an active service with an audit trail reason.
              </p>

              <form onSubmit={handleAdminOverride} className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold block mb-1">Target Service</label>
                  <select
                    value={overrideServiceCode}
                    onChange={(e) => setOverrideServiceCode(e.target.value)}
                    className="w-full p-2 border rounded-lg font-semibold"
                  >
                    {services.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code}) - ₹{s.priceItem}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold block mb-1">Audit Override Reason (Required)</label>
                  <textarea
                    rows={3}
                    required
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="e.g. Clinical supervisor determined that this non-standard X-ray orientation can safely be evaluated by Oeja CXR model."
                    className="w-full p-2.5 border rounded-lg"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setOverrideModalCase(null)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase shadow-sm"
                  >
                    Force Route & Quote
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};

export default AdminOejaScanPage;
