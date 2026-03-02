'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiClient } from '../../../lib/api-client';
import { useAuth } from '../../../context/auth-context';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; name: string };
}

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post<AuthTokens>('/auth/login', { email, password });
      await login(res.data.accessToken);
      router.replace('/dashboard');
    } catch {
      setError('Invalid email or password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-root">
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
          <h1 className="login-title">Commitly</h1>
          <p className="login-subtitle">AI Meeting Execution Engine</p>
        </div>

        <div className="login-box">
          <h2 className="login-box-title">Sign in to your workspace</h2>
          <p className="login-box-sub">Turn meetings into structured, trackable action items.</p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="login-input"
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="login-input"
            />
            {error && (
              <p style={{ fontSize: '13px', color: '#f87171', margin: 0 }}>{error}</p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="login-google-btn"
              style={{ border: 'none', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1 }}
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '16px' }}>
            Don&apos;t have an account?{' '}
            <Link href="/register" style={{ color: 'var(--accent)', textDecoration: 'none' }}>
              Register
            </Link>
          </p>

          <p className="login-terms">By signing in you agree to our Terms and Privacy Policy.</p>
        </div>
      </div>
    </div>
  );
}
