import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Home,
  Calendar,
  FileText,
  User,
  Users,
  CheckSquare,
  Award,
  MessageCircle,
  Brain,
  Building2,
  Settings2,
  Sparkles,
  ShieldCheck,
  BadgeCheck,
  Menu,
  X,
} from 'lucide-react';

const Sidebar = () => {
  const { role } = useSelector((state) => state.auth);
  const location = useLocation();
  const [drawerOpenPath, setDrawerOpenPath] = useState(null);
  const drawerOpen = drawerOpenPath === location.pathname;
  const setDrawerOpen = (open) => setDrawerOpenPath(open ? location.pathname : null);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setDrawerOpenPath(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // 1. Links for Patients
  const patientLinks = [
    { name: 'Dashboard', path: '/patient/dashboard', icon: Home },
    { name: 'OejaScan Second Opinion', path: '/scan', icon: Sparkles },
    { name: 'My Appointments', path: '/patient/appointments', icon: Calendar },
    { name: 'Book Appointment', path: '/patient/appointments/book', icon: CheckSquare },
    { name: 'Book Rekha Helper', path: '/patient/rekha/book', icon: Building2 },
    { name: 'My Rekha Bookings', path: '/patient/rekha/bookings', icon: Calendar },
    { name: 'Chat with Bot', path: '/patient/chat', icon: MessageCircle },
    { name: 'AI Analysis', path: '/patient/ai-analysis', icon: Brain },
    { name: 'Oeja Vault & ABHA', path: '/patient/vault', icon: ShieldCheck },
    { name: 'Medical Records', path: '/patient/records', icon: FileText },
    { name: 'Vault Access', path: '/patient/vault/access', icon: ShieldCheck },
    { name: 'ABHA', path: '/patient/abha', icon: BadgeCheck },
    { name: 'My Profile', path: '/patient/profile', icon: User },
  ];

  // 2. Links for Doctors
  const doctorLinks = [
    { name: 'Dashboard', path: '/doctor/dashboard', icon: Home },
    { name: 'Radiology Reading Desk', path: '/radiology', icon: Sparkles },
    { name: 'Manage Schedule', path: '/doctor/schedule', icon: Calendar },
    { name: 'My Patients', path: '/doctor/patients', icon: Users },
    { name: 'Professional Profile', path: '/doctor/profile', icon: Award },
  ];

  const volunteerLinks = [
    { name: 'Volunteer Dashboard', path: '/volunteer/dashboard', icon: Home },
  ];

  const helperLinks = [
    { name: 'Rekha Helper Portal', path: '/rekha/helper', icon: User },
  ];

  const researcherLinks = [
    { name: 'Research Datasets', path: '/research/datasets', icon: FileText },
  ];

  const adminLinks = [
    { name: 'Admin Dashboard', path: '/admin/dashboard', icon: Home },
    { name: 'OejaScan Ops & QA', path: '/admin/oejascan', icon: Sparkles },
    { name: 'Radiology Reading Desk', path: '/radiology', icon: Sparkles },
    { name: 'Research Datasets', path: '/research/datasets', icon: FileText },
    { name: 'Rekha Ops & Audit', path: '/admin/rekha-ops', icon: Award },
    { name: 'Verify Rekha Helpers', path: '/admin/rekha-helpers', icon: Users },
    { name: 'Rekha Bookings', path: '/admin/rekha-bookings', icon: Calendar },
    { name: 'Rekha Refunds', path: '/admin/rekha-refunds', icon: FileText },
  ];

  const partnerLinks = [
    { name: 'Dashboard', path: '/partner/dashboard', icon: Building2 },
    { name: 'Manage Services', path: '/partner/dashboard/manage', icon: Settings2 },
  ];

  let links = [];
  if (role === 'Patient') links = patientLinks;
  if (role === 'Doctor') links = doctorLinks;
  if (role === 'Partner') links = partnerLinks;
  if (role === 'Volunteer') links = volunteerLinks;
  if (role === 'Helper') links = helperLinks;
  if (role === 'Researcher') links = researcherLinks;
  if (role === 'Admin') links = adminLinks;

  const roleLabel =
    role === 'Partner'
      ? 'Partner portal'
      : role === 'Volunteer'
      ? 'Care network'
      : role === 'Helper'
      ? 'Rekha Helper'
      : `${role || 'Care'} portal`;

  const activeLink = links.find((l) => location.pathname === l.path) || links[0];

  if (links.length === 0) return null;

  return (
    <div className="oeja-sidebar-root shrink-0 w-full lg:w-64 xl:w-72">
      {/* MOBILE & IPAD (< 1024px): Sticky Workspace Bar + Quick-Tap Pills (Nothing Hidden!) */}
      <div
        className="lg:hidden sticky z-30 w-full border-b border-[#c2d6ec] bg-white/95 backdrop-blur shadow-[0_4px_16px_rgba(7,17,46,0.05)]"
        style={{ top: 'var(--oeja-nav-h, 64px)' }}
      >
        <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2 border-b border-[#eaf1f9]">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open workspace sidebar menu"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#e8f2ff] text-[#0047ab] text-xs font-bold shrink-0"
          >
            <Menu className="h-4 w-4" />
            <span>Menu</span>
          </button>

          <div className="min-w-0 flex-1 text-center">
            <span className="block truncate text-xs font-bold text-[#07112e]">
              {activeLink?.name || roleLabel}
            </span>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-[#f3f8ff] border border-[#d6e5f5] text-[10px] font-bold uppercase tracking-wider text-[#4a7ab5] shrink-0">
            {roleLabel}
          </span>
        </div>

        {/* Horizontal scrollable quick-access pills */}
        {links.length > 1 && (
          <nav
            aria-label="Workspace quick navigation"
            className="flex items-center gap-1.5 overflow-x-auto oeja-no-scrollbar px-3 sm:px-5 py-2"
          >
            {links.map((link) => {
              const Icon = link.icon;
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#0047ab] text-white shadow-xs'
                      : 'bg-[#f4f8fd] text-[#3d5070] border border-[#dce8f5] hover:bg-[#e8f2ff] hover:text-[#0047ab]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{link.name}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {/* MOBILE & IPAD SLIDE-OVER DRAWER */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-[260] flex" role="dialog" aria-modal="true" aria-label="Workspace navigation">
          <div
            className="fixed inset-0 bg-[#07112e]/50 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[290px] max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e2edf8] px-4 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e8f2ff] text-[#0047ab]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#4a7ab5]">
                    Oeja Swasthsetu
                  </p>
                  <p className="text-sm font-semibold text-[#07112e]">{roleLabel}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close workspace menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#07112e]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-4 flex flex-col gap-1">
              {links.map((link) => {
                const Icon = link.icon;
                const isActive = location.pathname === link.path;
                return (
                  <Link
                    key={link.path}
                    to={link.path}
                    onClick={() => setDrawerOpen(false)}
                    className={`group flex items-center px-3 py-3 rounded-lg transition-all ${
                      isActive
                        ? 'bg-[#e8f2ff] text-[#0047ab] font-bold shadow-xs'
                        : 'text-[#49617f] hover:bg-[#f3f8ff] hover:text-[#07112e]'
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] mr-3 shrink-0 ${
                        isActive ? 'text-[#0047ab]' : 'text-[#91a1b5] group-hover:text-[#4a7ab5]'
                      }`}
                    />
                    <span className="text-sm font-semibold tracking-wide truncate">{link.name}</span>
                    {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#14a397]" />}
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-[#e2edf8] px-4 py-3.5">
              <p className="text-xs font-medium leading-5 text-[#60748f]">
                Secure, connected care for every step of the journey.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* LAPTOP & DESKTOP (>= 1024px): Sticky Full Sidebar (Scrollable on shorter screens) */}
      <aside
        className="sticky hidden lg:flex w-64 xl:w-72 shrink-0 flex-col border-r border-[#c2d6ec] bg-white/95 shadow-[8px_0_30px_rgba(7,17,46,0.05)] backdrop-blur"
        style={{
          top: 'var(--oeja-nav-h, 78px)',
          height: 'calc(100vh - var(--oeja-nav-h, 78px))',
        }}
      >
        <div className="flex h-full flex-col p-5 overflow-hidden">
          <div className="border-b border-[#e2edf8] px-3 pb-4 shrink-0">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e8f2ff] text-[#0047ab]">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#4a7ab5]">
                  Oeja Swasthsetu
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#07112e]">{roleLabel}</p>
              </div>
            </div>
          </div>

          <p className="px-3 pb-2 pt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-[#7a8da8] shrink-0">
            Workspace
          </p>

          <nav className="flex-1 overflow-y-auto flex flex-col gap-1 pr-1">
            {links.map((link) => {
              const Icon = link.icon;
              const isActive = location.pathname === link.path;

              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`group flex items-center px-3 py-2.5 transition-all duration-200 ${
                    isActive
                      ? 'bg-[#e8f2ff] text-[#0047ab] font-bold shadow-sm'
                      : 'text-[#49617f] hover:bg-[#f3f8ff] hover:text-[#07112e]'
                  }`}
                  style={{ borderRadius: 6 }}
                >
                  <Icon
                    className={`h-[18px] w-[18px] mr-3 shrink-0 ${
                      isActive ? 'text-[#0047ab]' : 'text-[#91a1b5] group-hover:text-[#4a7ab5]'
                    }`}
                  />
                  <span className="text-sm font-semibold tracking-wide truncate">{link.name}</span>
                  {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#14a397] shrink-0" />}
                </Link>
              );
            })}
          </nav>

          <div className="mt-3 border-t border-[#e2edf8] px-3 pt-4 shrink-0">
            <p className="text-xs font-medium leading-5 text-[#60748f]">
              Secure, connected care for every step of the journey.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
};

export default Sidebar;
