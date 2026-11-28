import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
    AlertCircle,
    CheckCircle2,
    KeyRound,
    Loader2,
    Send,
    ShieldCheck,
    Trash2,
    UserPlus,
    Users,
} from 'lucide-react';
import {
    cancelFamilyInvite,
    createFamilyMember,
    getFamilyMembers,
    inviteFamilyAdult,
    requestClaimOtp,
    revokeFamilyLink,
    updateFamilyPermissions,
    verifyProfileClaim,
} from '../../services/family.service';
import {
    setActingForId,
    setFamilyError,
    setFamilyLoading,
    setFamilyOverview,
} from '../../store/slices/familySlice';

/**
 * Family management UI (Phase 5 + 6).
 *
 * One panel covers the whole circle: managed dependents, linked adults,
 * invitations, the OTP claim flow, permission toggles and revocation. Every
 * mutation is followed by a `getFamilyMembers()` refresh, so the switcher and
 * this panel always agree on the current state.
 */

// Every value here must be accepted by the backend's FAMILY_RELATIONSHIPS
// enum; anything else fails request validation.
const RELATIONSHIPS = ['child', 'parent', 'spouse', 'sibling', 'other'];
const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const PERMISSIONS = [
    { key: 'viewRecords', label: 'View records' },
    { key: 'bookAppointments', label: 'Book appointments' },
    { key: 'manageProfile', label: 'Manage profile' },
];

const inputClass =
    'w-full rounded-xl border border-[#cfe0f3] bg-white px-3.5 py-2.5 text-sm text-[#0c2a4d] focus:outline-none focus:ring-2 focus:ring-[#0047ab]/20';
const labelClass =
    'block text-[10px] font-bold uppercase tracking-widest text-[#60748f] mb-1.5';

const cardStyle = {
    border: '1px solid #cfe0f3',
    boxShadow: '0 18px 48px rgba(0,71,171,0.08)',
};

const initials = (name) => (name || '?').trim().charAt(0).toUpperCase();

const permissionSummary = (permissions) =>
    PERMISSIONS.filter(({ key }) => permissions?.[key] === true)
        .map(({ label }) => label)
        .join(', ') || 'No access';

