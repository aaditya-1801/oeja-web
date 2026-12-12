import { useState, useEffect } from 'react';
import api from '../../services/api';
import Sidebar from '../../components/common/Sidebar';
import { 
  Building2, 
  MapPin, 
  Clock, 
  Stethoscope, 
  Truck, 
  Pill, 
  Save, 
  Loader2, 
  CheckCircle,
  AlertCircle
} from 'lucide-react';

const ManageServices = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const [formData, setFormData] = useState({
    partnerType: '',
    clinicName: '',
    officialPhone: '',
    facilities: '', 
    address: { street: '', city: '', state: '', zipCode: '' },
    operatingHours: { openTime: '', closeTime: '', is24x7: false },
    hospitalDetails: { totalICUBeds: 0, availableICUBeds: 0, totalGeneralBeds: 0, availableGeneralBeds: 0 },
    ambulanceDetails: { vehicleNumber: '', isAvailable: true },
    chemistDetails: { homeDeliveryAvailable: false }
  });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/partner/profile');
        const data = res.data;
        
        setFormData(prev => ({
          partnerType: data.partnerType || '',
          clinicName: data.clinicName || '',
          officialPhone: data.officialPhone || '',
          facilities: data.facilities?.join(', ') || '',
          address: { ...prev.address, ...data.address },
          operatingHours: { ...prev.operatingHours, ...data.operatingHours },
          hospitalDetails: {
            totalICUBeds: data.hospitalDetails?.beds?.totalICUBeds ?? data.hospitalDetails?.totalICUBeds ?? prev.hospitalDetails.totalICUBeds,
            availableICUBeds: data.hospitalDetails?.beds?.availableICUBeds ?? data.hospitalDetails?.availableICUBeds ?? prev.hospitalDetails.availableICUBeds,
            totalGeneralBeds: data.hospitalDetails?.beds?.totalGeneralBeds ?? data.hospitalDetails?.totalGeneralBeds ?? prev.hospitalDetails.totalGeneralBeds,
            availableGeneralBeds: data.hospitalDetails?.beds?.availableGeneralBeds ?? data.hospitalDetails?.availableGeneralBeds ?? prev.hospitalDetails.availableGeneralBeds,
          },
          ambulanceDetails: { ...prev.ambulanceDetails, ...data.ambulanceDetails },
          chemistDetails: { ...prev.chemistDetails, ...data.chemistDetails }
        }));
      } catch (err) {
        console.error("Failed to load profile:", err.response?.data?.message || err.message);
        setMessage({ type: 'error', text: 'Failed to load profile data.' });
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []); 

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const inputValue = type === 'checkbox' ? checked : value;

    if (name.includes('.')) {
      const [parent, child] = name.split('.');
      setFormData((prev) => ({
        ...prev,
        [parent]: { ...prev[parent], [child]: inputValue }
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: inputValue }));
    }
  };

  const validateForm = (data) => {
    const errors = {};
    if (!data.clinicName) errors.clinicName = 'Facility name is required.';
    if (!data.address.street || !data.address.city || !data.address.zipCode) errors.address = 'Complete address is required.';
    if (!/^[0-9]{10}$/.test(data.officialPhone)) errors.officialPhone = 'Phone must be 10 digits.';
    if (data.partnerType === 'Hospital') {
      if (data.hospitalDetails.totalICUBeds < 0 || data.hospitalDetails.totalGeneralBeds < 0) errors.hospitalDetails = 'Bed counts can’t be negative.';
    }
    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validateForm(formData);
    if (Object.keys(errors).length > 0) {
      setMessage({ type: 'error', text: Object.values(errors)[0] });
      return;
    }

    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      const rawFacilities = formData.facilities || '';
      const payload = {
        ...formData,
        facilities: rawFacilities.split(',').map(f => f.trim()).filter(f => f),
        hospitalDetails: {
          beds: {
            totalICUBeds: Number(formData.hospitalDetails.totalICUBeds),
            availableICUBeds: Number(formData.hospitalDetails.availableICUBeds),
            totalGeneralBeds: Number(formData.hospitalDetails.totalGeneralBeds),
            availableGeneralBeds: Number(formData.hospitalDetails.availableGeneralBeds),
          }
        }
      };

      await api.put('/partner/profile', payload);
      setMessage({ type: 'success', text: 'Services updated successfully!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (err) {
      console.error('Update Error:', err);
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to update services.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center bg-slate-50" style={{ minHeight: '100vh' }}>
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row bg-slate-50" style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}>
      <Sidebar />
      <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
      <div className="max-w-4xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-slate-900 font-serif flex items-center gap-3">
            <Building2 className="text-indigo-600 w-7 h-7" /> Facility Settings
          </h2>
          <p className="text-slate-600 mt-1">Manage your operational details and specialized services.</p>
        </div>

        {message.text && (
          <div className={`mb-6 p-4 rounded-xl flex items-center gap-3 text-sm font-bold ${
            message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}>
            {message.type === 'success' ? <CheckCircle className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8">
          
          {/* SECTION 1: General Information */}
          <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="text-lg font-bold text-slate-800 mb-6 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-500" /> General Information
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Partner Type</label>
                <input 
                  value={formData.partnerType || 'Missing Data'} 
                  disabled
                  className="w-full px-4 py-3 bg-slate-100 text-slate-500 font-bold border border-slate-200 rounded-xl cursor-not-allowed" 
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Entity Name</label>
                <input name="clinicName" value={formData.clinicName} onChange={handleChange} required
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
              </div>
              
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Facilities (Comma Separated)</label>
                <input name="facilities" value={formData.facilities} onChange={handleChange} placeholder="X-Ray, ICU, Pharmacy"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
              </div>

              <div className="space-y-2 md:col-span-3">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Contact Number</label>
                <input type="tel" name="officialPhone" value={formData.officialPhone} onChange={handleChange} placeholder="10-digit contact number"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
              </div>
            </div>
          </div>

          {/* SECTION 2: Dynamic Role-Specific Settings */}
          <div className="bg-indigo-50 p-4 sm:p-6 lg:p-8 rounded-2xl border border-indigo-100 shadow-sm">
            
            {formData.partnerType === 'Hospital' && (
              <>
                <h3 className="text-lg font-bold text-indigo-900 mb-6 flex items-center gap-2">
                  <Stethoscope className="w-5 h-5 text-indigo-600" /> Hospital Capacity
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-600 uppercase tracking-widest">Total ICU Beds</label>
                    <input type="number" min="0" name="hospitalDetails.totalICUBeds" value={formData.hospitalDetails.totalICUBeds} onChange={handleChange}
                      className="w-full px-4 py-3 bg-white border border-indigo-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-600 uppercase tracking-widest">Available ICU Beds</label>
                    <input type="number" min="0" name="hospitalDetails.availableICUBeds" value={formData.hospitalDetails.availableICUBeds} onChange={handleChange}
                      className="w-full px-4 py-3 bg-white border border-indigo-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-600 uppercase tracking-widest">Total General Beds</label>
                    <input type="number" min="0" name="hospitalDetails.totalGeneralBeds" value={formData.hospitalDetails.totalGeneralBeds} onChange={handleChange}
                      className="w-full px-4 py-3 bg-white border border-indigo-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-600 uppercase tracking-widest">Available General Beds</label>
                    <input type="number" min="0" name="hospitalDetails.availableGeneralBeds" value={formData.hospitalDetails.availableGeneralBeds} onChange={handleChange}
                      className="w-full px-4 py-3 bg-white border border-indigo-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                </div>
              </>
            )}

            {formData.partnerType === 'Ambulance' && (
              <>
                <h3 className="text-lg font-bold text-indigo-900 mb-6 flex items-center gap-2">
                  <Truck className="w-5 h-5 text-indigo-600" /> Fleet Management
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-600 uppercase tracking-widest">Vehicle Number</label>
                    <input name="ambulanceDetails.vehicleNumber" value={formData.ambulanceDetails.vehicleNumber} onChange={handleChange}
                      className="w-full px-4 py-3 bg-white border border-indigo-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                  <label className="flex items-center gap-3 cursor-pointer mt-6 p-4 bg-white border border-indigo-200 rounded-xl">
                    <input type="checkbox" name="ambulanceDetails.isAvailable" checked={formData.ambulanceDetails.isAvailable} onChange={handleChange}
                      className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500" />
                    <span className="font-bold text-indigo-900">Vehicle Currently Available for Dispatch</span>
                  </label>
                </div>
              </>
            )}

            {formData.partnerType === 'Chemist' && (
              <>
                <h3 className="text-lg font-bold text-indigo-900 mb-6 flex items-center gap-2">
                  <Pill className="w-5 h-5 text-indigo-600" /> Pharmacy Services
                </h3>
                <label className="flex items-center gap-3 cursor-pointer p-4 bg-white border border-indigo-200 rounded-xl">
                  <input type="checkbox" name="chemistDetails.homeDeliveryAvailable" checked={formData.chemistDetails.homeDeliveryAvailable} onChange={handleChange}
                    className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500" />
                  <span className="font-bold text-indigo-900">Offer Home Delivery for Medicines</span>
                </label>
              </>
            )}

          </div>

          {/* SECTION 3: Location & Hours */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-2xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold text-slate-800 mb-6 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-indigo-500" /> Location
              </h3>
              <div className="space-y-4">
                <input name="address.street" value={formData.address.street} onChange={handleChange} placeholder="Street Address"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input name="address.city" value={formData.address.city} onChange={handleChange} placeholder="City"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  <input name="address.zipCode" value={formData.address.zipCode} onChange={handleChange} placeholder="ZIP Code"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                </div>
              </div>
            </div>

            <div className="bg-white p-4 sm:p-6 lg:p-8 rounded-2xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold text-slate-800 mb-6 flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-500" /> Operating Hours
              </h3>
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Opening Time</label>
                    <input type="time" name="operatingHours.openTime" value={formData.operatingHours.openTime} onChange={handleChange}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Closing Time</label>
                    <input type="time" name="operatingHours.closeTime" value={formData.operatingHours.closeTime} onChange={handleChange}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                </div>
                <label className="flex items-center gap-3 cursor-pointer mt-4">
                  <input type="checkbox" name="operatingHours.is24x7" checked={formData.operatingHours.is24x7} onChange={handleChange}
                    className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500" />
                  <span className="font-bold text-slate-700">Open 24/7</span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button type="submit" disabled={saving}
              className="px-8 py-4 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 disabled:opacity-70 flex items-center gap-2"
            >
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {saving ? 'Saving Changes...' : 'Save Facility Settings'}
            </button>
          </div>

        </form>
      </div>
      </div>
    </div>
  );
};

export default ManageServices;