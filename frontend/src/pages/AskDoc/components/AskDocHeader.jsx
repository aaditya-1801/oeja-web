import { ArrowLeft } from 'lucide-react';
import { STEP_LABELS, TOTAL_STEPS } from '../askdoc.constants';

const AskDocHeader = ({ currentStep, onBack }) => (
  <div style={{ background: 'linear-gradient(135deg, #07112e 0%, #0a1f50 100%)', padding: '28px 36px 24px', position: 'relative', overflow: 'hidden' }}>
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(93,160,208,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(93,160,208,0.04) 1px,transparent 1px)', backgroundSize: '40px 40px' }} />

    <div style={{ position: 'relative', zIndex: 1 }}>
      {/* Top row */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 20 }}>
        <div>
          <span style={{ fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#0d9488', display: 'block', marginBottom: 6 }}>
            Step {currentStep} of {TOTAL_STEPS}
          </span>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.6rem', fontWeight: 700, color: '#fff', margin: 0, letterSpacing: '-0.02em' }}>
            {STEP_LABELS[currentStep - 1]}
          </h2>
        </div>
        {currentStep > 1 && (
          <button
            type="button"
            onClick={onBack}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 16px', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 10, color: '#fff', fontFamily: "'Cormorant Garamond', serif", fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', flexShrink: 0, transition: 'background .2s' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
          >
            <ArrowLeft size={14} /> Back
          </button>
        )}
      </div>

      {/* Progress bars */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${TOTAL_STEPS}, 1fr)`, gap: 6 }}>
        {STEP_LABELS.map((label, i) => {
          const num = i + 1;
          const isDone = currentStep > num;
          const isActive = currentStep === num;
          return (
            <div key={label}>
              <div style={{ height: 3, borderRadius: 2, background: isDone ? '#0d9488' : isActive ? '#4a9eff' : 'rgba(255,255,255,0.15)', transition: 'background .3s' }} />
              <p style={{ fontSize: '0.6rem', color: isActive ? '#14b8a8' : isDone ? '#0d9488' : 'rgba(200,223,244,0.4)', marginTop: 5, letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {label}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  </div>
);

export default AskDocHeader;