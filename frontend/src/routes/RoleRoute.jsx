import { Navigate, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';

const RoleRoute = ({ allowedRoles }) => {
  const { user } = useSelector((state) => state.auth);

  // Check if the logged-in user's role is in the list of allowed roles for this page
  if (user && allowedRoles.includes(user.role)) {
    return <Outlet />;
  }

  // If they don't have the right role, send them to an unauthorized warning page
  return <Navigate to="/unauthorized" replace />;
};

export default RoleRoute;