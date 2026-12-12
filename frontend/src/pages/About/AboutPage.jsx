import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Footer from '../../components/common/Footer';

const AboutPage = () => {
  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", color: '#071228', overflowX: 'hidden' }}>
      {/* Hero — matching oejaswasthsetu.com/about.html */}
      <section
        className="oeja-grid-surface"
        style={{
          padding: 'clamp(56px, 8vw, 96px) 6vw clamp(56px, 7vw, 84px)',
          borderBottom: '1px solid #c2d6ec',
        }}
      >
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: 20,
              border: '1px solid #c2d6ec',
              background: 'rgba(234, 243, 251, 0.9)',
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.13em',
              textTransform: 'uppercase',
              color: '#0047ab',
              marginBottom: 24,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: '#0d9488',
                animation: 'oejaPulseRing 2.4s ease-in-out infinite',
              }}
            />
            About Oeja Swasthsetu
          </div>

          <h1
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: 'clamp(2.6rem, 4.8vw, 4.4rem)',
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              color: '#071228',
              margin: '0 0 22px',
              maxWidth: 720,
            }}
          >
            Everyone should have.
            <br />
            <em style={{ fontStyle: 'italic', color: '#0047ab' }}>Someone to Call.</em>
          </h1>

          <p
            style={{
              fontSize: '1.05rem',
              lineHeight: 1.8,
              color: '#3d5070',
              maxWidth: 640,
              margin: 0,
            }}
          >
            In Kumaoni, <strong style={{ color: '#071228' }}>Oeja</strong> means &ldquo;O
            mother&rdquo; — the word you say when you need help and know exactly who will come.{' '}
            <strong style={{ color: '#071228' }}>Swasthsetu</strong> means a bridge to health.
          </p>
        </div>
      </section>

      {/* The Meaning — Two words. One idea. */}
      <section style={{ background: '#ffffff', padding: '80px 6vw' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#0d9488',
              display: 'block',
              marginBottom: 14,
            }}
          >
            The Meaning
          </span>
          <h2
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: 'clamp(2rem, 3.2vw, 3rem)',
              fontWeight: 700,
              color: '#071228',
              margin: '0 0 40px',
            }}
          >
            Two words. One idea.
          </h2>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 28,
            }}
          >
            <div
              style={{
                borderRadius: 18,
                padding: '40px 36px',
                background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)',
                color: '#ffffff',
                boxShadow: '0 12px 40px rgba(7, 17, 46, 0.16)',
              }}
            >
              <h3
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: '2.2rem',
                  fontWeight: 700,
                  margin: '0 0 6px',
                  color: '#ffffff',
                }}
              >
                Oeja
              </h3>
              <p
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.15em',
                  textTransform: 'uppercase',
                  color: 'rgba(200, 223, 244, 0.6)',
                  margin: '0 0 18px',
                }}
              >
                Kumaoni
              </p>
              <p
                style={{
                  fontSize: '0.98rem',
                  lineHeight: 1.75,
                  color: 'rgba(225, 238, 252, 0.9)',
                  margin: 0,
                }}
              >
                <strong>&ldquo;O mother&rdquo;</strong> — the word you say when you need help and
                know exactly who will come. It is the promise of dignity, warmth, and dependable
                presence when a family faces a medical journey.
              </p>
            </div>

            <div
              style={{
                borderRadius: 18,
                padding: '40px 36px',
                background: 'linear-gradient(135deg, #0047ab 0%, #1b6ca8 100%)',
                color: '#ffffff',
                boxShadow: '0 12px 40px rgba(0, 71, 171, 0.18)',
              }}
            >
              <h3
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: '2.2rem',
                  fontWeight: 700,
                  margin: '0 0 6px',
                  color: '#ffffff',
                }}
              >
                Swasthsetu
              </h3>
              <p
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.15em',
                  textTransform: 'uppercase',
                  color: 'rgba(200, 223, 244, 0.72)',
                  margin: '0 0 18px',
                }}
              >
                Bridge to Health
              </p>
              <p
                style={{
                  fontSize: '0.98rem',
                  lineHeight: 1.75,
                  color: 'rgba(235, 244, 255, 0.92)',
                  margin: 0,
                }}
              >
                <strong>A bridge to health</strong> — the way you reach verified care once
                you&apos;ve called for it: radiology second opinions, hospital companions,
                ABHA-linked health records, and direct doctor consultations.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section
        style={{
          background: '#eaf3fb',
          borderTop: '1px solid #c2d6ec',
          padding: '72px 6vw',
          textAlign: 'center',
        }}
      >
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <h2
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: 'clamp(1.9rem, 3vw, 2.7rem)',
              fontWeight: 700,
              color: '#071228',
              margin: '0 0 14px',
            }}
          >
            Built with purpose in Uttarakhand, for every Indian family.
          </h2>
          <p style={{ fontSize: '0.96rem', color: '#3d5070', lineHeight: 1.75, margin: '0 0 28px' }}>
            Explore our research initiatives, meet the leadership team, or start using our clinical
            services today.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Link to="/team" className="oeja-btn-primary">
              Meet Our Team <ArrowRight size={15} />
            </Link>
            <Link
              to="/research"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '13px 24px',
                borderRadius: 5,
                background: '#ffffff',
                border: '1px solid #c2d6ec',
                color: '#0047ab',
                fontSize: '0.84rem',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Explore R&amp;D
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default AboutPage;
