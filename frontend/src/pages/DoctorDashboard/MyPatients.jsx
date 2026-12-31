import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { User, Search, Phone, Mail, FileText, X, Activity, Droplets, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import PrescriptionModal from '../../components/doctor/PrescriptionModal';

const PatientRecordModal = ({ isOpen, onClose, patientId }) => {
  const [patientData, setPatientData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen && patientId) {
      const fetchPatientDetails = async () => {
        setLoading(true);
        try {
          const response = await api.get(`/patients/${patientId}`);
          setPatientData(response.data);
        } catch (err) {
          console.error('Error fetching patient details:', err);
        } finally {
          setLoading(false);
        }
      };
      fetchPatientDetails();
    }
  }, [isOpen, patientId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden bg-white shadow-2xl" style={{ borderRadius: 8 }}>
        <div className="flex items-center justify-between border-b border-[#dce8f5] bg-[#f8fbff] p-6">
          <div className="flex items-center space-x-3">
            <div className="bg-[#0047ab] p-2 text-white" style={{ borderRadius: 8 }}>
              <Activity className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold text-[#07112e]">Medical History</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-[#e8f2ff]" style={{ borderRadius: 6 }}>
            <X className="h-5 w-5 text-[#49617f]" />
          </button>
        </div>

        <div className="p-8">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="mb-4 h-8 w-8 animate-spin text-[#0047ab]" />
              <p className="text-sm text-[#49617f]">Fetching clinical records...</p>
            </div>
          ) : patientData ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div className="border border-[#dce8f5] bg-[#f4f8fd] p-4" style={{ borderRadius: 8 }}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#60748f]">Blood Group</p>
                  <div className="flex items-center text-lg font-bold text-red-600">
                    <Droplets className="mr-2 h-5 w-5" />
                    {patientData.bloodGroup || 'Not Specified'}
                  </div>
                </div>
                <div className="border border-[#dce8f5] bg-[#f4f8fd] p-4" style={{ borderRadius: 8 }}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#60748f]">Gender</p>
                  <p className="font-medium capitalize text-[#07112e]">{patientData.user?.gender || 'Not Specified'}</p>
                </div>
              </div>

              <div>
                <h4 className="mb-3 flex items-center text-sm font-bold uppercase tracking-tight text-[#07112e]">
                  <AlertCircle className="mr-2 h-4 w-4 text-amber-500" />
                  Detailed History & Allergies
                </h4>
                <div className="border border-amber-100 bg-amber-50/40 p-5 text-sm italic leading-relaxed text-[#49617f]" style={{ borderRadius: 8 }}>
                  {patientData.medicalHistory || 'No previous medical history recorded.'}
                </div>
              </div>

              <div className="border-t border-[#eef3f8] pt-4">
                <p className="mb-2 text-[10px] font-bold uppercase text-[#60748f]">Primary Contact</p>
                <p className="text-sm text-[#49617f]">
                  {patientData.user?.email} &bull; {patientData.user?.phone || 'No Phone'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-center text-red-500">Failed to load patient data.</p>
          )}
        </div>

        <div className="flex justify-end border-t border-[#dce8f5] bg-[#f8fbff] p-6">
          <button onClick={onClose} className="bg-[#10265f] px-6 py-2.5 font-medium text-white hover:bg-[#0047ab]" style={{ borderRadius: 4 }}>
            Close Records
          </button>
        </div>
      </div>
    </div>
  );
};

