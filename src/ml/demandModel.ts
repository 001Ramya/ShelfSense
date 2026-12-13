export interface MenuItemInput {
  id: number;
  itemCode: string;
  name: string;
  mealSlot: string;
  priceBand: string;
  unitCost: number;
  sellingPrice: number;
  shortagePenalty: number;
  shelfLifeHours: number;
  maxSafeUnits: number;
}

export interface DailyLogInput {
  id: number;
  serviceDate: string;
  mealSlot: string;
  itemId: number;
  unitsPrepared: number;
  unitsSold: number;
  leftoverUnits: number;
  priceBand: string;
  eventFlag: boolean;
  dayType: string;
  isCensored: boolean;
  disposalNotes: string;
}

export interface FeatureWeight {
  feature: string;
  weight: number;
  impactNote: string;
}

export interface PolicyEvaluation {
  policyId: 'conservative' | 'ml_optimal' | 'high_buffer';
  policyName: string;
  prepQty: number;
  expectedSold: number;
  expectedLeftover: number;
  expectedShortage: number;
  wasteCost: number;
  lostSalesCost: number;
  shortagePenaltyCost: number;
  expectedRevenue: number;
  expectedNetProfit: number;
}

export interface ItemSuggestion {
  item: MenuItemInput;
  predictedDemand: number;
  uncertaintyMargin: number;
  demandRangeLow: number;
  demandRangeHigh: number;
  baselineForecast: number;
  recommendedQty: number;
  cappedByShelfLife: boolean;
  recentCensoredCount: number;
  policies: PolicyEvaluation[];
  wasteSavedVsBuffer: number;
  profitGainVsBaseline: number;
}

export interface TrainedModelSummary {
  modelName: string;
  trainedAt: string;
  totalRows: number;
  excludedClosureRows: number;
  censoredRowsCount: number;
  trainRowCount: number;
  testRowCount: number;
  baselineMae: number;
  baselineRmse: number;
  mlMae: number;
  mlRmse: number;
  maeImprovementPct: number;
  weights: FeatureWeight[];
  perItemUncertainty: Record<number, number>;
}

const FEATURE_NAMES = [
  'Starting Baseline',
  'Recent 7-Day Sales Trend',
  'Campus Event Day',
  'Exam Schedule',
  'Weekend',
  'Lunch Meal Time',
  'Evening Snacks Time',
  'Higher-Priced Dish',
];

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > maxVal) {
        maxVal = Math.abs(M[r][col]);
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = Math.abs(M[col][col]) < 1e-9 ? 1e-9 : M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

function fitRidgeRegression(
  X: number[][],
  y: number[],
  lambda = 2.0,
): number[] {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (n === 0 || p === 0) return [];

  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    const target = y[i];
    for (let j = 0; j < p; j++) {
      Xty[j] += row[j] * target;
      for (let k = 0; k < p; k++) {
        XtX[j][k] += row[j] * row[k];
      }
    }
  }

  // L2 regularization on non-intercept features (j >= 1)
  for (let j = 1; j < p; j++) {
    XtX[j][j] += lambda;
  }

  return solveLinearSystem(XtX, Xty);
}

function dot(w: number[], x: number[]): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] * x[i];
  return s;
}

function buildFeatures(
  rolling7Avg: number,
  eventFlag: boolean,
  dayType: string,
  mealSlot: string,
  priceBand: string,
): number[] {
  return [
    1,
    rolling7Avg,
    eventFlag ? 1 : 0,
    dayType === 'Exam' ? 1 : 0,
    dayType === 'Weekend' ? 1 : 0,
    mealSlot === 'Lunch' ? 1 : 0,
    mealSlot === 'Snacks' ? 1 : 0,
    priceBand === 'Premium' ? 1 : 0,
  ];
}

// Compute uncensored demand target: when sold out (leftover == 0), true demand exceeded supply
export function computeUncensoredDemand(log: DailyLogInput): number {
  if (log.isCensored || (log.leftoverUnits === 0 && log.unitsPrepared > 0)) {
    return Math.round(log.unitsSold * 1.18);
  }
  return log.unitsSold;
}

