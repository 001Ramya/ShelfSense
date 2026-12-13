import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Info,
  Layers,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FreshnessStatus,
  InventoryBatch,
  Language,
  Product,
  Supplier,
} from '../types/index.ts';
import { getT } from '../i18n/translations.ts';
import { apiFetch, formatDateDDMMYYYY, formatINR, getTodayISO } from '../lib/api.ts';
import {
  ConfirmDialog,
  EmptyState,
  StatusBadge,
  TablePagination,
} from './ui/CommonUI.tsx';

interface BatchManagementPageProps {
  batches: InventoryBatch[];
  products: Product[];
  suppliers: Supplier[];
  lang: Language;
  onRefresh: () => void;
}

export const BatchManagementPage: React.FC<BatchManagementPageProps> = ({
  batches,
  products,
  suppliers,
  lang,
  onRefresh,
}) => {
  const t = getT(lang);
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('All');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<InventoryBatch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryBatch | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Batch form state
  const [formProductId, setFormProductId] = useState('');
  const [formSupplierId, setFormSupplierId] = useState('');
  const [formPurchaseDate, setFormPurchaseDate] = useState(getTodayISO());
  const [formMfgDate, setFormMfgDate] = useState('');
  const [formExpiryDate, setFormExpiryDate] = useState('');
  const [formReceivedQty, setFormReceivedQty] = useState('');
  const [formRemainingQty, setFormRemainingQty] = useState('');
  const [formUnitCost, setFormUnitCost] = useState('');
  const [formLocation, setFormLocation] = useState('');

  const openAddModal = () => {
    const firstProd = products[0];
    setEditingBatch(null);
    setFormProductId(firstProd ? String(firstProd.id) : '');
    setFormSupplierId(firstProd?.supplierId ? String(firstProd.supplierId) : '');
    setFormPurchaseDate(getTodayISO());
    setFormMfgDate('');
    setFormExpiryDate('');
    setFormReceivedQty('');
    setFormRemainingQty('');
    setFormUnitCost(firstProd ? String(firstProd.purchasePrice) : '');
    setFormLocation(firstProd?.storageLocation ?? '');
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (batch: InventoryBatch) => {
    setEditingBatch(batch);
    setFormProductId(String(batch.productId));
    setFormSupplierId(batch.supplierId ? String(batch.supplierId) : '');
    setFormPurchaseDate(batch.purchaseDate);
    setFormMfgDate(batch.manufacturingDate ?? '');
    setFormExpiryDate(batch.expiryDate);
    setFormReceivedQty(String(batch.receivedQuantity));
    setFormRemainingQty(String(batch.remainingQuantity));
    setFormUnitCost(String(batch.unitCost));
    setFormLocation(batch.storageLocation);
    setError(null);
    setModalOpen(true);
  };

  const handleProductSelectChange = (pid: string) => {
    setFormProductId(pid);
    const prod = products.find((p) => String(p.id) === pid);
    if (prod) {
      setFormSupplierId(prod.supplierId ? String(prod.supplierId) : '');
      setFormUnitCost(String(prod.purchasePrice));
      setFormLocation(prod.storageLocation);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingBatch) {
        await apiFetch(`/api/batches/${editingBatch.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            purchaseDate: formPurchaseDate,
            manufacturingDate: formMfgDate || null,
            expiryDate: formExpiryDate,
            remainingQuantity: Number(formRemainingQty),
            unitCost: Number(formUnitCost),
            storageLocation: formLocation,
          }),
        });
      } else {
        await apiFetch('/api/batches', {
          method: 'POST',
          body: JSON.stringify({
            productId: Number(formProductId),
            supplierId: formSupplierId ? Number(formSupplierId) : null,
            purchaseDate: formPurchaseDate,
            manufacturingDate: formMfgDate || null,
            expiryDate: formExpiryDate,
            receivedQuantity: Number(formReceivedQty),
            unitCost: Number(formUnitCost),
            storageLocation: formLocation,
          }),
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save batch');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/batches/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete batch');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches
      .filter((b) => {
        if (productFilter !== 'All' && String(b.productId) !== productFilter) return false;
        if (!q) return true;
        return (
          b.batchCode.toLowerCase().includes(q) ||
          b.productName.toLowerCase().includes(q) ||
          b.supplierName.toLowerCase().includes(q) ||
          b.storageLocation.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortAsc
          ? a.expiryDate.localeCompare(b.expiryDate)
          : b.expiryDate.localeCompare(a.expiryDate),
      );
  }, [batches, search, productFilter, sortAsc]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{t.nav.batches}</h1>
          <p className="text-sm text-stone-600 mt-0.5">
            Track multiple purchase batches per food product with manufacturing, expiry, and remaining quantities.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{t.common.addBatch}</span>
        </button>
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
            className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
          />
        </div>
        <select
          value={productFilter}
          onChange={(e) => {
            setProductFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
        >
          <option value="All">All Products</option>
          {products.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title={t.common.noData}
          description="Receive a new purchase batch to begin tracking expiry dates."
          action={
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white"
            >
              {t.common.addBatch}
            </button>
          }
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Batch ID</th>
                  <th className="px-4 py-3 font-medium">Product & Supplier</th>
                  <th className="px-4 py-3 font-medium">Purchase / Mfg</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => setSortAsc((v) => !v)}
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      <span>Expiry Date</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium text-right">Received / Remaining</th>
                  <th className="px-4 py-3 font-medium">{t.common.location}</th>
                  <th className="px-4 py-3 font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 font-medium text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.map((b) => (
                  <tr key={b.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-stone-900 whitespace-nowrap">
                      {b.batchCode}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">{b.productName}</div>
                      <div className="text-xs text-stone-500">{b.supplierName}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-stone-600 whitespace-nowrap">
                      <div>Pur: {formatDateDDMMYYYY(b.purchaseDate)}</div>
                      <div>Mfg: {formatDateDDMMYYYY(b.manufacturingDate)}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-stone-900 whitespace-nowrap">
                      <div>{formatDateDDMMYYYY(b.expiryDate)}</div>
                      <div className="text-[11px] text-stone-500">
                        {b.daysLeft < 0
                          ? `${Math.abs(b.daysLeft)}d overdue`
                          : `${b.daysLeft}d left`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-stone-900">
                        {b.remainingQuantity} {b.unit}
                      </div>
                      <div className="text-[11px] text-stone-500">
                        of {b.receivedQuantity} ({formatINR(b.unitCost)}/{b.unit})
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">{b.storageLocation}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.freshnessStatus} lang={lang} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
                          title={t.common.edit}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(b)}
                          className="rounded-md p-1.5 text-red-600 hover:bg-red-50"
                          title={t.common.delete}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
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

      {/* Receive / Edit Batch Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <h2 className="text-lg font-bold text-stone-900">
                {editingBatch ? `${t.common.edit} ${editingBatch.batchCode}` : t.common.addBatch}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {error}
                </div>
              )}

              {!editingBatch && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Product *
                    </label>
                    <select
                      required
                      value={formProductId}
                      onChange={(e) => handleProductSelectChange(e.target.value)}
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
                      {t.common.supplier}
                    </label>
                    <select
                      value={formSupplierId}
                      onChange={(e) => setFormSupplierId(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">-- Optional --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Purchase Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formPurchaseDate}
                    onChange={(e) => setFormPurchaseDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Manufacturing Date
                  </label>
                  <input
                    type="date"
                    value={formMfgDate}
                    onChange={(e) => setFormMfgDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Expiry Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formExpiryDate}
                    onChange={(e) => setFormExpiryDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {editingBatch ? (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Remaining Quantity *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formRemainingQty}
                      onChange={(e) => setFormRemainingQty(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Received Quantity *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={formReceivedQty}
                      onChange={(e) => setFormReceivedQty(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Unit Cost (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formUnitCost}
                    onChange={(e) => setFormUnitCost(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {t.common.location} *
                  </label>
                  <input
                    type="text"
                    required
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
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
                  disabled={saving}
                  className="rounded-lg bg-[#15803D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                >
                  {saving ? '...' : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.common.confirmDelete}
        message={`${t.common.deleteWarning} (${deleteTarget?.batchCode ?? ''})`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

interface FreshnessMonitoringPageProps {
  batches: InventoryBatch[];
  lang: Language;
  onOpenFefo: (productId: number) => void;
}

export const FreshnessMonitoringPage: React.FC<FreshnessMonitoringPageProps> = ({
  batches,
  lang,
  onOpenFefo,
}) => {
  const t = getT(lang);
  const [statusFilter, setStatusFilter] = useState<'All' | FreshnessStatus>('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const activeBatches = useMemo(
    () => batches.filter((b) => b.remainingQuantity > 0),
    [batches],
  );

  const counts = useMemo(() => {
    const c = { Fresh: 0, Good: 0, 'Near Expiry': 0, Expired: 0 };
    for (const b of activeBatches) {
      c[b.freshnessStatus] += 1;
    }
    return c;
  }, [activeBatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeBatches.filter((b) => {
      if (statusFilter !== 'All' && b.freshnessStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        b.productName.toLowerCase().includes(q) ||
        b.batchCode.toLowerCase().includes(q)
      );
    });
  }, [activeBatches, statusFilter, search]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const cards: Array<{
    key: FreshnessStatus;
    label: string;
    rule: string;
    count: number;
    cls: string;
  }> = [
    {
      key: 'Fresh',
      label: t.freshness.fresh,
      rule: t.freshness.freshRule,
      count: counts.Fresh,
      cls: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
    },
    {
      key: 'Good',
      label: t.freshness.good,
      rule: t.freshness.goodRule,
      count: counts.Good,
      cls: 'border-sky-200 bg-sky-50/70 text-sky-900',
    },
    {
      key: 'Near Expiry',
      label: t.freshness.nearExpiry,
      rule: t.freshness.nearRule,
      count: counts['Near Expiry'],
      cls: 'border-amber-200 bg-amber-50/70 text-amber-900',
    },
    {
      key: 'Expired',
      label: t.freshness.expired,
      rule: t.freshness.expiredRule,
      count: counts.Expired,
      cls: 'border-red-200 bg-red-50/70 text-red-900',
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{t.nav.freshness}</h1>
        <p className="text-sm text-stone-600 mt-0.5">{t.freshness.title}</p>
      </div>

      {/* Explicit Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-stone-200 bg-[#FAF6EC] px-4 py-3 text-xs text-stone-700">
        <Info className="h-4 w-4 mt-0.5 shrink-0 text-[#15803D]" />
        <span>{t.freshness.disclaimer}</span>
      </div>

      {/* 4 Freshness Classification Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === c.key ? 'All' : c.key);
              setPage(1);
            }}
            className={`rounded-xl border p-4 text-left transition-shadow ${c.cls} ${
              statusFilter === c.key ? 'ring-2 ring-[#15803D]' : ''
            }`}
          >
            <div className="text-xs font-semibold uppercase tracking-wider opacity-80">
              {c.label}
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">{c.count}</div>
            <div className="mt-1 text-xs opacity-75">{c.rule}</div>
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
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

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 p-0.5">
          {(['All', 'Fresh', 'Good', 'Near Expiry', 'Expired'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {st === 'All' ? t.common.allStatuses : st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title={t.common.noData}
          description="No active stock batches match this freshness filter."
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Product Name</th>
                  <th className="px-4 py-3 font-medium">Batch ID</th>
                  <th className="px-4 py-3 font-medium">Expiry Date</th>
                  <th className="px-4 py-3 font-medium">{t.freshness.remainingShelfLife}</th>
                  <th className="px-4 py-3 font-medium text-right">Stock on Hand</th>
                  <th className="px-4 py-3 font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 font-medium text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.map((b) => (
                  <tr key={b.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">{b.productName}</div>
                      <div className="text-xs text-stone-500">
                        {b.categoryName} · {b.storageLocation}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-stone-800">
                      {b.batchCode}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-stone-800 whitespace-nowrap">
                      {formatDateDDMMYYYY(b.expiryDate)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium tabular-nums">
                      {b.daysLeft < 0 ? (
                        <span className="text-red-700">
                          Expired {Math.abs(b.daysLeft)} days ago
                        </span>
                      ) : b.daysLeft === 0 ? (
                        <span className="text-orange-700">Expires today</span>
                      ) : (
                        <span className="text-stone-800">{b.daysLeft} days remaining</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-900">
                      {b.remainingQuantity} {b.unit}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.freshnessStatus} lang={lang} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.daysLeft >= 0 ? (
                        <button
                          type="button"
                          onClick={() => onOpenFefo(b.productId)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#15803D]/30 bg-[#EAF5EE] px-2.5 py-1 text-xs font-semibold text-[#15803D] hover:bg-[#DCF0E3] whitespace-nowrap"
                        >
                          <Send className="h-3 w-3" />
                          <span>FEFO</span>
                        </button>
                      ) : (
                        <span className="text-xs text-red-700 font-medium">Quarantine</span>
                      )}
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
    </div>
  );
};
