import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import {
  ArrowRight,
  Award,
  Building2,
  Calendar,
  FileText,
  FlaskConical,
  Loader2,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';

const AdminHome = () => {
  const [metrics, setMetrics] = useState({
    pendingDoctors: 0,
    approvedDoctors: 0,
    pendingHelpers: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const fetchMetrics = async () => {
      try {
        const [pendingDocsRes, approvedDocsRes, helpersRes] = await Promise.all([
          api.get('/admin/pending-doctors').catch(() => ({ data: [] })),
          api.get('/admin/doctors/approved').catch(() => ({ data: [] })),
          api.get('/admin/rekha-helpers').catch(() => ({ data: { helpers: [] } })),
        ]);

        const pendingDocs = Array.isArray(pendingDocsRes?.data)
          ? pendingDocsRes.data
          : pendingDocsRes?.data?.doctors || [];
        const approvedDocs = Array.isArray(approvedDocsRes?.data)
          ? approvedDocsRes.data
          : approvedDocsRes?.data?.doctors || [];
        const helpers = Array.isArray(helpersRes?.data?.helpers)
          ? helpersRes.data.helpers
          : Array.isArray(helpersRes?.data)
          ? helpersRes.data
          : [];
        const pendingHelpers = helpers.filter(
          (h) => h.status === 'Pending' || h.verificationStatus === 'pending' || h.verificationStatus === 'submitted',
        );

        if (mounted) {
          setMetrics({
            pendingDoctors: pendingDocs.length,
            approvedDoctors: approvedDocs.length,
            pendingHelpers: pendingHelpers.length,
          });
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchMetrics();
    return () => {
      mounted = false;
    };
  }, []);

  const operationsGroups = [
    {
      title: 'Clinical Credentialing & Doctor Consultation',
      items: [
        {
          title: 'Doctor Verifications',
          desc: 'Review medical registration numbers, degree certificates, and approve specialist onboarding.',
          to: '/admin/doctors',
          cta: 'Open Verification Queue',
          icon: Stethoscope,
          accent: '#0047ab',
          tint: '#edf4ff',
        },
      ],
    },
    {
      title: 'OejaScan Radiology & Research Suite',
      items: [
        {
          title: 'OejaScan Ops & QA',
          desc: 'Oversee DICOM intake cases, turnaround SLAs, and diagnostic quality assurance.',
          to: '/admin/oejascan',
          cta: 'Open Scan Ops',
          icon: ScanLine,
          accent: '#0047ab',
          tint: '#edf4ff',
        },
        {
          title: 'Radiology Reading Desk',
          desc: 'Inspect specialist worklists, blind case reviews, and signed radiology reports.',
          to: '/radiology',
          cta: 'Open Reading Desk',
          icon: ShieldCheck,
          accent: '#0f766e',
          tint: '#f0fdfa',
        },
        {
          title: 'Research Datasets (Copy 3)',
          desc: 'Manage consented, de-identified imaging cohorts for clinical research workflows.',
          to: '/research/datasets',
          cta: 'Open Research Portal',
          icon: FlaskConical,
          accent: '#10265f',
          tint: '#eef2f9',
        },
      ],
    },
    {
      title: 'OejaRekha Hospital Companion Operations',
      items: [
        {
          title: 'Rekha Ops & Safety Desk',
          desc: 'Monitor live hospital visits, escalation alerts, complaints, and worker payouts.',
          to: '/admin/rekha-ops',
          cta: 'Open Ops Desk',
          icon: Award,
          accent: '#0f766e',
          tint: '#f0fdfa',
        },
        {
          title: 'Verify Rekha Helpers',
          desc: 'Review KYC documentation, police verification certificates, and service approvals.',
          to: '/admin/rekha-helpers',
          cta: 'Review Helpers',
          icon: Users,
          accent: '#0047ab',
          tint: '#edf4ff',
        },
        {
          title: 'Rekha Hospitals',
          desc: 'Configure active hospital coverage, OPD hours, and companion booking capacity.',
          to: '/admin/rekha-hospitals',
          cta: 'Manage Hospitals',
          icon: Building2,
          accent: '#10265f',
          tint: '#eef2f9',
        },
        {
          title: 'Rekha Bookings',
          desc: 'Track active and completed companion bookings with auditable visit chat logs.',
          to: '/admin/rekha-bookings',
          cta: 'View Bookings',
          icon: Calendar,
          accent: '#0047ab',
          tint: '#edf4ff',
        },
        {
          title: 'Rekha Refunds',
          desc: 'Audit payment settlements, cancellation ledgers, and refund reconciliation.',
          to: '/admin/rekha-refunds',
          cta: 'Open Refund Ledger',
          icon: FileText,
          accent: '#9a6c14',
          tint: '#fef8e7',
        },
      ],
    },
  ];

  return (
    <div
      className="flex flex-col lg:flex-row bg-[#f4f8fd]"
      style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}
    >
      <Sidebar />

      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        <div className="p-4 sm:p-6 lg:p-9 overflow-y-auto">
          <div className="max-w-6xl mx-auto">
            {/* Command Banner */}
            <div
              className="rounded-2xl p-6 sm:p-8 text-white shadow-[0_20px_54px_rgba(7,17,46,0.16)] mb-7 relative overflow-hidden"
              style={{ background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)' }}
            >
              <div
                className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(13,148,136,0.28), transparent 70%)',
                }}
              />
              <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#5eead4]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Platform Governance
                  </span>
                  <h1
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-bold text-white"
                  >
                    Admin Command Center
                  </h1>
                  <p className="mt-2 text-sm sm:text-base text-[#bfd0e8] max-w-xl">
                    Centralized oversight for Doctor Verifications, OejaScan Radiology &amp; Research,
                    and OejaRekha Hospital Companion operations.
                  </p>
                </div>

                {!loading && (
                  <div className="grid grid-cols-3 gap-3 shrink-0">
                    {[
                      { label: 'Pending Doctors', value: metrics.pendingDoctors },
                      { label: 'Approved Doctors', value: metrics.approvedDoctors },
                      { label: 'Pending Helpers', value: metrics.pendingHelpers },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 text-center min-w-[100px]"
                      >
                        <p
                          className="text-2xl sm:text-3xl font-bold text-white"
                          style={{ fontFamily: "'Cormorant Garamond', serif" }}
                        >
                          {stat.value}
                        </p>
                        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#9cb4d4]">
                          {stat.label}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-8 w-8 animate-spin text-[#0047ab]" />
              </div>
            ) : (
              <div className="space-y-8">
                {operationsGroups.map((group) => (
                  <section key={group.title}>
                    <h2
                      className="text-xl sm:text-2xl font-bold text-[#07112e] mb-4"
                      style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    >
                      {group.title}
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.title}
                            className="rounded-2xl border border-[#d5e2f0] bg-white p-6 shadow-[0_10px_28px_rgba(7,17,46,0.04)] hover:shadow-[0_16px_40px_rgba(7,17,46,0.09)] transition-all flex flex-col justify-between"
                          >
                            <div>
                              <div
                                className="flex h-11 w-11 items-center justify-center rounded-xl mb-4"
                                style={{ background: item.tint, color: item.accent }}
                              >
                                <Icon className="h-5 w-5" />
                              </div>
                              <h3
                                className="text-base font-bold text-[#07112e] mb-2"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                              >
                                {item.title}
                              </h3>
                              <p className="text-sm text-[#475b75] leading-relaxed mb-6">
                                {item.desc}
                              </p>
                            </div>
                            <Link
                              to={item.to}
                              className="inline-flex items-center justify-between w-full rounded-lg border border-[#dce7f3] bg-[#f7fafe] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] hover:bg-[#edf4ff] transition-colors"
                              style={{ color: item.accent }}
                            >
                              <span>{item.cta}</span>
                              <ArrowRight className="h-4 w-4" />
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminHome;
