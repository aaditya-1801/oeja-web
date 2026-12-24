import { useEffect, useState } from 'react';
import { X, Plus, Trash2, Pill, FileText, Send, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import api from '../../services/api';

const PrescriptionModal = ({ isOpen, onClose, patientId, patientName }) => {
    const [diagnosis, setDiagnosis] = useState('');
    const [doctorNotes, setDoctorNotes] = useState('');
    const [medications, setMedications] = useState([
        { name: '', dosage: '', frequency: '', duration: '' }
    ]);

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });

    const [visits, setVisits] = useState([]);
    const [visitId, setVisitId] = useState('');
    useEffect(() => {
        if (!isOpen) return;
        let active = true;
        setVisitId('');
        setVisits([]);
        api.get('/appointments/doctor-schedule').then(({ data }) => {
            if (active) setVisits(data.filter(v => v.patient?._id === patientId && ['Accepted', 'Completed'].includes(v.status)));
        }).catch(() => {
            if (active) setMessage({ type: 'error', text: 'Could not load visits. Reopen to attach a prescription.' });
        });
        return () => { active = false; };
    }, [isOpen, patientId]);
    if (!isOpen) return null;

    const handleAddMedication = () => {
        setMedications([...medications, { name: '', dosage: '', frequency: '', duration: '' }]);
    };

    const handleRemoveMedication = (index) => {
        const newMeds = [...medications];
        newMeds.splice(index, 1);
        setMedications(newMeds);
    };

    const handleMedChange = (index, field, value) => {
        const newMeds = [...medications];
        newMeds[index][field] = value;
        setMedications(newMeds);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setMessage({ type: '', text: '' });

        try {
            if (visitId) {
                await api.post('/prescriptions', { appointmentId: visitId, diagnosis, medicines: medications, advice: doctorNotes });
            } else await api.post('/medical-records', {
                patientId,
                diagnosis,
                medications,
                doctorNotes
            });

            setMessage({ type: 'success', text: 'Prescription sent successfully!' });

            // Clear form and close after 2 seconds
            setTimeout(() => {
                setDiagnosis('');
                setDoctorNotes('');
                setMedications([{ name: '', dosage: '', frequency: '', duration: '' }]);
                setMessage({ type: '', text: '' });
                onClose();
            }, 2000);

        } catch (err) {
            setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to send prescription.' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200 max-h-[90vh] flex flex-col">

                {/* Header */}
                <div className="flex justify-between items-center p-6 border-b bg-slate-50 shrink-0">
                    <div className="flex items-center space-x-3">
                        <div className="p-2 bg-indigo-600 rounded-lg text-white">
                            <FileText className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-900">Digital Prescription</h2>
                            <p className="text-xs text-slate-500 font-medium mt-0.5">For: <span className="text-slate-700">{patientName}</span></p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
                        <X className="w-5 h-5 text-slate-500" />
                    </button>
                </div>

                {/* Form Body - Scrollable */}
                <div className="p-6 overflow-y-auto flex-1">
                    {message.text && (
                        <div className={`mb-6 p-4 rounded-xl flex items-center space-x-3 ${message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-red-50 text-red-700 border border-red-100'
                            }`}>
                            {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                            <span className="text-sm font-semibold">{message.text}</span>
                        </div>
                    )}

                    <form id="rx-form" onSubmit={handleSubmit} className="space-y-6">

                        <label className="block text-sm font-bold text-slate-700">Appointment
                            <select className="mt-2 block w-full rounded-lg border p-3" value={visitId} onChange={e => setVisitId(e.target.value)}>
                                <option value="">General patient record</option>
                                {visits.map(v => <option key={v._id} value={v._id}>{v.date.slice(0, 10)} {v.timeSlot} IST / {v.mode}</option>)}
                            </select>
                            {visitId && <span>Sending this prescription completes the selected visit.</span>}
                        </label>
                        {/* Diagnosis */}
                        <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Primary Diagnosis</label>
                            <input
                                type="text"
                                required
                                value={diagnosis}
                                onChange={(e) => setDiagnosis(e.target.value)}
                                placeholder="e.g., Acute Bronchitis, Hypertension"
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-slate-700 font-medium"
                            />
                        </div>

                        {/* Medications Array */}
                        <div className="space-y-4">
                            <div className="flex items-center justify-between border-b pb-2">
                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center">
                                    <Pill className="w-3.5 h-3.5 mr-1.5" /> Rx Medications
                                </label>
                                <button
                                    type="button"
                                    onClick={handleAddMedication}
                                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center uppercase tracking-wider bg-indigo-50 px-3 py-1.5 rounded-lg transition-colors"
                                >
                                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Medicine
                                </button>
                            </div>

                            {medications.map((med, index) => (
                                <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-100 rounded-xl relative group">
                                    <div className="md:col-span-4">
                                        <input type="text" required placeholder="Medicine Name (e.g. Amoxicillin)" value={med.name} onChange={(e) => handleMedChange(index, 'name', e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                                    </div>
                                    <div className="md:col-span-3">
                                        <input type="text" required placeholder="Dosage (e.g. 500mg)" value={med.dosage} onChange={(e) => handleMedChange(index, 'dosage', e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                                    </div>
                                    <div className="md:col-span-2">
                                        <input type="text" required placeholder="Freq (e.g. 1-0-1)" value={med.frequency} onChange={(e) => handleMedChange(index, 'frequency', e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                                    </div>
                                    <div className="md:col-span-2">
                                        <input type="text" required placeholder="Days (e.g. 5 Days)" value={med.duration} onChange={(e) => handleMedChange(index, 'duration', e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                                    </div>
                                    <div className="md:col-span-1 flex items-center justify-center">
                                        {medications.length > 1 && (
                                            <button type="button" onClick={() => handleRemoveMedication(index)} className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Doctor Notes */}
                        <div>
                            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Additional Notes / Advice</label>
                            <textarea
                                rows="3"
                                value={doctorNotes}
                                onChange={(e) => setDoctorNotes(e.target.value)}
                                placeholder="e.g., Drink plenty of warm water. Avoid cold food."
                                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none text-slate-700 text-sm"
                            ></textarea>
                        </div>

                    </form>
                </div>

                {/* Footer */}
                <div className="p-6 border-t bg-slate-50 flex justify-end shrink-0">
                    <button
                        type="submit"
                        form="rx-form"
                        disabled={loading || message.type === 'success'}
                        className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-bold uppercase tracking-widest hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 flex items-center disabled:opacity-70"
                    >
                        {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                        {loading ? 'Sending...' : 'Send Prescription'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default PrescriptionModal;