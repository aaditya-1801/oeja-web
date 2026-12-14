
import { Routes, Route, Navigate } from "react-router-dom";
import PrivateRoute from "./PrivateRoute";
import RoleRoute from "./RoleRoute";

// Auth Pages
import Login from "../pages/Auth/Login";
import PhoneLogin from "../pages/Auth/PhoneLogin";
import Register from "../pages/Auth/Register";
import DoctorRegister from "../pages/Auth/DoctorRegister";
import HelperRegister from "../pages/Auth/HelperRegister";
import AskDocPage from "../pages/AskDoc/AskDocPage";

// Patient Pages
import PatientHome from "../pages/PatientDashboard/PatientHome";
import BookAppointment from "../pages/PatientDashboard/BookAppointment";
import MyAppointments from "../pages/PatientDashboard/MyAppointments";
import PatientProfile from "../pages/PatientDashboard/PatientProfile";
import PatientRecords from "../pages/PatientDashboard/PatientRecords";
import PatientVault from "../pages/PatientDashboard/PatientVault";
import VaultAccess from "../pages/PatientDashboard/VaultAccess";
import AbhaPage from "../pages/PatientDashboard/AbhaPage";
import RekhaBookingPage from "../pages/PatientDashboard/RekhaBookingPage";
import RekhaBookingsPage from "../pages/PatientDashboard/RekhaBookingsPage";
import RekhaBookingDetailsPage from "../pages/PatientDashboard/RekhaBookingDetailsPage";

// Doctor Pages
import DoctorHome from "../pages/DoctorDashboard/DoctorHome";
import DoctorSchedule from "../pages/DoctorDashboard/DoctorSchedule";
import MyPatients from "../pages/DoctorDashboard/MyPatients";
import DoctorProfile from "../pages/DoctorDashboard/DoctorProfile";
import DoctorVaultRecords from "../pages/DoctorDashboard/DoctorVaultRecords";

// Rekha Helper Pages
import HelperHome from "../pages/HelperDashboard/HelperHome";

// Admin Pages
import AdminHome from "../pages/AdminDashboard/AdminHome";
import AdminDoctorVerification from "../pages/AdminDashboard/AdminDoctorVerification";
import AdminHelperReview from "../pages/AdminDashboard/AdminHelperReview";
import AdminRekhaHospitals from "../pages/AdminDashboard/AdminRekhaHospitals";
import AdminRekhaBookings from "../pages/AdminDashboard/AdminRekhaBookings";
import AdminRekhaRefunds from "../pages/AdminDashboard/AdminRekhaRefunds";
import AdminRekhaOpsDesk from "../pages/AdminDashboard/AdminRekhaOpsDesk";

// Public Marketing Pages
import LandingPage from "../pages/Home/LandingPage";
import AboutPage from "../pages/About/AboutPage";
import TeamPage from "../pages/Team/TeamPage";
import CareersPage from "../pages/Careers/CareersPage";
import ResearchPage from "../pages/Research/ResearchPage";
import InternshipPage from "../pages/Internship/InternshipPage";

// OejaScan Pages
import ScanIntakePage from "../pages/OejaScan/ScanIntakePage";
import ScanCaseHubPage from "../pages/OejaScan/ScanCaseHubPage";
import ScanReportPage from "../pages/OejaScan/ScanReportPage";
import ScanConsentSettingsPage from "../pages/OejaScan/ScanConsentSettingsPage";
import RadiologyPortalPage from "../pages/OejaScan/RadiologyPortalPage";
import ResearcherPortalPage from "../pages/OejaScan/ResearcherPortalPage";
import AdminOejaScanPage from "../pages/OejaScan/AdminOejaScanPage";

// Shared Vault
import SharedVault from "../pages/Share/SharedVault";

/**
 * Active Core Services:
 *   1. OejaScan (Patient intake, Radiology desk, Researcher datasets, Admin QA)
 *   2. OejaRekha (Hospital companion bookings, Helper portal, Admin ops)
 *   3. OejaVault (Health records cabinet, ABHA/ABDM sync, OTP sharing)
 *   4. Doctor Consultation (Appointments & Doctor workspace)
 *   5. AskDoc (Instant consultation flow)
 *
 * Temporarily unhooked (source files retained on disk for future rollout):
 *   Partner portal, Volunteer network, Emergency/SOS, Chat Bot, Standalone AI Analysis.
 */
