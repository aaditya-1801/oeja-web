
import { useEffect, useState } from 'react';
import Sidebar from '../../components/common/Sidebar';
import {
  getVaultRecords,
  uploadVaultRecord,
  downloadVaultRecord,
  deleteVaultRecord,
} from '../../services/vault.service';

import {
  FileText,
  Upload,
  Download,
  Trash2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';

const RECORD_TYPES = [
  'Report',
  'Prescription',
  'Lab',
  'Discharge',
  'Bill',
  'Photo',
];

const PatientVault = () => {
  const [records, setRecords] = useState([]);
  const [file, setFile] = useState(null);
  const [recordType, setRecordType] = useState('Report');

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchRecords = async () => {
    try {
      setError('');
      const data = await getVaultRecords();
      setRecords(data.records || []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to load your Vault records.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const handleUpload = async (event) => {
    event.preventDefault();

    if (!file) {
      setError('Please select a file first.');
      return;
    }

    const allowedTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
    ];

    if (!allowedTypes.includes(file.type)) {
      setError('Only PDF, JPEG and PNG files are allowed.');
      return;
    }

    try {
      setUploading(true);
      setError('');
      setSuccess('');

      await uploadVaultRecord(file, recordType);

      setFile(null);
      event.target.reset();

      setSuccess('Medical document uploaded successfully!');
      await fetchRecords();

    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        'Upload failed. Please try again.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (recordId) => {
    try {
      setDownloadingId(recordId);
      setError('');

      const downloadUrl =
        await downloadVaultRecord(recordId);

      // Open the temporary signed URL
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');

    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to download this record.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (recordId) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this medical record?'
    );

    if (!confirmed) return;

    try {
      setDeletingId(recordId);
      setError('');
      setSuccess('');

      await deleteVaultRecord(recordId);

      setRecords((previous) =>
        previous.filter((record) => record._id !== recordId)
      );

      setSuccess('Record deleted successfully.');

    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to delete this record.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />

      <main className="relative flex-1 p-5 md:p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">

          {/* Header */}
          <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
            <div>
              <h1 className="text-3xl font-bold text-[#10265f]">
                My Health Vault
              </h1>
              <p className="text-slate-500 mt-2">
                Securely store and manage your medical documents.
              </p>
            </div>

            <div className="flex items-center gap-2 text-sm text-[#0f8f84]">
              <ShieldCheck size={20} />
              Private storage
            </div>
          </div>

          {/* Alerts */}
          {error && (
            <div className="mb-5 p-4 rounded-xl bg-red-50 text-red-700 flex gap-2">
              <AlertCircle size={20} />
              {error}
            </div>
          )}

          {success && (
            <div className="mb-5 p-4 rounded-xl bg-green-50 text-green-700">
              {success}
            </div>
          )}

          {/* Upload Section */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 mb-8">
            <div className="flex items-center gap-3 mb-5">
              <div className="p-3 rounded-xl bg-blue-50 text-[#0047ab]">
                <Upload size={22} />
              </div>

              <div>
                <h2 className="text-lg font-bold text-[#10265f]">
                  Upload Medical Document
                </h2>
                <p className="text-sm text-slate-500">
                  Supported formats: PDF, JPG and PNG
                </p>
              </div>
            </div>

            <form onSubmit={handleUpload}>
              <div className="grid md:grid-cols-2 gap-5">

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Record Type
                  </label>

                  <select
                    value={recordType}
                    onChange={(event) =>
                      setRecordType(event.target.value)
                    }
                    className="w-full border border-slate-200 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-200"
                  >
                    {RECORD_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Choose Document
                  </label>

                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(event) =>
                      setFile(event.target.files?.[0] || null)
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
              </div>

              {file && (
                <p className="text-sm text-slate-500 mt-3">
                  Selected: {file.name}
                </p>
              )}

              <button
                type="submit"
                disabled={uploading}
                className="mt-5 px-6 py-3 rounded-xl bg-[#0047ab] text-white font-semibold flex items-center gap-2 hover:bg-[#003783] disabled:opacity-60"
              >
                {uploading ? (
                  <>
                    <Loader2 className="animate-spin" size={18} />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload size={18} />
                    Upload to Vault
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Records Section */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">

            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold text-[#10265f]">
                  My Documents
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {records.length} document(s) stored
                </p>
              </div>

              <button
                onClick={fetchRecords}
                className="p-3 rounded-xl bg-blue-50 text-[#0047ab]"
                title="Refresh records"
              >
                <RefreshCw size={19} />
              </button>
            </div>

            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin text-blue-600" size={32} />
              </div>
            ) : records.length === 0 ? (
              <div className="text-center py-12">
                <FileText
                  size={45}
                  className="mx-auto text-slate-300 mb-3"
                />
                <h3 className="font-semibold text-slate-700">
                  No documents yet
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Upload your first medical document to get started.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {records.map((record) => (
                  <div
                    key={record._id}
                    className="flex flex-wrap items-center justify-between gap-4 border border-slate-100 rounded-xl p-4 hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-3 rounded-xl bg-blue-50 text-[#0047ab]">
                        <FileText size={22} />
                      </div>

                      <div>
                        <h3 className="font-semibold text-[#10265f]">
                          {record.type || 'Medical Document'}
                        </h3>

                        <p className="text-xs text-slate-500 mt-1">
                          Source: {record.source}
                        </p>

                        <p className="text-xs text-slate-500">
                          {new Date(record.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleDownload(record._id)}
                        disabled={downloadingId === record._id}
                        className="p-2.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                        title="Download"
                      >
                        {downloadingId === record._id ? (
                          <Loader2 className="animate-spin" size={19} />
                        ) : (
                          <Download size={19} />
                        )}
                      </button>

                      <button
                        onClick={() => handleDelete(record._id)}
                        disabled={deletingId === record._id}
                        className="p-2.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50"
                        title="Delete"
                      >
                        {deletingId === record._id ? (
                          <Loader2 className="animate-spin" size={19} />
                        ) : (
                          <Trash2 size={19} />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

export default PatientVault;
