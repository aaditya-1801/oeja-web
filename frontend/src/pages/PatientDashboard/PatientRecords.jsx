import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { FileText, Pill, Activity, Calendar, User, Loader2, Download, ShieldCheck, ShieldX, Clock } from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

const PatientRecords = () => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState(null);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [accessRequests, setAccessRequests] = useState([]);
  const [respondingId, setRespondingId] = useState(null);

  const liveRevision = useLiveRevision('records family');
  useEffect(() => {
    const fetchMyRecords = async () => {
      try {
        const profileRes = await api.get('/patients/profile');
        const patientId = profileRes.data._id;
        const recordsRes = await api.get(`/medical-records/patient/${patientId}`);
        setRecords(recordsRes.data);
      } catch (err) {
        console.error("Failed to fetch records:", err);
      } finally {
        setLoading(false);
      }
    };

    const fetchAccessRequests = async () => {
      try {
        const res = await api.get('/medical-records/access-requests');
        setAccessRequests(res.data);
      } catch (err) {
        console.error("Failed to fetch access requests:", err);
      }
    };

    fetchMyRecords();
    fetchAccessRequests();
  }, [liveRevision]);

  const handleRespond = async (requestId, status) => {
    setRespondingId(requestId);
    try {
      await api.put(`/medical-records/respond-access/${requestId}`, { status });
      setAccessRequests(prev =>
        prev.map(r => r._id === requestId ? { ...r, status } : r)
      );
      alert(`Access ${status} successfully!`);
    } catch {
      alert('Failed to respond. Please try again.');
    } finally {
      setRespondingId(null);
    }
  };

  const downloadPDF = async (recordId, diagnosis) => {
    setDownloadingId(recordId);
    const element = document.getElementById(`prescription-${recordId}`);
    if (!element) {
      setDownloadingId(null);
      return;
    }
    try {
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      const cleanDiagnosis = diagnosis.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 20);
      pdf.save(`OejaSwasthSetu_Rx_${cleanDiagnosis}.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      alert("Please select a file");
      return;
    }
    try {
      setUploading(true);
      const formData = new FormData();
      formData.append("file", file);
      await api.post("/medical-records/upload", formData);
      alert("Upload successful");
      window.location.reload();
    } catch (err) {
      console.error(err);
      alert("Upload failed");
    } finally {
      setUploading(false);
    }
  };

  if (loading) return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden flex flex-col items-center justify-center">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
        <Loader2 className="relative w-10 h-10 animate-spin mb-4" style={{ color: '#0047ab' }} />
        <p className="relative text-[#49617f] font-medium text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
          Loading your medical records...
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-8">
          <div className="max-w-4xl mx-auto">
            <div className="mb-8">
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
                My Prescriptions &amp; <span className="text-3xl font-bold text-[#07112e]">Records</span>
              </h1>
              <p className="mt-1.5 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                View digital prescriptions, upload records, and manage doctor access.
              </p>
            </div>

            {/* UPLOAD SECTION */}
            <div
              className="bg-white/86 backdrop-blur p-6 rounded-2xl border mb-6"
              style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
            >
              <h2 className="text-lg font-bold mb-4 text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Upload Medical Record
              </h2>
              <div className="rounded-xl border border-dashed p-4" style={{ borderColor: '#a9c8ef', background: '#f4f8fd' }}>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => setFile(e.target.files[0])}
                  className="w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-[#0047ab]/10 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-[#0047ab] hover:file:bg-[#0047ab]/15"
                />
                <p className="mt-2 text-xs text-slate-500">
                  {file ? `Selected: ${file.name}` : 'Accepted formats: PDF, JPG, JPEG, PNG'}
                </p>
              </div>
              <button
                onClick={handleUpload}
                disabled={uploading}
                className="mt-4 px-4 py-2 rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                style={{ background: '#0047ab', color: '#fff', fontFamily: "'DM Sans', sans-serif" }}
                onMouseEnter={(e) => !uploading && (e.currentTarget.style.background = '#003a8c')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
              >
                {uploading ? 'Uploading...' : 'Upload'}
              </button>
            </div>

            {/* ACCESS REQUESTS SECTION */}
            {accessRequests.length > 0 && (
              <div
                className="bg-white/86 backdrop-blur p-6 rounded-2xl border mb-6"
                style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
              >
                <h2 className="text-lg font-bold mb-4 flex items-center text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                  <ShieldCheck className="w-5 h-5 mr-2" style={{ color: '#0047ab' }} />
                  Doctor Access Requests
                </h2>
                <div className="space-y-4">
                  {accessRequests.map((request) => (
                    <div
                      key={request._id}
                      className="flex items-center justify-between p-4 rounded-xl border"
                      style={{ background: '#f4f8fd', borderColor: '#e9eefb' }}
                    >
                      <div>
                        <p className="font-semibold text-[#07112e]">
                          Dr. {request.doctor?.user?.firstName} {request.doctor?.user?.lastName}
                        </p>
                        <p className="text-xs text-slate-500 flex items-center mt-1">
                          <Clock className="w-3 h-3 mr-1" />
                          {new Date(request.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}
                        </p>
                      </div>

                      {request.status === 'Pending' ? (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleRespond(request._id, 'Approved')}
                            disabled={respondingId === request._id}
                            className="flex items-center px-3 py-1.5 text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
                            style={{ background: '#14a397', color: '#fff' }}
                          >
                            {respondingId === request._id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-3 h-3 mr-1" />
                            )}
                            Approve
                          </button>
                          <button
                            onClick={() => handleRespond(request._id, 'Rejected')}
                            disabled={respondingId === request._id}
                            className="flex items-center px-3 py-1.5 text-xs font-bold rounded-lg transition-colors disabled:opacity-50 border"
                            style={{ background: 'rgba(225,29,72,0.06)', color: '#e11d48', borderColor: 'rgba(225,29,72,0.2)' }}
                          >
                            <ShieldX className="w-3 h-3 mr-1" />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span
                          className="px-3 py-1 rounded-full text-xs font-bold"
                          style={
                            request.status === 'Approved'
                              ? { background: 'rgba(20,163,151,0.12)', color: '#14a397' }
                              : { background: 'rgba(225,29,72,0.1)', color: '#e11d48' }
                          }
                        >
                          {request.status}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* RECORDS LIST */}
            {records.length === 0 ? (
              <div
                className="bg-white/86 backdrop-blur border-2 border-dashed rounded-2xl py-20 text-center"
                style={{ borderColor: '#cfe0f3' }}
              >
                <FileText className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-[#07112e]">No Records Found</h3>
                <p className="text-slate-500 max-w-sm mx-auto mt-2">You don't have any digital prescriptions yet.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {records.map((record) => (
                  <div
                    key={record._id}
                    className="bg-white/86 backdrop-blur border rounded-2xl overflow-hidden hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)] transition-shadow relative"
                    style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                  >
                    <div className="absolute top-6 right-6 z-10 hidden md:block">
                      <button
                          onClick={() => {
                          if (record.fileUrl) {
                            window.open(record.fileUrl, '_blank');
                          } else {
                            downloadPDF(record._id, record.condition || record.diagnosis || 'Record');
                          }
                        }}
                        disabled={downloadingId === record._id}
                        className="flex items-center px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shadow-sm disabled:opacity-50"
                        style={{ background: '#0047ab', color: '#fff' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#003a8c')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
                      >
                        {downloadingId === record._id ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4 mr-2" />
                        )}
                        {downloadingId === record._id ? 'Generating...' : 'Download PDF'}
                      </button>
                    </div>

                    {/* NOTE: kept plain bg-white here on purpose — this block is captured by
                        html2canvas for the PDF export, so it must stay fully opaque white. */}
                    <div id={`prescription-${record._id}`} className="bg-white">
                      <div className="flex flex-col md:flex-row md:items-center justify-between p-6 border-b" style={{ borderColor: '#e9eefb', background: '#f8fafd' }}>
                        <div className="pr-32">
                          <div className="flex items-center space-x-2 mb-2">
                            <span
                              className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full"
                              style={{ background: '#e8f2ff', color: '#0047ab' }}
                            >
                              {record.recordType || 'Prescription'}
                            </span>
                            <span className="flex items-center text-xs text-slate-500 font-medium">
                              <Calendar className="w-3.5 h-3.5 mr-1" />
                              {new Date(record.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}
                            </span>
                          </div>
                          <h3 className="text-xl font-bold text-[#07112e] flex items-center">
                            <Activity className="w-5 h-5 mr-2" style={{ color: '#0047ab' }} />
                            {record.condition || record.diagnosis || 'General Checkup'}
                          </h3>
                        </div>
                        {record.doctor && (
                          <div className="mt-4 md:mt-0 flex items-center p-3 bg-white border rounded-xl" style={{ borderColor: '#cfe0f3' }}>
                            <div
                              className="w-10 h-10 rounded-full flex items-center justify-center mr-3"
                              style={{ background: '#e8f2ff', color: '#0047ab' }}
                            >
                              <User className="w-5 h-5" />
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Prescribed By</p>
                              <p className="text-sm font-bold text-[#07112e]">Dr. {record.doctor?.user?.firstName} {record.doctor?.user?.lastName}</p>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="p-6">
                        {record.medications?.length > 0 && (
                          <>
                            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center">
                              <Pill className="w-4 h-4 mr-2" />
                              Prescribed Medications
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {record.medications.map((med, idx) => (
                                <div
                                  key={idx}
                                  className="flex flex-col p-4 border rounded-xl relative overflow-hidden"
                                  style={{ borderColor: '#e9eefb', background: '#f8fafd' }}
                                >
                                  <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: '#0047ab' }}></div>
                                  <p className="font-bold text-[#07112e] text-base">{med.name}</p>
                                  <div className="mt-2 flex flex-wrap gap-2 text-xs font-medium text-slate-600">
                                    <span className="bg-white px-2 py-1 rounded-md shadow-sm border" style={{ borderColor: '#e9eefb' }}>Dosage: {med.dosage}</span>
                                    <span className="bg-white px-2 py-1 rounded-md shadow-sm border" style={{ borderColor: '#e9eefb' }}>Freq: {med.frequency}</span>
                                    <span className="bg-white px-2 py-1 rounded-md shadow-sm border" style={{ borderColor: '#e9eefb' }}>Days: {med.duration}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </>
                        )}

                        {(record.notes || record.doctorNotes) && (
                          <div className="mt-6 p-4 rounded-xl border" style={{ background: 'rgba(180,131,31,0.06)', borderColor: 'rgba(180,131,31,0.2)' }}>
                            <p className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: '#9a6c14' }}>Doctor's Advice</p>
                            <p className="text-sm text-[#49617f] italic">"{record.notes || record.doctorNotes}"</p>
                          </div>
                        )}

                        {record.fileUrl && (
                          <div className="mt-4">
                            <a
                              href={record.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline font-medium"
                              style={{ color: '#0047ab' }}
                            >
                              View Uploaded File
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="md:hidden p-4 border-t" style={{ borderColor: '#e9eefb', background: '#f8fafd' }}>
                      <button
                         onClick={() => {
                            if (record.fileUrl) {
                              window.open(record.fileUrl, '_blank');
                            } else {
                              downloadPDF(record._id, record.condition || record.diagnosis || 'Record');
                            }
                          }}
                        disabled={downloadingId === record._id}
                        className="w-full flex items-center justify-center px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition-colors shadow-sm disabled:opacity-50"
                        style={{ background: '#0047ab', color: '#fff' }}
                      >
                        {downloadingId === record._id ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4 mr-2" />
                        )}
                        {downloadingId === record._id ? 'Generating...' : 'Download PDF'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PatientRecords;