const AppRoutes = () => {
  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/team" element={<TeamPage />} />
      <Route path="/careers" element={<CareersPage />} />
      <Route path="/research" element={<ResearchPage />} />
      <Route path="/internship" element={<InternshipPage />} />

      {/* Public Secure Vault Sharing */}
      <Route path="/s/:token" element={<SharedVault />} />

      {/* Authentication & AskDoc */}
      <Route path="/login" element={<Login />} />
      <Route path="/login/phone" element={<PhoneLogin />} />
      <Route path="/register" element={<Register />} />
      <Route path="/register-doctor" element={<DoctorRegister />} />
      <Route path="/register-helper" element={<HelperRegister />} />
      <Route path="/askdoc" element={<AskDocPage />} />

      {/* Protected Routes */}
      <Route element={<PrivateRoute />}>
        {/* OejaScan */}
        <Route path="/scan" element={<ScanIntakePage />} />
        <Route path="/scan/consents" element={<ScanConsentSettingsPage />} />
        <Route path="/scan/:id" element={<ScanCaseHubPage />} />
        <Route path="/scan/:id/report" element={<ScanReportPage />} />

        {/* Patient Routes */}
        <Route element={<RoleRoute allowedRoles={["Patient"]} />}>
          <Route path="/patient/dashboard" element={<PatientHome />} />
          <Route path="/patient/appointments/book" element={<BookAppointment />} />
          <Route path="/patient/appointments" element={<MyAppointments />} />
          <Route path="/patient/profile" element={<PatientProfile />} />
          <Route path="/patient/records" element={<PatientRecords />} />
          <Route path="/patient/vault" element={<PatientVault />} />
          <Route path="/patient/vault/access" element={<VaultAccess />} />
          <Route path="/patient/abha" element={<AbhaPage />} />
          <Route path="/abha" element={<Navigate to="/patient/abha" replace />} />

          {/* OejaRekha */}
          <Route path="/patient/rekha/book" element={<RekhaBookingPage />} />
          <Route path="/patient/rekha/bookings" element={<RekhaBookingsPage />} />
          <Route path="/patient/rekha/bookings/:bookingId" element={<RekhaBookingDetailsPage />} />
        </Route>

        {/* Doctor Routes */}
        <Route element={<RoleRoute allowedRoles={["Doctor"]} />}>
          <Route path="/doctor/dashboard" element={<DoctorHome />} />
          <Route path="/doctor/schedule" element={<DoctorSchedule />} />
          <Route path="/doctor/patients" element={<MyPatients />} />
          <Route path="/doctor/profile" element={<DoctorProfile />} />
          <Route path="/doctor/vault/:patientId" element={<DoctorVaultRecords />} />
        </Route>

        {/* Admin Routes */}
        <Route element={<RoleRoute allowedRoles={["Admin"]} />}>
          <Route path="/admin/dashboard" element={<AdminHome />} />
          <Route path="/admin/doctors" element={<AdminDoctorVerification />} />
          <Route path="/admin/oejascan" element={<AdminOejaScanPage />} />
          <Route path="/admin/rekha-helpers" element={<AdminHelperReview />} />
          <Route path="/admin/rekha-hospitals" element={<AdminRekhaHospitals />} />
          <Route path="/admin/rekha-bookings" element={<AdminRekhaBookings />} />
          <Route path="/admin/rekha-refunds" element={<AdminRekhaRefunds />} />
          <Route path="/admin/rekha-ops" element={<AdminRekhaOpsDesk />} />
        </Route>

        {/* Helper Routes */}
        <Route element={<RoleRoute allowedRoles={["Helper"]} />}>
          <Route path="/rekha/helper" element={<HelperHome />} />
        </Route>

        {/* Radiology Routes */}
        <Route element={<RoleRoute allowedRoles={["Doctor", "Admin"]} />}>
          <Route path="/radiology" element={<RadiologyPortalPage />} />
        </Route>

        {/* Researcher Copy 3 Dataset Routes (OejaScan) */}
        <Route element={<RoleRoute allowedRoles={["Researcher", "Admin"]} />}>
          <Route path="/research/datasets" element={<ResearcherPortalPage />} />
        </Route>
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;
