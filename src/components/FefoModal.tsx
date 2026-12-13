import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  InventoryBatch,
  Language,
  Product,
} from '../types/index.ts';
import { getT } from '../i18n/translations.ts';
import { apiFetch, formatDateDDMMYYYY } from '../lib/api.ts';
import { StatusBadge } from './ui/CommonUI.tsx';

interface FefoModalProps {
  open: boolean;
  initialProductId?: number | null;
  products: Product[];
  lang: Language;
  onClose: () => void;
  onIssued: () => void;
}

interface FefoResponse {
  product: Product;
  recommendedBatch: InventoryBatch | null;
  eligibleBatches: InventoryBatch[];
  totalEligibleStock: number;
}

export const FefoModal: React.FC<FefoModalProps> = ({
  open,
  initialProductId,
  products,
  lang,
  onClose,
  onIssued,
}) => {
  const t = getT(lang);
  const [selectedProductId, setSelectedProductId] = useState<number | ''>(
    initialProductId ?? '',
  );
  const [fefoData, setFefoData] = useState<FefoResponse | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState('');
  const [remarks, setRemarks] = useState('Issued for kitchen prep via FEFO');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setSuccessMsg(null);
      setQuantity('');
      if (initialProductId) {
        setSelectedProductId(initialProductId);
      } else if (products.length > 0 && !selectedProductId) {
        setSelectedProductId(products[0].id);
      }
    }
  }, [open, initialProductId, products]);

  useEffect(() => {
    if (!open || !selectedProductId) {
      setFefoData(null);
      setSelectedBatchId(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<FefoResponse>(`/api/fefo/recommend/${selectedProductId}`)
      .then((data) => {
        if (cancelled) return;
        setFefoData(data);
        setSelectedBatchId(data.recommendedBatch?.id ?? null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load FEFO batches');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedProductId]);

  if (!open) return null;

  const activeBatch =
    fefoData?.eligibleBatches.find((b) => b.id === selectedBatchId) ??
    fefoData?.recommendedBatch ??
    null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId || !activeBatch) return;
    const qty = Number(quantity);
    if (Number.isNaN(qty) || qty <= 0) {
      setError('Please enter a valid positive quantity.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ batchCode: string; remainingQuantity: number }>(
        '/api/fefo/issue',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: Number(selectedProductId),
            batchId: activeBatch.id,
            quantity: qty,
            remarks,
          }),
        },
      );
      setSuccessMsg(
        `Issued ${qty} ${fefoData?.product.unit ?? ''} from batch ${res.batchCode}. Remaining: ${res.remainingQuantity}.`,
      );
      setQuantity('');
      onIssued();
      const updated = await apiFetch<FefoResponse>(
        `/api/fefo/recommend/${selectedProductId}`,
      );
      setFefoData(updated);
      setSelectedBatchId(updated.recommendedBatch?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to issue stock.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900">{t.fefo.title}</h2>
            <p className="text-xs text-stone-600 mt-0.5">{t.fefo.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              {t.fefo.selectProduct}
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => {
                setSuccessMsg(null);
                setSelectedProductId(e.target.value ? Number(e.target.value) : '');
              }}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
            >
              <option value="">-- Select Product --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.availableQuantity} {p.unit} available)
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-sm text-stone-500">
              {t.common.loading}
            </div>
          ) : fefoData && fefoData.eligibleBatches.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {t.fefo.noEligible}
            </div>
          ) : (
            fefoData && (
              <>
                {fefoData.recommendedBatch && (
                  <div className="rounded-xl border border-[#15803D]/30 bg-[#EAF5EE] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#15803D]">
                        <Sparkles className="h-4 w-4" />
                        <span>{t.fefo.recommendedBanner}</span>
                      </div>
                      <StatusBadge
                        status={fefoData.recommendedBatch.freshnessStatus}
                        lang={lang}
                      />
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <div className="text-stone-500">Batch ID</div>
                        <div className="font-mono font-semibold text-stone-900">
                          {fefoData.recommendedBatch.batchCode}
                        </div>
                      </div>
                      <div>
                        <div className="text-stone-500">Expiry Date</div>
                        <div className="font-mono font-semibold text-stone-900 tabular-nums">
                          {formatDateDDMMYYYY(fefoData.recommendedBatch.expiryDate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-stone-500">Remaining</div>
                        <div className="font-mono font-semibold text-stone-900 tabular-nums">
                          {fefoData.recommendedBatch.remainingQuantity}{' '}
                          {fefoData.product.unit}
                        </div>
                      </div>
                      <div>
                        <div className="text-stone-500">Shelf Life</div>
                        <div className="font-semibold text-stone-900 tabular-nums">
                          {fefoData.recommendedBatch.daysLeft} days
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-700 flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-stone-500" />
                      <span>{t.fefo.eligibleBatches}</span>
                    </span>
                    <span className="text-xs text-stone-500 tabular-nums">
                      Total valid stock: {fefoData.totalEligibleStock}{' '}
                      {fefoData.product.unit}
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-stone-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                        <tr>
                          <th className="px-3 py-2.5 font-medium">Select</th>
                          <th className="px-3 py-2.5 font-medium">Batch ID</th>
                          <th className="px-3 py-2.5 font-medium">Expiry</th>
                          <th className="px-3 py-2.5 font-medium text-right">Remaining</th>
                          <th className="px-3 py-2.5 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {fefoData.eligibleBatches.map((batch) => (
                          <tr
                            key={batch.id}
                            onClick={() => setSelectedBatchId(batch.id)}
                            className={`cursor-pointer transition-colors ${
                              selectedBatchId === batch.id
                                ? 'bg-[#EAF5EE]/60'
                                : 'hover:bg-stone-50'
                            }`}
                          >
                            <td className="px-3 py-2.5">
                              <input
                                type="radio"
                                name="fefoBatch"
                                checked={selectedBatchId === batch.id}
                                onChange={() => setSelectedBatchId(batch.id)}
                                className="accent-[#15803D]"
                              />
                            </td>
                            <td className="px-3 py-2.5 font-mono font-medium text-stone-900">
                              {batch.batchCode}
                              {batch.isRecommended && (
                                <span className="ml-2 text-[11px] font-sans font-semibold text-[#15803D]">
                                  (FEFO #1)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-stone-700">
                              {formatDateDDMMYYYY(batch.expiryDate)} ({batch.daysLeft}d)
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-stone-900">
                              {batch.remainingQuantity} {fefoData.product.unit}
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusBadge status={batch.freshnessStatus} lang={lang} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {activeBatch && (
                  <form onSubmit={handleConfirm} className="space-y-4 pt-2 border-t border-stone-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                          {t.fefo.issueQty} ({fefoData.product.unit})
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          max={activeBatch.remainingQuantity}
                          required
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          placeholder={`Max ${activeBatch.remainingQuantity}`}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                          {t.common.remarks}
                        </label>
                        <input
                          type="text"
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                      >
                        {t.common.close}
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#EA580C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        <span>{submitting ? '...' : t.fefo.confirmIssue}</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
};
