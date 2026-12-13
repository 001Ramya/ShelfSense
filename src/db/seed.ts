import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  categories,
  inventoryBatches,
  notifications,
  products,
  stockMovements,
  suppliers,
  users,
} from './schema.ts';
import {
  addDaysISO,
  daysUntilExpiry,
  formatDateDDMMYYYY,
  getTodayISO,
} from '../lib/inventory-helpers.ts';

const DEFAULT_CATEGORIES = [
  {
    name: 'Vegetables',
    nameTa: 'காய்கறிகள்',
    description: 'Fresh farm vegetables, roots, greens, and aromatics',
  },
  {
    name: 'Fruits',
    nameTa: 'பழங்கள்',
    description: 'Seasonal orchard fruits, citrus, and tropical produce',
  },
  {
    name: 'Dairy Products',
    nameTa: 'பால் பொருட்கள்',
    description: 'Milk, paneer, curd, butter, and ghee',
  },
  {
    name: 'Grains',
    nameTa: 'தானியங்கள்',
    description: 'Rice, lentils, millets, flours, and pulses',
  },
  {
    name: 'Meat and Poultry',
    nameTa: 'இறைச்சி மற்றும் கோழி',
    description: 'Fresh and frozen poultry, mutton, and seafood',
  },
  {
    name: 'Bakery Products',
    nameTa: 'பேக்கரி பொருட்கள்',
    description: 'Artisan breads, pav buns, rusks, and baked bases',
  },
  {
    name: 'Beverages',
    nameTa: 'பானங்கள்',
    description: 'Filter coffee blends, tea, tender coconut, and juices',
  },
  {
    name: 'Other Food Items',
    nameTa: 'மற்ற உணவுப் பொருட்கள்',
    description: 'Cold-pressed oils, spices, condiments, and dry goods',
  },
];

export async function ensureCategoriesSeeded() {
  for (const cat of DEFAULT_CATEGORIES) {
    await db
      .insert(categories)
      .values(cat)
      .onConflictDoUpdate({
        target: categories.name,
        set: { nameTa: cat.nameTa, description: cat.description },
      });
  }
  return db.select().from(categories);
}

export async function getOrCreateUserRecord(
  uid: string,
  email: string,
  name: string,
) {
  const normalizedEmail = email.toLowerCase();
  const result = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      name: name || normalizedEmail.split('@')[0] || 'Manager',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
      },
    })
    .returning();
  return result[0];
}

