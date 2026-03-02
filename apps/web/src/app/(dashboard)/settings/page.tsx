'use client';

import { Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiClient } from '../../../lib/api-client';
import { useAuth } from '../../../context/auth-context';
import { ExternalLink, Link as LinkIcon, Unlink, CheckCircle } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface IntegrationStatus {
  asana: boolean;
  zoom: boolean;
  googleCalendar: boolean;
}

function Spinner({ size = 20 }: { size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        border: '2px solid var(--surface-3)',
        borderTopColor: 'var(--accent)',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite',
        flexShrink: 0,
      }}
    />
  );
}

function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        background: 'var(--surface-2)',
        border: '1px solid rgba(0,220,186,0.2)',
        borderRadius: 'var(--radius-md)',
        padding: '12px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        fontSize: '13.5px',
        color: 'var(--text)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
        zIndex: 1000,
        animation: 'fadeInUp 0.3s ease forwards',
      }}
    >
      <CheckCircle size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
      {message}
    </div>
  );
}

function SettingsContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [toast, setToast] = useState<string | null>(null);

  // Check if we just came back from an OAuth flow
  useEffect(() => {
    const connected = searchParams.get('connected');
    if (connected === 'asana') {
      setToast('Asana connected successfully!');
      queryClient.invalidateQueries({ queryKey: ['integration-status'] });
      // Clear query param without reload
      window.history.replaceState({}, '', '/settings');
    }
  }, [searchParams, queryClient]);

  const { data: status, isLoading: statusLoading } = useQuery<IntegrationStatus>({
    queryKey: ['integration-status'],
    queryFn: async () => {
      const [asanaRes] = await Promise.allSettled([
        apiClient.get<{ connected: boolean }>('/integrations/asana/status'),
      ]);
      return {
        asana: asanaRes.status === 'fulfilled' ? asanaRes.value.data.connected : false,
        zoom: false,
        googleCalendar: true, // Google is always connected via OAuth login
      };
    },
  });

  const disconnectAsana = useMutation({
    mutationFn: () => apiClient.delete('/integrations/asana/disconnect'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration-status'] });
      setToast('Asana disconnected.');
    },
  });

  const integrations = [
    {
      key: 'asana',
      name: 'Asana',
      description: 'Push approved action items directly to Asana projects as tasks.',
      logo: (
        <svg width="28" height="28" viewBox="0 0 50 50" fill="none">
          <circle cx="25" cy="12" r="10" fill="#F06A6A" />
          <circle cx="12" cy="34" r="10" fill="#F06A6A" />
          <circle cx="38" cy="34" r="10" fill="#F06A6A" />
        </svg>
      ),
      connected: status?.asana ?? false,
      connectUrl: `${API_URL}/api/v1/integrations/asana/connect`,
      onDisconnect: () => disconnectAsana.mutate(),
      disconnecting: disconnectAsana.isPending,
      badge: status?.asana ? 'Connected' : 'Not connected',
    },
    {
      key: 'zoom',
      name: 'Zoom',
      description: 'Auto-import meeting recordings and transcripts from Zoom.',
      logo: (
        <svg width="28" height="28" viewBox="0 0 50 50" fill="none">
          <rect width="50" height="50" rx="12" fill="#2D8CFF" />
          <path d="M8 17h22c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2V19c0-1.1.9-2 2-2zm26 5l8-5v16l-8-5V22z" fill="white" />
        </svg>
      ),
      connected: status?.zoom ?? false,
      connectUrl: `${API_URL}/api/v1/integrations/zoom/connect`,
      onDisconnect: undefined,
      disconnecting: false,
      badge: 'Coming soon',
      disabled: true,
    },
    {
      key: 'googleCalendar',
      name: 'Google Calendar',
      description: 'Sync meeting schedules and attach transcripts to calendar events.',
      logo: (
        <svg width="28" height="28" viewBox="0 0 50 50" fill="none">
          <rect x="6" y="6" width="38" height="38" rx="4" fill="white" stroke="#E5E5E5" />
          <rect x="6" y="14" width="38" height="6" fill="#4285F4" />
          <text x="25" y="36" textAnchor="middle" fontSize="16" fontWeight="700" fill="#1A73E8">G</text>
        </svg>
      ),
      connected: status?.googleCalendar ?? true,
      connectUrl: '#',
      onDisconnect: undefined,
      disconnecting: false,
      badge: 'Connected via Google',
      readOnly: true,
    },
  ];

  return (
    <div className="page-fade-in" style={{ maxWidth: '800px', margin: '0 auto' }}>
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}

      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Manage your account and integrations</p>
      </div>

      <div style={{ padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: '28px' }}>

        {/* Account section */}
        <section>
          <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '14px', fontWeight: 700, color: 'var(--text)', marginBottom: '14px', letterSpacing: '-0.01em' }}>
            Account
          </h2>
          <div className="card" style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
            {user?.picture || user?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={(user.picture ?? user.avatarUrl)!}
                alt={user.name}
                style={{ width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0 }}
              />
            ) : (
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'var(--accent-glow)',
                  border: '1px solid rgba(0,220,186,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  fontWeight: 700,
                  color: 'var(--accent)',
                  flexShrink: 0,
                }}
              >
                {user?.name?.charAt(0).toUpperCase() ?? '?'}
              </div>
            )}
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text)', marginBottom: '2px' }}>
                {user?.name ?? '—'}
              </p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{user?.email ?? '—'}</p>
            </div>
            <div>
              <span
                className="badge badge-blue"
                style={{ textTransform: 'none', letterSpacing: 0, fontSize: '12px' }}
              >
                {user?.role === 'ADMIN' ? 'Admin' : 'Member'}
              </span>
            </div>
          </div>
        </section>

        {/* Organization */}
        <section>
          <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '14px', fontWeight: 700, color: 'var(--text)', marginBottom: '14px', letterSpacing: '-0.01em' }}>
            Organization
          </h2>
          <div className="card" style={{ padding: '20px 24px' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '4px' }}>Workspace</p>
            <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text)' }}>
              {user?.organizationName ?? '—'}
            </p>
          </div>
        </section>

        {/* Integrations */}
        <section>
          <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '14px', fontWeight: 700, color: 'var(--text)', marginBottom: '4px', letterSpacing: '-0.01em' }}>
            Integrations
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '14px' }}>
            Connect third-party services to supercharge your workflow.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {integrations.map((integration) => {
              const isConnected = integration.connected;

              return (
                <div
                  key={integration.key}
                  className={`integration-card${isConnected ? ' connected' : ''}`}
                  style={{ opacity: integration.disabled ? 0.6 : 1 }}
                >
                  {/* Logo */}
                  <div
                    style={{
                      width: '48px',
                      height: '48px',
                      background: 'var(--surface-3)',
                      borderRadius: 'var(--radius-md)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {integration.logo}
                  </div>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                      <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)' }}>
                        {integration.name}
                      </p>
                      {statusLoading ? (
                        <Spinner size={12} />
                      ) : isConnected ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <span className="dot-pulse" style={{ width: '6px', height: '6px' }} />
                          <span style={{ fontSize: '11px', color: 'var(--accent)', fontWeight: 600 }}>
                            {integration.badge}
                          </span>
                        </span>
                      ) : (
                        <span style={{ fontSize: '11px', color: 'var(--text-subtle)', fontWeight: 500 }}>
                          {integration.badge}
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                      {integration.description}
                    </p>
                  </div>

                  {/* Action */}
                  <div style={{ flexShrink: 0 }}>
                    {integration.readOnly ? (
                      <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Auto-connected</span>
                    ) : integration.disabled ? (
                      <span className="badge badge-purple">Soon</span>
                    ) : isConnected ? (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        {integration.key === 'asana' && (
                          <a
                            href="https://app.asana.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-ghost"
                            style={{ padding: '6px 10px', gap: '4px', fontSize: '12px' }}
                          >
                            <ExternalLink size={12} /> Open
                          </a>
                        )}
                        <button
                          onClick={integration.onDisconnect}
                          disabled={integration.disconnecting}
                          className="btn-danger"
                          style={{ padding: '7px 14px', fontSize: '12px', gap: '6px' }}
                        >
                          {integration.disconnecting ? (
                            <Spinner size={12} />
                          ) : (
                            <Unlink size={12} />
                          )}
                          Disconnect
                        </button>
                      </div>
                    ) : (
                      <a
                        href={integration.connectUrl}
                        className="btn-secondary"
                        style={{ padding: '7px 16px', fontSize: '12px', gap: '6px', textDecoration: 'none' }}
                      >
                        <LinkIcon size={12} /> Connect
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsContent />
    </Suspense>
  );
}