const FamilyManagement = () => {
    const dispatch = useDispatch();
    const { self, members, pendingInvites, sharedWith, actingForId } = useSelector(
        (state) => state.family
    );

    const [busy, setBusy] = useState('');
    const [feedback, setFeedback] = useState({ type: '', text: '' });
    const [addForm, setAddForm] = useState({
        name: '',
        relationship: 'child',
        dateOfBirth: '',
        bloodGroup: '',
    });
    const [inviteForm, setInviteForm] = useState({ phone: '', relationship: 'parent' });
    const [claimForm, setClaimForm] = useState({ phone: '', otp: '' });
    const [claimStep, setClaimStep] = useState('phone');

    // Refresh is the single source of truth after any mutation.
    const refresh = useCallback(async () => {
        const overview = await getFamilyMembers();
        dispatch(setFamilyOverview(overview));
        return overview;
    }, [dispatch]);

    // Load once per mount so a deep link to /patient/family is never empty.
    useEffect(() => {
        let cancelled = false;
        dispatch(setFamilyLoading(true));
        getFamilyMembers()
            .then((overview) => {
                if (!cancelled) dispatch(setFamilyOverview(overview));
            })
            .catch((error) => {
                if (!cancelled) {
                    dispatch(
                        setFamilyError(
                            error?.response?.data?.message || 'Could not load your family circle'
                        )
                    );
                }
            })
            .finally(() => {
                if (!cancelled) dispatch(setFamilyLoading(false));
            });
        return () => {
            cancelled = true;
        };
    }, [dispatch]);

    // Shared wrapper: one busy key, one feedback banner, always refresh on success.
    const run = async (key, action, successMessage) => {
        setBusy(key);
        setFeedback({ type: '', text: '' });
        try {
            const result = await action();
            await refresh();
            if (successMessage) setFeedback({ type: 'success', text: successMessage });
            return result;
        } catch (error) {
            const text =
                error?.response?.data?.message || 'Something went wrong. Please try again.';
            setFeedback({ type: 'error', text });
            dispatch(setFamilyError(text));
            return null;
        } finally {
            setBusy('');
        }
    };

    const handleAdd = (event) => {
        event.preventDefault();
        if (!addForm.name.trim()) {
            setFeedback({ type: 'error', text: 'A name is required for the dependent profile.' });
            return;
        }
        run(
            'add',
            async () => {
                await createFamilyMember({
                    name: addForm.name.trim(),
                    relationship: addForm.relationship,
                    ...(addForm.dateOfBirth ? { dateOfBirth: addForm.dateOfBirth } : {}),
                    ...(addForm.bloodGroup ? { bloodGroup: addForm.bloodGroup } : {}),
                });
                setAddForm({ name: '', relationship: 'child', dateOfBirth: '', bloodGroup: '' });
            },
            'Dependent profile added to your family circle.'
        );
    };

    const handleInvite = (event) => {
        event.preventDefault();
        if (!inviteForm.phone.trim()) {
            setFeedback({ type: 'error', text: 'Enter the phone number to invite.' });
            return;
        }
        run(
            'invite',
            async () => {
                await inviteFamilyAdult({
                    phone: inviteForm.phone.trim(),
                    relationship: inviteForm.relationship,
                });
                setInviteForm({ phone: '', relationship: 'parent' });
            },
            // The response is deliberately identical for known and unknown numbers.
            'Invitation saved. If the number has an account, they will receive a code.'
        );
    };

    const handleCancelInvite = (linkId) => {
        if (!window.confirm('Cancel this pending invitation?')) return;
        run(`cancel-${linkId}`, () => cancelFamilyInvite(linkId), 'Invitation cancelled.');
    };

    const handleTogglePermission = (member, key) => {
        const next = !(member.permissions?.[key] === true);
        run(
            `perm-${member.linkId}-${key}`,
            () => updateFamilyPermissions(member.linkId, { [key]: next }),
            'Permissions updated.'
        );
    };

    const handleRevoke = (member) => {
        const label = member.profile?.name || 'this member';
        if (!window.confirm(`Remove ${label} from your family circle?`)) return;
        run(
            `revoke-${member.linkId}`,
            async () => {
                await revokeFamilyLink(member.linkId);
                // If the removed profile is the one being acted for, drop the header
                // immediately so the next request runs as self instead of a dead link.
                if (String(member.profile?._id) === String(actingForId)) {
                    dispatch(setActingForId(null));
                }
            },
            'Family member removed.'
        );
    };

    const handleClaimRequest = (event) => {
        event.preventDefault();
        if (!claimForm.phone.trim()) {
            setFeedback({ type: 'error', text: 'Enter the phone number that was invited.' });
            return;
        }
        run(
            'claim-otp',
            async () => {
                await requestClaimOtp(claimForm.phone.trim());
                setClaimStep('otp');
            },
            'If this invitation is valid, a code has been sent to that number.'
        );
    };

    const handleClaimVerify = (event) => {
        event.preventDefault();
        if (!claimForm.otp.trim()) {
            setFeedback({ type: 'error', text: 'Enter the code you received.' });
            return;
        }
        run(
            'claim-verify',
            async () => {
                await verifyProfileClaim(claimForm.phone.trim(), claimForm.otp.trim());
                setClaimForm({ phone: '', otp: '' });
                setClaimStep('phone');
            },
            'Invitation claimed. The account that invited you can now see your shared profile.'
        );
    };

    const resetClaim = () => {
        setClaimStep('phone');
        setClaimForm({ phone: '', otp: '' });
        setFeedback({ type: '', text: '' });
    };

    return (
        <section className="space-y-5">
            {/* ── Header + feedback ─────────────────────────────────────────────── */}
            <div className="rounded-3xl bg-white/86 backdrop-blur p-7" style={cardStyle}>
                <div className="flex items-start gap-4">
                    <span className="p-3 rounded-2xl" style={{ background: '#e8f2ff' }}>
                        <Users className="w-5 h-5" style={{ color: '#0047ab' }} />
                    </span>
                    <div>
                        <h1
                            className="text-3xl font-bold"
                            style={{ fontFamily: "'Cormorant Garamond', serif", color: '#07112e' }}
                        >
                            Family circle
                        </h1>
                        <p
                            className="mt-1 text-sm leading-relaxed text-[#49617f]"
                            style={{ fontFamily: "'DM Sans', sans-serif" }}
                        >
                            Manage dependent profiles, invite adults, and control who may act for whom.
                        </p>
                    </div>
                </div>

                {feedback.text && (
                    <div
                        className="mt-5 flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium"
                        style={
                            feedback.type === 'success'
                                ? { background: '#ddf7f4', color: '#0f8f84' }
                                : { background: '#fff1f0', color: '#b42318' }
                        }
                    >
                        {feedback.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                        ) : (
                            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                        )}
                        <span>{feedback.text}</span>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_0.85fr]">
                {/* ── Left: circle state ─────────────────────────────────────────── */}
                <div className="space-y-5">
                    <div className="rounded-3xl bg-white/86 backdrop-blur p-6" style={cardStyle}>
                        <h2
                            className="text-xs font-bold uppercase tracking-widest text-[#60748f]"
                            style={{ fontFamily: "'DM Sans', sans-serif" }}
                        >
                            Members
                        </h2>

                        {/* Self is always present and always has full access. */}
                        <div
                            className="mt-4 flex items-center gap-3 rounded-2xl px-4 py-3"
                            style={{ background: '#f3f8ff' }}
                        >
                            <span
                                className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold"
                                style={{ background: '#e8f2ff', color: '#0047ab' }}
                            >
                                {initials(self?.name)}
                            </span>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#07112e]">
                                    {self?.name || 'You'}
                                </p>
                                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#60748f]">
                                    You · full access
                                </p>
                            </div>
                        </div>

                        {members.length === 0 ? (
                            <p className="mt-4 text-sm text-[#60748f]">
                                No dependents or linked adults yet. Add a dependent or invite an adult using
                                the forms.
                            </p>
                        ) : (
                            <div className="mt-3 space-y-3">
                                {members.map((member) => {
                                    const revokeKey = `revoke-${member.linkId}`;
                                    return (
                                        <div
                                            key={String(member.linkId)}
                                            className="rounded-2xl border border-[#e2edf8] p-4"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-semibold text-[#07112e]">
                                                        {member.profile?.name || 'Family member'}
                                                    </p>
                                                    <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-widest text-[#60748f]">
                                                        {member.relationship} ·{' '}
                                                        {member.profile?.linked ? 'Linked adult' : 'Managed profile'}
                                                        {member.profile?.isMinor ? ' · Minor' : ''}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRevoke(member)}
                                                    disabled={busy === revokeKey}
                                                    className="inline-flex items-center gap-1.5 rounded-full border border-[#f3c2bd] px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest transition-colors disabled:opacity-50"
                                                    style={{ color: '#b42318', background: '#fff7f6' }}
                                                >
                                                    {busy === revokeKey ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    )}
                                                    Remove
                                                </button>
                                            </div>

                                            {member.profile?.linked ? (
                                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                                                    {PERMISSIONS.map(({ key, label }) => {
                                                        const toggleKey = `perm-${member.linkId}-${key}`;
                                                        return (
                                                            <label
                                                                key={key}
                                                                className="flex items-center gap-2 text-xs font-medium text-[#49617f]"
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={member.permissions?.[key] === true}
                                                                    disabled={busy === toggleKey}
                                                                    onChange={() => handleTogglePermission(member, key)}
                                                                    className="h-4 w-4 rounded border-[#cfe0f3] text-[#0047ab] focus:ring-[#0047ab]"
                                                                />
                                                                {label}
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest" style={{ color: '#0f8f84' }}>
                                                    <ShieldCheck className="w-3.5 h-3.5" />
                                                    Full guardian access
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {pendingInvites.length > 0 && (
                        <div className="rounded-3xl bg-white/86 backdrop-blur p-6" style={cardStyle}>
                            <h2
                                className="text-xs font-bold uppercase tracking-widest text-[#60748f]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                            >
                                Pending invitations
                            </h2>
                            <div className="mt-4 space-y-3">
                                {pendingInvites.map((invite) => {
                                    const cancelKey = `cancel-${invite.linkId}`;
                                    return (
                                        <div
                                            key={String(invite.linkId)}
                                            className="flex items-center justify-between gap-3 rounded-2xl border border-[#e2edf8] p-4"
                                        >
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold text-[#07112e]">
                                                    {invite.invitedPhone || 'Pending invitation'}
                                                </p>
                                                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-widest text-[#60748f]">
                                                    {invite.relationship} · awaiting acceptance
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCancelInvite(invite.linkId)}
                                                disabled={busy === cancelKey}
                                                className="inline-flex items-center gap-1.5 rounded-full border border-[#f3c2bd] px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest transition-colors disabled:opacity-50"
                                                style={{ color: '#b42318', background: '#fff7f6' }}
                                            >
                                                {busy === cancelKey ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : (
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                )}
                                                Cancel
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {sharedWith.length > 0 && (
                        <div className="rounded-3xl bg-white/86 backdrop-blur p-6" style={cardStyle}>
                            <h2
                                className="text-xs font-bold uppercase tracking-widest text-[#60748f]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                            >
                                Shared with you
                            </h2>
                            <p className="mt-1 text-xs text-[#60748f]">
                                These accounts can act for you. Remove the link from their side to revoke it.
                            </p>
                            <div className="mt-4 space-y-3">
                                {sharedWith.map((entry) => (
                                    <div
                                        key={String(entry.linkId)}
                                        className="rounded-2xl border border-[#e2edf8] p-4"
                                    >
                                        <p className="text-sm font-semibold text-[#07112e]">
                                            {entry.owner
                                                ? `${entry.owner.firstName || ''} ${entry.owner.lastName || ''}`.trim()
                                                : 'Another account'}
                                        </p>
                                        <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-widest text-[#60748f]">
                                            {entry.relationship} · {permissionSummary(entry.permissions)}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Right: actions ─────────────────────────────────────────────── */}
                <div className="space-y-5">
                    {/* Add dependent */}
                    <form onSubmit={handleAdd} className="rounded-3xl bg-white/86 backdrop-blur p-6" style={cardStyle}>
                        <div className="flex items-center gap-2">
                            <UserPlus className="w-4 h-4" style={{ color: '#0047ab' }} />
                            <h2
                                className="text-xs font-bold uppercase tracking-widest text-[#60748f]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                            >
                                Add a dependent
                            </h2>
                        </div>

                        <div className="mt-4 space-y-3">
                            <div>
                                <label className={labelClass} htmlFor="family-name">
                                    Full name
                                </label>
                                <input
                                    id="family-name"
                                    className={inputClass}
                                    value={addForm.name}
                                    onChange={(event) => setAddForm({ ...addForm, name: event.target.value })}
                                    placeholder="e.g. Aarav Sharma"
                                    maxLength={120}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className={labelClass} htmlFor="family-relationship">
                                        Relationship
                                    </label>
                                    <select
                                        id="family-relationship"
                                        className={inputClass}
                                        value={addForm.relationship}
                                        onChange={(event) =>
                                            setAddForm({ ...addForm, relationship: event.target.value })
                                        }
                                    >
                                        {RELATIONSHIPS.map((relationship) => (
                                            <option key={relationship} value={relationship}>
                                                {relationship}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass} htmlFor="family-blood">
                                        Blood group
                                    </label>
                                    <select
                                        id="family-blood"
                                        className={inputClass}
                                        value={addForm.bloodGroup}
                                        onChange={(event) =>
                                            setAddForm({ ...addForm, bloodGroup: event.target.value })
                                        }
                                    >
                                        {BLOOD_GROUPS.map((group) => (
                                            <option key={group || 'unknown'} value={group}>
                                                {group || 'Unknown'}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className={labelClass} htmlFor="family-dob">
                                    Date of birth
                                </label>
                                <input
                                    id="family-dob"
                                    type="date"
                                    className={inputClass}
                                    value={addForm.dateOfBirth}
                                    onChange={(event) =>
                                        setAddForm({ ...addForm, dateOfBirth: event.target.value })
                                    }
                                />
                                <p className="mt-1 text-[11px] text-[#7a8da8]">
                                    Used to determine minor status automatically.
                                </p>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={busy === 'add'}
                            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-opacity disabled:opacity-60"
                            style={{ background: '#0047ab', fontFamily: "'DM Sans', sans-serif" }}
                        >
                            {busy === 'add' ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <UserPlus className="w-4 h-4" />
                            )}
                            Add dependent
                        </button>
                    </form>

                    {/* Invite an adult */}
                    <form onSubmit={handleInvite} className="rounded-3xl bg-white/86 backdrop-blur p-6" style={cardStyle}>
                        <div className="flex items-center gap-2">
                            <Send className="w-4 h-4" style={{ color: '#14a397' }} />
                            <h2
                                className="text-xs font-bold uppercase tracking-widest text-[#60748f]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                            >
                                Invite an adult
                            </h2>
                        </div>

                        <div className="mt-4 space-y-3">
                            <div>
                                <label className={labelClass} htmlFor="invite-phone">
                                    Phone number
                                </label>
                                <input
                                    id="invite-phone"
                                    type="tel"
                                    className={inputClass}
                                    value={inviteForm.phone}
                                    onChange={(event) =>
                                        setInviteForm({ ...inviteForm, phone: event.target.value })
                                    }
                                    placeholder="+91 98765 43210"
                                />
                            </div>
                            <div>
                                <label className={labelClass} htmlFor="invite-relationship">
                                    Relationship
                                </label>
                                <select
                                    id="invite-relationship"
                                    className={inputClass}
                                    value={inviteForm.relationship}
                                    onChange={(event) =>
                                        setInviteForm({ ...inviteForm, relationship: event.target.value })
                                    }
                                >
                                    {RELATIONSHIPS.map((relationship) => (
                                        <option key={relationship} value={relationship}>
                                            {relationship}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={busy === 'invite'}
                            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-opacity disabled:opacity-60"
                            style={{ background: '#0f8f84', fontFamily: "'DM Sans', sans-serif" }}
                        >
                            {busy === 'invite' ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Send className="w-4 h-4" />
                            )}
                            Send invitation
                        </button>
                    </form>

                    {/* Claim an invitation */}
                    <div className="rounded-3xl bg-white/86 backdrop-blur p-6" style={cardStyle}>
                        <div className="flex items-center gap-2">
                            <KeyRound className="w-4 h-4" style={{ color: '#10265f' }} />
                            <h2
                                className="text-xs font-bold uppercase tracking-widest text-[#60748f]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                            >
                                Claim an invitation
                            </h2>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#60748f]">
                            Received an invitation? Verify the phone number to link your profile.
                        </p>

                        {claimStep === 'phone' ? (
                            <form onSubmit={handleClaimRequest} className="mt-4 space-y-3">
                                <div>
                                    <label className={labelClass} htmlFor="claim-phone">
                                        Invited phone number
                                    </label>
                                    <input
                                        id="claim-phone"
                                        type="tel"
                                        className={inputClass}
                                        value={claimForm.phone}
                                        onChange={(event) =>
                                            setClaimForm({ ...claimForm, phone: event.target.value })
                                        }
                                        placeholder="+91 98765 43210"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={busy === 'claim-otp'}
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-opacity disabled:opacity-60"
                                    style={{ background: '#10265f', fontFamily: "'DM Sans', sans-serif" }}
                                >
                                    {busy === 'claim-otp' ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <KeyRound className="w-4 h-4" />
                                    )}
                                    Send code
                                </button>
                            </form>
                        ) : (
                            <form onSubmit={handleClaimVerify} className="mt-4 space-y-3">
                                <div>
                                    <label className={labelClass} htmlFor="claim-otp">
                                        Code sent to {claimForm.phone}
                                    </label>
                                    <input
                                        id="claim-otp"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        className={inputClass}
                                        value={claimForm.otp}
                                        onChange={(event) =>
                                            setClaimForm({ ...claimForm, otp: event.target.value })
                                        }
                                        placeholder="6-digit code"
                                        maxLength={8}
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        type="submit"
                                        disabled={busy === 'claim-verify'}
                                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-opacity disabled:opacity-60"
                                        style={{ background: '#10265f', fontFamily: "'DM Sans', sans-serif" }}
                                    >
                                        {busy === 'claim-verify' ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                            <CheckCircle2 className="w-4 h-4" />
                                        )}
                                        Verify &amp; claim
                                    </button>
                                    <button
                                        type="button"
                                        onClick={resetClaim}
                                        className="rounded-xl border border-[#cfe0f3] px-3 py-2.5 text-xs font-bold uppercase tracking-widest text-[#60748f] transition-colors hover:bg-[#f3f8ff]"
                                    >
                                        Back
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};

export default FamilyManagement;