export async function syncNotificationsForUser(
  ownerUid: string,
  expiryWarningDays = 7,
) {
  const today = getTodayISO();
  const [userProducts, userBatches, existingNotes] = await Promise.all([
    db.select().from(products).where(eq(products.ownerUid, ownerUid)),
    db
      .select()
      .from(inventoryBatches)
      .where(eq(inventoryBatches.ownerUid, ownerUid)),
    db.select().from(notifications).where(eq(notifications.ownerUid, ownerUid)),
  ]);

  const productMap = new Map(userProducts.map((p) => [p.id, p]));
  const desiredAlerts: Array<{
    type: string;
    title: string;
    message: string;
    productId: number;
    batchId: number | null;
  }> = [];

  // Batch expiry alerts
  for (const batch of userBatches) {
    if (batch.remainingQuantity <= 0) continue;
    const prod = productMap.get(batch.productId);
    if (!prod) continue;
    const days = daysUntilExpiry(batch.expiryDate, today);

    if (days < 0) {
      desiredAlerts.push({
        type: 'expired',
        title: `Expired Batch: ${prod.name}`,
        message: `Batch ${batch.batchCode} (${batch.remainingQuantity} ${prod.unit}) expired on ${formatDateDDMMYYYY(batch.expiryDate)}. Quarantine and log as Expired Stock.`,
        productId: prod.id,
        batchId: batch.id,
      });
    } else if (days <= 3) {
      desiredAlerts.push({
        type: 'expiry_3d',
        title: `Urgent Expiry (${days}d): ${prod.name}`,
        message: `Batch ${batch.batchCode} (${batch.remainingQuantity} ${prod.unit}) expires on ${formatDateDDMMYYYY(batch.expiryDate)}. Issue via FEFO immediately.`,
        productId: prod.id,
        batchId: batch.id,
      });
    } else if (days <= expiryWarningDays) {
      desiredAlerts.push({
        type: 'expiry_7d',
        title: `Near Expiry (${days}d): ${prod.name}`,
        message: `Batch ${batch.batchCode} (${batch.remainingQuantity} ${prod.unit}) expires on ${formatDateDDMMYYYY(batch.expiryDate)}.`,
        productId: prod.id,
        batchId: batch.id,
      });
    }
  }

  // Low stock alerts (available non-expired stock < minStockLevel)
  const availableByProduct = new Map<number, number>();
  for (const batch of userBatches) {
    if (batch.remainingQuantity > 0 && daysUntilExpiry(batch.expiryDate, today) >= 0) {
      availableByProduct.set(
        batch.productId,
        (availableByProduct.get(batch.productId) ?? 0) + batch.remainingQuantity,
      );
    }
  }

  for (const prod of userProducts) {
    const avail = availableByProduct.get(prod.id) ?? 0;
    if (avail < prod.minStockLevel) {
      desiredAlerts.push({
        type: 'low_stock',
        title: `Low Stock: ${prod.name}`,
        message: `Available stock is ${avail} ${prod.unit}, below minimum level of ${prod.minStockLevel} ${prod.unit}.`,
        productId: prod.id,
        batchId: null,
      });
    }
  }

  const existingKeys = new Map(
    existingNotes.map((n) => [
      `${n.type}:${n.productId ?? 0}:${n.batchId ?? 0}`,
      n,
    ]),
  );
  const desiredKeys = new Set(
    desiredAlerts.map((a) => `${a.type}:${a.productId}:${a.batchId ?? 0}`),
  );

  // Remove stale notifications whose condition resolved
  for (const note of existingNotes) {
    const key = `${note.type}:${note.productId ?? 0}:${note.batchId ?? 0}`;
    if (!desiredKeys.has(key)) {
      await db.delete(notifications).where(eq(notifications.id, note.id));
    }
  }

  // Insert or update active alerts
  for (const alert of desiredAlerts) {
    const key = `${alert.type}:${alert.productId}:${alert.batchId ?? 0}`;
    const existing = existingKeys.get(key);
    if (!existing) {
      await db.insert(notifications).values({
        ownerUid,
        type: alert.type,
        title: alert.title,
        message: alert.message,
        productId: alert.productId,
        batchId: alert.batchId,
        isRead: false,
      });
    } else if (existing.title !== alert.title || existing.message !== alert.message) {
      await db
        .update(notifications)
        .set({ title: alert.title, message: alert.message })
        .where(eq(notifications.id, existing.id));
    }
  }
}

