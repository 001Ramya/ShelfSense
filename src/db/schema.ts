import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  businessName: text('business_name').notNull().default('Annapoorna Kitchen & Stores'),
  role: text('role').notNull().default('Inventory Manager'),
  passwordHash: text('password_hash'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  lowStockAlertEnabled: boolean('low_stock_alert_enabled').notNull().default(true),
  expiryWarningDays: integer('expiry_warning_days').notNull().default(7),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  nameTa: text('name_ta').notNull(),
  description: text('description').notNull().default(''),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  supplierCode: text('supplier_code').notNull(),
  name: text('name').notNull(),
  contactPerson: text('contact_person').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  address: text('address').notNull(),
  suppliedCategories: text('supplied_categories').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  productCode: text('product_code').notNull(),
  name: text('name').notNull(),
  categoryId: integer('category_id').references(() => categories.id),
  categoryName: text('category_name').notNull(),
  unit: text('unit').notNull(),
  purchasePrice: doublePrecision('purchase_price').notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  storageLocation: text('storage_location').notNull(),
  minStockLevel: doublePrecision('min_stock_level').notNull().default(10),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const inventoryBatches = pgTable('inventory_batches', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  batchCode: text('batch_code').notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  purchaseDate: text('purchase_date').notNull(), // YYYY-MM-DD
  manufacturingDate: text('manufacturing_date'), // YYYY-MM-DD | null
  expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
  receivedQuantity: doublePrecision('received_quantity').notNull(),
  remainingQuantity: doublePrecision('remaining_quantity').notNull(),
  unitCost: doublePrecision('unit_cost').notNull(),
  storageLocation: text('storage_location').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  transactionCode: text('transaction_code').notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  batchId: integer('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  movementType: text('movement_type').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  movementDate: text('movement_date').notNull(), // YYYY-MM-DD
  remarks: text('remarks').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  type: text('type').notNull(), // expiry_3d | expiry_7d | expired | low_stock
  title: text('title').notNull(),
  message: text('message').notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }),
  batchId: integer('batch_id').references(() => inventoryBatches.id, { onDelete: 'cascade' }),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  products: many(products),
  batches: many(inventoryBatches),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  supplier: one(suppliers, {
    fields: [products.supplierId],
    references: [suppliers.id],
  }),
  batches: many(inventoryBatches),
  movements: many(stockMovements),
}));

export const inventoryBatchesRelations = relations(inventoryBatches, ({ one, many }) => ({
  product: one(products, {
    fields: [inventoryBatches.productId],
    references: [products.id],
  }),
  supplier: one(suppliers, {
    fields: [inventoryBatches.supplierId],
    references: [suppliers.id],
  }),
  movements: many(stockMovements),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  product: one(products, {
    fields: [stockMovements.productId],
    references: [products.id],
  }),
  batch: one(inventoryBatches, {
    fields: [stockMovements.batchId],
    references: [inventoryBatches.id],
  }),
}));

// ---------------------------------------------------------------------------
// ML-05: Smart Canteen Food Waste & Profit Planner Tables
// ---------------------------------------------------------------------------

export const canteenMenuItems = pgTable('canteen_menu_items', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  itemCode: text('item_code').notNull(),
  name: text('name').notNull(),
  mealSlot: text('meal_slot').notNull(), // Breakfast | Lunch | Snacks
  priceBand: text('price_band').notNull().default('Standard'), // Budget | Standard | Premium
  unitCost: doublePrecision('unit_cost').notNull(), // Making cost (₹)
  sellingPrice: doublePrecision('selling_price').notNull(), // Selling price (₹)
  shortagePenalty: doublePrecision('shortage_penalty').notNull().default(15), // Lost margin / goodwill penalty (₹)
  shelfLifeHours: integer('shelf_life_hours').notNull().default(6),
  maxSafeUnits: integer('max_safe_units').notNull().default(220),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const canteenDailyLogs = pgTable('canteen_daily_logs', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  serviceDate: text('service_date').notNull(), // YYYY-MM-DD
  mealSlot: text('meal_slot').notNull(),
  itemId: integer('item_id')
    .references(() => canteenMenuItems.id, { onDelete: 'cascade' })
    .notNull(),
  unitsPrepared: integer('units_prepared').notNull(),
  unitsSold: integer('units_sold').notNull(),
  leftoverUnits: integer('leftover_units').notNull(),
  priceBand: text('price_band').notNull().default('Standard'),
  eventFlag: boolean('event_flag').notNull().default(false),
  dayType: text('day_type').notNull().default('Normal'), // Normal | Exam | Weekend | Closed
  isCensored: boolean('is_censored').notNull().default(false), // Sold-out day flag
  disposalNotes: text('disposal_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const canteenOverrides = pgTable('canteen_overrides', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  targetDate: text('target_date').notNull(),
  mealSlot: text('meal_slot').notNull(),
  itemId: integer('item_id')
    .references(() => canteenMenuItems.id, { onDelete: 'cascade' })
    .notNull(),
  mlRecommendedQty: integer('ml_recommended_qty').notNull(),
  overrideQty: integer('override_qty').notNull(),
  reason: text('reason').notNull().default(''),
  eventFlag: boolean('event_flag').notNull().default(false),
  dayType: text('day_type').notNull().default('Normal'),
  shortagePenaltyUsed: doublePrecision('shortage_penalty_used').notNull().default(15),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

