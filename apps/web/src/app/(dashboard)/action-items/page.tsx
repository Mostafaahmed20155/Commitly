'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import { ActionItem, PaginatedResponse } from '../../../types';
import { format } from 'date-fns';
import { Check, X, ExternalLink, ChevronDown } from 'lucide-react';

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

function ConfidenceDot({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 90 ? 'var(--green)' : pct >= 70 ? 'var(--yellow)' : 'var(--orange)';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        fontSize: '11px',
        color: 'var(--text-muted)',
        fontFamily: "'JetBrains Mono', monospace",
      }}
    >
      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: color, display: 'inline-block' }} />
      {pct}%
    </span>
  );
}

const statusBadgeMap: Record<string, string> = {
  PENDING_REVIEW: 'badge badge-pending',
  APPROVED:       'badge badge-blue',
  EDITED:         'badge badge-blue',
  PUSHED:         'badge badge-pushed',
  REJECTED:       'badge badge-rejected',
  PUSH_FAILED:    'badge badge-failed',
};

const statusLabels: Record<string, string> = {
  PENDING_REVIEW: 'Review',
  APPROVED:       'Approved',
  EDITED:         'Edited',
  PUSHED:         'In Asana',
  REJECTED:       'Rejected',
  PUSH_FAILED:    'Push Failed',
};

function ActionRow({
  item,
  onApprove,
  onReject,
}: {
  item: ActionItem;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isPending = item.status === 'PENDING_REVIEW';
  const isOverdue = item.deadline && new Date(item.deadline) < new Date();

  return (
    <div style={{ borderBottom: '1px solid var(--border)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '12px',
          padding: '14px 20px',
          transition: 'background 0.1s ease',
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'rgba(120,160,220,0.02)'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
      >
        {/* Approve / Reject */}
        {isPending && (
          <div style={{ display: 'flex', gap: '4px', flexShrink: 0, paddingTop: '1px' }}>
            <button
              onClick={() => onApprove(item.id)}
              title="Approve"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid rgba(86,211,100,0.2)',
                background: 'rgba(86,211,100,0.08)',
                color: 'var(--green)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.1s ease',
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(86,211,100,0.16)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(86,211,100,0.08)'; }}
            >
              <Check size={13} />
            </button>
            <button
              onClick={() => onReject(item.id)}
              title="Reject"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid rgba(255,123,114,0.2)',
                background: 'rgba(255,123,114,0.08)',
                color: 'var(--red)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.1s ease',
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,123,114,0.16)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,123,114,0.08)'; }}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
            <span style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text)' }}>{item.title}</span>
            <span className={statusBadgeMap[item.status] ?? 'badge badge-rejected'}>
              {statusLabels[item.status] ?? item.status}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {item.assigneeName && (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {item.assigneeName}
              </span>
            )}
            {item.deadline && (
              <span style={{ fontSize: '12px', color: isOverdue ? 'var(--red)' : 'var(--text-muted)', fontWeight: isOverdue ? 600 : 400 }}>
                Due {format(new Date(item.deadline), 'MMM d')}
                {isOverdue && ' · overdue'}
              </span>
            )}
            {item.meeting && (
              <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                {item.meeting.title}
              </span>
            )}
            <ConfidenceDot score={item.confidenceScore} />
          </div>
        </div>

        {/* Right actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {item.asanaTaskUrl && (
            <a
              href={item.asanaTaskUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="View in Asana"
              style={{
                width: '28px',
                height: '28px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text-subtle)',
                textDecoration: 'none',
              }}
            >
              <ExternalLink size={13} />
            </a>
          )}
          {item.transcriptReference && (
            <button
              onClick={() => setExpanded(!expanded)}
              title="Show transcript quote"
              style={{
                width: '28px',
                height: '28px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text-subtle)',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                transform: expanded ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.2s ease',
              }}
            >
              <ChevronDown size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Expanded quote */}
      {expanded && item.transcriptReference && (
        <div
          style={{
            padding: '0 20px 14px',
            paddingLeft: isPending ? '84px' : '20px',
          }}
        >
          <blockquote
            style={{
              borderLeft: '2px solid var(--border-strong)',
              paddingLeft: '12px',
              fontSize: '12.5px',
              color: 'var(--text-muted)',
              fontStyle: 'italic',
              lineHeight: 1.5,
            }}
          >
            &quot;{item.transcriptReference}&quot;
          </blockquote>
        </div>
      )}
    </div>
  );
}

const filterOptions = [
  { value: '', label: 'All' },
  { value: 'PENDING_REVIEW', label: 'Needs Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PUSHED', label: 'In Asana' },
  { value: 'REJECTED', label: 'Rejected' },
];

export default function ActionItemsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['action-items', statusFilter, page],
    queryFn: async () => {
      const res = await apiClient.get<PaginatedResponse<ActionItem>>('/action-items', {
        params: { status: statusFilter || undefined, page, limit: 25 },
      });
      return res.data;
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/action-items/${id}/approve`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['action-items'] }),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/action-items/${id}/reject`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['action-items'] }),
  });

  return (
    <div className="page-fade-in" style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <div className="page-header">
        <h1 className="page-title">Action Items</h1>
        <p className="page-subtitle">Review and approve AI-extracted tasks before pushing to Asana</p>
      </div>

      <div style={{ padding: '28px 32px' }}>
        {/* Filter tabs */}
        <div
          style={{
            display: 'flex',
            gap: '2px',
            marginBottom: '20px',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '4px',
            width: 'fit-content',
          }}
        >
          {filterOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => { setStatusFilter(opt.value); setPage(1); }}
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '13px',
                fontWeight: 500,
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                fontFamily: "'DM Sans', sans-serif",
                background: statusFilter === opt.value ? 'var(--accent)' : 'transparent',
                color: statusFilter === opt.value ? '#030D0B' : 'var(--text-muted)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="card" style={{ overflow: 'hidden' }}>
          {isLoading ? (
            <Spinner />
          ) : data?.items.length === 0 ? (
            <p style={{ padding: '48px', textAlign: 'center', color: 'var(--text-subtle)', fontSize: '13px' }}>
              No items found
            </p>
          ) : (
            data?.items.map((item) => (
              <ActionRow
                key={item.id}
                item={item}
                onApprove={(id) => approveMutation.mutate(id)}
                onReject={(id) => rejectMutation.mutate(id)}
              />
            ))
          )}
        </div>

        {/* Pagination */}
        {data && data.pagination.pages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '16px' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
              {((page - 1) * 25) + 1}–{Math.min(page * 25, data.pagination.total)} of {data.pagination.total}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="btn-secondary"
                style={{ padding: '6px 14px', fontSize: '12px' }}
              >
                Previous
              </button>
              <button
                onClick={() => setPage(p => Math.min(data.pagination.pages, p + 1))}
                disabled={page === data.pagination.pages}
                className="btn-secondary"
                style={{ padding: '6px 14px', fontSize: '12px' }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
