import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import type { Language } from '../../types/index.ts';
import { getT } from '../../i18n/translations.ts';

interface StatusBadgeProps {
  status: string;
  lang?: Language;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, lang = 'en' }) => {
  const t = getT(lang);

  const map: Record<
    string,
    { label: string; cls: string; Icon: React.FC<{ className?: string }> }
  > = {
    Fresh: {
      label: t.freshness.fresh,
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      Icon: CheckCircle2,
    },
    Good: {
      label: t.freshness.good,
      cls: 'bg-sky-50 text-sky-800 border-sky-200',
      Icon: Info,
    },
    'Near Expiry': {
      label: t.freshness.nearExpiry,
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: Clock,
    },
    Expired: {
      label: t.freshness.expired,
      cls: 'bg-red-50 text-red-800 border-red-200',
      Icon: XCircle,
    },
    'Low Stock': {
      label: lang === 'ta' ? 'குறைந்த இருப்பு' : 'Low Stock',
      cls: 'bg-orange-50 text-orange-800 border-orange-200',
      Icon: AlertTriangle,
    },
    Healthy: {
      label: lang === 'ta' ? 'போதுமான இருப்பு' : 'Healthy',
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      Icon: CheckCircle2,
    },
    'Stock Received': {
      label: t.movementTypes['Stock Received'],
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      Icon: CheckCircle2,
    },
    'Stock Issued': {
      label: t.movementTypes['Stock Issued'],
      cls: 'bg-sky-50 text-sky-800 border-sky-200',
      Icon: Info,
    },
    'Stock Adjustment': {
      label: t.movementTypes['Stock Adjustment'],
      cls: 'bg-stone-100 text-stone-800 border-stone-200',
      Icon: Info,
    },
    'Damaged Stock': {
      label: t.movementTypes['Damaged Stock'],
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: AlertTriangle,
    },
    'Expired Stock': {
      label: t.movementTypes['Expired Stock'],
      cls: 'bg-red-50 text-red-800 border-red-200',
      Icon: XCircle,
    },
  };

  const entry = map[status] ?? {
    label: status,
    cls: 'bg-stone-100 text-stone-700 border-stone-200',
    Icon: Info,
  };
  const { Icon } = entry;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${entry.cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{entry.label}</span>
    </span>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                destructive
                  ? 'bg-red-50 text-red-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-stone-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-stone-600">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
              destructive
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-[#15803D] hover:bg-[#166534]'
            }`}
          >
            {busy ? '...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-[#FAF8F3]/60 px-6 py-12 text-center">
    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#15803D] shadow-xs border border-stone-200">
      {icon}
    </div>
    <h3 className="mt-4 text-base font-semibold text-stone-900">{title}</h3>
    <p className="mt-1.5 max-w-md text-sm text-stone-600">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

interface TablePaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  lang: Language;
}

export const TablePagination: React.FC<TablePaginationProps> = ({
  page,
  pageSize,
  totalItems,
  onPageChange,
  lang,
}) => {
  const t = getT(lang);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-stone-200 px-4 py-3 text-xs text-stone-600 sm:flex-row">
      <div className="tabular-nums">
        {t.common.showing} <span className="font-semibold text-stone-900">{start}–{end}</span>{' '}
        {t.common.of} <span className="font-semibold text-stone-900">{totalItems}</span>{' '}
        {t.common.records}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>{t.common.previous}</span>
        </button>
        <span className="px-2 font-mono text-xs tabular-nums text-stone-700">
          {t.common.page} {page} {t.common.of} {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <span>{t.common.next}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
    <div className="h-6 w-48 animate-pulse rounded bg-stone-200" />
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 w-full animate-pulse rounded-lg bg-stone-100" />
    ))}
  </div>
);
