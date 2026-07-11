import { Navigate, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';

const RoleRoute = ({ allowedRoles }) => {

  const { user } = useSelector((state) => state.auth);
  if (user && allowedRoles.includes(user.role)) {
    return <Outlet />;
  }
  return <Navigate to="/unauthorized" replace />;
};

export default RoleRoute;