export async function ensureWorkspaceSeeded(ownerUid: string, force = false) {
  const allCats = await ensureCategoriesSeeded();
  const catMap = new Map(allCats.map((c) => [c.name, c.id]));

  if (!force) {
    const existingProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.ownerUid, ownerUid))
      .limit(1);
    const existingSuppliers = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.ownerUid, ownerUid))
      .limit(1);

    if (existingProducts.length > 0 || existingSuppliers.length > 0) {
      return;
    }
  } else {
    await db.delete(notifications).where(eq(notifications.ownerUid, ownerUid));
    await db.delete(stockMovements).where(eq(stockMovements.ownerUid, ownerUid));
    await db.delete(inventoryBatches).where(eq(inventoryBatches.ownerUid, ownerUid));
    await db.delete(products).where(eq(products.ownerUid, ownerUid));
    await db.delete(suppliers).where(eq(suppliers.ownerUid, ownerUid));
  }

  const today = getTodayISO();

  // 1. Insert realistic Indian food suppliers
  const insertedSuppliers = await db
    .insert(suppliers)
    .values([
      {
        ownerUid,
        supplierCode: 'SUP-101',
        name: 'Kovai Farm Fresh Produce',
        contactPerson: 'Senthil Kumar',
        phone: '+91 98422 45190',
        email: 'orders@kovaifarmfresh.in',
        address: '42 Mettupalayam Road, Coimbatore, Tamil Nadu 641043',
        suppliedCategories: 'Vegetables, Fruits',
      },
      {
        ownerUid,
        supplierCode: 'SUP-102',
        name: 'Nilgiri Heritage Dairy Co-op',
        contactPerson: 'Meenakshi Sundaram',
        phone: '+91 94431 78210',
        email: 'dispatch@nilgiridairy.in',
        address: '18 Perundurai Industrial Estate, Erode, Tamil Nadu 638052',
        suppliedCategories: 'Dairy Products',
      },
      {
        ownerUid,
        supplierCode: 'SUP-103',
        name: 'Thanjavur Golden Rice & Grains',
        contactPerson: 'Aravind Rajagopal',
        phone: '+91 97890 33124',
        email: 'supply@thanjavurgrains.in',
        address: '91 Grand Anicut Road, Thanjavur, Tamil Nadu 613001',
        suppliedCategories: 'Grains, Other Food Items',
      },
      {
        ownerUid,
        supplierCode: 'SUP-104',
        name: 'Madras Coastal Meats & Poultry',
        contactPerson: 'Imran Basha',
        phone: '+91 98401 66412',
        email: 'coldchain@madrasmeats.in',
        address: '7 Royapuram Cold Storage Lane, Chennai, Tamil Nadu 600013',
        suppliedCategories: 'Meat and Poultry',
      },
      {
        ownerUid,
        supplierCode: 'SUP-105',
        name: 'Madurai Bakehouse & Beverages',
        contactPerson: 'Lakshmi Narayanan',
        phone: '+91 99445 19082',
        email: 'sales@maduraibakehouse.in',
        address: '124 KK Nagar Main Road, Madurai, Tamil Nadu 625020',
        suppliedCategories: 'Bakery Products, Beverages',
      },
    ])
    .returning();

  const supByCode = new Map(insertedSuppliers.map((s) => [s.supplierCode, s.id]));

  // 2. Insert realistic Indian food products across all 8 categories
  const insertedProducts = await db
    .insert(products)
    .values([
      {
        ownerUid,
        productCode: 'PRD-1001',
        name: 'Country Tomatoes (Naatu Thakkali)',
        categoryId: catMap.get('Vegetables') ?? null,
        categoryName: 'Vegetables',
        unit: 'kg',
        purchasePrice: 44,
        supplierId: supByCode.get('SUP-101') ?? null,
        storageLocation: 'Walk-in Chiller A',
        minStockLevel: 18,
        description: 'Fresh vine-ripened country tomatoes for gravies and chutneys.',
      },
      {
        ownerUid,
        productCode: 'PRD-1002',
        name: 'Bellary Red Onions',
        categoryId: catMap.get('Vegetables') ?? null,
        categoryName: 'Vegetables',
        unit: 'kg',
        purchasePrice: 38,
        supplierId: supByCode.get('SUP-101') ?? null,
        storageLocation: 'Dry Produce Rack 1',
        minStockLevel: 25,
        description: 'A-grade cured Bellary onions in ventilated crates.',
      },
      {
        ownerUid,
        productCode: 'PRD-1003',
        name: 'Banganapalli Mangoes',
        categoryId: catMap.get('Fruits') ?? null,
        categoryName: 'Fruits',
        unit: 'kg',
        purchasePrice: 135,
        supplierId: supByCode.get('SUP-101') ?? null,
        storageLocation: 'Cold Room B',
        minStockLevel: 12,
        description: 'Sweet orchard-picked mangoes for desserts and lassi.',
      },
      {
        ownerUid,
        productCode: 'PRD-1004',
        name: 'Fresh Cow Milk (Full Cream)',
        categoryId: catMap.get('Dairy Products') ?? null,
        categoryName: 'Dairy Products',
        unit: 'L',
        purchasePrice: 64,
        supplierId: supByCode.get('SUP-102') ?? null,
        storageLocation: 'Dairy Chiller 1',
        minStockLevel: 20,
        description: 'Pasteurized A2 cow milk for tea, coffee, and curd setting.',
      },
      {
        ownerUid,
        productCode: 'PRD-1005',
        name: 'Malai Paneer Blocks',
        categoryId: catMap.get('Dairy Products') ?? null,
        categoryName: 'Dairy Products',
        unit: 'kg',
        purchasePrice: 360,
        supplierId: supByCode.get('SUP-102') ?? null,
        storageLocation: 'Dairy Chiller 1',
        minStockLevel: 12,
        description: 'Soft vacuum-packed cottage cheese blocks.',
      },
      {
        ownerUid,
        productCode: 'PRD-1006',
        name: 'Aged Ponni Boiled Rice',
        categoryId: catMap.get('Grains') ?? null,
        categoryName: 'Grains',
        unit: 'kg',
        purchasePrice: 68,
        supplierId: supByCode.get('SUP-103') ?? null,
        storageLocation: 'Dry Grain Store A',
        minStockLevel: 50,
        description: '12-month aged Thanjavur Ponni rice sacks.',
      },
      {
        ownerUid,
        productCode: 'PRD-1007',
        name: 'Unpolished Toor Dal',
        categoryId: catMap.get('Grains') ?? null,
        categoryName: 'Grains',
        unit: 'kg',
        purchasePrice: 155,
        supplierId: supByCode.get('SUP-103') ?? null,
        storageLocation: 'Dry Grain Store B',
        minStockLevel: 20,
        description: 'High-protein unpolished pigeon peas for sambar.',
      },
      {
        ownerUid,
        productCode: 'PRD-1008',
        name: 'Boneless Chicken Breast',
        categoryId: catMap.get('Meat and Poultry') ?? null,
        categoryName: 'Meat and Poultry',
        unit: 'kg',
        purchasePrice: 295,
        supplierId: supByCode.get('SUP-104') ?? null,
        storageLocation: 'Deep Freezer 1',
        minStockLevel: 10,
        description: 'Chilled antibiotic-free boneless chicken cuts.',
      },
      {
        ownerUid,
        productCode: 'PRD-1009',
        name: 'Whole Wheat Pav Buns',
        categoryId: catMap.get('Bakery Products') ?? null,
        categoryName: 'Bakery Products',
        unit: 'packets',
        purchasePrice: 45,
        supplierId: supByCode.get('SUP-105') ?? null,
        storageLocation: 'Bakery Shelf 2',
        minStockLevel: 14,
        description: '6-piece soft whole wheat pav packets.',
      },
      {
        ownerUid,
        productCode: 'PRD-1010',
        name: 'Madras Filter Coffee Decoction',
        categoryId: catMap.get('Beverages') ?? null,
        categoryName: 'Beverages',
        unit: 'L',
        purchasePrice: 220,
        supplierId: supByCode.get('SUP-105') ?? null,
        storageLocation: 'Beverage Chill Rack',
        minStockLevel: 8,
        description: '80:20 Chikmagalur Arabica & chicory brewed concentrate.',
      },
      {
        ownerUid,
        productCode: 'PRD-1011',
        name: 'Tender Coconut Water (Bottled)',
        categoryId: catMap.get('Beverages') ?? null,
        categoryName: 'Beverages',
        unit: 'pieces',
        purchasePrice: 48,
        supplierId: supByCode.get('SUP-105') ?? null,
        storageLocation: 'Beverage Chill Rack',
        minStockLevel: 24,
        description: '300 ml chilled Pollachi tender coconut bottles.',
      },
      {
        ownerUid,
        productCode: 'PRD-1012',
        name: 'Cold-Pressed Gingelly Oil',
        categoryId: catMap.get('Other Food Items') ?? null,
        categoryName: 'Other Food Items',
        unit: 'L',
        purchasePrice: 340,
        supplierId: supByCode.get('SUP-103') ?? null,
        storageLocation: 'Pantry Rack 3',
        minStockLevel: 10,
        description: 'Wood-pressed Chekku sesame oil for South Indian tempering.',
      },
    ])
    .returning();

  const prodByCode = new Map(insertedProducts.map((p) => [p.productCode, p]));

  // 3. Insert multi-batch inventory with varied expiry dates relative to today
  const batchSeeds = [
    // Tomatoes: 1 near-expiry (2d), 1 good (9d)
    {
      batchCode: 'BCH-2601',
      prodCode: 'PRD-1001',
      supCode: 'SUP-101',
      purchaseDate: addDaysISO(today, -4),
      manufacturingDate: null,
      expiryDate: addDaysISO(today, 2),
      receivedQuantity: 25,
      remainingQuantity: 11,
      unitCost: 44,
      storageLocation: 'Walk-in Chiller A',
    },
    {
      batchCode: 'BCH-2602',
      prodCode: 'PRD-1001',
      supCode: 'SUP-101',
      purchaseDate: addDaysISO(today, -1),
      manufacturingDate: null,
      expiryDate: addDaysISO(today, 9),
      receivedQuantity: 30,
      remainingQuantity: 28,
      unitCost: 44,
      storageLocation: 'Walk-in Chiller A',
    },
    // Onions: Fresh (32d)
    {
      batchCode: 'BCH-2603',
      prodCode: 'PRD-1002',
      supCode: 'SUP-101',
      purchaseDate: addDaysISO(today, -5),
      manufacturingDate: null,
      expiryDate: addDaysISO(today, 32),
      receivedQuantity: 60,
      remainingQuantity: 44,
      unitCost: 38,
      storageLocation: 'Dry Produce Rack 1',
    },
    // Mangoes: Low stock & near expiry (5d)
    {
      batchCode: 'BCH-2604',
      prodCode: 'PRD-1003',
      supCode: 'SUP-101',
      purchaseDate: addDaysISO(today, -3),
      manufacturingDate: null,
      expiryDate: addDaysISO(today, 5),
      receivedQuantity: 20,
      remainingQuantity: 9,
      unitCost: 135,
      storageLocation: 'Cold Room B',
    },
    // Milk: 1 expired (-2d), 1 urgent (1d), 1 good (10d)
    {
      batchCode: 'BCH-2605',
      prodCode: 'PRD-1004',
      supCode: 'SUP-102',
      purchaseDate: addDaysISO(today, -6),
      manufacturingDate: addDaysISO(today, -6),
      expiryDate: addDaysISO(today, -2),
      receivedQuantity: 18,
      remainingQuantity: 4,
      unitCost: 64,
      storageLocation: 'Dairy Chiller 1',
    },
    {
      batchCode: 'BCH-2606',
      prodCode: 'PRD-1004',
      supCode: 'SUP-102',
      purchaseDate: addDaysISO(today, -2),
      manufacturingDate: addDaysISO(today, -2),
      expiryDate: addDaysISO(today, 1),
      receivedQuantity: 24,
      remainingQuantity: 14,
      unitCost: 64,
      storageLocation: 'Dairy Chiller 1',
    },
    {
      batchCode: 'BCH-2607',
      prodCode: 'PRD-1004',
      supCode: 'SUP-102',
      purchaseDate: today,
      manufacturingDate: today,
      expiryDate: addDaysISO(today, 10),
      receivedQuantity: 25,
      remainingQuantity: 25,
      unitCost: 64,
      storageLocation: 'Dairy Chiller 1',
    },
    // Paneer: Low stock (8 kg < min 12 kg), expiring in 6d
    {
      batchCode: 'BCH-2608',
      prodCode: 'PRD-1005',
      supCode: 'SUP-102',
      purchaseDate: addDaysISO(today, -3),
      manufacturingDate: addDaysISO(today, -4),
      expiryDate: addDaysISO(today, 6),
      receivedQuantity: 15,
      remainingQuantity: 8,
      unitCost: 360,
      storageLocation: 'Dairy Chiller 1',
    },
    // Ponni Rice: Fresh (140d & 180d)
    {
      batchCode: 'BCH-2609',
      prodCode: 'PRD-1006',
      supCode: 'SUP-103',
      purchaseDate: addDaysISO(today, -20),
      manufacturingDate: addDaysISO(today, -40),
      expiryDate: addDaysISO(today, 140),
      receivedQuantity: 100,
      remainingQuantity: 65,
      unitCost: 68,
      storageLocation: 'Dry Grain Store A',
    },
    {
      batchCode: 'BCH-2610',
      prodCode: 'PRD-1006',
      supCode: 'SUP-103',
      purchaseDate: addDaysISO(today, -5),
      manufacturingDate: addDaysISO(today, -15),
      expiryDate: addDaysISO(today, 180),
      receivedQuantity: 75,
      remainingQuantity: 75,
      unitCost: 68,
      storageLocation: 'Dry Grain Store A',
    },
    // Toor Dal: Fresh (95d)
    {
      batchCode: 'BCH-2611',
      prodCode: 'PRD-1007',
      supCode: 'SUP-103',
      purchaseDate: addDaysISO(today, -12),
      manufacturingDate: addDaysISO(today, -25),
      expiryDate: addDaysISO(today, 95),
      receivedQuantity: 50,
      remainingQuantity: 38,
      unitCost: 155,
      storageLocation: 'Dry Grain Store B',
    },
    // Chicken Breast: 1 within 12d, 1 fresh 28d
    {
      batchCode: 'BCH-2612',
      prodCode: 'PRD-1008',
      supCode: 'SUP-104',
      purchaseDate: addDaysISO(today, -4),
      manufacturingDate: addDaysISO(today, -4),
      expiryDate: addDaysISO(today, 12),
      receivedQuantity: 18,
      remainingQuantity: 9,
      unitCost: 295,
      storageLocation: 'Deep Freezer 1',
    },
    {
      batchCode: 'BCH-2613',
      prodCode: 'PRD-1008',
      supCode: 'SUP-104',
      purchaseDate: addDaysISO(today, -1),
      manufacturingDate: addDaysISO(today, -1),
      expiryDate: addDaysISO(today, 28),
      receivedQuantity: 16,
      remainingQuantity: 16,
      unitCost: 295,
      storageLocation: 'Deep Freezer 1',
    },
    // Pav Buns: 1 expired (-1d), 1 near expiry (3d), low active stock (10 < 14)
    {
      batchCode: 'BCH-2614',
      prodCode: 'PRD-1009',
      supCode: 'SUP-105',
      purchaseDate: addDaysISO(today, -5),
      manufacturingDate: addDaysISO(today, -5),
      expiryDate: addDaysISO(today, -1),
      receivedQuantity: 12,
      remainingQuantity: 3,
      unitCost: 45,
      storageLocation: 'Bakery Shelf 2',
    },
    {
      batchCode: 'BCH-2615',
      prodCode: 'PRD-1009',
      supCode: 'SUP-105',
      purchaseDate: addDaysISO(today, -1),
      manufacturingDate: addDaysISO(today, -1),
      expiryDate: addDaysISO(today, 3),
      receivedQuantity: 16,
      remainingQuantity: 10,
      unitCost: 45,
      storageLocation: 'Bakery Shelf 2',
    },
    // Filter Coffee Decoction: Good (14d)
    {
      batchCode: 'BCH-2616',
      prodCode: 'PRD-1010',
      supCode: 'SUP-105',
      purchaseDate: addDaysISO(today, -2),
      manufacturingDate: addDaysISO(today, -3),
      expiryDate: addDaysISO(today, 14),
      receivedQuantity: 18,
      remainingQuantity: 14,
      unitCost: 220,
      storageLocation: 'Beverage Chill Rack',
    },
    // Tender Coconut Water: Fresh (26d)
    {
      batchCode: 'BCH-2617',
      prodCode: 'PRD-1011',
      supCode: 'SUP-105',
      purchaseDate: addDaysISO(today, -3),
      manufacturingDate: addDaysISO(today, -4),
      expiryDate: addDaysISO(today, 26),
      receivedQuantity: 48,
      remainingQuantity: 36,
      unitCost: 48,
      storageLocation: 'Beverage Chill Rack',
    },
    // Gingelly Oil: Fresh (110d)
    {
      batchCode: 'BCH-2618',
      prodCode: 'PRD-1012',
      supCode: 'SUP-103',
      purchaseDate: addDaysISO(today, -10),
      manufacturingDate: addDaysISO(today, -18),
      expiryDate: addDaysISO(today, 110),
      receivedQuantity: 24,
      remainingQuantity: 19,
      unitCost: 340,
      storageLocation: 'Pantry Rack 3',
    },
  ];

  const insertedBatches = await db
    .insert(inventoryBatches)
    .values(
      batchSeeds.map((b) => {
        const prod = prodByCode.get(b.prodCode)!;
        return {
          ownerUid,
          batchCode: b.batchCode,
          productId: prod.id,
          supplierId: supByCode.get(b.supCode) ?? null,
          purchaseDate: b.purchaseDate,
          manufacturingDate: b.manufacturingDate,
          expiryDate: b.expiryDate,
          receivedQuantity: b.receivedQuantity,
          remainingQuantity: b.remainingQuantity,
          unitCost: b.unitCost,
          storageLocation: b.storageLocation,
        };
      }),
    )
    .returning();

  const batchByCode = new Map(insertedBatches.map((b) => [b.batchCode, b]));

  // 4. Seed realistic stock movement logs
  const movementSeeds = [
    {
      transactionCode: 'TXN-5001',
      prodCode: 'PRD-1001',
      batchCode: 'BCH-2601',
      movementType: 'Stock Received',
      quantity: 25,
      movementDate: addDaysISO(today, -4),
      remarks: 'Morning farm delivery verified at receiving bay',
    },
    {
      transactionCode: 'TXN-5002',
      prodCode: 'PRD-1001',
      batchCode: 'BCH-2601',
      movementType: 'Stock Issued',
      quantity: 14,
      movementDate: addDaysISO(today, -2),
      remarks: 'Issued via FEFO for lunch curry prep',
    },
    {
      transactionCode: 'TXN-5003',
      prodCode: 'PRD-1004',
      batchCode: 'BCH-2606',
      movementType: 'Stock Issued',
      quantity: 10,
      movementDate: addDaysISO(today, -1),
      remarks: 'Morning filter coffee & breakfast service',
    },
    {
      transactionCode: 'TXN-5004',
      prodCode: 'PRD-1005',
      batchCode: 'BCH-2608',
      movementType: 'Stock Issued',
      quantity: 7,
      movementDate: addDaysISO(today, -1),
      remarks: 'Dinner tikka & paneer butter masala service',
    },
    {
      transactionCode: 'TXN-5005',
      prodCode: 'PRD-1006',
      batchCode: 'BCH-2609',
      movementType: 'Stock Issued',
      quantity: 35,
      movementDate: addDaysISO(today, -3),
      remarks: 'Banquet catering rice batch issuance',
    },
    {
      transactionCode: 'TXN-5006',
      prodCode: 'PRD-1003',
      batchCode: 'BCH-2604',
      movementType: 'Damaged Stock',
      quantity: 2,
      movementDate: addDaysISO(today, -1),
      remarks: 'Over-ripe bruised pieces removed during inspection',
    },
    {
      transactionCode: 'TXN-5007',
      prodCode: 'PRD-1004',
      batchCode: 'BCH-2607',
      movementType: 'Stock Received',
      quantity: 25,
      movementDate: today,
      remarks: 'Fresh morning dairy crate received from Nilgiri Co-op',
    },
    {
      transactionCode: 'TXN-5008',
      prodCode: 'PRD-1008',
      batchCode: 'BCH-2612',
      movementType: 'Stock Issued',
      quantity: 9,
      movementDate: today,
      remarks: 'Issued via FEFO to grill station',
    },
  ];

  await db.insert(stockMovements).values(
    movementSeeds.map((m) => ({
      ownerUid,
      transactionCode: m.transactionCode,
      productId: prodByCode.get(m.prodCode)!.id,
      batchId: batchByCode.get(m.batchCode)?.id ?? null,
      movementType: m.movementType,
      quantity: m.quantity,
      movementDate: m.movementDate,
      remarks: m.remarks,
    })),
  );

  await syncNotificationsForUser(ownerUid, 7);
}
