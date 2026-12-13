import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Download,
  IndianRupee,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CanteenDailyLog,
  CanteenMenuItem,
  Language,
  MlItemSuggestion,
  MlSuggestionsResponse,
} from '../types/index.ts';
import {
  apiFetch,
  downloadCSV,
  formatDateDDMMYYYY,
  formatINR,
  getTodayISO,
} from '../lib/api.ts';
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  TablePagination,
} from './ui/CommonUI.tsx';

// ---------------------------------------------------------------------------
// 1. Today's Prep Plan (Main ML Suggestions View)
// ---------------------------------------------------------------------------

interface MlSuggestionsPageProps {
  data: MlSuggestionsResponse | null;
  loading: boolean;
  lang: Language;
  targetDate: string;
  mealSlot: string;
  dayType: string;
  eventFlag: boolean;
  penaltyOverride: string;
  onControlsChange: (next: {
    targetDate?: string;
    mealSlot?: string;
    dayType?: string;
    eventFlag?: boolean;
    penaltyOverride?: string;
  }) => void;
  onRefresh: () => void;
}

export const MlSuggestionsPage: React.FC<MlSuggestionsPageProps> = ({
  data,
  loading,
  lang,
  targetDate,
  mealSlot,
  dayType,
  eventFlag,
  penaltyOverride,
  onControlsChange,
  onRefresh,
}) => {
  const [overrideDrafts, setOverrideDrafts] = useState<
    Record<number, { qty: string; reason: string }>
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const suggestions = data?.suggestions ?? [];
  const summary = data?.modelSummary;

  const totals = useMemo(() => {
    let totalRecommended = 0;
    let totalOptimalProfit = 0;
    let totalWasteCost = 0;
    let totalWasteSaved = 0;
    let totalProfitGain = 0;

    for (const s of suggestions) {
      const opt = s.policies.find((p) => p.policyId === 'ml_optimal');
      totalRecommended += s.override ? s.override.overrideQty : s.recommendedQty;
      totalOptimalProfit += opt?.expectedNetProfit ?? 0;
      totalWasteCost += opt?.wasteCost ?? 0;
      totalWasteSaved += s.wasteSavedVsBuffer;
      totalProfitGain += s.profitGainVsBaseline;
    }
    return {
      totalRecommended,
      totalOptimalProfit,
      totalWasteCost,
      totalWasteSaved,
      totalProfitGain,
    };
  }, [suggestions]);

  if (loading && !data) {
    return <LoadingSkeleton rows={6} />;
  }

  const handleSaveOverride = async (s: MlItemSuggestion) => {
    const draft = overrideDrafts[s.item.id];
    const qtyNum = Number(draft?.qty ?? s.recommendedQty);
    if (Number.isNaN(qtyNum) || qtyNum < 0) {
      setError('Final cook count must be 0 or greater.');
      return;
    }
    setSavingId(s.item.id);
    setError(null);
    setSavedToast(null);
    try {
      await apiFetch('/api/ml/override', {
        method: 'POST',
        body: JSON.stringify({
          targetDate,
          mealSlot: s.item.mealSlot,
          itemId: s.item.id,
          mlRecommendedQty: s.recommendedQty,
          overrideQty: qtyNum,
          reason: draft?.reason ?? 'Manager adjustment',
          eventFlag,
          dayType,
          shortagePenaltyUsed:
            penaltyOverride !== '' ? Number(penaltyOverride) : s.item.shortagePenalty,
        }),
      });
      setSavedToast(`Saved your plan for ${s.item.name}: ${qtyNum} plates.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your change.');
    } finally {
      setSavingId(null);
    }
  };

  const goalSelectValue =
    penaltyOverride === '' || penaltyOverride === '0' || penaltyOverride === '45'
      ? penaltyOverride
      : 'custom';

  return (
    <div className="space-y-6">
      {/* Header & Scenario Controls */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-xs font-medium text-stone-500">
              Plan for{' '}
              <span className="font-mono font-semibold text-stone-700">
                {formatDateDDMMYYYY(targetDate)}
              </span>{' '}
              · AI error ~{Math.round(summary?.mlMae ?? 0)} plates/dish (
              {summary?.maeImprovementPct ?? 0}% better than simple average)
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900">
              {lang === 'ta'
                ? 'நாளை எவ்வளவு சமைக்க வேண்டும்?'
                : 'What to Cook Next Service'}
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {lang === 'ta'
                ? 'கடந்த கால விற்பனை மற்றும் நிகழ்வுகளின் அடிப்படையில் வீணாக்கத்தைக் குறைத்து அதிக லாபம் தரும் அளவு.'
                : 'Set tomorrow’s conditions below. The AI tells you how many plates of each dish to cook for the best profit and lowest leftover waste.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{lang === 'ta' ? 'கணிப்பைப் புதுப்பி' : 'Update Plan'}</span>
          </button>
        </div>

        {/* Simple Kitchen Condition Controls */}
        <div className="mt-5 pt-5 border-t border-stone-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Service Date
            </label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => onControlsChange({ targetDate: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Meal Time
            </label>
            <select
              value={mealSlot}
              onChange={(e) => onControlsChange({ mealSlot: e.target.value })}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="All">All Meals</option>
              <option value="Breakfast">Breakfast</option>
              <option value="Lunch">Lunch</option>
              <option value="Snacks">Snacks</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Day Type
            </label>
            <select
              value={dayType}
              onChange={(e) => onControlsChange({ dayType: e.target.value })}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="Normal">Regular Weekday</option>
              <option value="Exam">Exam Day</option>
              <option value="Weekend">Weekend</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Campus Event Tomorrow?
            </label>
            <button
              type="button"
              onClick={() => onControlsChange({ eventFlag: !eventFlag })}
              className={`w-full rounded-lg border px-3 py-2 text-sm font-semibold transition-colors text-left flex items-center justify-between ${
                eventFlag
                  ? 'border-[#15803D] bg-[#EAF5EE] text-[#15803D]'
                  : 'border-stone-300 bg-white text-stone-700'
              }`}
            >
              <span>{eventFlag ? 'Yes — Event Day' : 'No Event'}</span>
              <span className="text-xs font-medium opacity-75">
                {eventFlag ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Kitchen Priority
            </label>
            <select
              value={goalSelectValue}
              onChange={(e) => {
                if (e.target.value !== 'custom') {
                  onControlsChange({ penaltyOverride: e.target.value });
                }
              }}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Balanced (Best Profit)</option>
              <option value="0">Cut Waste First</option>
              <option value="45">Avoid Running Out</option>
              {goalSelectValue === 'custom' && (
                <option value="custom">Custom (₹{penaltyOverride}/plate)</option>
              )}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {savedToast && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* 3 Simple Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
              Total Plates to Cook
            </span>
            <Utensils className="h-4 w-4 text-[#15803D]" />
          </div>
          <div className="mt-2 text-3xl font-bold text-stone-900 tabular-nums">
            {totals.totalRecommended} plates
          </div>
          <div className="mt-1 text-xs text-stone-500">
            Ready across {suggestions.length} menu dishes
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
              Expected Net Profit
            </span>
            <IndianRupee className="h-4 w-4 text-[#15803D]" />
          </div>
          <div className="mt-2 text-3xl font-bold text-[#15803D] tabular-nums">
            {formatINR(Math.round(totals.totalOptimalProfit))}
          </div>
          <div className="mt-1 text-xs text-stone-500 tabular-nums">
            +{formatINR(Math.round(Math.max(0, totals.totalProfitGain)))} extra vs cooking fixed averages
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
              Waste Money Saved
            </span>
            <TrendingUp className="h-4 w-4 text-[#EA580C]" />
          </div>
          <div className="mt-2 text-3xl font-bold text-stone-900 tabular-nums">
            {formatINR(Math.round(totals.totalWasteSaved))} saved
          </div>
          <div className="mt-1 text-xs text-stone-500 tabular-nums">
            Est. leftover risk kept low at {formatINR(Math.round(totals.totalWasteCost))}
          </div>
        </div>
      </div>

      {/* Plain-English Daily Cooking List */}
      <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-stone-200 bg-[#FAF8F3] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Recommended Quantity for Each Dish
            </h2>
            <p className="text-xs text-stone-600">
              Green numbers show the smartest amount to prepare. You can adjust any dish on the right if needed.
            </p>
          </div>
          <span className="text-xs font-medium text-stone-500">
            Based on your last 30 days
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
              <tr>
                <th className="px-4 py-3 font-medium">Dish & Margin</th>
                <th className="px-4 py-3 font-medium text-right">
                  Expected Customers
                </th>
                <th className="px-4 py-3 font-medium text-right">
                  Cook This Amount
                </th>
                <th className="px-4 py-3 font-medium text-right">
                  Expected Profit & Waste
                </th>
                <th className="px-4 py-3 font-medium">Your Final Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {suggestions.map((s) => {
                const optimal = s.policies.find((p) => p.policyId === 'ml_optimal');
                const draft = overrideDrafts[s.item.id];
                const currentOverrideVal =
                  draft?.qty ??
                  (s.override ? String(s.override.overrideQty) : String(s.recommendedQty));
                const unitProfit = s.item.sellingPrice - s.item.unitCost;

                return (
                  <tr key={s.item.id} className="hover:bg-stone-50/70 align-top">
                    <td className="px-4 py-4">
                      <div className="font-semibold text-stone-900">{s.item.name}</div>
                      <div className="mt-0.5 text-xs text-stone-500">
                        {s.item.mealSlot} · Costs {formatINR(s.item.unitCost)} · Sells{' '}
                        {formatINR(s.item.sellingPrice)} (+{formatINR(unitProfit)}/plate)
                      </div>
                      {s.recentCensoredCount > 0 && (
                        <div className="mt-1 text-[11px] font-medium text-[#EA580C]">
                          Sold out {s.recentCensoredCount}x recently — demand adjusted up
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-stone-900">
                        ~{s.predictedDemand} plates
                      </div>
                      <div className="text-[11px] text-stone-500">
                        Usually {s.demandRangeLow}–{s.demandRangeHigh}
                      </div>
                    </td>

                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      <span className="inline-flex items-center rounded-lg bg-[#EAF5EE] border border-[#15803D]/30 px-3 py-1 font-mono text-base font-bold text-[#15803D] tabular-nums">
                        {s.recommendedQty}
                      </span>
                      <div className="mt-1 text-[11px] text-stone-500">
                        {s.cappedByShelfLife
                          ? `Freshness cap (${s.item.maxSafeUnits} max)`
                          : `Saves ${formatINR(Math.round(s.wasteSavedVsBuffer))} waste`}
                      </div>
                    </td>

                    <td className="px-4 py-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-bold text-[#15803D]">
                        +{formatINR(Math.round(optimal?.expectedNetProfit ?? 0))} profit
                      </div>
                      <div className="text-[11px] text-stone-500">
                        Est. leftover cost: {formatINR(Math.round(optimal?.wasteCost ?? 0))}
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          value={currentOverrideVal}
                          onChange={(e) =>
                            setOverrideDrafts((prev) => ({
                              ...prev,
                              [s.item.id]: {
                                qty: e.target.value,
                                reason: prev[s.item.id]?.reason ?? '',
                              },
                            }))
                          }
                          className="w-20 rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={savingId === s.item.id}
                          onClick={() => handleSaveOverride(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 whitespace-nowrap"
                        >
                          <Save className="h-3.5 w-3.5 text-[#15803D]" />
                          <span>{savingId === s.item.id ? '...' : 'Save'}</span>
                        </button>
                      </div>
                      {s.override && (
                        <div className="mt-1 text-[11px] text-stone-500">
                          Your saved count: {s.override.overrideQty} plates
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Compare 3 Cooking Plans Page
// ---------------------------------------------------------------------------

interface PolicySimulatorPageProps {
  data: MlSuggestionsResponse | null;
  penaltyOverride: string;
  onPenaltyChange: (val: string) => void;
}

const PLAN_LABELS: Record<string, { title: string; subtitle: string }> = {
  conservative: {
    title: 'Cook Less (Safe)',
    subtitle: 'Lowest food waste, higher chance of running out early',
  },
  ml_optimal: {
    title: 'AI Best Profit (Recommended)',
    subtitle: 'Sweet spot: highest net profit with controlled leftovers',
  },
  high_buffer: {
    title: 'Cook Extra (+15% Buffer)',
    subtitle: 'Rarely runs out, but creates high leftover food waste',
  },
};

export const PolicySimulatorPage: React.FC<PolicySimulatorPageProps> = ({
  data,
  penaltyOverride,
  onPenaltyChange,
}) => {
  const suggestions = data?.suggestions ?? [];

  const aggregateByPolicy = useMemo(() => {
    const map = {
      conservative: {
        id: 'conservative',
        name: 'Cook Less',
        waste: 0,
        lostSales: 0,
        profit: 0,
        qty: 0,
      },
      ml_optimal: {
        id: 'ml_optimal',
        name: 'AI Best Profit',
        waste: 0,
        lostSales: 0,
        profit: 0,
        qty: 0,
      },
      high_buffer: {
        id: 'high_buffer',
        name: 'Cook Extra',
        waste: 0,
        lostSales: 0,
        profit: 0,
        qty: 0,
      },
    };

    for (const s of suggestions) {
      for (const p of s.policies) {
        map[p.policyId].waste += p.wasteCost;
        map[p.policyId].lostSales += p.lostSalesCost;
        map[p.policyId].profit += p.expectedNetProfit;
        map[p.policyId].qty += p.prepQty;
      }
    }

    return Object.values(map).map((entry) => ({
      ...entry,
      waste: Math.round(entry.waste),
      lostSales: Math.round(entry.lostSales),
      profit: Math.round(entry.profit),
    }));
  }, [suggestions]);

  const goalSelectValue =
    penaltyOverride === '' || penaltyOverride === '0' || penaltyOverride === '45'
      ? penaltyOverride
      : 'custom';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            Compare 3 Cooking Plans
          </h1>
          <p className="text-sm text-stone-600 mt-0.5">
            See why cooking too little loses sales, cooking too much wastes money, and how the AI picks the most profitable middle ground.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 shadow-xs">
          <SlidersHorizontal className="h-4 w-4 text-[#EA580C]" />
          <label className="text-xs font-semibold text-stone-700 whitespace-nowrap">
            Priority:
          </label>
          <select
            value={goalSelectValue}
            onChange={(e) => {
              if (e.target.value !== 'custom') {
                onPenaltyChange(e.target.value);
              }
            }}
            className="rounded border border-stone-300 bg-white px-2 py-1 text-xs font-medium"
          >
            <option value="">Balanced (Default)</option>
            <option value="0">Cut Waste First</option>
            <option value="45">Avoid Running Out</option>
            {goalSelectValue === 'custom' && (
              <option value="custom">Custom (₹{penaltyOverride})</option>
            )}
          </select>
        </div>
      </div>

      {/* 3 Plan Summary Cards Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {aggregateByPolicy.map((plan) => {
          const isBest = plan.id === 'ml_optimal';
          const info = PLAN_LABELS[plan.id];
          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-5 shadow-xs ${
                isBest
                  ? 'border-[#15803D] bg-[#EAF5EE]/40 ring-1 ring-[#15803D]/20'
                  : 'border-stone-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-stone-900">{info.title}</h2>
              </div>
              <p className="mt-1 text-xs text-stone-600">{info.subtitle}</p>
              <div className="mt-4 pt-3 border-t border-stone-200/80 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-stone-600">Total to Cook</span>
                  <span className="font-mono font-semibold text-stone-900">
                    {plan.qty} plates
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">Food Waste Cost</span>
                  <span className="font-mono font-semibold text-[#EA580C]">
                    {formatINR(plan.waste)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">Missed Sales Cost</span>
                  <span className="font-mono font-semibold text-sky-700">
                    {formatINR(plan.lostSales)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-stone-200/80">
                  <span className="font-semibold text-stone-900">Expected Net Profit</span>
                  <span
                    className={`font-mono text-base font-bold ${
                      isBest ? 'text-[#15803D]' : 'text-stone-900'
                    }`}
                  >
                    {formatINR(plan.profit)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Profit vs Waste Bar Chart */}
      <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-semibold text-stone-900 mb-4">
          Visual Profit vs. Waste Comparison ({formatDateDDMMYYYY(data?.targetDate)})
        </h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={aggregateByPolicy}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#44403C' }} />
              <YAxis tickFormatter={(v) => `₹${v}`} tick={{ fontSize: 11, fill: '#57534E' }} />
              <Tooltip formatter={(v: unknown) => formatINR(Number(v ?? 0))} />
              <Legend />
              <Bar dataKey="profit" name="Expected Profit" fill="#15803D" radius={[6, 6, 0, 0]} />
              <Bar dataKey="waste" name="Food Waste Cost" fill="#EA580C" radius={[6, 6, 0, 0]} />
              <Bar dataKey="lostSales" name="Missed Sales" fill="#0284C7" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-Dish Breakdown */}
      <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-stone-200 px-5 py-4">
          <h2 className="text-base font-semibold text-stone-900">
            Dish-by-Dish Comparison
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
              <tr>
                <th className="px-4 py-3 font-medium">Dish</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium text-right">Cook</th>
                <th className="px-4 py-3 font-medium text-right">Est. Leftover</th>
                <th className="px-4 py-3 font-medium text-right">Waste Cost</th>
                <th className="px-4 py-3 font-medium text-right">Missed Sales</th>
                <th className="px-4 py-3 font-medium text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {suggestions.flatMap((s) =>
                s.policies.map((p, idx) => (
                  <tr
                    key={`${s.item.id}-${p.policyId}`}
                    className={
                      p.policyId === 'ml_optimal' ? 'bg-[#EAF5EE]/50 font-medium' : ''
                    }
                  >
                    <td className="px-4 py-2.5 text-stone-900">
                      {idx === 0 ? s.item.name : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={
                          p.policyId === 'ml_optimal'
                            ? 'text-[#15803D] font-semibold'
                            : 'text-stone-600'
                        }
                      >
                        {p.policyId === 'conservative'
                          ? 'Cook Less'
                          : p.policyId === 'ml_optimal'
                            ? 'AI Best Profit'
                            : 'Cook Extra'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {p.prepQty}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {Math.round(p.expectedLeftover)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#EA580C]">
                      {formatINR(Math.round(p.wasteCost))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-700">
                      {formatINR(Math.round(p.lostSalesCost))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-stone-900">
                      {formatINR(Math.round(p.expectedNetProfit))}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. How the AI Learns Page
// ---------------------------------------------------------------------------

interface ModelTrainingPageProps {
  data: MlSuggestionsResponse | null;
  onRetrain: () => void;
  onRunAcceptanceTest: (test: 'AT-01' | 'AT-02' | 'AT-03') => void;
}

export const ModelTrainingPage: React.FC<ModelTrainingPageProps> = ({
  data,
  onRetrain,
  onRunAcceptanceTest,
}) => {
  const summary = data?.modelSummary;

  const metricChart = summary
    ? [
        {
          metric: 'Average Error (Plates)',
          'Simple 7-Day Avg': summary.baselineMae,
          'Smart AI Model': summary.mlMae,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            How the AI Learns from Your Kitchen
          </h1>
          <p className="text-sm text-stone-600 mt-0.5">
            A simple look at what data the model uses, how accurate it is compared to guessing, and live scenarios you can test.
          </p>
        </div>
        <button
          type="button"
          onClick={onRetrain}
          className="inline-flex items-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Retrain AI Now</span>
        </button>
      </div>

      {/* Simple 3-Step Explainer */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-bold text-[#15803D] uppercase">Step 1</div>
          <h2 className="mt-1 text-base font-semibold text-stone-900">
            Reads Your Past Sales
          </h2>
          <p className="mt-1 text-xs text-stone-600 leading-relaxed">
            Checks your last 30 days of sales, weekdays vs. weekends, exam schedules, and campus events while skipping closed days.
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-bold text-[#EA580C] uppercase">Step 2</div>
          <h2 className="mt-1 text-base font-semibold text-stone-900">
            Fixes Sold-Out Blind Spots
          </h2>
          <p className="mt-1 text-xs text-stone-600 leading-relaxed">
            When a dish ran out (0 leftovers), real demand was higher than recorded sales. The AI adds +18% to those days so it doesn’t under-cook next time.
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-bold text-[#15803D] uppercase">Step 3</div>
          <h2 className="mt-1 text-base font-semibold text-stone-900">
            Picks Highest-Profit Count
          </h2>
          <p className="mt-1 text-xs text-stone-600 leading-relaxed">
            Compares each dish’s profit margin against leftover waste cost and recommends the exact quantity that keeps the most money in your pocket.
          </p>
        </div>
      </div>

      {/* Clean Accuracy Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-stone-500">Past Records Used</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-stone-900">
            {summary?.trainRowCount ?? 0} train / {summary?.testRowCount ?? 0} test
          </div>
          <div className="text-xs text-stone-500 mt-1">Tested on recent days</div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-stone-500">Sold-Out Days Fixed</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#EA580C]">
            {summary?.censoredRowsCount ?? 0} records
          </div>
          <div className="text-xs text-stone-500 mt-1">Adjusted so you don’t run out</div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-stone-500">Closed Days Skipped</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-stone-900">
            {summary?.excludedClosureRows ?? 0} records
          </div>
          <div className="text-xs text-stone-500 mt-1">Holidays don’t skew averages</div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-stone-500">AI Accuracy Improvement</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#15803D]">
            {summary?.maeImprovementPct ?? 0}% better
          </div>
          <div className="text-xs text-stone-500 mt-1">Compared to 7-day average</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-stone-900 mb-4">
            Prediction Error (Lower Is Better)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metricChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                <XAxis dataKey="metric" tick={{ fontSize: 12, fill: '#44403C' }} />
                <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Simple 7-Day Avg" fill="#A8A29E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Smart AI Model" fill="#15803D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-stone-200 px-5 py-4">
            <h2 className="text-base font-semibold text-stone-900">
              What Patterns the AI Found in Your Canteen
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Factor</th>
                  <th className="px-4 py-2.5 font-medium text-right">Impact</th>
                  <th className="px-4 py-2.5 font-medium">Plain Meaning</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(summary?.weights ?? []).map((w) => (
                  <tr key={w.feature}>
                    <td className="px-4 py-2.5 font-medium text-stone-900">{w.feature}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                        w.weight >= 0 ? 'text-[#15803D]' : 'text-[#EA580C]'
                      }`}
                    >
                      {w.weight >= 0 ? `+${w.weight}` : w.weight}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-stone-600">{w.impactNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Live Demo Scenarios */}
      <div className="rounded-xl border border-stone-200 bg-[#FAF6EC] p-5 space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Try Live Scenarios Yourself
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4 flex flex-col justify-between">
            <div>
              <div className="text-xs font-bold text-[#15803D]">Scenario 1</div>
              <div className="mt-1 text-sm font-semibold text-stone-900">
                Check Sold-Out Days
              </div>
              <p className="mt-1 text-xs text-stone-600">
                Open your daily sales logs filtered to days that sold out to see how the AI bumps up true demand.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRunAcceptanceTest('AT-01')}
              className="mt-4 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              View Sold-Out Days
            </button>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4 flex flex-col justify-between">
            <div>
              <div className="text-xs font-bold text-[#15803D]">Scenario 2</div>
              <div className="mt-1 text-sm font-semibold text-stone-900">
                Test Cancelling an Event
              </div>
              <p className="mt-1 text-xs text-stone-600">
                Turns Campus Event OFF and jumps to Today’s Prep Plan so you see cook numbers drop automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRunAcceptanceTest('AT-02')}
              className="mt-4 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              Test No-Event Plan
            </button>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4 flex flex-col justify-between">
            <div>
              <div className="text-xs font-bold text-[#15803D]">Scenario 3</div>
              <div className="mt-1 text-sm font-semibold text-stone-900">
                Test "Never Run Out" Mode
              </div>
              <p className="mt-1 text-xs text-stone-600">
                Switches priority to Avoid Running Out and opens Compare Plans so you see safety buffers increase.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRunAcceptanceTest('AT-03')}
              className="mt-4 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              Test Never-Run-Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. Daily Sales Logs Page