const MyPatients = () => {
  const navigate = useNavigate();
  const [patients, setPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRxModalOpen, setIsRxModalOpen] = useState(false);
  const [selectedPatientName, setSelectedPatientName] = useState('');
  const [requestingId, setRequestingId] = useState(null);

  const liveRevision = useLiveRevision('records appointments askdoc', { periodicRefresh: false });
  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const response = await api.get('/doctors/my-patients');
        setPatients(response.data || []);
      } catch (err) {
        console.error('Failed to fetch patients:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchPatients();
  }, [liveRevision]);

  const openMedicalRecords = (id) => {
    setSelectedPatientId(id);
    setIsModalOpen(true);
  };

  const openPrescription = (id, firstName, lastName) => {
    setSelectedPatientId(id);
    setSelectedPatientName(`${firstName} ${lastName}`);
    setIsRxModalOpen(true);
  };

  const handleRequestAccess = async (patientId) => {
    setRequestingId(patientId);
    try {
      const daysInput = window.prompt('For how many days do you need access? (1-365)', '30');
      if (daysInput === null) return;
      const days = Number(daysInput);
      if (!Number.isInteger(days) || days < 1 || days > 365) { alert('Enter a whole number between 1 and 365.'); return; }
      const reason = window.prompt('Reason for requesting access (shown to patient):', 'Clinical consultation and follow-up review') ?? '';
      await api.post('/vault/access-requests', { patientId, scope: ['Report', 'Prescription', 'Lab', 'Discharge', 'Bill', 'Photo'], days, reason });
      alert('Scoped Vault access request sent to patient.');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to send request';
      alert(msg);
    } finally {
      setRequestingId(null);
    }
  };

  const filteredPatients = patients.filter(p =>
    `${p.user?.firstName} ${p.user?.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.user?.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: 'calc(100vh - 64px)' }}>
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-10">
          <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0047ab]">Care Directory</p>
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="mt-2 text-4xl font-bold leading-tight text-[#07112e]">
                My Patients
              </h1>
              <p className="mt-1 text-sm text-[#49617f]">Manage and view clinical records of your patient panel.</p>
            </div>

            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60748f]" />
              <input
                type="text"
                placeholder="Search patients..."
                className="w-full border border-[#cfe0f3] bg-white/88 py-2.5 pl-10 pr-4 text-sm text-[#07112e] shadow-[0_12px_32px_rgba(0,71,171,0.07)] outline-none placeholder:text-[#91a1b5] focus:ring-2 focus:ring-[#9bdad2]"
                style={{ borderRadius: 8 }}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-[#0047ab]" />
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="border-2 border-dashed border-[#cfe0f3] bg-white/82 py-20 text-center shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur" style={{ borderRadius: 8 }}>
              <User className="mx-auto mb-4 h-12 w-12 text-[#91a1b5]" />
              <h3 className="text-lg font-bold text-[#07112e]">No patients found</h3>
              <p className="mx-auto mt-1 max-w-xs text-sm text-[#49617f]">Your patient directory is empty or no one matches your search.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredPatients.map((patient) => (
                <div key={patient._id} className="group flex flex-col justify-between border border-[#cfe0f3] bg-white/86 p-6 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur transition hover:-translate-y-1 hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]" style={{ borderRadius: 8 }}>
                  <div>
                    <div className="mb-6 flex items-center space-x-4">
                      <div className="flex h-12 w-12 items-center justify-center bg-[#e8f2ff] text-[#0047ab] transition-colors group-hover:bg-[#0047ab] group-hover:text-white" style={{ borderRadius: 8 }}>
                        <User className="h-6 w-6" />
                      </div>
                      <div>
                        <h3 className="font-bold text-[#07112e]">
                          {patient.user?.firstName} {patient.user?.lastName}
                        </h3>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                          PID-{patient._id.slice(-6).toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="mb-6 space-y-3">
                      <div className="flex items-center text-xs text-[#49617f]">
                        <Mail className="mr-3 h-3.5 w-3.5 text-[#0047ab]" />
                        {patient.user?.email}
                      </div>
                      <div className="flex items-center text-xs text-[#49617f]">
                        <Phone className="mr-3 h-3.5 w-3.5 text-[#0047ab]" />
                        {patient.user?.phone || 'Not available'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-auto flex flex-col gap-2 border-t border-[#eef3f8] pt-4">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => openMedicalRecords(patient._id)}
                        className="flex w-full flex-col items-center justify-center border border-[#dce8f5] bg-[#f4f8fd] py-2.5 text-[10px] font-bold uppercase tracking-wider text-[#49617f] hover:bg-[#e8f2ff] hover:text-[#0047ab]"
                        style={{ borderRadius: 6 }}
                      >
                        <Activity className="mb-1 h-4 w-4" />
                        <span>History</span>
                      </button>
                      <button
                        onClick={() => openPrescription(patient._id, patient.user?.firstName, patient.user?.lastName)}
                        className="flex w-full flex-col items-center justify-center border border-[#cfe0f3] bg-[#e9eefb] py-2.5 text-[10px] font-bold uppercase tracking-wider text-[#10265f] hover:bg-[#10265f] hover:text-white"
                        style={{ borderRadius: 6 }}
                      >
                        <FileText className="mb-1 h-4 w-4" />
                        <span>Prescribe</span>
                      </button>
                    </div>

                    <button
                      onClick={() => navigate(`/doctor/vault/${patient._id}`)}
                      className="flex w-full items-center justify-center border border-[#cfe0f3] bg-white py-2.5 text-[10px] font-bold uppercase tracking-wider text-[#0047ab] hover:bg-[#e8f2ff]"
                      style={{ borderRadius: 6 }}
                    >
                      <ShieldCheck className="mr-2 h-4 w-4" /> Open Approved Vault
                    </button>
                    <button
                      onClick={() => handleRequestAccess(patient._id)}
                      disabled={requestingId === patient._id}
                      className="flex w-full items-center justify-center border border-[#9bdad2] bg-[#ddf7f4] py-2.5 text-[10px] font-bold uppercase tracking-wider text-[#0f8f84] hover:bg-[#14a397] hover:text-white disabled:opacity-50"
                      style={{ borderRadius: 6 }}
                    >
                      {requestingId === patient._id ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="mr-2 h-4 w-4" />
                      )}
                      {requestingId === patient._id ? 'Requesting...' : 'Request Record Access'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PatientRecordModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        patientId={selectedPatientId}
      />
      <PrescriptionModal key={isRxModalOpen ? selectedPatientId : 'closed'}
        isOpen={isRxModalOpen}
        onClose={() => setIsRxModalOpen(false)}
        patientId={selectedPatientId}
        patientName={selectedPatientName}
      />
    </div>
  );
};

export default MyPatients;
