import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Bell,
  CalendarClock,
  CalendarDays,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppNotification,
  InventoryBatch,
  Language,
  Product,
  StockMovement,
} from '../types/index.ts';
import { MOVEMENT_TYPES, getT } from '../i18n/translations.ts';
import { apiFetch, formatDateDDMMYYYY, formatINR, getTodayISO } from '../lib/api.ts';
import {
  ConfirmDialog,
  EmptyState,
  StatusBadge,
  TablePagination,
} from './ui/CommonUI.tsx';

interface ExpiryManagementPageProps {
  batches: InventoryBatch[];
  notifications: AppNotification[];
  lang: Language;
  onOpenFefo: (productId: number) => void;
  onRefresh: () => void;
}

type ExpiryWindow = '3d' | '7d' | '15d' | 'expired' | 'all';

export const ExpiryManagementPage: React.FC<ExpiryManagementPageProps> = ({
  batches,
  notifications,
  lang,
  onOpenFefo,
  onRefresh,
}) => {
  const t = getT(lang);
  const [windowFilter, setWindowFilter] = useState<ExpiryWindow>('7d');
  const [search, setSearch] = useState('');
  const [quarantineTarget, setQuarantineTarget] = useState<InventoryBatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeBatches = useMemo(
    () => batches.filter((b) => b.remainingQuantity > 0),
    [batches],
  );

  const counts = useMemo(() => {
    return {
      d3: activeBatches.filter((b) => b.daysLeft >= 0 && b.daysLeft <= 3).length,
      d7: activeBatches.filter((b) => b.daysLeft >= 0 && b.daysLeft <= 7).length,
      d15: activeBatches.filter((b) => b.daysLeft >= 0 && b.daysLeft <= 15).length,
      expired: activeBatches.filter((b) => b.daysLeft < 0).length,
    };
  }, [activeBatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeBatches
      .filter((b) => {
        if (windowFilter === '3d' && !(b.daysLeft >= 0 && b.daysLeft <= 3)) return false;
        if (windowFilter === '7d' && !(b.daysLeft >= 0 && b.daysLeft <= 7)) return false;
        if (windowFilter === '15d' && !(b.daysLeft >= 0 && b.daysLeft <= 15)) return false;
        if (windowFilter === 'expired' && !(b.daysLeft < 0)) return false;
        if (!q) return true;
        return (
          b.productName.toLowerCase().includes(q) ||
          b.batchCode.toLowerCase().includes(q) ||
          b.storageLocation.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [activeBatches, windowFilter, search]);

  const upcomingSchedule = useMemo(() => {
    const groups = new Map<string, InventoryBatch[]>();
    for (const b of activeBatches) {
      if (b.daysLeft >= 0 && b.daysLeft <= 15) {
        if (!groups.has(b.expiryDate)) groups.set(b.expiryDate, []);
        groups.get(b.expiryDate)!.push(b);
      }
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [activeBatches]);

  const expiryAlerts = useMemo(
    () => notifications.filter((n) => n.type !== 'low_stock').slice(0, 6),
    [notifications],
  );

  const handleLogExpired = async () => {
    if (!quarantineTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/movements', {
        method: 'POST',
        body: JSON.stringify({
          productId: quarantineTarget.productId,
          batchId: quarantineTarget.id,
          movementType: 'Expired Stock',
          quantity: quarantineTarget.remainingQuantity,
          movementDate: getTodayISO(),
          remarks: `Quarantined expired batch ${quarantineTarget.batchCode}`,
        }),
      });
      setQuarantineTarget(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log expired stock');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{t.nav.expiry}</h1>
        <p className="text-sm text-stone-600 mt-0.5">
          Monitor batches expiring within 3, 7, and 15 days, schedule FEFO clearance, and remove expired stock.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Window Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: '3d' as const, label: `${t.expiry.within3} (${counts.d3})` },
            { id: '7d' as const, label: `${t.expiry.within7} (${counts.d7})` },
            { id: '15d' as const, label: `${t.expiry.within15} (${counts.d15})` },
            { id: 'expired' as const, label: `${t.expiry.expiredTab} (${counts.expired})` },
            { id: 'all' as const, label: t.expiry.allUpcoming },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWindowFilter(tab.id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                windowFilter === tab.id
                  ? tab.id === 'expired'
                    ? 'bg-red-600 text-white'
                    : 'bg-[#15803D] text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.search}
            className="w-full rounded-lg border border-stone-300 pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Main Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title={t.common.noData}
          description="No batches match the selected expiry period."
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Product & Batch</th>
                  <th className="px-4 py-3 font-medium">Expiry Date</th>
                  <th className="px-4 py-3 font-medium text-right">Remaining</th>
                  <th className="px-4 py-3 font-medium text-right">At-Risk Value</th>
                  <th className="px-4 py-3 font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 font-medium text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">{b.productName}</div>
                      <div className="font-mono text-xs text-stone-500">
                        {b.batchCode} · {b.storageLocation}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                      <div className="font-medium text-stone-900">
                        {formatDateDDMMYYYY(b.expiryDate)}
                      </div>
                      <div className="text-stone-500">
                        {b.daysLeft < 0
                          ? `${Math.abs(b.daysLeft)}d expired`
                          : `${b.daysLeft}d left`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-stone-900">
                      {b.remainingQuantity} {b.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700">
                      {formatINR(b.remainingQuantity * b.unitCost)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.freshnessStatus} lang={lang} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.daysLeft < 0 ? (
                        <button
                          type="button"
                          onClick={() => setQuarantineTarget(b)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{t.expiry.quarantineBtn}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenFefo(b.productId)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#15803D]/30 bg-[#EAF5EE] px-2.5 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-[#DCF0E3] whitespace-nowrap"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>{t.expiry.issueFefoBtn}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upcoming Expiry Calendar Schedule & Expiry Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <CalendarDays className="h-4 w-4 text-[#15803D]" />
            <h2 className="text-base font-semibold text-stone-900">
              {t.expiry.calendarTitle} (15 Days)
            </h2>
          </div>
          {upcomingSchedule.length === 0 ? (
            <div className="rounded-lg bg-[#FAF8F3] p-6 text-center text-sm text-stone-500">
              {t.dashboard.noExpiringSoon}
            </div>
          ) : (
            <div className="space-y-3">
              {upcomingSchedule.map(([dateStr, items]) => (
                <div
                  key={dateStr}
                  className="rounded-lg border border-stone-200 bg-[#FAF8F3]/60 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-stone-900 tabular-nums">
                      {formatDateDDMMYYYY(dateStr)}
                    </span>
                    <span className="text-xs text-stone-500 tabular-nums">
                      {items[0].daysLeft} days left · {items.length} batch(es)
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between text-xs text-stone-700"
                      >
                        <span>
                          <span className="font-medium text-stone-900">
                            {it.productName}
                          </span>{' '}
                          <span className="font-mono text-stone-500">
                            ({it.batchCode})
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-medium">
                          {it.remainingQuantity} {it.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <Bell className="h-4 w-4 text-[#EA580C]" />
            <h2 className="text-base font-semibold text-stone-900">
              {t.common.notifications}
            </h2>
          </div>
          {expiryAlerts.length === 0 ? (
            <div className="rounded-lg bg-[#FAF8F3] p-6 text-center text-sm text-stone-500">
              {t.common.noAlerts}
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {expiryAlerts.map((n) => (
                <div key={n.id} className="py-3">
                  <div className="text-xs font-semibold text-stone-900">{n.title}</div>
                  <p className="mt-1 text-xs text-stone-600">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(quarantineTarget)}
        title={t.expiry.quarantineBtn}
        message={`Log ${quarantineTarget?.remainingQuantity ?? 0} ${quarantineTarget?.unit ?? ''} of ${quarantineTarget?.productName ?? ''} (Batch ${quarantineTarget?.batchCode ?? ''}) as Expired Stock and remove from active stock?`}
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        busy={busy}
        onConfirm={handleLogExpired}
        onCancel={() => setQuarantineTarget(null)}
      />
    </div>
  );
};

interface StockMovementsPageProps {
  movements: StockMovement[];
  products: Product[];
  batches: InventoryBatch[];
  lang: Language;
  onOpenFefo: () => void;
  onRefresh: () => void;
}

export const StockMovementsPage: React.FC<StockMovementsPageProps> = ({
  movements,
  products,
  batches,
  lang,
  onOpenFefo,
  onRefresh,
}) => {
  const t = getT(lang);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [movementType, setMovementType] = useState<string>('Stock Received');
  const [quantity, setQuantity] = useState('');
  const [movementDate, setMovementDate] = useState(getTodayISO());
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openModal = () => {
    const firstProd = products[0];
    const pid = firstProd ? String(firstProd.id) : '';
    const firstBatch = batches.find((b) => String(b.productId) === pid);
    setProductId(pid);
    setBatchId(firstBatch ? String(firstBatch.id) : '');
    setMovementType('Stock Received');
    setQuantity('');
    setMovementDate(getTodayISO());
    setRemarks('');
    setError(null);
    setModalOpen(true);
  };

  const productBatches = useMemo(
    () => batches.filter((b) => String(b.productId) === productId),
    [batches, productId],
  );

  const handleProductChange = (pid: string) => {
    setProductId(pid);
    const first = batches.find((b) => String(b.productId) === pid);
    setBatchId(first ? String(first.id) : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/movements', {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(productId),
          batchId: Number(batchId),
          movementType,
          quantity: Number(quantity),
          movementDate,
          remarks,
        }),
      });
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record movement');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements
      .filter((m) => {
        if (typeFilter !== 'All' && m.movementType !== typeFilter) return false;
        if (!q) return true;
        return (
          m.transactionCode.toLowerCase().includes(q) ||
          m.productName.toLowerCase().includes(q) ||
          m.batchCode.toLowerCase().includes(q) ||
          m.remarks.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortAsc
          ? a.movementDate.localeCompare(b.movementDate)
          : b.movementDate.localeCompare(a.movementDate) || b.id - a.id,
      );
  }, [movements, search, typeFilter, sortAsc]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{t.nav.movements}</h1>
          <p className="text-sm text-stone-600 mt-0.5">
            Complete audit ledger of stock received, FEFO issuances, adjustments, damaged, and expired stock.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenFefo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#EA580C] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#C2410C] whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>{t.common.issueStockFefo}</span>
          </button>
          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t.common.recordMovement}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.common.search}
            className="w-full rounded-lg border border-stone-300 pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
        >
          <option value="All">All Movement Types</option>
          {MOVEMENT_TYPES.map((mt) => (
            <option key={mt} value={mt}>
              {mt}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-6 w-6" />}
          title={t.common.noData}
          description="Record stock receipts, FEFO issuances, or adjustments to see movement logs."
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Transaction ID</th>
                  <th className="px-4 py-3 font-medium">Product Name</th>
                  <th className="px-4 py-3 font-medium">Batch ID</th>
                  <th className="px-4 py-3 font-medium">Movement Type</th>
                  <th className="px-4 py-3 font-medium text-right">{t.common.quantity}</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => setSortAsc((v) => !v)}
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      <span>{t.common.date}</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">{t.common.remarks}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.map((m) => (
                  <tr key={m.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-stone-600 whitespace-nowrap">
                      {m.transactionCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-stone-900">
                      {m.productName}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-stone-700 whitespace-nowrap">
                      {m.batchCode}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={m.movementType} lang={lang} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-stone-900 whitespace-nowrap">
                      {m.quantity} {m.unit}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-stone-700 whitespace-nowrap">
                      {formatDateDDMMYYYY(m.movementDate)}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600 max-w-xs truncate">
                      {m.remarks || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={page}
            pageSize={pageSize}
            totalItems={filtered.length}
            onPageChange={setPage}
            lang={lang}
          />
        </div>
      )}

      {/* Record Movement Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <h2 className="text-lg font-bold text-stone-900">
                {t.common.recordMovement}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Product *
                </label>
                <select
                  required
                  value={productId}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {products.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Batch *
                </label>
                <select
                  required
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {productBatches.length === 0 && (
                    <option value="">No batches available for this product</option>
                  )}
                  {productBatches.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.batchCode} — Rem: {b.remainingQuantity} {b.unit} (Exp:{' '}
                      {formatDateDDMMYYYY(b.expiryDate)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Movement Type *
                  </label>
                  <select
                    value={movementType}
                    onChange={(e) => setMovementType(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    {MOVEMENT_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {movementType === 'Stock Adjustment'
                      ? 'New Physical Count *'
                      : 'Quantity *'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {t.common.date} *
                </label>
                <input
                  type="date"
                  required
                  value={movementDate}
                  onChange={(e) => setMovementDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {t.common.remarks}
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Reason or kitchen station reference"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving || productBatches.length === 0}
                  className="rounded-lg bg-[#15803D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                >
                  {saving ? '...' : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
