import { useState, useEffect } from 'react';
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
          console.error("Error fetching patient details:", err);
        } finally {
          setLoading(false);
        }
      };
      fetchPatientDetails();
    }
  }, [isOpen, patientId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex justify-between items-center p-6 border-b bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-blue-600 rounded-lg text-white">
              <Activity className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Medical History</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <div className="p-8">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-4" />
              <p className="text-slate-500 text-sm">Fetching clinical records...</p>
            </div>
          ) : patientData ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <p className="text-xs font-semibold text-slate-400 uppercase mb-1 tracking-wider">Blood Group</p>
                  <div className="flex items-center text-red-600 font-bold text-lg">
                    <Droplets className="w-5 h-5 mr-2" />
                    {patientData.bloodGroup || 'Not Specified'}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <p className="text-xs font-semibold text-slate-400 uppercase mb-1 tracking-wider">Gender</p>
                  <p className="text-slate-900 font-medium capitalize">{patientData.user?.gender || 'Not Specified'}</p>
                </div>
              </div>
              <div>
                <h4 className="flex items-center text-sm font-bold text-slate-900 mb-3 uppercase tracking-tight">
                  <AlertCircle className="w-4 h-4 mr-2 text-amber-500" />
                  Detailed History & Allergies
                </h4>
                <div className="p-5 bg-amber-50/40 border border-amber-100 rounded-xl text-slate-700 text-sm leading-relaxed italic">
                  {patientData.medicalHistory || 'No previous medical history recorded.'}
                </div>
              </div>
              <div className="pt-4 border-t border-slate-100">
                <p className="text-[10px] font-bold text-slate-400 uppercase mb-2">Primary Contact</p>
                <p className="text-sm text-slate-600">{patientData.user?.email} • {patientData.user?.phone || 'No Phone'}</p>
              </div>
            </div>
          ) : (
            <p className="text-center text-red-500">Failed to load patient data.</p>
          )}
        </div>
        <div className="p-6 border-t bg-slate-50 flex justify-end">
          <button onClick={onClose} className="px-6 py-2.5 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800 transition-colors">
            Close Records
          </button>
        </div>
      </div>
    </div>
  );
};

const MyPatients = () => {
  const [patients, setPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRxModalOpen, setIsRxModalOpen] = useState(false);
  const [selectedPatientName, setSelectedPatientName] = useState('');
  const [requestingId, setRequestingId] = useState(null);

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const response = await api.get('/doctors/my-patients');
        setPatients(response.data || []);
      } catch (err) {
        console.error("Failed to fetch patients:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchPatients();
  }, []);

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
      await api.post('/medical-records/request-access', { patientId });
      alert('Access request sent to patient successfully!');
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
    <div className="flex bg-slate-50 pt-20" style={{ minHeight: '100vh' }}>
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">My Patients</h1>
              <p className="text-slate-600 text-sm">Manage and view clinical records of your patient panel.</p>
            </div>
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search patients..."
                className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all shadow-sm"
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl py-20 text-center">
              <User className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-slate-900">No patients found</h3>
              <p className="text-slate-500 max-w-xs mx-auto">Your patient directory is empty or no one matches your search.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredPatients.map((patient) => (
                <div key={patient._id} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group flex flex-col justify-between">
                  <div>
                    <div className="flex items-center space-x-4 mb-6">
                      <div className="h-12 w-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                        <User className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          {patient.user?.firstName} {patient.user?.lastName}
                        </h3>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                          PID-{patient._id.slice(-6).toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <div className="space-y-3 mb-6">
                      <div className="flex items-center text-xs text-slate-500">
                        <Mail className="w-3.5 h-3.5 mr-3 text-slate-400" />
                        {patient.user?.email}
                      </div>
                      <div className="flex items-center text-xs text-slate-500">
                        <Phone className="w-3.5 h-3.5 mr-3 text-slate-400" />
                        {patient.user?.phone || 'Not available'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 mt-auto pt-4 border-t border-slate-100">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => openMedicalRecords(patient._id)}
                        className="w-full flex flex-col items-center justify-center py-2.5 bg-slate-50 text-slate-600 rounded-xl hover:bg-blue-50 hover:text-blue-600 transition-all text-[10px] font-bold uppercase tracking-wider border border-slate-200"
                      >
                        <Activity className="w-4 h-4 mb-1" />
                        <span>History</span>
                      </button>
                      <button
                        onClick={() => openPrescription(patient._id, patient.user?.firstName, patient.user?.lastName)}
                        className="w-full flex flex-col items-center justify-center py-2.5 bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-600 hover:text-white transition-all text-[10px] font-bold uppercase tracking-wider border border-indigo-100"
                      >
                        <FileText className="w-4 h-4 mb-1" />
                        <span>Prescribe</span>
                      </button>
                    </div>
                    {/* Request Access Button */}
                    <button
                      onClick={() => handleRequestAccess(patient._id)}
                      disabled={requestingId === patient._id}
                      className="w-full flex items-center justify-center py-2.5 bg-green-50 text-green-700 rounded-xl hover:bg-green-600 hover:text-white transition-all text-[10px] font-bold uppercase tracking-wider border border-green-100 disabled:opacity-50"
                    >
                      {requestingId === patient._id ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 mr-2" />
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
      <PrescriptionModal
        isOpen={isRxModalOpen}
        onClose={() => setIsRxModalOpen(false)}
        patientId={selectedPatientId}
        patientName={selectedPatientName}
      />
    </div>
  );
};

export default MyPatients;