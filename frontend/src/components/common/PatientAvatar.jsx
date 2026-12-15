import { useState } from 'react';
import { User } from 'lucide-react';

/**
 * Displays the authenticated patient's profile photo when available,
 * falling back to a theme-consistent default user avatar.
 */
const PatientAvatar = ({ user, size = 36 }) => {
  const [imgError, setImgError] = useState(false);
  const photoSrc = user?.profilePhoto || user?.avatar || user?.photoUrl || '';
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();

  if (photoSrc && !imgError) {
    return (
      <img
        src={photoSrc}
        alt={fullName ? `${fullName} profile photo` : 'Patient profile photo'}
        onError={() => setImgError(true)}
        style={{
          width: size,
          height: size,
          borderRadius: '9999px',
          objectFit: 'cover',
          border: '1.5px solid #c2d6ec',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <span
      aria-label={fullName ? `${fullName} avatar` : 'Patient avatar'}
      style={{
        width: size,
        height: size,
        borderRadius: '9999px',
        background: '#e8f2ff',
        color: '#0047ab',
        border: '1.5px solid #c2d6ec',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <User size={Math.round(size * 0.48)} aria-hidden="true" />
    </span>
  );
};

export default PatientAvatar;
