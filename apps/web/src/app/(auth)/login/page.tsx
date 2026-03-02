const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export default function LoginPage() {
  return (
    <div className="login-root">
      <style>{`
        .login-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg);
          position: relative;
          overflow: hidden;
        }
        .login-grid {
          position: absolute;
          inset: 0;
          background-image:
            linear-gradient(rgba(120,160,220,0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(120,160,220,0.04) 1px, transparent 1px);
          background-size: 48px 48px;
        }
        .login-orb {
          position: absolute;
          top: 15%;
          left: 50%;
          transform: translateX(-50%);
          width: 600px;
          height: 400px;
          background: radial-gradient(ellipse, rgba(0,220,186,0.07) 0%, transparent 70%);
          pointer-events: none;
        }
        .login-card-wrap {
          position: relative;
          width: 100%;
          max-width: 420px;
          margin: 0 24px;
        }
        .login-logo-area {
          text-align: center;
          margin-bottom: 36px;
        }
        .login-logo-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 56px;
          height: 56px;
          background: linear-gradient(135deg, var(--accent) 0%, var(--accent-dim) 100%);
          border-radius: 16px;
          margin-bottom: 18px;
          box-shadow: 0 0 32px var(--accent-glow);
        }
        .login-title {
          font-family: 'Syne', sans-serif;
          font-size: 28px;
          font-weight: 800;
          color: var(--text);
          letter-spacing: -0.03em;
          margin-bottom: 5px;
        }
        .login-subtitle {
          font-size: 14px;
          color: var(--text-muted);
        }
        .login-box {
          background: var(--surface);
          border: 1px solid var(--border-strong);
          border-radius: var(--radius-xl);
          padding: 36px;
        }
        .login-box-title {
          font-family: 'Syne', sans-serif;
          font-size: 18px;
          font-weight: 700;
          color: var(--text);
          margin-bottom: 6px;
          letter-spacing: -0.02em;
        }
        .login-box-sub {
          font-size: 13.5px;
          color: var(--text-muted);
          margin-bottom: 28px;
        }
        .login-google-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          width: 100%;
          padding: 12px 20px;
          background: var(--surface-2);
          color: var(--text);
          font-family: 'DM Sans', sans-serif;
          font-weight: 500;
          font-size: 14px;
          border: 1px solid var(--border-strong);
          border-radius: var(--radius-md);
          cursor: pointer;
          text-decoration: none;
          transition: all 0.15s ease;
        }
        .login-google-btn:hover {
          background: var(--surface-3);
          border-color: var(--text-subtle);
          transform: translateY(-1px);
        }
        .login-info-box {
          margin-top: 24px;
          padding: 14px 16px;
          background: var(--accent-glow);
          border-radius: var(--radius-md);
          border: 1px solid rgba(0,220,186,0.12);
          font-size: 12px;
          color: var(--text-muted);
          line-height: 1.6;
        }
        .login-info-box strong { color: var(--accent); }
        .login-terms {
          margin-top: 20px;
          text-align: center;
          font-size: 11px;
          color: var(--text-subtle);
        }
      `}</style>

      <div className="login-grid" />
      <div className="login-orb" />

      <div className="login-card-wrap page-fade-in">
        <div className="login-logo-area">
          <div className="login-logo-icon">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <path d="M5 8h18M5 14h12M5 20h8" stroke="#030D0B" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="22" cy="20" r="4" fill="#030D0B" />
            </svg>
          </div>
          <h1 className="login-title">AMEE</h1>
          <p className="login-subtitle">AI Meeting Execution Engine</p>
        </div>

        <div className="login-box">
          <h2 className="login-box-title">Sign in to your workspace</h2>
          <p className="login-box-sub">Turn meetings into structured, trackable action items.</p>

          <a href={`${API_URL}/api/v1/auth/google`} className="login-google-btn">
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </a>

          <div className="login-info-box">
            <strong>How it works:</strong> Connect your Google account to start using AMEE. Meetings are auto-transcribed and AI extracts action items for review.
          </div>

          <p className="login-terms">By signing in you agree to our Terms and Privacy Policy.</p>
        </div>
      </div>
    </div>
  );
}