interface PreparedRow {
  log: DailyLogInput;
  rolling7Avg: number;
  features: number[];
  target: number;
}

function prepareTimeOrderedRows(
  logs: DailyLogInput[],
  items: MenuItemInput[],
): { rows: PreparedRow[]; excludedClosureRows: number } {
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const sorted = [...logs].sort((a, b) =>
    a.serviceDate.localeCompare(b.serviceDate),
  );

  let excludedClosureRows = 0;
  const historyByItem = new Map<number, number[]>();
  const rows: PreparedRow[] = [];

  for (const log of sorted) {
    if (log.dayType === 'Closed') {
      excludedClosureRows += 1;
      continue;
    }
    const item = itemMap.get(log.itemId);
    if (!item) continue;

    const prevHistory = historyByItem.get(log.itemId) ?? [];
    const window7 = prevHistory.slice(-7);
    const rolling7Avg =
      window7.length > 0
        ? window7.reduce((a, b) => a + b, 0) / window7.length
        : log.unitsSold;

    const target = computeUncensoredDemand(log);
    const features = buildFeatures(
      rolling7Avg,
      log.eventFlag,
      log.dayType,
      log.mealSlot,
      log.priceBand || item.priceBand,
    );

    // Only keep rows with prior history >= 2 for clean rolling features
    if (prevHistory.length >= 2) {
      rows.push({ log, rolling7Avg, features, target });
    }

    prevHistory.push(target);
    historyByItem.set(log.itemId, prevHistory);
  }

  return { rows, excludedClosureRows };
}

export function trainDemandModel(
  logs: DailyLogInput[],
  items: MenuItemInput[],
): { summary: TrainedModelSummary; weights: number[] } {
  const { rows, excludedClosureRows } = prepareTimeOrderedRows(logs, items);
  const censoredRowsCount = logs.filter(
    (l) => l.dayType !== 'Closed' && (l.isCensored || l.leftoverUnits === 0),
  ).length;

  const splitIdx = Math.max(1, Math.floor(rows.length * 0.75));
  const trainRows = rows.slice(0, splitIdx);
  const testRows = rows.slice(splitIdx);

  const evalWeights = fitRidgeRegression(
    trainRows.map((r) => r.features),
    trainRows.map((r) => r.target),
    2.0,
  );

  let baseAbsErr = 0;
  let baseSqErr = 0;
  let mlAbsErr = 0;
  let mlSqErr = 0;
  const residualsByItem = new Map<number, number[]>();

  const evalSet = testRows.length > 0 ? testRows : trainRows;
  for (const r of evalSet) {
    const basePred = Math.max(0, r.rolling7Avg);
    const mlPred = Math.max(0, dot(evalWeights, r.features));

    const bErr = Math.abs(basePred - r.target);
    const mErr = Math.abs(mlPred - r.target);
    baseAbsErr += bErr;
    baseSqErr += bErr * bErr;
    mlAbsErr += mErr;
    mlSqErr += mErr * mErr;

    if (!residualsByItem.has(r.log.itemId)) {
      residualsByItem.set(r.log.itemId, []);
    }
    residualsByItem.get(r.log.itemId)!.push(mlPred - r.target);
  }

  const count = Math.max(1, evalSet.length);
  const baselineMae = Number((baseAbsErr / count).toFixed(2));
  const baselineRmse = Number(Math.sqrt(baseSqErr / count).toFixed(2));
  const mlMae = Number((mlAbsErr / count).toFixed(2));
  const mlRmse = Number(Math.sqrt(mlSqErr / count).toFixed(2));
  const maeImprovementPct =
    baselineMae > 0
      ? Number((((baselineMae - mlMae) / baselineMae) * 100).toFixed(1))
      : 0;

  // Fit production weights on all prepared rows for best next-service predictions
  const finalWeights = fitRidgeRegression(
    rows.map((r) => r.features),
    rows.map((r) => r.target),
    2.0,
  );

  const perItemUncertainty: Record<number, number> = {};
  for (const item of items) {
    const res = residualsByItem.get(item.id) ?? [];
    if (res.length >= 2) {
      const meanSq = res.reduce((s, v) => s + v * v, 0) / res.length;
      perItemUncertainty[item.id] = Math.max(4, Math.round(Math.sqrt(meanSq)));
    } else {
      perItemUncertainty[item.id] = Math.max(5, Math.round(mlMae || 8));
    }
  }

  const impactNotes = [
    'Minimum starting plates before adjustments',
    'How strongly recent 7-day sales guide tomorrow',
    'Extra plates expected when a campus event is happening',
    'Change in plates during exam days',
    'Change in plates on weekends',
    'Extra volume during peak lunch hours',
    'Difference for evening snack items',
    'Difference for higher-priced combo dishes',
  ];

  const weights: FeatureWeight[] = FEATURE_NAMES.map((feature, idx) => ({
    feature,
    weight: Number((finalWeights[idx] ?? 0).toFixed(2)),
    impactNote: impactNotes[idx] ?? '',
  }));

  return {
    summary: {
      modelName: 'Ridge Multivariate Regression (L2 λ=2.0)',
      trainedAt: new Date().toISOString(),
      totalRows: rows.length,
      excludedClosureRows,
      censoredRowsCount,
      trainRowCount: trainRows.length,
      testRowCount: testRows.length,
      baselineMae,
      baselineRmse,
      mlMae,
      mlRmse,
      maeImprovementPct,
      weights,
      perItemUncertainty,
    },
    weights: finalWeights,
  };
}

