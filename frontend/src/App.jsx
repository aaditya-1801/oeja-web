import { useLocation } from 'react-router-dom';
import AppRoutes from './routes/AppRoutes';
import Navbar from './components/common/Navbar';
import ScrollToTop from './components/common/ScrollToTop';
import ConsentGate from './components/consent/ConsentGate';

// Pages where the Navbar should NOT appear
const HIDE_NAVBAR_PATHS = [
    '/login/phone',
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
      {/* Keep page content clear of the 78px fixed navigation bar. */}
      <main className="flex-grow" style={{ paddingTop: showNavbar ? 78 : 0 }}>
        <AppRoutes />
      </main>
      <ConsentGate />
    </div>
  );
}

export default App;
