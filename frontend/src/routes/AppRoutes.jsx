import { Routes, Route, Navigate } from 'react-router-dom';
import PrivateRoute from './PrivateRoute';
import RoleRoute from './RoleRoute';

// Auth Pages
import Login from '../pages/Auth/Login'; 
import PhoneLogin from '../pages/Auth/PhoneLogin';
import Register from '../pages/Auth/Register';
import DoctorRegister from '../pages/Auth/DoctorRegister'; 
import PartnerRegister from '../pages/Auth/PartnerRegister'; 
import AskDocPage from '../pages/AskDoc/AskDocPage';

// Patient Pages
import PatientHome from '../pages/PatientDashboard/PatientHome';
import BookAppointment from '../pages/PatientDashboard/BookAppointment';
import MyAppointments from '../pages/PatientDashboard/MyAppointments'; 
import PatientProfile from '../pages/PatientDashboard/PatientProfile'; 
import PatientRecords from '../pages/PatientDashboard/PatientRecords'; 
import ChatWithBot from '../pages/PatientDashboard/ChatWithBot';
import AiAnalysis from '../pages/PatientDashboard/AiAnalysis';
import PatientVault from '../pages/PatientDashboard/PatientVault';

// Doctor Pages
import DoctorHome from '../pages/DoctorDashboard/DoctorHome';
import DoctorSchedule from '../pages/DoctorDashboard/DoctorSchedule';
import MyPatients from '../pages/DoctorDashboard/MyPatients'; 
import DoctorProfile from '../pages/DoctorDashboard/DoctorProfile'; 

// Partner Pages
import PartnerHome from '../pages/PartnerDashboard/PartnerHome';
import ManageServices from '../pages/PartnerDashboard/ManageServices';
import VolunteerHome from '../pages/VolunteerDashboard/VolunteerHome';

// Admin Pages
import AdminHome from '../pages/AdminDashboard/AdminHome';
import AdminDoctorVerification from '../pages/AdminDashboard/AdminDoctorVerification';

// Home Page
import LandingPage from '../pages/Home/LandingPage';
import TeamPage from '../pages/Team/TeamPage';          
import CareersPage from '../pages/Careers/CareersPage'; 
import ResearchPage from '../pages/Research/ResearchPage';
import HelperRegister from '../pages/Auth/HelperRegister';
import HelperHome from '../pages/HelperDashboard/HelperHome';
import AdminHelperReview from '../pages/AdminDashboard/AdminHelperReview';
import AdminRekhaHospitals from '../pages/AdminDashboard/AdminRekhaHospitals';
import AdminRekhaBookings from '../pages/AdminDashboard/AdminRekhaBookings';
import AdminRekhaRefunds from '../pages/AdminDashboard/AdminRekhaRefunds';
import AdminRekhaOpsDesk from '../pages/AdminDashboard/AdminRekhaOpsDesk';
import RekhaBookingPage from '../pages/PatientDashboard/RekhaBookingPage';
import RekhaBookingsPage from '../pages/PatientDashboard/RekhaBookingsPage';
import RekhaBookingDetailsPage from '../pages/PatientDashboard/RekhaBookingDetailsPage';
import ScanIntakePage from '../pages/OejaScan/ScanIntakePage';
import ScanCaseHubPage from '../pages/OejaScan/ScanCaseHubPage';
import ScanReportPage from '../pages/OejaScan/ScanReportPage';
import RadiologyPortalPage from '../pages/OejaScan/RadiologyPortalPage';
import AdminOejaScanPage from '../pages/OejaScan/AdminOejaScanPage';

const AppRoutes = () => {
  return (
    <Routes>
      {/* 1. Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/team" element={<TeamPage />} />
      <Route path="/careers" element={<CareersPage />} />   
      <Route path="/research" element={<ResearchPage />} /> 
      <Route path="/login" element={<Login />} /> 
      <Route path="/login/phone" element={<PhoneLogin />} />
      <Route path="/register" element={<Register />} />
      <Route path="/register-doctor" element={<DoctorRegister />} />
      <Route path="/register-partner" element={<PartnerRegister />} />
      <Route path="/register-helper" element={<HelperRegister />} />
      <Route path="/askdoc" element={<AskDocPage />} />
      

      {/* 2. Protected Routes */}
      
      <Route element={<PrivateRoute />}>
        {/* OejaScan routes remain available to authenticated users. */}
        <Route path="/scan" element={<ScanIntakePage />} />
        <Route path="/scan/:id" element={<ScanCaseHubPage />} />
        <Route path="/scan/:id/report" element={<ScanReportPage />} />
      
        {/* Patient Only */}
        <Route element={<RoleRoute allowedRoles={['Patient']} />}>
          <Route path="/patient/dashboard" element={<PatientHome />} />
          <Route path="/patient/appointments/book" element={<BookAppointment />} />
          <Route path="/patient/appointments" element={<MyAppointments />} />
          <Route path="/patient/profile" element={<PatientProfile />} />
          <Route path="/patient/records" element={<PatientRecords />} />
          <Route path="/patient/chat" element={<ChatWithBot />} />
          <Route path="/patient/ai-analysis" element={<AiAnalysis />} />
          <Route path="/patient/vault" element={<PatientVault />} />
          <Route path="/patient/rekha/book" element={<RekhaBookingPage />} />
          <Route path="/patient/rekha/bookings" element={<RekhaBookingsPage />} />
          <Route path="/patient/rekha/bookings/:bookingId" element={<RekhaBookingDetailsPage />} />
          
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
          <Route path="/admin/dashboard" element={<AdminHome />} />
          <Route path="/admin/doctors" element={<AdminDoctorVerification />} />
          <Route path="/admin/oejascan" element={<AdminOejaScanPage />} />
          <Route path="/admin/rekha-helpers" element={<AdminHelperReview />} />
          <Route path="/admin/rekha-hospitals" element={<AdminRekhaHospitals />} />
          <Route path="/admin/rekha-bookings" element={<AdminRekhaBookings />} />
          <Route path="/admin/rekha-refunds" element={<AdminRekhaRefunds />} />
          <Route path="/admin/rekha-ops" element={<AdminRekhaOpsDesk />} />
        </Route>

        {/* Partner Only */}
        <Route element={<RoleRoute allowedRoles={['Partner']} />}>
          <Route path="/partner/dashboard" element={<PartnerHome />} />
          <Route path="/partner/dashboard/manage" element={<ManageServices />} />
        </Route>

        {/* Volunteer Only */}
        <Route element={<RoleRoute allowedRoles={['Volunteer']} />}>
          <Route path="/volunteer/dashboard" element={<VolunteerHome />} />
        </Route>

        {/* Rekha Helpers are separate from SOS Volunteers. */}
        <Route element={<RoleRoute allowedRoles={['Helper']} />}>
          <Route path="/rekha/helper" element={<HelperHome />} />
        </Route>

        <Route element={<RoleRoute allowedRoles={['Doctor', 'Admin']} />}>
          <Route path="/radiology" element={<RadiologyPortalPage />} />
        </Route>

      </Route>

      {/* Catch-all for bad URLs */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;
