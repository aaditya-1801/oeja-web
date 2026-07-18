import { useLocation } from 'react-router-dom';
import AppRoutes from './routes/AppRoutes';
import Navbar from './components/common/Navbar';
import ScrollToTop from './components/common/ScrollToTop';

// Pages where the Navbar should NOT appear
const HIDE_NAVBAR_PATHS = [
  '/register-doctor',
  '/register-partner',
];

function App() {
  const location = useLocation();
  const showNavbar = !HIDE_NAVBAR_PATHS.includes(location.pathname);

  return (
    <div className="flex flex-col min-h-screen font-sans bg-slate-50">
       <ScrollToTop />
      {showNavbar && <Navbar />}
      <main className="flex-grow" style={{ paddingTop: showNavbar ? 64 : 0 }}>
        <AppRoutes />
      </main>
    </div>
  );
}

export default App;