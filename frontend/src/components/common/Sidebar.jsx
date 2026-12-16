import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  Building2,
  Sparkles,
  ShieldCheck,
  BadgeCheck,
  Stethoscope,
  Menu,
  X,
} from 'lucide-react';
import ServiceTooltip from './ServiceTooltip';
import PatientAvatar from './PatientAvatar';

let savedSidebarScrollTop = 0;

const Sidebar = () => {
  const { role, user } = useSelector((state) => state.auth);
  const location = useLocation();
  const navRef = useRef(null);
  const [drawerOpenPath, setDrawerOpenPath] = useState(null);
  const drawerOpen = drawerOpenPath === location.pathname;
  const setDrawerOpen = (open) => setDrawerOpenPath(open ? location.pathname : null);

  useLayoutEffect(() => {
    if (navRef.current) {
      navRef.current.scrollTop = savedSidebarScrollTop;
    }
  }, [location.pathname]);

  const handleNavScroll = () => {
    if (navRef.current) {
      savedSidebarScrollTop = navRef.current.scrollTop;
    }
  };

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setDrawerOpenPath(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // 1. Links for Patients — aligned strictly to the active services with tooltips
  const patientLinks = [
    { name: 'Dashboard', path: '/patient/dashboard', icon: Home, group: 'Overview' },
    { name: 'OejaScan Imaging', path: '/scan', icon: Sparkles, group: 'Core Services', tooltip: 'A second opinion for your scans.' },
    { name: 'Book Rekha Helper', path: '/patient/rekha/book', icon: Building2, group: 'Core Services', tooltip: 'Book a verified companion for hospital visits and report pickup.' },
    { name: 'My Rekha Bookings', path: '/patient/rekha/bookings', icon: Calendar, group: 'Core Services', tooltip: 'Track and manage your Rekha companion bookings.' },
    { name: 'Oeja Vault & ABHA', path: '/patient/vault', icon: ShieldCheck, group: 'Health Records', tooltip: 'Store medical records securely and manage ABHA sharing.' },
    { name: 'Medical Records', path: '/patient/records', icon: FileText, group: 'Health Records', tooltip: 'View your prescriptions, lab reports, and uploaded records.' },
    { name: 'Vault Access', path: '/patient/vault/access', icon: ShieldCheck, group: 'Health Records', tooltip: 'Review and control doctor access requests to your Vault.' },
    { name: 'ABHA Health ID', path: '/patient/abha', icon: BadgeCheck, group: 'Health Records', tooltip: 'Link and verify your ABHA health ID with your account.' },
    { name: 'Book Consultation', path: '/patient/appointments/book', icon: CheckSquare, group: 'Doctor Care', tooltip: 'Find a doctor and schedule an appointment.' },
    { name: 'My Appointments', path: '/patient/appointments', icon: Calendar, group: 'Doctor Care', tooltip: 'View and manage your scheduled doctor appointments.' },
    { name: 'AskDoc Instant', path: '/askdoc', icon: MessageCircle, group: 'Doctor Care', tooltip: 'Consult a doctor for better treatment, guidance and medication.' },
    { name: 'My Profile', path: '/patient/profile', icon: User, group: 'Account', tooltip: 'View and update your personal and medical profile.' },
  ];

  // 2. Links for Doctors
  const doctorLinks = [
    { name: 'Dashboard', path: '/doctor/dashboard', icon: Home },
    { name: 'Radiology Reading Desk', path: '/radiology', icon: Sparkles },
    { name: 'Manage Schedule', path: '/doctor/schedule', icon: Calendar },
    { name: 'My Patients', path: '/doctor/patients', icon: Users },
    { name: 'Professional Profile', path: '/doctor/profile', icon: Award },
  ];

  // 3. Links for Rekha Helpers
  const helperLinks = [
    { name: 'Rekha Helper Portal', path: '/rekha/helper', icon: User },
  ];

  // 4. Links for OejaScan Researchers
  const researcherLinks = [
    { name: 'Research Datasets', path: '/research/datasets', icon: FileText },
  ];

  // 5. Links for Admins
  const adminLinks = [
    { name: 'Admin Command Center', path: '/admin/dashboard', icon: Home },
    { name: 'Doctor Verifications', path: '/admin/doctors', icon: Stethoscope },
    { name: 'OejaScan Ops & QA', path: '/admin/oejascan', icon: Sparkles },
    { name: 'Radiology Reading Desk', path: '/radiology', icon: Sparkles },
    { name: 'Research Datasets', path: '/research/datasets', icon: FileText },
    { name: 'Rekha Ops & Audit', path: '/admin/rekha-ops', icon: Award },
    { name: 'Verify Rekha Helpers', path: '/admin/rekha-helpers', icon: Users },
    { name: 'Rekha Hospitals', path: '/admin/rekha-hospitals', icon: Building2 },
    { name: 'Rekha Bookings', path: '/admin/rekha-bookings', icon: Calendar },
    { name: 'Rekha Refunds', path: '/admin/rekha-refunds', icon: FileText },
  ];

  let links = [];
  if (role === 'Patient') links = patientLinks;
  if (role === 'Doctor') links = doctorLinks;
  if (role === 'Helper') links = helperLinks;
  if (role === 'Researcher') links = researcherLinks;
  if (role === 'Admin') links = adminLinks;

  const roleLabel =
    role === 'Helper'
      ? 'Rekha Helper'
      : role === 'Researcher'
      ? 'OejaScan Research'
      : `${role || 'Care'} Portal`;

  const isPathActive = (linkPath) => {
    if (location.pathname === linkPath) return true;
    if (linkPath === '/scan' && location.pathname.startsWith('/scan/')) return true;
    if (linkPath === '/patient/rekha/bookings' && location.pathname.startsWith('/patient/rekha/bookings/')) return true;
    return false;
  };

  const activeLink = links.find((l) => isPathActive(l.path)) || links[0];

  if (links.length === 0) return null;

  return (
    <div className="oeja-sidebar-root shrink-0 w-full lg:w-64 xl:w-[272px]">
      {/* MOBILE & IPAD (< 1024px): Sticky Workspace Bar + Quick-Tap Pills */}
      <div
        className="lg:hidden sticky z-30 w-full border-b border-[#d5e2f0] bg-white/95 shadow-[0_4px_16px_rgba(7,17,46,0.04)]"
        style={{ top: 'var(--oeja-nav-h, 64px)' }}
      >
        <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-[#edf3f9]">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open workspace sidebar menu"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#edf4ff] text-[#0047ab] text-xs font-semibold shrink-0 hover:bg-[#dfeaff]"
          >
            <Menu className="h-4 w-4" />
            <span>Menu</span>
          </button>

          <div className="min-w-0 flex-1 text-center">
            <span className="block truncate text-xs font-semibold text-[#07112e]">
              {activeLink?.name || roleLabel}
            </span>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-[#f4f8fd] border border-[#d6e5f5] text-[10px] font-semibold uppercase tracking-wider text-[#3d5c84] shrink-0">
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
              const isActive = isPathActive(link.path);
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#07112e] text-white shadow-xs'
                      : 'bg-[#f6f9fd] text-[#3d5070] border border-[#dce8f5] hover:bg-[#ebf3fe] hover:text-[#0047ab]'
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
            className="fixed inset-0 bg-[#07112e]/45"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[290px] max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e5eef7] px-5 py-4">
              {role === 'Patient' ? (
                <Link
                  to="/patient/profile"
                  onClick={() => setDrawerOpen(false)}
                  className="-m-1.5 flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-[#f3f8ff]"
                >
                  <PatientAvatar user={user} size={36} />
                  <p className="text-sm font-semibold text-[#07112e]">Patient Portal</p>
                </Link>
              ) : (
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#07112e] text-white">
                    <ShieldCheck className="h-4 w-4 text-[#5eead4]" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#4a6b94]">
                      Oeja Swasthsetu
                    </p>
                    <p className="text-sm font-semibold text-[#07112e]">{roleLabel}</p>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close workspace menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#07112e]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="no-scrollbar flex-1 overflow-y-auto p-4 flex flex-col gap-1">
              {links.map((link, idx) => {
                const Icon = link.icon;
                const isActive = isPathActive(link.path);
                const showGroup = link.group && (idx === 0 || links[idx - 1].group !== link.group);
                return (
                  <div key={link.path}>
                    {showGroup && (
                      <p className="px-3 pb-1.5 pt-3 first:pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#7b8fa8]">
                        {link.group}
                      </p>
                    )}
                    <Link
                      to={link.path}
                      onClick={() => setDrawerOpen(false)}
                      className={`group flex items-center px-3 py-2.5 rounded-lg transition-all ${
                        isActive
                          ? 'bg-[#edf4ff] text-[#0047ab] font-semibold'
                          : 'text-[#475b75] hover:bg-[#f5f9fe] hover:text-[#07112e]'
                      }`}
                    >
                      <Icon
                        className={`h-[17px] w-[17px] mr-3 shrink-0 ${
                          isActive ? 'text-[#0047ab]' : 'text-[#8aa0ba] group-hover:text-[#0047ab]'
                        }`}
                      />
                      <span className="text-[13.5px] tracking-wide truncate">{link.name}</span>
                      {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#0d9488]" />}
                    </Link>
                  </div>
                );
              })}
            </nav>

            <div className="border-t border-[#e5eef7] px-5 py-3.5 bg-[#fafcfe]">
              <p className="text-xs leading-5 text-[#5b708b]">
                Enterprise clinical infrastructure — secure, audited, ABHA-ready.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* LAPTOP & DESKTOP (>= 1024px): Sticky Enterprise Sidebar */}
      <aside
        className="sticky hidden lg:flex w-64 xl:w-[272px] shrink-0 flex-col border-r border-[#d5e2f0] bg-white shadow-[4px_0_24px_rgba(7,17,46,0.03)]"
        style={{
          top: 'var(--oeja-nav-h, 78px)',
          height: 'calc(100vh - var(--oeja-nav-h, 78px))',
        }}
      >
        <div className="flex h-full flex-col p-4 overflow-hidden">
          <div className="border-b border-[#eaf1f8] px-3 pb-4 pt-1 shrink-0">
            {role === 'Patient' ? (
              <Link
                to="/patient/profile"
                className="-m-1.5 flex items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#f3f8ff]"
              >
                <PatientAvatar user={user} size={36} />
                <p className="text-sm font-semibold text-[#07112e]">Patient Portal</p>
              </Link>
            ) : (
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#07112e] text-white shadow-xs">
                  <ShieldCheck className="h-4 w-4 text-[#5eead4]" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#4a6b94]">
                    Oeja Swasthsetu
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#07112e] truncate">{roleLabel}</p>
                </div>
              </div>
            )}
          </div>

          <nav
            ref={navRef}
            onScroll={handleNavScroll}
            className="no-scrollbar flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 pr-1 pt-2 pb-2"
          >
            {links.map((link, idx) => {
              const Icon = link.icon;
              const isActive = isPathActive(link.path);
              const showGroup = link.group && (idx === 0 || links[idx - 1].group !== link.group);

              const linkEl = (
                <Link
                  to={link.path}
                  className={`group flex items-center px-3 py-2.5 rounded-lg transition-all duration-150 ${
                    isActive
                      ? 'bg-[#edf4ff] text-[#0047ab] font-semibold'
                      : 'text-[#475b75] hover:bg-[#f5f9fe] hover:text-[#07112e]'
                  }`}
                >
                  <Icon
                    className={`h-[17px] w-[17px] mr-3 shrink-0 transition-colors ${
                      isActive ? 'text-[#0047ab]' : 'text-[#8aa0ba] group-hover:text-[#0047ab]'
                    }`}
                  />
                  <span className="text-[13.5px] truncate">{link.name}</span>
                  {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#0d9488] shrink-0" />}
                </Link>
              );

              return (
                <div key={link.path}>
                  {showGroup ? (
                    <p className="px-3 pb-1.5 pt-3.5 first:pt-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8396ae]">
                      {link.group}
                    </p>
                  ) : idx === 0 && !link.group ? (
                    <p className="px-3 pb-1.5 pt-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8396ae]">
                      Workspace
                    </p>
                  ) : null}
                  {link.tooltip ? (
                    <ServiceTooltip content={link.tooltip} placement="right">
                      {linkEl}
                    </ServiceTooltip>
                  ) : linkEl}
                </div>
              );
            })}
          </nav>

          <div className="mt-2 border-t border-[#eaf1f8] px-3 pt-3.5 shrink-0">
            <p className="text-[11.5px] leading-5 text-[#647892]">
              Secure, connected clinical infrastructure for every step of care.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
};

export default Sidebar;
