'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import { useAuth } from '../../../context/auth-context';
import { DashboardMetrics } from '../../../types';
import { format } from 'date-fns';
import Link from 'next/link';
import { CheckCircle, AlertCircle, TrendingUp, Clock, ArrowRight } from 'lucide-react';

function Spinner() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '200px' }}>
      <div
        style={{
          width: '28px',
          height: '28px',
          border: '2px solid var(--surface-3)',
          borderTopColor: 'var(--accent)',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

const statusBadgeMap: Record<string, string> = {
  PENDING_REVIEW: 'badge badge-pending',
  APPROVED: 'badge badge-blue',
  EDITED: 'badge badge-blue',
  PUSHED: 'badge badge-pushed',
  REJECTED: 'badge badge-rejected',
  PUSH_FAILED: 'badge badge-failed',
};

const statusLabels: Record<string, string> = {
  PENDING_REVIEW: 'Needs Review',
  APPROVED: 'Approved',
  EDITED: 'Edited',
  PUSHED: 'In Asana',
  REJECTED: 'Rejected',
  PUSH_FAILED: 'Push Failed',
};

export default function DashboardPage() {
  const { user } = useAuth();
  const { data: metrics, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const res = await apiClient.get<DashboardMetrics>('/dashboard');
      return res.data;
    },
  });

  const greeting = user?.name ? `${user.name.split(' ')[0]}` : 'there';

  const statCards = [
    {
      title: 'Open Tasks',
      value: metrics?.openTasks ?? '—',
      subtitle: 'Approved & in progress',
      icon: CheckCircle,
      accent: 'var(--accent)',
      glow: 'rgba(0,220,186,0.08)',
    },
    {
      title: 'Overdue',
      value: metrics?.overdueTasks ?? '—',
      subtitle: 'Past their deadline',
      icon: AlertCircle,
      accent: 'var(--red)',
      glow: 'rgba(255,123,114,0.08)',
    },
    {
      title: 'Completion Rate',
      value: metrics ? `${metrics.completionRate7d}%` : '—',
      subtitle: 'Rolling 7 days',
      icon: TrendingUp,
      accent: 'var(--green)',
      glow: 'rgba(86,211,100,0.08)',
    },
    {
      title: 'This Week',
      value: metrics?.totalThisWeek ?? '—',
      subtitle: metrics ? `${metrics.completedThisWeek} completed` : 'Tasks created',
      icon: Clock,
      accent: 'var(--yellow)',
      glow: 'rgba(227,179,65,0.08)',
    },
  ];

  return (
    <div className="page-fade-in" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      {/* Page header */}
      <div className="page-header">
        <h1 className="page-title">Good day, {greeting}</h1>
        <p className="page-subtitle">Here&apos;s what&apos;s happening across your meetings.</p>
      </div>

      <div style={{ padding: '28px 32px' }}>
        {/* Stat cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '16px',
            marginBottom: '28px',
          }}
        >
          {statCards.map(({ title, value, subtitle, icon: Icon, accent, glow }) => (
            <div
              key={title}
              className="stat-card"
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: '80px',
                  height: '80px',
                  background: `radial-gradient(circle at top right, ${glow}, transparent 70%)`,
                  pointerEvents: 'none',
                }}
              />
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '16px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {title}
                </span>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: 'var(--radius-sm)',
                    background: glow,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: accent,
                  }}
                >
                  <Icon size={15} />
                </div>
              </div>
              {isLoading ? (
                <div style={{ height: '36px', background: 'var(--surface-2)', borderRadius: '6px', width: '60%' }} />
              ) : (
                <div
                  style={{
                    fontFamily: "'Syne', sans-serif",
                    fontSize: '32px',
                    fontWeight: 800,
                    color: 'var(--text)',
                    letterSpacing: '-0.03em',
                    lineHeight: 1,
                    marginBottom: '6px',
                  }}
                >
                  {value}
                </div>
              )}
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>{subtitle}</p>
            </div>
          ))}
        </div>

        {error && (
          <div style={{ color: 'var(--red)', fontSize: '13px', marginBottom: '20px', padding: '12px 16px', background: 'rgba(255,123,114,0.08)', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,123,114,0.15)' }}>
            Failed to load dashboard data. Please refresh.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '20px' }}>
          {/* Recent meetings */}
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '14px', fontWeight: 700, color: 'var(--text)' }}>
                Recent Meetings
              </h2>
              <Link
                href="/meetings"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: 'var(--accent)', textDecoration: 'none', fontWeight: 500 }}
              >
                View all <ArrowRight size={12} />
              </Link>
            </div>

            {isLoading ? (
              <Spinner />
            ) : metrics?.recentMeetings.length === 0 ? (
              <p style={{ padding: '40px', textAlign: 'center', color: 'var(--text-subtle)', fontSize: '13px' }}>
                No meetings yet
              </p>
            ) : (
              <div>
                {metrics?.recentMeetings.map((meeting) => (
                  <Link
                    key={meeting.id}
                    href={`/meetings/${meeting.id}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '14px 20px',
                      borderBottom: '1px solid var(--border)',
                      textDecoration: 'none',
                      transition: 'background 0.1s ease',
                    }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'var(--surface-2)'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'transparent'; }}
                  >
                    <div>
                      <p style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text)', marginBottom: '3px' }}>
                        {meeting.title}
                      </p>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {format(new Date(meeting.startTime), 'MMM d, yyyy')}
                      </p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      {meeting.pendingCount > 0 && (
                        <span className="badge badge-pending">{meeting.pendingCount} pending</span>
                      )}
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text)', fontFamily: "'JetBrains Mono', monospace" }}>
                          {meeting.actionItemCount}
                        </p>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>tasks</p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Tasks by owner */}
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '14px', fontWeight: 700, color: 'var(--text)' }}>
                By Owner
              </h2>
            </div>

            {isLoading ? (
              <Spinner />
            ) : metrics?.tasksByOwner.length === 0 ? (
              <p style={{ padding: '40px', textAlign: 'center', color: 'var(--text-subtle)', fontSize: '13px' }}>
                No assigned tasks
              </p>
            ) : (
              <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {metrics?.tasksByOwner.map((owner) => {
                  const pct = owner.count > 0 ? Math.round((owner.completedCount / owner.count) * 100) : 0;
                  return (
                    <div key={owner.ownerId}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '6px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                          {owner.ownerName}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', flexShrink: 0, marginLeft: '8px', fontFamily: "'JetBrains Mono', monospace" }}>
                          {owner.count}
                        </span>
                      </div>
                      <div style={{ width: '100%', background: 'var(--surface-3)', borderRadius: '4px', height: '4px', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '4px',
                            width: `${pct}%`,
                            background: 'var(--accent)',
                            borderRadius: '4px',
                            transition: 'width 0.4s ease',
                          }}
                        />
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '3px' }}>{pct}% complete</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