// 9-point discrete normal probability grid around [mu - 2*sigma, mu + 2*sigma]
const Z_POINTS = [-2.0, -1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5, 2.0];
const Z_WEIGHTS = [0.025, 0.065, 0.12, 0.175, 0.23, 0.175, 0.12, 0.065, 0.025];

function evaluatePolicy(
  policyId: PolicyEvaluation['policyId'],
  policyName: string,
  prepQty: number,
  mu: number,
  sigma: number,
  item: MenuItemInput,
  shortagePenaltyOverride?: number,
): PolicyEvaluation {
  const penalty = shortagePenaltyOverride ?? item.shortagePenalty;
  const marginPerUnit = Math.max(1, item.sellingPrice - item.unitCost);

  let expSold = 0;
  let expLeftover = 0;
  let expShortage = 0;

  for (let i = 0; i < Z_POINTS.length; i++) {
    const demand = Math.max(0, mu + Z_POINTS[i] * sigma);
    const w = Z_WEIGHTS[i];
    const sold = Math.min(prepQty, demand);
    const leftover = Math.max(0, prepQty - demand);
    const shortage = Math.max(0, demand - prepQty);

    expSold += w * sold;
    expLeftover += w * leftover;
    expShortage += w * shortage;
  }

  const expectedRevenue = expSold * item.sellingPrice;
  const prepCost = prepQty * item.unitCost;
  const wasteCost = expLeftover * item.unitCost;
  const lostSalesCost = expShortage * marginPerUnit;
  const shortagePenaltyCost = expShortage * penalty;
  const expectedNetProfit = expectedRevenue - prepCost - shortagePenaltyCost;

  return {
    policyId,
    policyName,
    prepQty,
    expectedSold: Number(expSold.toFixed(1)),
    expectedLeftover: Number(expLeftover.toFixed(1)),
    expectedShortage: Number(expShortage.toFixed(1)),
    wasteCost: Number(wasteCost.toFixed(2)),
    lostSalesCost: Number(lostSalesCost.toFixed(2)),
    shortagePenaltyCost: Number(shortagePenaltyCost.toFixed(2)),
    expectedRevenue: Number(expectedRevenue.toFixed(2)),
    expectedNetProfit: Number(expectedNetProfit.toFixed(2)),
  };
}

