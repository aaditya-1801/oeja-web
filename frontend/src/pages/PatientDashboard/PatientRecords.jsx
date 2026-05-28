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
  }, []);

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
      pdf.save(`SwasthSetu_Rx_${cleanDiagnosis}.pdf`);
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
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      <div className="flex-1 flex flex-col items-center justify-center">
        <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-4" />
        <p className="text-slate-500 font-medium">Loading your medical records...</p>
      </div>
    </div>
  );

  return (
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-4xl mx-auto">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">My Prescriptions & Records</h1>
            <p className="text-slate-600">View digital prescriptions, upload records, and manage doctor access.</p>
          </div>

          {/* UPLOAD SECTION */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 mb-6 shadow-sm">
            <h2 className="text-lg font-bold mb-4">Upload Medical Record</h2>
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFile(e.target.files[0])}
                className="w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-100 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-indigo-700 hover:file:bg-indigo-200"
              />
              <p className="mt-2 text-xs text-slate-500">
                {file ? `Selected: ${file.name}` : 'Accepted formats: PDF, JPG, JPEG, PNG'}
              </p>
            </div>
            <button
              onClick={handleUpload}
              disabled={uploading}
              className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
          </div>

          {/* ACCESS REQUESTS SECTION */}
          {accessRequests.length > 0 && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 mb-6">
              <h2 className="text-lg font-bold mb-4 flex items-center">
                <ShieldCheck className="w-5 h-5 mr-2 text-indigo-600" />
                Doctor Access Requests
              </h2>
              <div className="space-y-4">
                {accessRequests.map((request) => (
                  <div key={request._id} className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                    <div>
                      <p className="font-semibold text-slate-900">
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
                          className="flex items-center px-3 py-1.5 bg-green-600 text-white text-xs font-bold rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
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
                          className="flex items-center px-3 py-1.5 bg-red-100 text-red-600 text-xs font-bold rounded-lg hover:bg-red-600 hover:text-white transition-colors disabled:opacity-50"
                        >
                          <ShieldX className="w-3 h-3 mr-1" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                        request.status === 'Approved'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-red-100 text-red-700'
                      }`}>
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
            <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl py-20 text-center">
              <FileText className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-slate-900">No Records Found</h3>
              <p className="text-slate-500 max-w-sm mx-auto mt-2">You don't have any digital prescriptions yet.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {records.map((record) => (
                <div
                  key={record._id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow relative"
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
                      className="flex items-center px-4 py-2 bg-slate-900 text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-indigo-600 transition-colors shadow-sm disabled:opacity-50"
                    >
                      {downloadingId === record._id ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4 mr-2" />
                      )}
                      {downloadingId === record._id ? 'Generating...' : 'Download PDF'}
                    </button>
                  </div>

                  <div id={`prescription-${record._id}`} className="bg-white">
                    <div className="flex flex-col md:flex-row md:items-center justify-between p-6 border-b border-slate-100 bg-slate-50/50">
                      <div className="pr-32">
                        <div className="flex items-center space-x-2 mb-2">
                          <span className="px-3 py-1 bg-indigo-100 text-indigo-700 text-[10px] font-bold uppercase tracking-wider rounded-full">
                            {record.recordType || 'Prescription'}
                          </span>
                          <span className="flex items-center text-xs text-slate-500 font-medium">
                            <Calendar className="w-3.5 h-3.5 mr-1" />
                            {new Date(record.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}
                          </span>
                        </div>
                        <h3 className="text-xl font-bold text-slate-900 flex items-center">
                          <Activity className="w-5 h-5 mr-2 text-indigo-500" />
                          {record.condition || record.diagnosis || 'General Checkup'}
                        </h3>
                      </div>
                      {record.doctor && (
                        <div className="mt-4 md:mt-0 flex items-center p-3 bg-white border border-slate-200 rounded-xl">
                          <div className="w-10 h-10 bg-indigo-50 rounded-full flex items-center justify-center text-indigo-600 mr-3">
                            <User className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Prescribed By</p>
                            <p className="text-sm font-bold text-slate-900">Dr. {record.doctor?.user?.firstName} {record.doctor?.user?.lastName}</p>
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
                              <div key={idx} className="flex flex-col p-4 border border-slate-100 bg-slate-50 rounded-xl relative overflow-hidden">
                                <div className="absolute left-0 top-0 bottom-0 w-1 bg-indigo-500"></div>
                                <p className="font-bold text-slate-900 text-base">{med.name}</p>
                                <div className="mt-2 flex flex-wrap gap-2 text-xs font-medium text-slate-600">
                                  <span className="bg-white px-2 py-1 rounded-md shadow-sm border border-slate-100">Dosage: {med.dosage}</span>
                                  <span className="bg-white px-2 py-1 rounded-md shadow-sm border border-slate-100">Freq: {med.frequency}</span>
                                  <span className="bg-white px-2 py-1 rounded-md shadow-sm border border-slate-100">Days: {med.duration}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}

                      {(record.notes || record.doctorNotes) && (
                        <div className="mt-6 p-4 bg-amber-50/50 border border-amber-100 rounded-xl">
                          <p className="text-[10px] font-bold text-amber-600 uppercase tracking-widest mb-1">Doctor's Advice</p>
                          <p className="text-sm text-slate-700 italic">"{record.notes || record.doctorNotes}"</p>
                        </div>
                      )}

                      {record.fileUrl && (
                        <div className="mt-4">
                          <a
                            href={record.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline font-medium"
                          >
                            View Uploaded File
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="md:hidden p-4 border-t border-slate-100 bg-slate-50">
                    <button
                       onClick={() => {
                          if (record.fileUrl) {
                            window.open(record.fileUrl, '_blank');
                          } else {
                            downloadPDF(record._id, record.condition || record.diagnosis || 'Record');
                          }
                        }}
                      disabled={downloadingId === record._id}
                      className="w-full flex items-center justify-center px-4 py-3 bg-slate-900 text-white text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-indigo-600 transition-colors shadow-sm disabled:opacity-50"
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
  );
};

export default PatientRecords;