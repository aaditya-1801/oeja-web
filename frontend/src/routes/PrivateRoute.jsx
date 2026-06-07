// import { Navigate, Outlet, useLocation } from 'react-router-dom';
// import { useSelector, useDispatch } from 'react-redux';
// import { logout } from '../store/slices/authSlice';
// import { Clock } from 'lucide-react';

// const PrivateRoute = ({ allowedRoles }) => {
//   const { isAuthenticated, user } = useSelector((state) => state.auth);
//   const location = useLocation();
//   const dispatch = useDispatch();

//   // 1. Check if the user is logged in
//   if (!isAuthenticated) {
//     return <Navigate to="/login" state={{ from: location }} replace />;
//   }

//   // 2. Check if the user has the correct role
//   if (allowedRoles && !allowedRoles.includes(user?.role)) {
//     const dashboardPath = 
//       user?.role === 'Patient' ? '/patient/dashboard' : 
//       user?.role === 'Doctor' ? '/doctor/dashboard' : 
//       user?.role === 'Partner' ? '/partner/dashboard' : 
//       user?.role === 'Admin' ? '/admin/dashboard' : '/';
      
//     return <Navigate to={dashboardPath} replace />;
//   }

//   // 3. FIX: Check Approval Status for BOTH Partners and Doctors
//   if ((user?.role === 'Partner' || user?.role === 'Doctor') && user?.status === 'Pending') {
//     return (
//       <div className="min-h-screen flex items-center justify-center bg-slate-900 px-6">
//         <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
//         <div className="relative z-10 max-w-md w-full bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-10 text-center shadow-2xl animate-in zoom-in duration-500">
//           <div className="w-20 h-20 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 mx-auto mb-6">
//             <Clock className="w-10 h-10" />
//           </div>
//           <h2 className="text-2xl font-bold text-white font-serif mb-4">Account Pending Review</h2>
//           <p className="text-indigo-100 leading-relaxed mb-8 text-sm">
//             Your {user.role.toLowerCase()} application is currently under review by our Admin team. You will be granted dashboard access once your credentials and documents are verified.
//           </p>
//           <button 
//             onClick={() => {
//               dispatch(logout()); // Clear Redux state
//               localStorage.removeItem('token');
//               window.location.href = '/login';
//             }}
//             className="w-full py-4 bg-white/10 hover:bg-white/20 text-white rounded-xl font-bold transition-all border border-white/20"
//           >
//             Sign Out
//           </button>
//         </div>
//       </div>
//     );
//   }

//   // 4. If they pass all checks, render the nested routes
//   return <Outlet />;
// };

// export default PrivateRoute;



import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../store/slices/authSlice';
import { Clock } from 'lucide-react';

const PrivateRoute = ({ allowedRoles }) => {
  // ⚠️ TEMP: bypassed for UI development — revert before production
  return <Outlet />;

  const { isAuthenticated, user } = useSelector((state) => state.auth);
  const location = useLocation();
  const dispatch = useDispatch();

  // 1. Check if the user is logged in
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // 2. Check if the user has the correct role
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    const dashboardPath = 
      user?.role === 'Patient' ? '/patient/dashboard' : 
      user?.role === 'Doctor' ? '/doctor/dashboard' : 
      user?.role === 'Partner' ? '/partner/dashboard' : 
      user?.role === 'Admin' ? '/admin/dashboard' : '/';
      
    return <Navigate to={dashboardPath} replace />;
  }

  // 3. Check Approval Status for BOTH Partners and Doctors
  if ((user?.role === 'Partner' || user?.role === 'Doctor') && user?.status === 'Pending') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 px-6">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
        <div className="relative z-10 max-w-md w-full bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-10 text-center shadow-2xl animate-in zoom-in duration-500">
          <div className="w-20 h-20 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 mx-auto mb-6">
            <Clock className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold text-white font-serif mb-4">Account Pending Review</h2>
          <p className="text-indigo-100 leading-relaxed mb-8 text-sm">
            Your {user.role.toLowerCase()} application is currently under review by our Admin team. You will be granted dashboard access once your credentials and documents are verified.
          </p>
          <button 
            onClick={() => {
              dispatch(logout());
              localStorage.removeItem('token');
              window.location.href = '/login';
            }}
            className="w-full py-4 bg-white/10 hover:bg-white/20 text-white rounded-xl font-bold transition-all border border-white/20"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // 4. If they pass all checks, render the nested routes
  return <Outlet />;
};

export default PrivateRoute;