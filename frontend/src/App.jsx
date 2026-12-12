import { useLocation } from 'react-router-dom';
import AppRoutes from './routes/AppRoutes';
import Navbar from './components/common/Navbar';
import ScrollToTop from './components/common/ScrollToTop';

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
    <div className="flex flex-col min-h-[100dvh] w-full max-w-full overflow-x-clip font-sans bg-slate-50">
      <ScrollToTop />
      {showNavbar && <Navbar />}
      {/* Keep page content clear of the responsive fixed navigation bar (64px mobile, 78px md+). */}
      <main
        className="flex-grow w-full min-w-0"
        style={{ paddingTop: showNavbar ? 'var(--oeja-nav-h, 78px)' : 0 }}
      >
        <AppRoutes />
      </main>
    </div>
  );
}

export default App;
