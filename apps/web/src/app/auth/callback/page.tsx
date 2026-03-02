'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '../../../lib/api-client';

function SpinnerScreen({ label }: { label: string }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg)',
        flexDirection: 'column',
        gap: '16px',
      }}
    >
      <div
        style={{
          width: '40px',
          height: '40px',
          border: '2px solid var(--surface-3)',
          borderTopColor: 'var(--accent)',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>{label}</p>
    </div>
  );
}

function CallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const token = searchParams.get('token');

    if (!token) {
      router.replace('/login?error=no_token');
      return;
    }

    apiClient.setToken(token);
    sessionStorage.setItem('commitly_token', token);
    router.replace('/dashboard');
  }, [router, searchParams]);

  return <SpinnerScreen label="Signing you in…" />;
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<SpinnerScreen label="Loading…" />}>
      <CallbackHandler />
    </Suspense>
  );
}
