import { Routes, Route, Navigate } from 'react-router-dom';
import PrivateRoute from './PrivateRoute';
import RoleRoute from './RoleRoute';

// Auth Pages
import Login from '../pages/Auth/Login'; 
import Register from '../pages/Auth/Register'; 

// Patient Pages
import PatientHome from '../pages/PatientDashboard/PatientHome';
import BookAppointment from '../pages/PatientDashboard/BookAppointment';
import MyAppointments from '../pages/PatientDashboard/MyAppointments'; 
import PatientProfile from '../pages/PatientDashboard/PatientProfile'; 
import PatientRecords from '../pages/PatientDashboard/PatientRecords'; 

// Doctor Pages
import DoctorHome from '../pages/DoctorDashboard/DoctorHome';
import DoctorSchedule from '../pages/DoctorDashboard/DoctorSchedule';
import MyPatients from '../pages/DoctorDashboard/MyPatients'; 
import DoctorProfile from '../pages/DoctorDashboard/DoctorProfile'; 

// Partner Pages
import PartnerHome from '../pages/PartnerDashboard/PartnerHome'; // <-- NEW IMPORT

// Admin Pages
import AdminHome from '../pages/AdminDashboard/AdminHome'; // <-- NEW IMPORT

// Home Page
import LandingPage from '../pages/Home/LandingPage';

const Placeholder = ({ title }) => (
  <div className="flex items-center justify-center h-screen text-2xl font-bold text-slate-700 bg-slate-50">
    {title}
  </div>
);

const AppRoutes = () => {
  return (
    <Routes>
      {/* 1. Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<Login />} /> 
      <Route path="/register" element={<Register />} /> 
      <Route path="/unauthorized" element={<Placeholder title="403 - Unauthorized Access" />} />

      {/* 2. Protected Routes (PrivateRoute handles Auth + Partner Approval Check) */}
      <Route element={<PrivateRoute />}>
      
        {/* Patient Only */}
        <Route element={<RoleRoute allowedRoles={['Patient']} />}>
          <Route path="/patient/dashboard" element={<PatientHome />} />
          <Route path="/patient/appointments/book" element={<BookAppointment />} />
          <Route path="/patient/appointments" element={<MyAppointments />} />
          <Route path="/patient/profile" element={<PatientProfile />} />
          <Route path="/patient/records" element={<PatientRecords />} />
        </Route>

        {/* Doctor Only */}
        <Route element={<RoleRoute allowedRoles={['Doctor']} />}>
          <Route path="/doctor/dashboard" element={<DoctorHome />} />
          <Route path="/doctor/schedule" element={<DoctorSchedule />} />
          <Route path="/doctor/patients" element={<MyPatients />} />
          <Route path="/doctor/profile" element={<DoctorProfile />} /> 
        </Route>

        {/* Admin Only */}
        <Route element={<RoleRoute allowedRoles={['Admin']} />}>
          <Route path="/admin/dashboard" element={<AdminHome />} /> {/* <-- REPLACED PLACEHOLDER */}
        </Route>

        {/* Partner Only */}
        <Route element={<RoleRoute allowedRoles={['Partner']} />}>
          <Route path="/partner/dashboard" element={<PartnerHome />} /> {/* <-- REPLACED PLACEHOLDER */}
        </Route>

      </Route>

      {/* Catch-all for bad URLs */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;