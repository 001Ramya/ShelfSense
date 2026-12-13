export type Language = 'en' | 'ta';

export type NavPage =
  | 'ml-suggestions'
  | 'ml-simulator'
  | 'ml-training'
  | 'ml-logs'
  | 'ml-menu'
  | 'settings';

export type AuthScreen = 'login' | 'register' | 'forgot';

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  businessName: string;
  role: string;
  preferredLanguage: Language;
  lowStockAlertEnabled: boolean;
  expiryWarningDays: number;
}

export interface Category {
  id: number;
  name: string;
  nameTa: string;
  description: string;
}

export interface Supplier {
  id: number;
  supplierCode: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  suppliedCategories: string;
  productCount?: number;
  suppliedProducts?: Array<{
    id: number;
    name: string;
    categoryName: string;
    unit: string;
  }>;
}

export interface Product {
  id: number;
  productCode: string;
  name: string;
  categoryId: number | null;
  categoryName: string;
  unit: string;
  purchasePrice: number;
  supplierId: number | null;
  supplierName: string;
  storageLocation: string;
  minStockLevel: number;
  description: string;
  availableQuantity: number;
  expiredQuantity: number;
  batchCount: number;
  stockValue: number;
  nearestExpiry: string | null;
  isLowStock: boolean;
}

export type FreshnessStatus = 'Fresh' | 'Good' | 'Near Expiry' | 'Expired';

export interface InventoryBatch {
  id: number;
  batchCode: string;
  productId: number;
  productName: string;
  productCode: string;
  categoryName: string;
  unit: string;
  supplierId: number | null;
  supplierName: string;
  purchaseDate: string;
  manufacturingDate: string | null;
  expiryDate: string;
  receivedQuantity: number;
  remainingQuantity: number;
  unitCost: number;
  storageLocation: string;
  daysLeft: number;
  freshnessStatus: FreshnessStatus;
  isRecommended?: boolean;
}

export interface StockMovement {
  id: number;
  transactionCode: string;
  productId: number;
  productName: string;
  categoryName: string;
  unit: string;
  batchId: number | null;
  batchCode: string;
  movementType:
    | 'Stock Received'
    | 'Stock Issued'
    | 'Stock Adjustment'
    | 'Damaged Stock'
    | 'Expired Stock';
  quantity: number;
  movementDate: string;
  remarks: string;
}

export interface AppNotification {
  id: number;
  type: 'expiry_3d' | 'expiry_7d' | 'expired' | 'low_stock';
  title: string;
  message: string;
  productId: number | null;
  batchId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardData {
  stats: {
    totalProducts: number;
    totalAvailableStock: number;
    lowStockCount: number;
    nearExpiryCount: number;
    expiredCount: number;
    expiredUnits: number;
    totalInventoryValue: number;
  };
  categoryDistribution: Array<{
    category: string;
    value: number;
    stock: number;
    productCount: number;
  }>;
  upcomingExpiry: Array<{
    id: number;
    batchCode: string;
    productId: number;
    productName: string;
    categoryName: string;
    unit: string;
    remainingQuantity: number;
    expiryDate: string;
    daysLeft: number;
    freshnessStatus: FreshnessStatus;
    storageLocation: string;
  }>;
  lowStockItems: Array<{
    id: number;
    productCode: string;
    name: string;
    categoryName: string;
    unit: string;
    availableQuantity: number;
    minStockLevel: number;
    supplierName: string;
  }>;
  recentMovements: Array<{
    id: number;
    transactionCode: string;
    productName: string;
    unit: string;
    batchCode: string;
    movementType: string;
    quantity: number;
    movementDate: string;
    remarks: string;
  }>;
}

export interface CanteenMenuItem {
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

export interface CanteenDailyLog {
  id: number;
  serviceDate: string;
  mealSlot: string;
  itemId: number;
  itemName: string;
  itemCode: string;
  unitsPrepared: number;
  unitsSold: number;
  leftoverUnits: number;
  priceBand: string;
  eventFlag: boolean;
  dayType: string;
  isCensored: boolean;
  disposalNotes: string;
  mathValid: boolean;
  uncensoredDemand: number;
  wasteCost: number;
  netProfit: number;
}

export interface CanteenOverride {
  id: number;
  targetDate: string;
  mealSlot: string;
  itemId: number;
  mlRecommendedQty: number;
  overrideQty: number;
  reason: string;
  eventFlag: boolean;
  dayType: string;
  shortagePenaltyUsed: number;
}

export interface MlPolicyEvaluation {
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

export interface MlItemSuggestion {
  item: CanteenMenuItem;
  predictedDemand: number;
  uncertaintyMargin: number;
  demandRangeLow: number;
  demandRangeHigh: number;
  baselineForecast: number;
  recommendedQty: number;
  cappedByShelfLife: boolean;
  recentCensoredCount: number;
  policies: MlPolicyEvaluation[];
  wasteSavedVsBuffer: number;
  profitGainVsBaseline: number;
  override: CanteenOverride | null;
}

export interface MlSuggestionsResponse {
  targetDate: string;
  eventFlag: boolean;
  dayType: string;
  mealSlot: string;
  shortagePenaltyOverride: number | null;
  modelSummary: {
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
    weights: Array<{
      feature: string;
      weight: number;
      impactNote: string;
    }>;
  };
  suggestions: MlItemSuggestion[];
  historicalSummary: {
    totalLogRows: number;
    activeLogRows: number;
    totalCensoredDays: number;
    reconciledCount: number;
    historicalWasteCost: number;
    historicalProfit: number;
  };
}

