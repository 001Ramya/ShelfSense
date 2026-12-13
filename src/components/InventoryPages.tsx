import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Eye,
  Package,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InventoryBatch,
  Language,
  Product,
  StockMovement,
  Supplier,
} from '../types/index.ts';
import { FOOD_CATEGORIES, UNITS, getT } from '../i18n/translations.ts';
import { apiFetch, formatDateDDMMYYYY, formatINR } from '../lib/api.ts';
import {
  ConfirmDialog,
  EmptyState,
  StatusBadge,
  TablePagination,
} from './ui/CommonUI.tsx';

interface FoodInventoryPageProps {
  products: Product[];
  lang: Language;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onOpenFefo: (productId: number) => void;
  onRefresh: () => void;
}

type SortKey = 'name' | 'availableQuantity' | 'purchasePrice' | 'stockValue';

export const FoodInventoryPage: React.FC<FoodInventoryPageProps> = ({
  products,
  lang,
  onAddProduct,
  onEditProduct,
  onOpenFefo,
  onRefresh,
}) => {
  const t = getT(lang);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'healthy'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    product: Product;
    batches: InventoryBatch[];
    movements: StockMovement[];
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter !== 'All' && p.categoryName !== categoryFilter) return false;
        if (stockFilter === 'low' && !p.isLowStock) return false;
        if (stockFilter === 'healthy' && p.isLowStock) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q) ||
          p.supplierName.toLowerCase().includes(q) ||
          p.storageLocation.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortKey === 'name') return a.name.localeCompare(b.name) * dir;
        return ((a[sortKey] ?? 0) - (b[sortKey] ?? 0)) * dir;
      });
  }, [products, search, categoryFilter, stockFilter, sortKey, sortAsc]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const handleViewDetail = async (prod: Product) => {
    setDetailLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        product: Product;
        batches: InventoryBatch[];
        movements: StockMovement[];
      }>(`/api/products/${prod.id}`);
      setDetailData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load product details');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/products/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{t.nav.inventory}</h1>
          <p className="text-sm text-stone-600 mt-0.5">
            {lang === 'ta'
              ? 'உணவுப் பொருட்கள், விலை, குறைந்தபட்ச இருப்பு மற்றும் சப்ளையர்களை நிர்வகிக்கவும்.'
              : 'Manage food SKUs, unit pricing, reorder thresholds, and storage locations.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onAddProduct}
          className="inline-flex items-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{t.common.addProduct}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
            className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-[#15803D] focus:outline-none"
          >
            <option value="All">{t.common.allCategories}</option>
            {FOOD_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t.categories[c]}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5">
            {(['all', 'low', 'healthy'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setStockFilter(mode);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  stockFilter === mode
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {mode === 'all'
                  ? t.common.allStatuses
                  : mode === 'low'
                    ? 'Low Stock'
                    : 'Healthy'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title={t.common.noData}
          description="Try clearing your search or category filter, or add a new food product."
          action={
            <button
              type="button"
              onClick={onAddProduct}
              className="rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
            >
              {t.common.addProduct}
            </button>
          }
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      <span>Product</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">{t.common.category}</th>
                  <th className="px-4 py-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('availableQuantity')}
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      <span>Available</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('purchasePrice')}
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      <span>Unit Price</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('stockValue')}
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      <span>Stock Value</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 font-medium text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.map((p) => (
                  <tr key={p.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-stone-500 whitespace-nowrap">
                      {p.productCode}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">{p.name}</div>
                      <div className="text-xs text-stone-500">
                        {p.supplierName} · {p.storageLocation}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700 whitespace-nowrap">
                      {p.categoryName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-stone-900">
                        {p.availableQuantity} {p.unit}
                      </span>
                      <div className="text-[11px] text-stone-500">
                        Min: {p.minStockLevel} {p.unit}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700 whitespace-nowrap">
                      {formatINR(p.purchasePrice)}/{p.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-stone-900 whitespace-nowrap">
                      {formatINR(p.stockValue)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={p.isLowStock ? 'Low Stock' : 'Healthy'}
                        lang={lang}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenFefo(p.id)}
                          title={t.common.issueStockFefo}
                          className="rounded-md p-1.5 text-[#15803D] hover:bg-[#EAF5EE]"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleViewDetail(p)}
                          title={t.common.view}
                          className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditProduct(p)}
                          title={t.common.edit}
                          className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          title={t.common.delete}
                          className="rounded-md p-1.5 text-red-600 hover:bg-red-50"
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

      {/* Product Detail Modal */}
      {(detailLoading || detailData) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-stone-200 bg-white shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <div>
                <div className="font-mono text-xs text-stone-500">
                  {detailData?.product.productCode}
                </div>
                <h3 className="text-lg font-bold text-stone-900">
                  {detailData?.product.name ?? t.common.loading}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {detailLoading ? (
              <div className="p-8 text-center text-sm text-stone-500">
                {t.common.loading}
              </div>
            ) : (
              detailData && (
                <div className="overflow-y-auto p-6 space-y-5 text-sm">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 rounded-xl bg-stone-50 p-4 border border-stone-200">
                    <div>
                      <div className="text-xs text-stone-500">{t.common.category}</div>
                      <div className="font-medium text-stone-900">
                        {detailData.product.categoryName}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-500">{t.common.supplier}</div>
                      <div className="font-medium text-stone-900">
                        {detailData.product.supplierName}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-500">{t.common.location}</div>
                      <div className="font-medium text-stone-900">
                        {detailData.product.storageLocation}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-500">Purchase Price</div>
                      <div className="font-mono font-medium text-stone-900">
                        {formatINR(detailData.product.purchasePrice)} /{' '}
                        {detailData.product.unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-500">Min Stock Level</div>
                      <div className="font-mono font-medium text-stone-900">
                        {detailData.product.minStockLevel} {detailData.product.unit}
                      </div>
                    </div>
                  </div>
                  {detailData.product.description && (
                    <p className="text-stone-600">{detailData.product.description}</p>
                  )}

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2">
                      Active & Historical Batches ({detailData.batches.length})
                    </h4>
                    <div className="overflow-x-auto rounded-lg border border-stone-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                          <tr>
                            <th className="px-3 py-2">Batch</th>
                            <th className="px-3 py-2">Expiry</th>
                            <th className="px-3 py-2 text-right">Remaining</th>
                            <th className="px-3 py-2">Location</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {detailData.batches.map((b) => (
                            <tr key={b.id}>
                              <td className="px-3 py-2 font-mono">{b.batchCode}</td>
                              <td className="px-3 py-2 font-mono tabular-nums">
                                {formatDateDDMMYYYY(b.expiryDate)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {b.remainingQuantity} / {b.receivedQuantity}{' '}
                                {detailData.product.unit}
                              </td>
                              <td className="px-3 py-2">{b.storageLocation}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.common.confirmDelete}
        message={`${t.common.deleteWarning} (${deleteTarget?.name ?? ''})`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

interface ProductFormPageProps {
  editingProduct: Product | null;
  suppliers: Supplier[];
  lang: Language;
  onCancel: () => void;
  onSaved: () => void;
}

export const ProductFormPage: React.FC<ProductFormPageProps> = ({
  editingProduct,
  suppliers,
  lang,
  onCancel,
  onSaved,
}) => {
  const t = getT(lang);
  const [name, setName] = useState(editingProduct?.name ?? '');
  const [categoryName, setCategoryName] = useState(
    editingProduct?.categoryName ?? FOOD_CATEGORIES[0],
  );
  const [unit, setUnit] = useState(editingProduct?.unit ?? UNITS[0]);
  const [purchasePrice, setPurchasePrice] = useState(
    editingProduct ? String(editingProduct.purchasePrice) : '',
  );
  const [supplierId, setSupplierId] = useState<string>(
    editingProduct?.supplierId ? String(editingProduct.supplierId) : '',
  );
  const [storageLocation, setStorageLocation] = useState(
    editingProduct?.storageLocation ?? '',
  );
  const [minStockLevel, setMinStockLevel] = useState(
    editingProduct ? String(editingProduct.minStockLevel) : '10',
  );
  const [description, setDescription] = useState(editingProduct?.description ?? '');
  const [initialQuantity, setInitialQuantity] = useState('');
  const [initialExpiryDate, setInitialExpiryDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        name,
        categoryName,
        unit,
        purchasePrice: Number(purchasePrice),
        supplierId: supplierId ? Number(supplierId) : null,
        storageLocation,
        minStockLevel: Number(minStockLevel),
        description,
        initialQuantity: !editingProduct && initialQuantity ? Number(initialQuantity) : 0,
        initialExpiryDate: !editingProduct ? initialExpiryDate : '',
      };

      if (editingProduct) {
        await apiFetch(`/api/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{t.nav.inventory}</span>
      </button>

      <div className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs">
        <h1 className="text-xl font-bold text-stone-900">
          {editingProduct
            ? `${t.common.edit}: ${editingProduct.name}`
            : t.common.addProduct}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Configure food item specifications, supplier linkage, and minimum reorder threshold.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Product Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Farm Fresh Paneer / Country Tomatoes"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                {t.common.category} *
              </label>
              <select
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
              >
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                {t.common.unit} *
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Purchase Price (₹ per {unit}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Minimum Stock Level ({unit}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={minStockLevel}
                onChange={(e) => setMinStockLevel(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                {t.common.supplier}
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                {t.common.location} *
              </label>
              <input
                type="text"
                required
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                placeholder="e.g., Walk-in Chiller A / Dry Grain Store"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes on storage temperature, grade, or packaging"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
              />
            </div>
          </div>

          {!editingProduct && (
            <div className="rounded-xl border border-stone-200 bg-[#FAF8F3] p-4 space-y-3">
              <div className="text-xs font-semibold text-stone-800">
                Optional: Receive Opening Batch Now
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-stone-600 mb-1">
                    Opening Quantity ({unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={initialQuantity}
                    onChange={(e) => setInitialQuantity(e.target.value)}
                    placeholder="e.g., 25"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={initialExpiryDate}
                    required={Number(initialQuantity) > 0}
                    onChange={(e) => setInitialExpiryDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-200">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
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
  );
};
