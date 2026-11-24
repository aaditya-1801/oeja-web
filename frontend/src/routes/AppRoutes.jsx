
import { Routes, Route, Navigate } from "react-router-dom";
import PrivateRoute from "./PrivateRoute";
import RoleRoute from "./RoleRoute";

// Auth Pages
import Login from "../pages/Auth/Login";
import PhoneLogin from "../pages/Auth/PhoneLogin";
import Register from "../pages/Auth/Register";
import DoctorRegister from "../pages/Auth/DoctorRegister";
import PartnerRegister from "../pages/Auth/PartnerRegister";
import AskDocPage from "../pages/AskDoc/AskDocPage";

// Patient Pages
import PatientHome from "../pages/PatientDashboard/PatientHome";
import BookAppointment from "../pages/PatientDashboard/BookAppointment";
import MyAppointments from "../pages/PatientDashboard/MyAppointments";
import PatientProfile from "../pages/PatientDashboard/PatientProfile";
import PatientRecords from "../pages/PatientDashboard/PatientRecords";
import ChatWithBot from "../pages/PatientDashboard/ChatWithBot";
import AiAnalysis from "../pages/PatientDashboard/AiAnalysis";
import PatientVault from "../pages/PatientDashboard/PatientVault";
import VaultAccess from "../pages/PatientDashboard/VaultAccess";

// Doctor Pages
import DoctorHome from "../pages/DoctorDashboard/DoctorHome";
import DoctorSchedule from "../pages/DoctorDashboard/DoctorSchedule";
import MyPatients from "../pages/DoctorDashboard/MyPatients";
import DoctorProfile from "../pages/DoctorDashboard/DoctorProfile";
import DoctorVaultRecords from "../pages/DoctorDashboard/DoctorVaultRecords";

// Partner Pages
import PartnerHome from "../pages/PartnerDashboard/PartnerHome";
import ManageServices from "../pages/PartnerDashboard/ManageServices";
import VolunteerHome from "../pages/VolunteerDashboard/VolunteerHome";

// Admin Pages
import AdminHome from "../pages/AdminDashboard/AdminHome";
import AdminDoctorVerification from "../pages/AdminDashboard/AdminDoctorVerification";

// Home Pages
import LandingPage from "../pages/Home/LandingPage";
import TeamPage from "../pages/Team/TeamPage";
import CareersPage from "../pages/Careers/CareersPage";
import ResearchPage from "../pages/Research/ResearchPage";

// OejaScan Pages
import ScanIntakePage from "../pages/OejaScan/ScanIntakePage";
import ScanCaseHubPage from "../pages/OejaScan/ScanCaseHubPage";
import ScanReportPage from "../pages/OejaScan/ScanReportPage";
import RadiologyPortalPage from "../pages/OejaScan/RadiologyPortalPage";
import AdminOejaScanPage from "../pages/OejaScan/AdminOejaScanPage";

const AppRoutes = () => {
  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/team" element={<TeamPage />} />
      <Route path="/careers" element={<CareersPage />} />
      <Route path="/research" element={<ResearchPage />} />

      {/* Authentication */}
      <Route path="/login" element={<Login />} />
      <Route path="/login/phone" element={<PhoneLogin />} />
      <Route path="/register" element={<Register />} />
      <Route path="/register-doctor" element={<DoctorRegister />} />
      <Route path="/register-partner" element={<PartnerRegister />} />
      <Route path="/askdoc" element={<AskDocPage />} />

      {/* Protected Routes */}
      <Route element={<PrivateRoute />}>
        
        {/* OejaScan */}
        <Route path="/scan" element={<ScanIntakePage />} />
        <Route path="/scan/:id" element={<ScanCaseHubPage />} />
        <Route path="/scan/:id/report" element={<ScanReportPage />} />

        {/* Patient Routes */}
        <Route element={<RoleRoute allowedRoles={["Patient"]} />}>
          <Route path="/patient/dashboard" element={<PatientHome />} />

          <Route
            path="/patient/appointments/book"
            element={<BookAppointment />}
          />

          <Route path="/patient/appointments" element={<MyAppointments />} />
          <Route path="/patient/profile" element={<PatientProfile />} />
          <Route path="/patient/records" element={<PatientRecords />} />
          <Route path="/patient/chat" element={<ChatWithBot />} />
          <Route path="/patient/ai-analysis" element={<AiAnalysis />} />

          {/* Patient Vault */}
          <Route path="/patient/vault" element={<PatientVault />} />
          <Route path="/patient/vault/access" element={<VaultAccess />} />
        </Route>

        {/* Doctor Routes */}
        <Route element={<RoleRoute allowedRoles={["Doctor"]} />}>
          <Route path="/doctor/dashboard" element={<DoctorHome />} />
          <Route path="/doctor/schedule" element={<DoctorSchedule />} />
          <Route path="/doctor/patients" element={<MyPatients />} />

          {/* Doctor Vault */}
          <Route
            path="/doctor/vault/:patientId"
            element={<DoctorVaultRecords />}
          />

          <Route path="/doctor/profile" element={<DoctorProfile />} />
        </Route>

        {/* Admin Routes */}
        <Route element={<RoleRoute allowedRoles={["Admin"]} />}>
          <Route path="/admin/dashboard" element={<AdminHome />} />
          <Route
            path="/admin/doctors"
            element={<AdminDoctorVerification />}
          />
          <Route path="/admin/oejascan" element={<AdminOejaScanPage />} />
        </Route>

        {/* Partner Routes */}
        <Route element={<RoleRoute allowedRoles={["Partner"]} />}>
          <Route path="/partner/dashboard" element={<PartnerHome />} />
          <Route
            path="/partner/dashboard/manage"
            element={<ManageServices />}
          />
        </Route>

        {/* Volunteer Routes */}
        <Route element={<RoleRoute allowedRoles={["Volunteer"]} />}>
          <Route path="/volunteer/dashboard" element={<VolunteerHome />} />
        </Route>

        {/* Radiology Routes */}
        <Route element={<RoleRoute allowedRoles={["Doctor", "Admin"]} />}>
          <Route path="/radiology" element={<RadiologyPortalPage />} />
        </Route>
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;
