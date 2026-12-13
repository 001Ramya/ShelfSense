import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileBarChart2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Language, Supplier, UserProfile } from '../types/index.ts';
import { FOOD_CATEGORIES, getT } from '../i18n/translations.ts';
import { apiFetch, downloadCSV, formatDateDDMMYYYY, formatINR } from '../lib/api.ts';
import {
  ConfirmDialog,
  EmptyState,
  TablePagination,
} from './ui/CommonUI.tsx';

// ---------------------------------------------------------------------------
// Suppliers Management Page
// ---------------------------------------------------------------------------

interface SuppliersPageProps {
  suppliers: Supplier[];
  lang: Language;
  onRefresh: () => void;
}

export const SuppliersPage: React.FC<SuppliersPageProps> = ({
  suppliers,
  lang,
  onRefresh,
}) => {
  const t = getT(lang);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [viewing, setViewing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [suppliedCategories, setSuppliedCategories] = useState('');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setAddress('');
    setSuppliedCategories('Vegetables, Fruits');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (sup: Supplier) => {
    setEditing(sup);
    setName(sup.name);
    setContactPerson(sup.contactPerson);
    setPhone(sup.phone);
    setEmail(sup.email);
    setAddress(sup.address);
    setSuppliedCategories(sup.suppliedCategories);
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name,
        contactPerson,
        phone,
        email,
        address,
        suppliedCategories,
      };
      if (editing) {
        await apiFetch(`/api/suppliers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save supplier');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/suppliers/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot delete supplier');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.supplierCode.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.suppliedCategories.toLowerCase().includes(q)
      );
    });
  }, [suppliers, search]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{t.nav.suppliers}</h1>
          <p className="text-sm text-stone-600 mt-0.5">
            Manage regional produce, dairy, grain, poultry, and bakery vendors.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{t.common.addSupplier}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="relative max-w-md">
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
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-6 w-6" />}
          title={t.common.noData}
          description="Add Indian food suppliers to link deliveries and batches."
          action={
            <button
              type="button"
              onClick={openAdd}
              className="rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white"
            >
              {t.common.addSupplier}
            </button>
          }
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Supplier ID</th>
                  <th className="px-4 py-3 font-medium">Supplier Name</th>
                  <th className="px-4 py-3 font-medium">Contact Person</th>
                  <th className="px-4 py-3 font-medium">Phone & Email</th>
                  <th className="px-4 py-3 font-medium">Supplied Categories</th>
                  <th className="px-4 py-3 font-medium text-right">Products</th>
                  <th className="px-4 py-3 font-medium text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.map((s) => (
                  <tr key={s.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-stone-500 whitespace-nowrap">
                      {s.supplierCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-stone-900">{s.name}</td>
                    <td className="px-4 py-3 text-stone-700">{s.contactPerson}</td>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      <div className="font-mono tabular-nums">{s.phone}</div>
                      <div>{s.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">
                      {s.suppliedCategories}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-stone-900">
                      {s.productCount ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewing(s)}
                          className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
                          title={t.common.view}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
                          title={t.common.edit}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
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

      {/* View Supplier Detail */}
      {viewing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <div>
                <div className="font-mono text-xs text-stone-500">
                  {viewing.supplierCode}
                </div>
                <h3 className="text-lg font-bold text-stone-900">{viewing.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="space-y-2 text-stone-700">
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-stone-400" />
                  <span className="font-mono">{viewing.phone}</span> ·{' '}
                  <span>{viewing.contactPerson}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-stone-400" />
                  <span>{viewing.email}</span>
                </div>
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 mt-0.5 text-stone-400 shrink-0" />
                  <span>{viewing.address}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200">
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2">
                  Supplied Food Products ({viewing.suppliedProducts?.length ?? 0})
                </div>
                {!viewing.suppliedProducts || viewing.suppliedProducts.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    No products currently linked to this supplier.
                  </p>
                ) : (
                  <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
                    {viewing.suppliedProducts.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-stone-900">{p.name}</span>
                        <span className="text-stone-500">
                          {p.categoryName} · {p.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Supplier Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <h2 className="text-lg font-bold text-stone-900">
                {editing ? `${t.common.edit}: ${editing.name}` : t.common.addSupplier}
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
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Supplier Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Contact Person *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98400 00000"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Supplied Categories *
                </label>
                <input
                  type="text"
                  required
                  value={suppliedCategories}
                  onChange={(e) => setSuppliedCategories(e.target.value)}
                  placeholder="Vegetables, Fruits"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Address *
                </label>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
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
                  disabled={busy}
                  className="rounded-lg bg-[#15803D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                >
                  {busy ? '...' : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.common.confirmDelete}
        message={`${t.common.deleteWarning} (${deleteTarget?.name ?? ''})`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Reports & Analytics Page
// ---------------------------------------------------------------------------

interface ReportsPageProps {
  lang: Language;
}

const REPORT_TYPES = [
  { id: 'current_stock', label: 'Current Stock Report' },
  { id: 'expiry', label: 'Expiry Report (Next 15 Days)' },
  { id: 'low_stock', label: 'Low Stock Report' },
  { id: 'stock_movement', label: 'Stock Movement Report' },
  { id: 'supplier', label: 'Supplier Report' },
  { id: 'expired_stock', label: 'Expired Stock Report' },
] as const;

export const ReportsPage: React.FC<ReportsPageProps> = ({ lang }) => {
  const t = getT(lang);
  const [reportType, setReportType] = useState<string>('current_stock');
  const [category, setCategory] = useState<string>('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ type: reportType, category });
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    apiFetch<{ rows: Array<Record<string, unknown>> }>(`/api/reports?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setRows(res.rows);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reportType, category, startDate, endDate]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  const chartData = useMemo(() => {
    if (reportType === 'current_stock') {
      const byCat = new Map<string, number>();
      for (const r of rows) {
        const cat = String(r['category'] ?? 'Other');
        byCat.set(cat, (byCat.get(cat) ?? 0) + Number(r['stockValue'] ?? 0));
      }
      return Array.from(byCat.entries()).map(([name, value]) => ({
        name,
        value: Number(value.toFixed(2)),
      }));
    }
    return [];
  }, [rows, reportType]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between no-print">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{t.nav.reports}</h1>
          <p className="text-sm text-stone-600 mt-0.5">
            Generate filtered inventory, expiry, low-stock, supplier, and movement reports.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => downloadCSV(`shelfsense-${reportType}.csv`, rows)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            <span>{t.common.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            <span>{t.common.printReport}</span>
          </button>
        </div>
      </div>

      {/* Report Controls */}
      <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">
            Report Type
          </label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>
                {rt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">
            {t.common.category}
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="All">{t.common.allCategories}</option>
            {FOOD_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">
            From Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">
            To Date
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
          />
        </div>
      </div>

      {/* Optional Chart for Current Stock */}
      {chartData.length > 0 && (
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-stone-900 mb-3">
            Stock Valuation Breakdown (₹)
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#57534E' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#57534E' }}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip formatter={(v: unknown) => formatINR(Number(v ?? 0))} />
                <Bar dataKey="value" fill="#15803D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Report Table */}
      {loading ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
          {t.common.loading}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FileBarChart2 className="h-6 w-6" />}
          title={t.common.noData}
          description="No records matched the selected report type and filters."
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-stone-200 bg-[#FAF8F3] px-5 py-3 flex items-center justify-between text-xs text-stone-600">
            <span className="font-semibold text-stone-900">
              {REPORT_TYPES.find((r) => r.id === reportType)?.label}
            </span>
            <span className="tabular-nums">{rows.length} rows</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-3 font-medium capitalize">
                      {col.replace(/([A-Z])/g, ' $1').trim()}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-stone-50/70">
                    {columns.map((col) => {
                      const val = row[col];
                      const isDate =
                        col.toLowerCase().includes('date') &&
                        typeof val === 'string' &&
                        /^\d{4}-\d{2}-\d{2}$/.test(val);
                      const isCurrency =
                        col === 'stockValue' || col === 'valueLoss';
                      return (
                        <td
                          key={col}
                          className="px-4 py-3 text-stone-800 tabular-nums whitespace-nowrap"
                        >
                          {isDate
                            ? formatDateDDMMYYYY(String(val))
                            : isCurrency
                              ? formatINR(Number(val ?? 0))
                              : String(val ?? '—')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Settings Page
// ---------------------------------------------------------------------------

interface SettingsPageProps {
  user: UserProfile;
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  onUserUpdated: (user: UserProfile) => void;
  onRefreshAll: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  lang,
  onLanguageChange,
  onUserUpdated,
  onRefreshAll,
}) => {
  const t = getT(lang);
  const [name, setName] = useState(user.name);
  const [businessName, setBusinessName] = useState(user.businessName);
  const [role, setRole] = useState(user.role);
  const [preferredLanguage, setPreferredLanguage] = useState<Language>(
    user.preferredLanguage,
  );
  const [expiryWarningDays, setExpiryWarningDays] = useState(
    String(user.expiryWarningDays),
  );
  const [lowStockAlertEnabled, setLowStockAlertEnabled] = useState(
    user.lowStockAlertEnabled,
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedBanner(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          businessName,
          role,
          preferredLanguage,
          expiryWarningDays: Number(expiryWarningDays),
          lowStockAlertEnabled,
        }),
      });
      onLanguageChange(res.user.preferredLanguage);
      onUserUpdated(res.user);
      setSavedBanner('Settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/ml/reset-demo', { method: 'POST' });
      setResetConfirmOpen(false);
      onRefreshAll();
      setSavedBanner('30-day canteen ML training dataset restored.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore sample data');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{t.nav.settings}</h1>
        <p className="text-sm text-stone-600 mt-0.5">
          Configure business profile, bilingual preference, and expiry alert thresholds.
        </p>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-stone-200 bg-white p-6 space-y-5 shadow-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Manager Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Business / Kitchen Name *
            </label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Role
            </label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Interface Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as Language)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="en">English (EN)</option>
              <option value="ta">தமிழ் (Tamil)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Near-Expiry Alert Window (Days)
            </label>
            <input
              type="number"
              min="1"
              max="30"
              value={expiryWarningDays}
              onChange={(e) => setExpiryWarningDays(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="flex items-center pt-5">
            <label className="flex items-center gap-2.5 text-sm text-stone-800 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockAlertEnabled}
                onChange={(e) => setLowStockAlertEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#15803D]"
              />
              <span>Enable Low-Stock Reorder Notifications</span>
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-4 border-t border-stone-200">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#15803D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
          >
            {saving ? '...' : t.common.save}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-stone-200 bg-[#FAF6EC] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">
            Sample Canteen History (30 Days)
          </h2>
          <p className="text-xs text-stone-600 mt-1">
            Reset your menu items and 30-day sales history back to the default sample canteen dataset.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setResetConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restore Sample Data</span>
        </button>
      </div>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Restore Sample Canteen Data?"
        message="This resets your menu items, 30-day meal sales logs, and saved overrides back to the fresh sample dataset."
        confirmLabel="Restore"
        cancelLabel={t.common.cancel}
        destructive={false}
        busy={saving}
        onConfirm={handleResetDemo}
        onCancel={() => setResetConfirmOpen(false)}
      />
    </div>
  );
};
