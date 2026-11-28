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
import FamilyCircle from '../pages/PatientDashboard/FamilyCircle';
import Consents from '../pages/PatientDashboard/Consents';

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
            <Route path="/askdoc" element={<AskDocPage />} />


            {/* 2. Protected Routes */}

            <Route element={<PrivateRoute />}>

                {/* Patient Only */}
                <Route element={<RoleRoute allowedRoles={['Patient']} />}>
                    <Route path="/patient/dashboard" element={<PatientHome />} />
                    <Route path="/patient/appointments/book" element={<BookAppointment />} />
                    <Route path="/patient/appointments" element={<MyAppointments />} />
                    <Route path="/patient/profile" element={<PatientProfile />} />
                    <Route path="/patient/records" element={<PatientRecords />} />
                    <Route path="/patient/chat" element={<ChatWithBot />} />
                    <Route path="/patient/ai-analysis" element={<AiAnalysis />} />
                    <Route path="/patient/family" element={<FamilyCircle />} />
                    <Route path="/patient/consents" element={<Consents />} />
                    <Route path="/consents" element={<Consents />} />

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

            </Route>

            {/* Catch-all for bad URLs */}
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
};

export default AppRoutes;