export function generateMlSuggestions(
  logs: DailyLogInput[],
  items: MenuItemInput[],
  options: {
    eventFlag: boolean;
    dayType: string;
    mealSlotFilter?: string;
    shortagePenaltyOverride?: number;
  },
): { modelSummary: TrainedModelSummary; suggestions: ItemSuggestion[] } {
  const { summary, weights } = trainDemandModel(logs, items);

  const sortedLogs = [...logs]
    .filter((l) => l.dayType !== 'Closed')
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));

  const suggestions: ItemSuggestion[] = [];

  for (const item of items) {
    if (
      options.mealSlotFilter &&
      options.mealSlotFilter !== 'All' &&
      item.mealSlot !== options.mealSlotFilter
    ) {
      continue;
    }

    const itemLogs = sortedLogs.filter((l) => l.itemId === item.id);
    const recent7 = itemLogs.slice(-7);
    const rolling7Avg =
      recent7.length > 0
        ? recent7.reduce((s, l) => s + computeUncensoredDemand(l), 0) /
          recent7.length
        : 60;

    const recentCensoredCount = itemLogs
      .slice(-14)
      .filter((l) => l.isCensored || l.leftoverUnits === 0).length;

    const x = buildFeatures(
      rolling7Avg,
      options.eventFlag,
      options.dayType,
      item.mealSlot,
      item.priceBand,
    );

    const rawPred = weights.length > 0 ? dot(weights, x) : rolling7Avg;
    const mu = Math.max(5, Math.round(rawPred));
    const sigma = summary.perItemUncertainty[item.id] ?? 8;
    const margin = Math.max(4, Math.round(sigma * 1.28)); // ~80% interval

    // Find profit-maximizing quantity respecting shelf-life safety cap (NFR-01)
    let bestQty = Math.min(mu, item.maxSafeUnits);
    let bestProfit = -Infinity;
    const maxCandidate = Math.min(item.maxSafeUnits, Math.round(mu + 2.2 * sigma));
    const minCandidate = Math.max(0, Math.round(mu - 2.0 * sigma));

    for (let q = minCandidate; q <= maxCandidate; q++) {
      const ev = evaluatePolicy(
        'ml_optimal',
        'ML Profit-Optimal',
        q,
        mu,
        sigma,
        item,
        options.shortagePenaltyOverride,
      );
      if (ev.expectedNetProfit > bestProfit) {
        bestProfit = ev.expectedNetProfit;
        bestQty = q;
      }
    }

    const conservativeQty = Math.max(0, Math.min(item.maxSafeUnits, Math.round(mu * 0.88)));
    const bufferQty = Math.min(item.maxSafeUnits, Math.round(mu * 1.15));

    const pConservative = evaluatePolicy(
      'conservative',
      'Conservative (-12%)',
      conservativeQty,
      mu,
      sigma,
      item,
      options.shortagePenaltyOverride,
    );
    const pOptimal = evaluatePolicy(
      'ml_optimal',
      'ML Profit-Optimal',
      bestQty,
      mu,
      sigma,
      item,
      options.shortagePenaltyOverride,
    );
    const pBuffer = evaluatePolicy(
      'high_buffer',
      'High Buffer (+15%)',
      bufferQty,
      mu,
      sigma,
      item,
      options.shortagePenaltyOverride,
    );

    const baselineQty = Math.min(item.maxSafeUnits, Math.round(rolling7Avg));
    const pBaseline = evaluatePolicy(
      'conservative',
      'Baseline Avg',
      baselineQty,
      mu,
      sigma,
      item,
      options.shortagePenaltyOverride,
    );

    suggestions.push({
      item,
      predictedDemand: mu,
      uncertaintyMargin: margin,
      demandRangeLow: Math.max(0, mu - margin),
      demandRangeHigh: mu + margin,
      baselineForecast: Math.round(rolling7Avg),
      recommendedQty: bestQty,
      cappedByShelfLife: bestQty >= item.maxSafeUnits,
      recentCensoredCount,
      policies: [pConservative, pOptimal, pBuffer],
      wasteSavedVsBuffer: Number(
        Math.max(0, pBuffer.wasteCost - pOptimal.wasteCost).toFixed(2),
      ),
      profitGainVsBaseline: Number(
        (pOptimal.expectedNetProfit - pBaseline.expectedNetProfit).toFixed(2),
      ),
    });
  }

  return { modelSummary: summary, suggestions };
}