// ---------------------------------------------------------------------------

interface DailyLogsPageProps {
  logs: CanteenDailyLog[];
  items: CanteenMenuItem[];
  onRefresh: () => void;
}

export const DailyLogsPage: React.FC<DailyLogsPageProps> = ({
  logs,
  items,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [onlyCensored, setOnlyCensored] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [serviceDate, setServiceDate] = useState(getTodayISO());
  const [itemId, setItemId] = useState(items[0] ? String(items[0].id) : '');
  const [unitsPrepared, setUnitsPrepared] = useState('');
  const [unitsSold, setUnitsSold] = useState('');
  const [leftoverUnits, setLeftoverUnits] = useState('');
  const [dayType, setDayType] = useState('Normal');
  const [eventFlag, setEventFlag] = useState(false);
  const [disposalNotes, setDisposalNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (onlyCensored && !l.isCensored) return false;
      if (!q) return true;
      return (
        l.itemName.toLowerCase().includes(q) ||
        l.serviceDate.includes(q) ||
        l.dayType.toLowerCase().includes(q)
      );
    });
  }, [logs, search, onlyCensored]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleOpenAdd = () => {
    setServiceDate(getTodayISO());
    setItemId(items[0] ? String(items[0].id) : '');
    setUnitsPrepared('100');
    setUnitsSold('92');
    setLeftoverUnits('8');
    setDayType('Normal');
    setEventFlag(false);
    setDisposalNotes('');
    setError(null);
    setModalOpen(true);
  };

  const handlePreparedOrSoldChange = (nextPrepared: string, nextSold: string) => {
    setUnitsPrepared(nextPrepared);
    setUnitsSold(nextSold);
    const p = Number(nextPrepared);
    const s = Number(nextSold);
    if (!Number.isNaN(p) && !Number.isNaN(s) && p >= s && nextPrepared !== '' && nextSold !== '') {
      setLeftoverUnits(String(p - s));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/ml/logs', {
        method: 'POST',
        body: JSON.stringify({
          serviceDate,
          itemId: Number(itemId),
          unitsPrepared: Number(unitsPrepared),
          unitsSold: Number(unitsSold),
          leftoverUnits: Number(leftoverUnits),
          dayType,
          eventFlag,
          disposalNotes,
        }),
      });
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save daily log.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleClosed = async (log: CanteenDailyLog) => {
    const nextType = log.dayType === 'Closed' ? 'Normal' : 'Closed';
    await apiFetch(`/api/ml/logs/${log.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        dayType: nextType,
        unitsPrepared: nextType === 'Closed' ? 0 : log.unitsPrepared,
        unitsSold: nextType === 'Closed' ? 0 : log.unitsSold,
        leftoverUnits: nextType === 'Closed' ? 0 : log.leftoverUnits,
        disposalNotes: nextType === 'Closed' ? 'Marked closed manually' : '',
      }),
    });
    onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            Daily Sales & Leftover Logs
          </h1>
          <p className="text-sm text-stone-600 mt-0.5">
            Record how many plates were cooked, sold, and left over each day so the AI keeps getting smarter.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              downloadCSV(
                'canteen-daily-logs.csv',
                filtered.map((l) => ({
                  serviceDate: l.serviceDate,
                  mealSlot: l.mealSlot,
                  item: l.itemName,
                  prepared: l.unitsPrepared,
                  sold: l.unitsSold,
                  leftover: l.leftoverUnits,
                  soldOutDay: l.isCensored,
                  estimatedTrueDemand: l.uncensoredDemand,
                  dayType: l.dayType,
                  event: l.eventFlag,
                  wasteCostINR: l.wasteCost,
                  netProfitINR: l.netProfit,
                })),
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Today’s Log</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by dish, date, or day type..."
            className="w-full rounded-lg border border-stone-300 pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyCensored}
            onChange={(e) => {
              setOnlyCensored(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 accent-[#EA580C]"
          />
          <span>Show Sold-Out Days Only</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Utensils className="h-6 w-6" />}
          title="No matching logs"
          description="Try clearing your search or add today's closing sales record."
        />
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Dish</th>
                  <th className="px-4 py-3 font-medium text-right">Cooked</th>
                  <th className="px-4 py-3 font-medium text-right">Sold</th>
                  <th className="px-4 py-3 font-medium text-right">Leftover</th>
                  <th className="px-4 py-3 font-medium">AI Note</th>
                  <th className="px-4 py-3 font-medium text-right">Waste ₹</th>
                  <th className="px-4 py-3 font-medium text-right">Profit ₹</th>
                  <th className="px-4 py-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.map((l) => (
                  <tr key={l.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums whitespace-nowrap">
                      <div>{formatDateDDMMYYYY(l.serviceDate)}</div>
                      <div className="text-[11px] text-stone-500">
                        {l.dayType} {l.eventFlag ? '· Event' : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-stone-900">
                      {l.itemName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {l.unitsPrepared}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {l.unitsSold}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {l.leftoverUnits}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {l.isCensored ? (
                        <span className="text-[#EA580C] font-semibold">
                          Sold out (True demand ~{l.uncensoredDemand})
                        </span>
                      ) : l.mathValid ? (
                        <span className="text-[#15803D]">Count matched</span>
                      ) : (
                        <span className="text-red-700">Check numbers</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#EA580C]">
                      {formatINR(Math.round(l.wasteCost))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-stone-900">
                      {formatINR(Math.round(l.netProfit))}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleClosed(l)}
                        className="rounded border border-stone-200 px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 whitespace-nowrap"
                      >
                        {l.dayType === 'Closed' ? 'Reopen' : 'Mark Closed'}
                      </button>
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
            lang="en"
          />
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <h2 className="text-lg font-bold text-stone-900">Add Daily Sales Log</h2>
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
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={serviceDate}
                    onChange={(e) => setServiceDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Day Type
                  </label>
                  <select
                    value={dayType}
                    onChange={(e) => setDayType(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Normal">Regular Weekday</option>
                    <option value="Exam">Exam Day</option>
                    <option value="Weekend">Weekend</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Dish *
                </label>
                <select
                  required
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {items.map((it) => (
                    <option key={it.id} value={String(it.id)}>
                      {it.name} ({it.mealSlot})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Cooked *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={unitsPrepared}
                    onChange={(e) => handlePreparedOrSoldChange(e.target.value, unitsSold)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Sold *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={unitsSold}
                    onChange={(e) => handlePreparedOrSoldChange(unitsPrepared, e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Leftover *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={leftoverUnits}
                    onChange={(e) => setLeftoverUnits(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
                <input
                  type="checkbox"
                  checked={eventFlag}
                  onChange={(e) => setEventFlag(e.target.checked)}
                  className="h-4 w-4 accent-[#15803D]"
                />
                <span>There was a Campus Event on this day</span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Note (only needed if Cooked doesn’t equal Sold + Leftover)
                </label>
                <input
                  type="text"
                  value={disposalNotes}
                  onChange={(e) => setDisposalNotes(e.target.value)}
                  placeholder="Optional note (e.g. spilled batch)"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#15803D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
                >
                  {saving ? '...' : 'Save & Update AI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. Menu Items & Costs Page
// ---------------------------------------------------------------------------

interface MenuCostsPageProps {
  items: CanteenMenuItem[];
  onRefresh: () => void;
}

export const MenuCostsPage: React.FC<MenuCostsPageProps> = ({ items, onRefresh }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CanteenMenuItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CanteenMenuItem | null>(null);
  const [name, setName] = useState('');
  const [mealSlot, setMealSlot] = useState('Lunch');
  const [priceBand, setPriceBand] = useState('Standard');
  const [unitCost, setUnitCost] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [shortagePenalty, setShortagePenalty] = useState('15');
  const [shelfLifeHours, setShelfLifeHours] = useState('5');
  const [maxSafeUnits, setMaxSafeUnits] = useState('180');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setMealSlot('Lunch');
    setPriceBand('Standard');
    setUnitCost('');
    setSellingPrice('');
    setShortagePenalty('15');
    setShelfLifeHours('5');
    setMaxSafeUnits('180');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (it: CanteenMenuItem) => {
    setEditing(it);
    setName(it.name);
    setMealSlot(it.mealSlot);
    setPriceBand(it.priceBand);
    setUnitCost(String(it.unitCost));
    setSellingPrice(String(it.sellingPrice));
    setShortagePenalty(String(it.shortagePenalty));
    setShelfLifeHours(String(it.shelfLifeHours));
    setMaxSafeUnits(String(it.maxSafeUnits));
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name,
        mealSlot,
        priceBand,
        unitCost: Number(unitCost),
        sellingPrice: Number(sellingPrice),
        shortagePenalty: Number(shortagePenalty),
        shelfLifeHours: Number(shelfLifeHours),
        maxSafeUnits: Number(maxSafeUnits),
      };
      if (editing) {
        await apiFetch(`/api/ml/items/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/ml/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save menu item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/ml/items/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            Menu Items & Costs
          </h1>
          <p className="text-sm text-stone-600 mt-0.5">
            Set what each dish costs to make and sells for. Higher-profit dishes get smarter buffer recommendations.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Dish</span>
        </button>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-xs text-stone-600 border-b border-stone-200">
              <tr>
                <th className="px-4 py-3 font-medium">Dish Name</th>
                <th className="px-4 py-3 font-medium">Meal Time</th>
                <th className="px-4 py-3 font-medium text-right">Making Cost</th>
                <th className="px-4 py-3 font-medium text-right">Selling Price</th>
                <th className="px-4 py-3 font-medium text-right">Profit / Plate</th>
                <th className="px-4 py-3 font-medium text-right">Max Fresh Limit</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.map((it) => (
                <tr key={it.id} className="hover:bg-stone-50/70">
                  <td className="px-4 py-3 font-medium text-stone-900">{it.name}</td>
                  <td className="px-4 py-3 text-xs text-stone-600">
                    {it.mealSlot} · {it.priceBand}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatINR(it.unitCost)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatINR(it.sellingPrice)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                    +{formatINR(it.sellingPrice - it.unitCost)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {it.maxSafeUnits} plates ({it.shelfLifeHours}h)
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(it)}
                        className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
                        title="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(it)}
                        className="rounded-md p-1.5 text-red-600 hover:bg-red-50"
                        title="Delete"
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
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF6EC] px-6 py-4">
              <h2 className="text-lg font-bold text-stone-900">
                {editing ? `Edit ${editing.name}` : 'Add Menu Dish'}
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
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Dish Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Meal Time
                  </label>
                  <select
                    value={mealSlot}
                    onChange={(e) => setMealSlot(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Breakfast">Breakfast</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Snacks">Snacks</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Price Category
                  </label>
                  <select
                    value={priceBand}
                    onChange={(e) => setPriceBand(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Budget">Budget</option>
                    <option value="Standard">Standard</option>
                    <option value="Premium">Premium</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Making Cost ₹ *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    required
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Selling Price ₹ *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    required
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Out-of-Stock Penalty ₹
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={shortagePenalty}
                    onChange={(e) => setShortagePenalty(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Stays Fresh For (Hours)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={shelfLifeHours}
                    onChange={(e) => setShelfLifeHours(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Max Fresh Plates
                  </label>
                  <input
                    type="number"
                    min="10"
                    required
                    value={maxSafeUnits}
                    onChange={(e) => setMaxSafeUnits(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#15803D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
                >
                  {saving ? '...' : 'Save Dish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Menu Dish"
        message={`Delete ${deleteTarget?.name ?? ''} and its sales history?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
