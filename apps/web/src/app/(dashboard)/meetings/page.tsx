'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import { Meeting } from '../../../types';
import { format } from 'date-fns';
import Link from 'next/link';
import { Video, Calendar, ChevronRight } from 'lucide-react';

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

const statusMap: Record<string, { label: string; cls: string }> = {
  SCHEDULED:   { label: 'Scheduled',   cls: 'badge badge-blue' },
  IN_PROGRESS: { label: 'In Progress', cls: 'badge badge-pushed' },
  COMPLETED:   { label: 'Completed',   cls: 'badge badge-rejected' },
  PROCESSING:  { label: 'Processing',  cls: 'badge badge-pending' },
  FAILED:      { label: 'Failed',      cls: 'badge badge-failed' },
  CANCELLED:   { label: 'Cancelled',   cls: 'badge badge-rejected' },
};

export default function MeetingsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['meetings'],
    queryFn: async () => {
      const res = await apiClient.get<{ meetings: Meeting[]; pagination: object }>('/meetings');
      return res.data;
    },
  });

  return (
    <div className="page-fade-in" style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <div className="page-header">
        <h1 className="page-title">Meetings</h1>
        <p className="page-subtitle">All recorded meetings and their AI-extracted action items</p>
      </div>

      <div style={{ padding: '28px 32px' }}>
        {isLoading ? (
          <Spinner />
        ) : (
          <div className="card" style={{ overflow: 'hidden' }}>
            {data?.meetings.length === 0 ? (
              <div style={{ padding: '64px', textAlign: 'center' }}>
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    background: 'var(--surface-2)',
                    borderRadius: 'var(--radius-md)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                    color: 'var(--text-subtle)',
                  }}
                >
                  <Video size={20} />
                </div>
                <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  No meetings yet
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                  Meetings will appear here once recorded via Zoom or manual upload
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Meeting</th>
                    <th>Date</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Tasks</th>
                    <th style={{ width: '40px' }} />
                  </tr>
                </thead>
                <tbody>
                  {data?.meetings.map((meeting) => {
                    const { label, cls } = statusMap[meeting.status] ?? { label: meeting.status, cls: 'badge badge-rejected' };
                    return (
                      <tr key={meeting.id}>
                        <td>
                          <Link
                            href={`/meetings/${meeting.id}`}
                            style={{ color: 'var(--text)', textDecoration: 'none', fontWeight: 500 }}
                          >
                            {meeting.title}
                          </Link>
                        </td>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', fontSize: '13px' }}>
                            <Calendar size={12} />
                            {format(new Date(meeting.startTime), 'MMM d, yyyy h:mm a')}
                          </span>
                        </td>
                        <td>
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                            {meeting.source?.toLowerCase() ?? '—'}
                          </span>
                        </td>
                        <td>
                          <span className={cls}>{label}</span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <span
                            className="mono"
                            style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}
                          >
                            {meeting._count?.actionItems ?? 0}
                          </span>
                        </td>
                        <td>
                          <Link
                            href={`/meetings/${meeting.id}`}
                            style={{ color: 'var(--text-subtle)', display: 'flex', justifyContent: 'center' }}
                          >
                            <ChevronRight size={15} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
