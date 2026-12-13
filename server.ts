import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, asc } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  canteenDailyLogs,
  canteenMenuItems,
  canteenOverrides,
  categories,
  inventoryBatches,
  notifications,
  products,
  stockMovements,
  suppliers,
  users,
} from './src/db/schema.ts';
import {
  ensureCategoriesSeeded,
  ensureWorkspaceSeeded,
  getOrCreateUserRecord,
  syncNotificationsForUser,
} from './src/db/seed.ts';
import { ensureCanteenSeeded } from './src/db/canteenSeed.ts';
import {
  computeUncensoredDemand,
  generateMlSuggestions,
} from './src/ml/demandModel.ts';
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
} from './src/lib/auth-utils.ts';
import {
  classifyFreshness,
  daysUntilExpiry,
  getTodayISO,
} from './src/lib/inventory-helpers.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const app = express();
const PORT = 3000;

app.use(express.json());

// ---------------------------------------------------------------------------
// Authentication Routes
// ---------------------------------------------------------------------------

app.post('/api/auth/register', async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const businessName = String(req.body?.businessName ?? '').trim() || 'Annapoorna Kitchen & Stores';
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!name || !email || !password) {
      res.status(400).json({ error: 'Name, email, and password are required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const uid = `local:${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        name,
        businessName,
        role: 'Store Manager',
        passwordHash,
      })
      .returning();

    const user = inserted[0];
    await ensureWorkspaceSeeded(user.uid);
    const token = createSessionToken(user.uid, user.email);

    res.status(201).json({
      token,
      user: {
        uid: user.uid,
        email: user.email,
        name: user.name,
        businessName: user.businessName,
        role: user.role,
        preferredLanguage: user.preferredLanguage,
        lowStockAlertEnabled: user.lowStockAlertEnabled,
        expiryWarningDays: user.expiryWarningDays,
      },
    });
  } catch (error) {
    console.error('Register failed:', error);
    res.status(500).json({ error: 'Unable to create account. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const found = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (found.length === 0 || !found[0].passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = found[0];
    if (!verifyPassword(password, user.passwordHash!)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    await ensureWorkspaceSeeded(user.uid);
    const token = createSessionToken(user.uid, user.email);

    res.json({
      token,
      user: {
        uid: user.uid,
        email: user.email,
        name: user.name,
        businessName: user.businessName,
        role: user.role,
        preferredLanguage: user.preferredLanguage,
        lowStockAlertEnabled: user.lowStockAlertEnabled,
        expiryWarningDays: user.expiryWarningDays,
      },
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Unable to sign in. Please try again.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    res.json({
      message:
        'If an account exists for this email, password recovery instructions have been recorded. For Google accounts, manage access through your Google Account.',
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Unable to process recovery request.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.user!;
    const user = await getOrCreateUserRecord(
      authUser.uid,
      authUser.email,
      authUser.name,
    );
    await ensureWorkspaceSeeded(user.uid);
    await syncNotificationsForUser(user.uid, user.expiryWarningDays);

    const unreadNotes = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.ownerUid, user.uid), eq(notifications.isRead, false)));

    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        name: user.name,
        businessName: user.businessName,
        role: user.role,
        preferredLanguage: user.preferredLanguage,
        lowStockAlertEnabled: user.lowStockAlertEnabled,
        expiryWarningDays: user.expiryWarningDays,
      },
      unreadNotifications: unreadNotes.length,
    });
  } catch (error) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: 'Failed to load user workspace.' });
  }
});

app.put('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const name = String(req.body?.name ?? '').trim();
    const businessName = String(req.body?.businessName ?? '').trim();
    const role = String(req.body?.role ?? '').trim();
    const preferredLanguage = req.body?.preferredLanguage === 'ta' ? 'ta' : 'en';
    const lowStockAlertEnabled = Boolean(req.body?.lowStockAlertEnabled ?? true);
    const expiryWarningDays = Math.min(
      30,
      Math.max(1, Number(req.body?.expiryWarningDays ?? 7) || 7),
    );

    if (!name || !businessName) {
      res.status(400).json({ error: 'Name and business name are required.' });
      return;
    }

    const updated = await db
      .update(users)
      .set({
        name,
        businessName,
        role: role || 'Inventory Manager',
        preferredLanguage,
        lowStockAlertEnabled,
        expiryWarningDays,
      })
      .where(eq(users.uid, uid))
      .returning();

    await syncNotificationsForUser(uid, expiryWarningDays);

    res.json({
      user: {
        uid: updated[0].uid,
        email: updated[0].email,
        name: updated[0].name,
        businessName: updated[0].businessName,
        role: updated[0].role,
        preferredLanguage: updated[0].preferredLanguage,
        lowStockAlertEnabled: updated[0].lowStockAlertEnabled,
        expiryWarningDays: updated[0].expiryWarningDays,
      },
    });
  } catch (error) {
    console.error('Update settings failed:', error);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

app.post('/api/settings/reset-demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await ensureWorkspaceSeeded(uid, true);
    res.json({ message: 'Sample Indian inventory records restored.' });
  } catch (error) {
    console.error('Reset demo failed:', error);
    res.status(500).json({ error: 'Failed to restore sample records.' });
  }
});

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

app.get('/api/categories', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await ensureCategoriesSeeded();
    res.json({ categories: rows });
  } catch (error) {
    console.error('Categories fetch failed:', error);
    res.status(500).json({ error: 'Failed to fetch categories.' });
  }
});

// ---------------------------------------------------------------------------
// Dashboard Analytics (Computed directly from PostgreSQL)
// ---------------------------------------------------------------------------

app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const today = getTodayISO();

    const [userRow, userProducts, userBatches, userSuppliers, recentMovs] =
      await Promise.all([
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        db.select().from(products).where(eq(products.ownerUid, uid)),
        db.select().from(inventoryBatches).where(eq(inventoryBatches.ownerUid, uid)),
        db.select().from(suppliers).where(eq(suppliers.ownerUid, uid)),
        db
          .select()
          .from(stockMovements)
          .where(eq(stockMovements.ownerUid, uid))
          .orderBy(desc(stockMovements.id))
          .limit(8),
      ]);

    const warningDays = userRow[0]?.expiryWarningDays ?? 7;
    const productMap = new Map(userProducts.map((p) => [p.id, p]));
    const supplierMap = new Map(userSuppliers.map((s) => [s.id, s]));
    const batchMap = new Map(userBatches.map((b) => [b.id, b]));

    let totalAvailableStock = 0;
    let totalInventoryValue = 0;
    let nearExpiryBatchCount = 0;
    let expiredBatchCount = 0;
    let expiredUnits = 0;

    const availByProduct = new Map<number, number>();
    const valueByCategory = new Map<string, { category: string; value: number; stock: number; productCount: number }>();

    for (const p of userProducts) {
      if (!valueByCategory.has(p.categoryName)) {
        valueByCategory.set(p.categoryName, {
          category: p.categoryName,
          value: 0,
          stock: 0,
          productCount: 0,
        });
      }
      valueByCategory.get(p.categoryName)!.productCount += 1;
    }

    const upcomingExpiry: Array<{
      id: number;
      batchCode: string;
      productId: number;
      productName: string;
      categoryName: string;
      unit: string;
      remainingQuantity: number;
      expiryDate: string;
      daysLeft: number;
      freshnessStatus: string;
      storageLocation: string;
    }> = [];

    for (const b of userBatches) {
      const prod = productMap.get(b.productId);
      if (!prod) continue;
      const days = daysUntilExpiry(b.expiryDate, today);
      const status = classifyFreshness(b.expiryDate, warningDays, today);

      if (b.remainingQuantity > 0) {
        if (days < 0) {
          expiredBatchCount += 1;
          expiredUnits += b.remainingQuantity;
        } else {
          totalAvailableStock += b.remainingQuantity;
          const batchValue = b.remainingQuantity * b.unitCost;
          totalInventoryValue += batchValue;
          availByProduct.set(
            b.productId,
            (availByProduct.get(b.productId) ?? 0) + b.remainingQuantity,
          );

          const catEntry = valueByCategory.get(prod.categoryName);
          if (catEntry) {
            catEntry.value += batchValue;
            catEntry.stock += b.remainingQuantity;
          }

          if (days <= warningDays) {
            nearExpiryBatchCount += 1;
          }
          if (days <= 15) {
            upcomingExpiry.push({
              id: b.id,
              batchCode: b.batchCode,
              productId: prod.id,
              productName: prod.name,
              categoryName: prod.categoryName,
              unit: prod.unit,
              remainingQuantity: b.remainingQuantity,
              expiryDate: b.expiryDate,
              daysLeft: days,
              freshnessStatus: status,
              storageLocation: b.storageLocation,
            });
          }
        }
      }
    }

    upcomingExpiry.sort((a, b) => a.daysLeft - b.daysLeft);

    const lowStockItems = userProducts
      .map((p) => {
        const available = availByProduct.get(p.id) ?? 0;
        return {
          id: p.id,
          productCode: p.productCode,
          name: p.name,
          categoryName: p.categoryName,
          unit: p.unit,
          availableQuantity: Number(available.toFixed(2)),
          minStockLevel: p.minStockLevel,
          supplierName: p.supplierId ? supplierMap.get(p.supplierId)?.name ?? '—' : '—',
        };
      })
      .filter((p) => p.availableQuantity < p.minStockLevel);

    const recentMovements = recentMovs.map((m) => {
      const prod = productMap.get(m.productId);
      const batch = m.batchId ? batchMap.get(m.batchId) : undefined;
      return {
        id: m.id,
        transactionCode: m.transactionCode,
        productName: prod?.name ?? 'Unknown Product',
        unit: prod?.unit ?? '',
        batchCode: batch?.batchCode ?? '—',
        movementType: m.movementType,
        quantity: m.quantity,
        movementDate: m.movementDate,
        remarks: m.remarks,
      };
    });

    res.json({
      stats: {
        totalProducts: userProducts.length,
        totalAvailableStock: Number(totalAvailableStock.toFixed(2)),
        lowStockCount: lowStockItems.length,
        nearExpiryCount: nearExpiryBatchCount,
        expiredCount: expiredBatchCount,
        expiredUnits: Number(expiredUnits.toFixed(2)),
        totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
      },
      categoryDistribution: Array.from(valueByCategory.values()).map((c) => ({
        ...c,
        value: Number(c.value.toFixed(2)),
        stock: Number(c.stock.toFixed(2)),
      })),
      upcomingExpiry: upcomingExpiry.slice(0, 8),
      lowStockItems,
      recentMovements,
    });
  } catch (error) {
    console.error('Dashboard load failed:', error);
    res.status(500).json({ error: 'Failed to load dashboard summary.' });
  }
});

// ---------------------------------------------------------------------------
// Products (Food Inventory)
// ---------------------------------------------------------------------------

app.get('/api/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const today = getTodayISO();

    const [userProducts, userBatches, userSuppliers] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.ownerUid, uid))
        .orderBy(asc(products.name)),
      db.select().from(inventoryBatches).where(eq(inventoryBatches.ownerUid, uid)),
      db.select().from(suppliers).where(eq(suppliers.ownerUid, uid)),
    ]);

    const supplierMap = new Map(userSuppliers.map((s) => [s.id, s.name]));
    const batchStats = new Map<
      number,
      {
        availableQuantity: number;
        expiredQuantity: number;
        batchCount: number;
        stockValue: number;
        nearestExpiry: string | null;
      }
    >();

    for (const b of userBatches) {
      if (!batchStats.has(b.productId)) {
        batchStats.set(b.productId, {
          availableQuantity: 0,
          expiredQuantity: 0,
          batchCount: 0,
          stockValue: 0,
          nearestExpiry: null,
        });
      }
      const stat = batchStats.get(b.productId)!;
      if (b.remainingQuantity > 0) {
        stat.batchCount += 1;
        const days = daysUntilExpiry(b.expiryDate, today);
        if (days < 0) {
          stat.expiredQuantity += b.remainingQuantity;
        } else {
          stat.availableQuantity += b.remainingQuantity;
          stat.stockValue += b.remainingQuantity * b.unitCost;
          if (!stat.nearestExpiry || b.expiryDate < stat.nearestExpiry) {
            stat.nearestExpiry = b.expiryDate;
          }
        }
      }
    }

    const enriched = userProducts.map((p) => {
      const st = batchStats.get(p.id) ?? {
        availableQuantity: 0,
        expiredQuantity: 0,
        batchCount: 0,
        stockValue: 0,
        nearestExpiry: null,
      };
      return {
        ...p,
        supplierName: p.supplierId ? supplierMap.get(p.supplierId) ?? '—' : '—',
        availableQuantity: Number(st.availableQuantity.toFixed(2)),
        expiredQuantity: Number(st.expiredQuantity.toFixed(2)),
        batchCount: st.batchCount,
        stockValue: Number(st.stockValue.toFixed(2)),
        nearestExpiry: st.nearestExpiry,
        isLowStock: st.availableQuantity < p.minStockLevel,
      };
    });

    res.json({ products: enriched });
  } catch (error) {
    console.error('Products list failed:', error);
    res.status(500).json({ error: 'Failed to load products.' });
  }
});

app.get('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const found = await db
      .select()
      .from(products)
      .where(and(eq(products.id, id), eq(products.ownerUid, uid)))
      .limit(1);

    if (found.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const product = found[0];
    const [prodBatches, prodMovements, sup] = await Promise.all([
      db
        .select()
        .from(inventoryBatches)
        .where(and(eq(inventoryBatches.productId, id), eq(inventoryBatches.ownerUid, uid)))
        .orderBy(asc(inventoryBatches.expiryDate)),
      db
        .select()
        .from(stockMovements)
        .where(and(eq(stockMovements.productId, id), eq(stockMovements.ownerUid, uid)))
        .orderBy(desc(stockMovements.id))
        .limit(15),
      product.supplierId
        ? db
            .select()
            .from(suppliers)
            .where(and(eq(suppliers.id, product.supplierId), eq(suppliers.ownerUid, uid)))
            .limit(1)
        : Promise.resolve([]),
    ]);

    res.json({
      product: {
        ...product,
        supplierName: sup[0]?.name ?? '—',
      },
      batches: prodBatches,
      movements: prodMovements,
    });
  } catch (error) {
    console.error('Product detail failed:', error);
    res.status(500).json({ error: 'Failed to fetch product details.' });
  }
});

app.post('/api/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const name = String(req.body?.name ?? '').trim();
    const categoryName = String(req.body?.categoryName ?? '').trim();
    const unit = String(req.body?.unit ?? '').trim();
    const purchasePrice = Number(req.body?.purchasePrice);
    const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;
    const storageLocation = String(req.body?.storageLocation ?? '').trim();
    const minStockLevel = Number(req.body?.minStockLevel ?? 10);
    const description = String(req.body?.description ?? '').trim();
    const initialQuantity = req.body?.initialQuantity ? Number(req.body.initialQuantity) : 0;
    const initialExpiryDate = req.body?.initialExpiryDate
      ? String(req.body.initialExpiryDate).trim()
      : '';

    if (!name || !categoryName || !unit || !storageLocation || Number.isNaN(purchasePrice) || purchasePrice < 0) {
      res.status(400).json({ error: 'Please provide all required product fields with valid numbers.' });
      return;
    }

    const cats = await ensureCategoriesSeeded();
    const cat = cats.find((c) => c.name === categoryName);
    if (!cat) {
      res.status(400).json({ error: 'Invalid food category selected.' });
      return;
    }

    if (supplierId !== null) {
      const supCheck = await db
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(eq(suppliers.id, supplierId), eq(suppliers.ownerUid, uid)))
        .limit(1);
      if (supCheck.length === 0) {
        res.status(400).json({ error: 'Selected supplier was not found.' });
        return;
      }
    }

    const existing = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.ownerUid, uid));
    const productCode = `PRD-${1001 + existing.length + Math.floor(Math.random() * 90)}`;

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(products)
        .values({
          ownerUid: uid,
          productCode,
          name,
          categoryId: cat.id,
          categoryName: cat.name,
          unit,
          purchasePrice,
          supplierId,
          storageLocation,
          minStockLevel: Number.isNaN(minStockLevel) ? 10 : Math.max(0, minStockLevel),
          description,
        })
        .returning();

      const product = inserted[0];

      if (initialQuantity > 0 && initialExpiryDate) {
        const today = getTodayISO();
        const batchCode = `BCH-${Date.now().toString().slice(-4)}`;
        const batchRes = await tx
          .insert(inventoryBatches)
          .values({
            ownerUid: uid,
            batchCode,
            productId: product.id,
            supplierId,
            purchaseDate: today,
            manufacturingDate: null,
            expiryDate: initialExpiryDate,
            receivedQuantity: initialQuantity,
            remainingQuantity: initialQuantity,
            unitCost: purchasePrice,
            storageLocation,
          })
          .returning();

        await tx.insert(stockMovements).values({
          ownerUid: uid,
          transactionCode: `TXN-${Date.now().toString().slice(-5)}`,
          productId: product.id,
          batchId: batchRes[0].id,
          movementType: 'Stock Received',
          quantity: initialQuantity,
          movementDate: today,
          remarks: 'Initial stock batch on product creation',
        });
      }

      return product;
    });

    await syncNotificationsForUser(uid);
    res.status(201).json({ product: created });
  } catch (error) {
    console.error('Create product failed:', error);
    res.status(500).json({ error: 'Failed to create product.' });
  }
});

app.put('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const name = String(req.body?.name ?? '').trim();
    const categoryName = String(req.body?.categoryName ?? '').trim();
    const unit = String(req.body?.unit ?? '').trim();
    const purchasePrice = Number(req.body?.purchasePrice);
    const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;
    const storageLocation = String(req.body?.storageLocation ?? '').trim();
    const minStockLevel = Number(req.body?.minStockLevel ?? 10);
    const description = String(req.body?.description ?? '').trim();

    if (!name || !categoryName || !unit || !storageLocation || Number.isNaN(purchasePrice) || purchasePrice < 0) {
      res.status(400).json({ error: 'Please provide valid product information.' });
      return;
    }

    const cats = await ensureCategoriesSeeded();
    const cat = cats.find((c) => c.name === categoryName);
    if (!cat) {
      res.status(400).json({ error: 'Invalid category.' });
      return;
    }

    const updated = await db
      .update(products)
      .set({
        name,
        categoryId: cat.id,
        categoryName: cat.name,
        unit,
        purchasePrice,
        supplierId,
        storageLocation,
        minStockLevel: Number.isNaN(minStockLevel) ? 10 : Math.max(0, minStockLevel),
        description,
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), eq(products.ownerUid, uid)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    await syncNotificationsForUser(uid);
    res.json({ product: updated[0] });
  } catch (error) {
    console.error('Update product failed:', error);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

app.delete('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const deleted = await db
      .delete(products)
      .where(and(eq(products.id, id), eq(products.ownerUid, uid)))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    await syncNotificationsForUser(uid);
    res.json({ message: 'Product deleted.' });
  } catch (error) {
    console.error('Delete product failed:', error);
    res.status(500).json({ error: 'Failed to delete product.' });
  }
});

// ---------------------------------------------------------------------------
// Batches & Freshness Monitoring
// ---------------------------------------------------------------------------

app.get('/api/batches', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const today = getTodayISO();

    const [userRow, userBatches, userProducts, userSuppliers] = await Promise.all([
      db.select().from(users).where(eq(users.uid, uid)).limit(1),
      db
        .select()
        .from(inventoryBatches)
        .where(eq(inventoryBatches.ownerUid, uid))
        .orderBy(asc(inventoryBatches.expiryDate)),
      db.select().from(products).where(eq(products.ownerUid, uid)),
      db.select().from(suppliers).where(eq(suppliers.ownerUid, uid)),
    ]);

    const warningDays = userRow[0]?.expiryWarningDays ?? 7;
    const productMap = new Map(userProducts.map((p) => [p.id, p]));
    const supplierMap = new Map(userSuppliers.map((s) => [s.id, s]));

    const enriched = userBatches.map((b) => {
      const prod = productMap.get(b.productId);
      const sup = b.supplierId ? supplierMap.get(b.supplierId) : undefined;
      const daysLeft = daysUntilExpiry(b.expiryDate, today);
      const freshnessStatus = classifyFreshness(b.expiryDate, warningDays, today);
      return {
        ...b,
        productName: prod?.name ?? 'Unknown',
        productCode: prod?.productCode ?? '',
        categoryName: prod?.categoryName ?? '',
        unit: prod?.unit ?? '',
        supplierName: sup?.name ?? '—',
        daysLeft,
        freshnessStatus,
      };
    });

    res.json({ batches: enriched });
  } catch (error) {
    console.error('Batches list failed:', error);
    res.status(500).json({ error: 'Failed to load inventory batches.' });
  }
});

app.post('/api/batches', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const productId = Number(req.body?.productId);
    const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;
    const purchaseDate = String(req.body?.purchaseDate ?? getTodayISO()).trim();
    const manufacturingDate = req.body?.manufacturingDate
      ? String(req.body.manufacturingDate).trim()
      : null;
    const expiryDate = String(req.body?.expiryDate ?? '').trim();
    const receivedQuantity = Number(req.body?.receivedQuantity);
    const unitCost = Number(req.body?.unitCost);
    const storageLocation = String(req.body?.storageLocation ?? '').trim();

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !expiryDate ||
      Number.isNaN(receivedQuantity) ||
      receivedQuantity <= 0 ||
      !storageLocation
    ) {
      res.status(400).json({ error: 'Valid product, expiry date, quantity (> 0), and storage location are required.' });
      return;
    }

    const prodCheck = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.ownerUid, uid)))
      .limit(1);

    if (prodCheck.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const prod = prodCheck[0];
    const effectiveCost =
      !Number.isNaN(unitCost) && unitCost >= 0 ? unitCost : prod.purchasePrice;
    const effectiveSupplierId = supplierId ?? prod.supplierId;
    const batchCode =
      String(req.body?.batchCode ?? '').trim() ||
      `BCH-${new Date().getFullYear().toString().slice(-2)}${Math.floor(100 + Math.random() * 900)}`;

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(inventoryBatches)
        .values({
          ownerUid: uid,
          batchCode,
          productId,
          supplierId: effectiveSupplierId,
          purchaseDate,
          manufacturingDate,
          expiryDate,
          receivedQuantity,
          remainingQuantity: receivedQuantity,
          unitCost: effectiveCost,
          storageLocation,
        })
        .returning();

      const batch = inserted[0];

      await tx.insert(stockMovements).values({
        ownerUid: uid,
        transactionCode: `TXN-${Date.now().toString().slice(-5)}`,
        productId,
        batchId: batch.id,
        movementType: 'Stock Received',
        quantity: receivedQuantity,
        movementDate: purchaseDate,
        remarks: `Batch ${batchCode} received into ${storageLocation}`,
      });

      return batch;
    });

    await syncNotificationsForUser(uid);
    res.status(201).json({ batch: created });
  } catch (error) {
    console.error('Create batch failed:', error);
    res.status(500).json({ error: 'Failed to create inventory batch.' });
  }
});

app.put('/api/batches/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const expiryDate = String(req.body?.expiryDate ?? '').trim();
    const manufacturingDate = req.body?.manufacturingDate
      ? String(req.body.manufacturingDate).trim()
      : null;
    const purchaseDate = String(req.body?.purchaseDate ?? '').trim();
    const storageLocation = String(req.body?.storageLocation ?? '').trim();
    const remainingQuantity = Number(req.body?.remainingQuantity);
    const unitCost = Number(req.body?.unitCost);

    if (
      !expiryDate ||
      !purchaseDate ||
      !storageLocation ||
      Number.isNaN(remainingQuantity) ||
      remainingQuantity < 0 ||
      Number.isNaN(unitCost) ||
      unitCost < 0
    ) {
      res.status(400).json({ error: 'Please provide valid batch details.' });
      return;
    }

    const updated = await db
      .update(inventoryBatches)
      .set({
        purchaseDate,
        manufacturingDate,
        expiryDate,
        storageLocation,
        remainingQuantity,
        unitCost,
      })
      .where(and(eq(inventoryBatches.id, id), eq(inventoryBatches.ownerUid, uid)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }

    await syncNotificationsForUser(uid);
    res.json({ batch: updated[0] });
  } catch (error) {
    console.error('Update batch failed:', error);
    res.status(500).json({ error: 'Failed to update batch.' });
  }
});

app.delete('/api/batches/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const deleted = await db
      .delete(inventoryBatches)
      .where(and(eq(inventoryBatches.id, id), eq(inventoryBatches.ownerUid, uid)))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }

    await syncNotificationsForUser(uid);
    res.json({ message: 'Batch deleted.' });
  } catch (error) {
    console.error('Delete batch failed:', error);
    res.status(500).json({ error: 'Failed to delete batch.' });
  }
});

// ---------------------------------------------------------------------------
// FEFO Stock Management (First Expired, First Out)
// ---------------------------------------------------------------------------

app.get('/api/fefo/recommend/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const productId = Number(req.params['productId']);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const today = getTodayISO();
    const prodRows = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.ownerUid, uid)))
      .limit(1);

    if (prodRows.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const allBatches = await db
      .select()
      .from(inventoryBatches)
      .where(
        and(
          eq(inventoryBatches.ownerUid, uid),
          eq(inventoryBatches.productId, productId),
        ),
      )
      .orderBy(asc(inventoryBatches.expiryDate), asc(inventoryBatches.id));

    // FEFO rule: Never recommend expired or empty batches
    const eligibleBatches = allBatches
      .filter((b) => b.remainingQuantity > 0 && daysUntilExpiry(b.expiryDate, today) >= 0)
      .map((b, idx) => ({
        ...b,
        daysLeft: daysUntilExpiry(b.expiryDate, today),
        freshnessStatus: classifyFreshness(b.expiryDate, 7, today),
        isRecommended: idx === 0,
      }));

    res.json({
      product: prodRows[0],
      recommendedBatch: eligibleBatches[0] ?? null,
      eligibleBatches,
      totalEligibleStock: Number(
        eligibleBatches.reduce((sum, b) => sum + b.remainingQuantity, 0).toFixed(2),
      ),
    });
  } catch (error) {
    console.error('FEFO recommendation failed:', error);
    res.status(500).json({ error: 'Failed to calculate FEFO recommendation.' });
  }
});

app.post('/api/fefo/issue', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const productId = Number(req.body?.productId);
    const batchId = req.body?.batchId ? Number(req.body.batchId) : null;
    const quantity = Number(req.body?.quantity);
    const remarks = String(req.body?.remarks ?? '').trim() || 'Issued using FEFO policy';
    const today = getTodayISO();

    if (!Number.isInteger(productId) || productId <= 0 || Number.isNaN(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'Valid product and positive quantity are required.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const prodRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, productId), eq(products.ownerUid, uid)))
        .limit(1);

      if (prodRows.length === 0) {
        return { error: 'Product not found.', status: 404 as const };
      }

      const prodBatches = await tx
        .select()
        .from(inventoryBatches)
        .where(
          and(
            eq(inventoryBatches.ownerUid, uid),
            eq(inventoryBatches.productId, productId),
          ),
        )
        .orderBy(asc(inventoryBatches.expiryDate), asc(inventoryBatches.id));

      const eligible = prodBatches.filter(
        (b) => b.remainingQuantity > 0 && daysUntilExpiry(b.expiryDate, today) >= 0,
      );

      if (eligible.length === 0) {
        return { error: 'No non-expired available batches to issue.', status: 400 as const };
      }

      const targetBatch = batchId
        ? eligible.find((b) => b.id === batchId)
        : eligible[0];

      if (!targetBatch) {
        return {
          error: 'Selected batch is either empty, expired, or unavailable.',
          status: 400 as const,
        };
      }

      if (quantity > targetBatch.remainingQuantity) {
        return {
          error: `Requested quantity (${quantity}) exceeds batch ${targetBatch.batchCode} remaining stock (${targetBatch.remainingQuantity}).`,
          status: 400 as const,
        };
      }

      const newRemaining = Number((targetBatch.remainingQuantity - quantity).toFixed(4));
      await tx
        .update(inventoryBatches)
        .set({ remainingQuantity: newRemaining })
        .where(eq(inventoryBatches.id, targetBatch.id));

      const movement = await tx
        .insert(stockMovements)
        .values({
          ownerUid: uid,
          transactionCode: `TXN-${Date.now().toString().slice(-5)}`,
          productId,
          batchId: targetBatch.id,
          movementType: 'Stock Issued',
          quantity,
          movementDate: today,
          remarks,
        })
        .returning();

      return {
        status: 200 as const,
        movement: movement[0],
        batchCode: targetBatch.batchCode,
        remainingQuantity: newRemaining,
      };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await syncNotificationsForUser(uid);
    res.json(result);
  } catch (error) {
    console.error('FEFO issue failed:', error);
    res.status(500).json({ error: 'Failed to issue stock.' });
  }
});

// ---------------------------------------------------------------------------
// Stock Movements
// ---------------------------------------------------------------------------

app.get('/api/movements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [movs, userProducts, userBatches] = await Promise.all([
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.ownerUid, uid))
        .orderBy(desc(stockMovements.id)),
      db.select().from(products).where(eq(products.ownerUid, uid)),
      db.select().from(inventoryBatches).where(eq(inventoryBatches.ownerUid, uid)),
    ]);

    const productMap = new Map(userProducts.map((p) => [p.id, p]));
    const batchMap = new Map(userBatches.map((b) => [b.id, b]));

    const enriched = movs.map((m) => {
      const prod = productMap.get(m.productId);
      const batch = m.batchId ? batchMap.get(m.batchId) : undefined;
      return {
        ...m,
        productName: prod?.name ?? 'Unknown Product',
        categoryName: prod?.categoryName ?? '',
        unit: prod?.unit ?? '',
        batchCode: batch?.batchCode ?? '—',
      };
    });

    res.json({ movements: enriched });
  } catch (error) {
    console.error('Movements list failed:', error);
    res.status(500).json({ error: 'Failed to load stock movements.' });
  }
});

app.post('/api/movements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const productId = Number(req.body?.productId);
    const batchId = Number(req.body?.batchId);
    const movementType = String(req.body?.movementType ?? '').trim();
    const quantity = Number(req.body?.quantity);
    const movementDate = String(req.body?.movementDate ?? getTodayISO()).trim();
    const remarks = String(req.body?.remarks ?? '').trim();
    const today = getTodayISO();

    const validTypes = [
      'Stock Received',
      'Stock Issued',
      'Stock Adjustment',
      'Damaged Stock',
      'Expired Stock',
    ];

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !Number.isInteger(batchId) ||
      batchId <= 0 ||
      !validTypes.includes(movementType) ||
      Number.isNaN(quantity) ||
      quantity <= 0
    ) {
      res.status(400).json({
        error: 'Valid product, batch, movement type, and positive quantity are required.',
      });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const batchRows = await tx
        .select()
        .from(inventoryBatches)
        .where(
          and(
            eq(inventoryBatches.id, batchId),
            eq(inventoryBatches.productId, productId),
            eq(inventoryBatches.ownerUid, uid),
          ),
        )
        .limit(1);

      if (batchRows.length === 0) {
        return { error: 'Selected batch does not belong to this product.', status: 404 as const };
      }

      const batch = batchRows[0];
      let nextRemaining = batch.remainingQuantity;

      if (movementType === 'Stock Received') {
        nextRemaining = Number((batch.remainingQuantity + quantity).toFixed(4));
      } else if (movementType === 'Stock Issued') {
        if (daysUntilExpiry(batch.expiryDate, today) < 0) {
          return {
            error: 'Cannot issue stock from an expired batch. Log it as Expired Stock instead.',
            status: 400 as const,
          };
        }
        if (quantity > batch.remainingQuantity) {
          return {
            error: `Quantity exceeds batch remaining stock (${batch.remainingQuantity}).`,
            status: 400 as const,
          };
        }
        nextRemaining = Number((batch.remainingQuantity - quantity).toFixed(4));
      } else if (movementType === 'Damaged Stock' || movementType === 'Expired Stock') {
        if (quantity > batch.remainingQuantity) {
          return {
            error: `Quantity exceeds batch remaining stock (${batch.remainingQuantity}).`,
            status: 400 as const,
          };
        }
        nextRemaining = Number((batch.remainingQuantity - quantity).toFixed(4));
      } else if (movementType === 'Stock Adjustment') {
        // Adjustment sets new remaining quantity or deducts? Let's treat adjustment as setting exact remaining stock or positive/negative?
        // Since quantity > 0, let's adjust remaining quantity to `quantity` (new physical count) and log remarks clearly!
        nextRemaining = quantity;
      }

      await tx
        .update(inventoryBatches)
        .set({ remainingQuantity: nextRemaining })
        .where(eq(inventoryBatches.id, batch.id));

      const inserted = await tx
        .insert(stockMovements)
        .values({
          ownerUid: uid,
          transactionCode: `TXN-${Date.now().toString().slice(-5)}`,
          productId,
          batchId,
          movementType,
          quantity,
          movementDate,
          remarks:
            remarks ||
            (movementType === 'Stock Adjustment'
              ? `Stock count reconciled to ${quantity}`
              : movementType),
        })
        .returning();

      return { status: 201 as const, movement: inserted[0], remainingQuantity: nextRemaining };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await syncNotificationsForUser(uid);
    res.status(201).json(result);
  } catch (error) {
    console.error('Create movement failed:', error);
    res.status(500).json({ error: 'Failed to record stock movement.' });
  }
});

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

app.get('/api/suppliers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [userSuppliers, userProducts] = await Promise.all([
      db
        .select()
        .from(suppliers)
        .where(eq(suppliers.ownerUid, uid))
        .orderBy(asc(suppliers.name)),
      db.select().from(products).where(eq(products.ownerUid, uid)),
    ]);

    const productsBySup = new Map<number, Array<{ id: number; name: string; categoryName: string; unit: string }>>();
    for (const p of userProducts) {
      if (p.supplierId) {
        if (!productsBySup.has(p.supplierId)) {
          productsBySup.set(p.supplierId, []);
        }
        productsBySup.get(p.supplierId)!.push({
          id: p.id,
          name: p.name,
          categoryName: p.categoryName,
          unit: p.unit,
        });
      }
    }

    const enriched = userSuppliers.map((s) => ({
      ...s,
      suppliedProducts: productsBySup.get(s.id) ?? [],
      productCount: productsBySup.get(s.id)?.length ?? 0,
    }));

    res.json({ suppliers: enriched });
  } catch (error) {
    console.error('Suppliers list failed:', error);
    res.status(500).json({ error: 'Failed to load suppliers.' });
  }
});

app.post('/api/suppliers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const name = String(req.body?.name ?? '').trim();
    const contactPerson = String(req.body?.contactPerson ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    const address = String(req.body?.address ?? '').trim();
    const suppliedCategories = String(req.body?.suppliedCategories ?? '').trim();

    if (!name || !contactPerson || !phone || !email || !address || !suppliedCategories) {
      res.status(400).json({ error: 'All supplier fields are required.' });
      return;
    }

    const existing = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.ownerUid, uid));
    const supplierCode = `SUP-${101 + existing.length + Math.floor(Math.random() * 50)}`;

    const inserted = await db
      .insert(suppliers)
      .values({
        ownerUid: uid,
        supplierCode,
        name,
        contactPerson,
        phone,
        email,
        address,
        suppliedCategories,
      })
      .returning();

    res.status(201).json({ supplier: inserted[0] });
  } catch (error) {
    console.error('Create supplier failed:', error);
    res.status(500).json({ error: 'Failed to create supplier.' });
  }
});

app.put('/api/suppliers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid supplier ID.' });
      return;
    }

    const name = String(req.body?.name ?? '').trim();
    const contactPerson = String(req.body?.contactPerson ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    const address = String(req.body?.address ?? '').trim();
    const suppliedCategories = String(req.body?.suppliedCategories ?? '').trim();

    if (!name || !contactPerson || !phone || !email || !address || !suppliedCategories) {
      res.status(400).json({ error: 'All supplier fields are required.' });
      return;
    }

    const updated = await db
      .update(suppliers)
      .set({
        name,
        contactPerson,
        phone,
        email,
        address,
        suppliedCategories,
      })
      .where(and(eq(suppliers.id, id), eq(suppliers.ownerUid, uid)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }

    res.json({ supplier: updated[0] });
  } catch (error) {
    console.error('Update supplier failed:', error);
    res.status(500).json({ error: 'Failed to update supplier.' });
  }
});

app.delete('/api/suppliers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid supplier ID.' });
      return;
    }

    const [depProducts, depBatches] = await Promise.all([
      db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.supplierId, id), eq(products.ownerUid, uid)))
        .limit(1),
      db
        .select({ id: inventoryBatches.id })
        .from(inventoryBatches)
        .where(and(eq(inventoryBatches.supplierId, id), eq(inventoryBatches.ownerUid, uid)))
        .limit(1),
    ]);

    if (depProducts.length > 0 || depBatches.length > 0) {
      res.status(409).json({
        error: 'Cannot delete supplier while dependent products or inventory batches exist.',
      });
      return;
    }

    const deleted = await db
      .delete(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.ownerUid, uid)))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }

    res.json({ message: 'Supplier deleted.' });
  } catch (error) {
    console.error('Delete supplier failed:', error);
    res.status(500).json({ error: 'Failed to delete supplier.' });
  }
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const userRows = await db
      .select({ expiryWarningDays: users.expiryWarningDays })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    await syncNotificationsForUser(uid, userRows[0]?.expiryWarningDays ?? 7);

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.ownerUid, uid))
      .orderBy(desc(notifications.id));

    res.json({ notifications: rows });
  } catch (error) {
    console.error('Notifications fetch failed:', error);
    res.status(500).json({ error: 'Failed to fetch notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.ownerUid, uid)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read failed:', error);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.ownerUid, uid));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark all notifications read failed:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

app.get('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const reportType = String(req.query['type'] ?? 'current_stock');
    const categoryFilter = String(req.query['category'] ?? 'All');
    const startDate = String(req.query['startDate'] ?? '');
    const endDate = String(req.query['endDate'] ?? '');
    const today = getTodayISO();

    const [userProducts, userBatches, userMovements, userSuppliers] =
      await Promise.all([
        db.select().from(products).where(eq(products.ownerUid, uid)),
        db
          .select()
          .from(inventoryBatches)
          .where(eq(inventoryBatches.ownerUid, uid))
          .orderBy(asc(inventoryBatches.expiryDate)),
        db
          .select()
          .from(stockMovements)
          .where(eq(stockMovements.ownerUid, uid))
          .orderBy(desc(stockMovements.id)),
        db.select().from(suppliers).where(eq(suppliers.ownerUid, uid)),
      ]);

    const prodMap = new Map(userProducts.map((p) => [p.id, p]));
    const supMap = new Map(userSuppliers.map((s) => [s.id, s]));
    const batchMap = new Map(userBatches.map((b) => [b.id, b]));

    const matchesCategory = (catName: string) =>
      categoryFilter === 'All' || !categoryFilter || catName === categoryFilter;
    const matchesDateRange = (dateStr: string) => {
      if (startDate && dateStr < startDate) return false;
      if (endDate && dateStr > endDate) return false;
      return true;
    };

    if (reportType === 'current_stock') {
      const avail = new Map<number, { qty: number; val: number }>();
      for (const b of userBatches) {
        if (b.remainingQuantity > 0 && daysUntilExpiry(b.expiryDate, today) >= 0) {
          const prev = avail.get(b.productId) ?? { qty: 0, val: 0 };
          avail.set(b.productId, {
            qty: prev.qty + b.remainingQuantity,
            val: prev.val + b.remainingQuantity * b.unitCost,
          });
        }
      }
      const rows = userProducts
        .filter((p) => matchesCategory(p.categoryName))
        .map((p) => {
          const st = avail.get(p.id) ?? { qty: 0, val: 0 };
          return {
            productCode: p.productCode,
            name: p.name,
            category: p.categoryName,
            availableStock: Number(st.qty.toFixed(2)),
            unit: p.unit,
            minStockLevel: p.minStockLevel,
            stockValue: Number(st.val.toFixed(2)),
            storageLocation: p.storageLocation,
          };
        });
      res.json({ reportType, rows });
      return;
    }

    if (reportType === 'expiry' || reportType === 'expired_stock') {
      const rows = userBatches
        .filter((b) => {
          if (b.remainingQuantity <= 0) return false;
          const prod = prodMap.get(b.productId);
          if (!prod || !matchesCategory(prod.categoryName)) return false;
          if (!matchesDateRange(b.expiryDate)) return false;
          const days = daysUntilExpiry(b.expiryDate, today);
          return reportType === 'expired_stock' ? days < 0 : days >= 0 && days <= 15;
        })
        .map((b) => {
          const prod = prodMap.get(b.productId)!;
          const days = daysUntilExpiry(b.expiryDate, today);
          return {
            batchCode: b.batchCode,
            productName: prod.name,
            category: prod.categoryName,
            remainingQuantity: b.remainingQuantity,
            unit: prod.unit,
            expiryDate: b.expiryDate,
            daysLeft: days,
            status: classifyFreshness(b.expiryDate, 7, today),
            valueLoss: Number((b.remainingQuantity * b.unitCost).toFixed(2)),
            storageLocation: b.storageLocation,
          };
        });
      res.json({ reportType, rows });
      return;
    }

    if (reportType === 'low_stock') {
      const avail = new Map<number, number>();
      for (const b of userBatches) {
        if (b.remainingQuantity > 0 && daysUntilExpiry(b.expiryDate, today) >= 0) {
          avail.set(b.productId, (avail.get(b.productId) ?? 0) + b.remainingQuantity);
        }
      }
      const rows = userProducts
        .filter((p) => matchesCategory(p.categoryName))
        .map((p) => {
          const qty = Number((avail.get(p.id) ?? 0).toFixed(2));
          return {
            productCode: p.productCode,
            name: p.name,
            category: p.categoryName,
            availableStock: qty,
            minStockLevel: p.minStockLevel,
            shortfall: Number(Math.max(0, p.minStockLevel - qty).toFixed(2)),
            unit: p.unit,
            supplierName: p.supplierId ? supMap.get(p.supplierId)?.name ?? '—' : '—',
          };
        })
        .filter((r) => r.availableStock < r.minStockLevel);
      res.json({ reportType, rows });
      return;
    }

    if (reportType === 'stock_movement') {
      const rows = userMovements
        .filter((m) => {
          const prod = prodMap.get(m.productId);
          if (!prod || !matchesCategory(prod.categoryName)) return false;
          return matchesDateRange(m.movementDate);
        })
        .map((m) => {
          const prod = prodMap.get(m.productId)!;
          const batch = m.batchId ? batchMap.get(m.batchId) : undefined;
          return {
            transactionCode: m.transactionCode,
            movementDate: m.movementDate,
            productName: prod.name,
            category: prod.categoryName,
            batchCode: batch?.batchCode ?? '—',
            movementType: m.movementType,
            quantity: m.quantity,
            unit: prod.unit,
            remarks: m.remarks,
          };
        });
      res.json({ reportType, rows });
      return;
    }

    if (reportType === 'supplier') {
      const rows = userSuppliers
        .filter((s) =>
          categoryFilter === 'All' || !categoryFilter
            ? true
            : s.suppliedCategories.includes(categoryFilter),
        )
        .map((s) => {
          const prods = userProducts.filter((p) => p.supplierId === s.id);
          return {
            supplierCode: s.supplierCode,
            name: s.name,
            contactPerson: s.contactPerson,
            phone: s.phone,
            email: s.email,
            suppliedCategories: s.suppliedCategories,
            productCount: prods.length,
          };
        });
      res.json({ reportType, rows });
      return;
    }

    res.status(400).json({ error: 'Unsupported report type.' });
  } catch (error) {
    console.error('Report generation failed:', error);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

// ---------------------------------------------------------------------------
// ML-05: Smart Canteen ML Waste & Profit Suggestion APIs
// ---------------------------------------------------------------------------

app.get('/api/ml/suggestions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await ensureCanteenSeeded(uid);

    const targetDate = String(req.query['targetDate'] ?? getTodayISO()).trim();
    const mealSlot = String(req.query['mealSlot'] ?? 'All').trim();
    const dayType = String(req.query['dayType'] ?? 'Normal').trim();
    const eventFlag = String(req.query['eventFlag'] ?? 'false') === 'true';
    const penaltyRaw = req.query['shortagePenaltyOverride'];
    const shortagePenaltyOverride =
      penaltyRaw !== undefined && penaltyRaw !== '' && !Number.isNaN(Number(penaltyRaw))
        ? Math.max(0, Number(penaltyRaw))
        : undefined;

    const [items, logs, overrides] = await Promise.all([
      db
        .select()
        .from(canteenMenuItems)
        .where(eq(canteenMenuItems.ownerUid, uid))
        .orderBy(asc(canteenMenuItems.itemCode)),
      db
        .select()
        .from(canteenDailyLogs)
        .where(eq(canteenDailyLogs.ownerUid, uid))
        .orderBy(asc(canteenDailyLogs.serviceDate)),
      db
        .select()
        .from(canteenOverrides)
        .where(
          and(
            eq(canteenOverrides.ownerUid, uid),
            eq(canteenOverrides.targetDate, targetDate),
          ),
        ),
    ]);

    const { modelSummary, suggestions } = generateMlSuggestions(logs, items, {
      eventFlag,
      dayType,
      mealSlotFilter: mealSlot,
      shortagePenaltyOverride,
    });

    const overrideMap = new Map(overrides.map((o) => [o.itemId, o]));

    // Historical waste & profit totals from last 14 active logs for KPI context
    const activeLogs = logs.filter((l) => l.dayType !== 'Closed');
    const itemMap = new Map(items.map((i) => [i.id, i]));
    let totalHistoricalWasteCost = 0;
    let totalHistoricalProfit = 0;
    let totalCensoredDays = 0;
    let totalReconciledOk = 0;

    for (const l of activeLogs) {
      const it = itemMap.get(l.itemId);
      if (!it) continue;
      totalHistoricalWasteCost += l.leftoverUnits * it.unitCost;
      totalHistoricalProfit += l.unitsSold * it.sellingPrice - l.unitsPrepared * it.unitCost;
      if (l.isCensored || l.leftoverUnits === 0) totalCensoredDays += 1;
      if (l.unitsPrepared === l.unitsSold + l.leftoverUnits) totalReconciledOk += 1;
    }

    res.json({
      targetDate,
      eventFlag,
      dayType,
      mealSlot,
      shortagePenaltyOverride: shortagePenaltyOverride ?? null,
      modelSummary,
      suggestions: suggestions.map((s) => ({
        ...s,
        override: overrideMap.get(s.item.id) ?? null,
      })),
      historicalSummary: {
        totalLogRows: logs.length,
        activeLogRows: activeLogs.length,
        totalCensoredDays,
        reconciledCount: totalReconciledOk,
        historicalWasteCost: Number(totalHistoricalWasteCost.toFixed(2)),
        historicalProfit: Number(totalHistoricalProfit.toFixed(2)),
      },
    });
  } catch (error) {
    console.error('ML suggestions failed:', error);
    res.status(500).json({ error: 'Failed to train ML model and generate suggestions.' });
  }
});

app.post('/api/ml/override', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const targetDate = String(req.body?.targetDate ?? getTodayISO()).trim();
    const itemId = Number(req.body?.itemId);
    const mealSlot = String(req.body?.mealSlot ?? 'Lunch').trim();
    const mlRecommendedQty = Number(req.body?.mlRecommendedQty ?? 0);
    const overrideQty = Number(req.body?.overrideQty);
    const reason = String(req.body?.reason ?? '').trim();
    const eventFlag = Boolean(req.body?.eventFlag);
    const dayType = String(req.body?.dayType ?? 'Normal').trim();
    const shortagePenaltyUsed = Number(req.body?.shortagePenaltyUsed ?? 15);

    if (!Number.isInteger(itemId) || itemId <= 0 || Number.isNaN(overrideQty) || overrideQty < 0) {
      res.status(400).json({ error: 'Valid item and non-negative override quantity are required.' });
      return;
    }

    const existing = await db
      .select()
      .from(canteenOverrides)
      .where(
        and(
          eq(canteenOverrides.ownerUid, uid),
          eq(canteenOverrides.targetDate, targetDate),
          eq(canteenOverrides.itemId, itemId),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(canteenOverrides)
        .set({
          mlRecommendedQty,
          overrideQty: Math.round(overrideQty),
          reason,
          eventFlag,
          dayType,
          shortagePenaltyUsed,
          updatedAt: new Date(),
        })
        .where(eq(canteenOverrides.id, existing[0].id))
        .returning();
      res.json({ override: updated[0] });
      return;
    }

    const inserted = await db
      .insert(canteenOverrides)
      .values({
        ownerUid: uid,
        targetDate,
        mealSlot,
        itemId,
        mlRecommendedQty,
        overrideQty: Math.round(overrideQty),
        reason,
        eventFlag,
        dayType,
        shortagePenaltyUsed,
      })
      .returning();

    res.status(201).json({ override: inserted[0] });
  } catch (error) {
    console.error('Save ML override failed:', error);
    res.status(500).json({ error: 'Failed to save manager override.' });
  }
});

app.get('/api/ml/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await ensureCanteenSeeded(uid);
    const items = await db
      .select()
      .from(canteenMenuItems)
      .where(eq(canteenMenuItems.ownerUid, uid))
      .orderBy(asc(canteenMenuItems.itemCode));
    res.json({ items });
  } catch (error) {
    console.error('Fetch canteen items failed:', error);
    res.status(500).json({ error: 'Failed to load menu items.' });
  }
});

app.post('/api/ml/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const name = String(req.body?.name ?? '').trim();
    const mealSlot = String(req.body?.mealSlot ?? 'Lunch').trim();
    const priceBand = String(req.body?.priceBand ?? 'Standard').trim();
    const unitCost = Number(req.body?.unitCost);
    const sellingPrice = Number(req.body?.sellingPrice);
    const shortagePenalty = Number(req.body?.shortagePenalty ?? 15);
    const shelfLifeHours = Number(req.body?.shelfLifeHours ?? 6);
    const maxSafeUnits = Number(req.body?.maxSafeUnits ?? 200);

    if (
      !name ||
      Number.isNaN(unitCost) ||
      unitCost <= 0 ||
      Number.isNaN(sellingPrice) ||
      sellingPrice <= 0
    ) {
      res.status(400).json({ error: 'Item name, unit cost, and selling price (> 0) are required.' });
      return;
    }

    const existing = await db
      .select({ id: canteenMenuItems.id })
      .from(canteenMenuItems)
      .where(eq(canteenMenuItems.ownerUid, uid));
    const itemCode = `CAN-${String(existing.length + 1).padStart(2, '0')}`;

    const inserted = await db
      .insert(canteenMenuItems)
      .values({
        ownerUid: uid,
        itemCode,
        name,
        mealSlot,
        priceBand,
        unitCost,
        sellingPrice,
        shortagePenalty: Number.isNaN(shortagePenalty) ? 15 : Math.max(0, shortagePenalty),
        shelfLifeHours: Number.isNaN(shelfLifeHours) ? 6 : Math.max(1, shelfLifeHours),
        maxSafeUnits: Number.isNaN(maxSafeUnits) ? 200 : Math.max(10, maxSafeUnits),
      })
      .returning();

    res.status(201).json({ item: inserted[0] });
  } catch (error) {
    console.error('Create canteen item failed:', error);
    res.status(500).json({ error: 'Failed to add menu item.' });
  }
});

app.put('/api/ml/items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const mealSlot = String(req.body?.mealSlot ?? 'Lunch').trim();
    const priceBand = String(req.body?.priceBand ?? 'Standard').trim();
    const unitCost = Number(req.body?.unitCost);
    const sellingPrice = Number(req.body?.sellingPrice);
    const shortagePenalty = Number(req.body?.shortagePenalty ?? 15);
    const shelfLifeHours = Number(req.body?.shelfLifeHours ?? 6);
    const maxSafeUnits = Number(req.body?.maxSafeUnits ?? 200);

    if (!name || Number.isNaN(unitCost) || unitCost <= 0 || Number.isNaN(sellingPrice) || sellingPrice <= 0) {
      res.status(400).json({ error: 'Valid item fields are required.' });
      return;
    }

    const updated = await db
      .update(canteenMenuItems)
      .set({
        name,
        mealSlot,
        priceBand,
        unitCost,
        sellingPrice,
        shortagePenalty,
        shelfLifeHours,
        maxSafeUnits,
      })
      .where(and(eq(canteenMenuItems.id, id), eq(canteenMenuItems.ownerUid, uid)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }
    res.json({ item: updated[0] });
  } catch (error) {
    console.error('Update canteen item failed:', error);
    res.status(500).json({ error: 'Failed to update menu item.' });
  }
});

app.delete('/api/ml/items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    const deleted = await db
      .delete(canteenMenuItems)
      .where(and(eq(canteenMenuItems.id, id), eq(canteenMenuItems.ownerUid, uid)))
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }
    res.json({ message: 'Menu item deleted.' });
  } catch (error) {
    console.error('Delete canteen item failed:', error);
    res.status(500).json({ error: 'Failed to delete menu item.' });
  }
});

app.get('/api/ml/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await ensureCanteenSeeded(uid);

    const [items, logs] = await Promise.all([
      db.select().from(canteenMenuItems).where(eq(canteenMenuItems.ownerUid, uid)),
      db
        .select()
        .from(canteenDailyLogs)
        .where(eq(canteenDailyLogs.ownerUid, uid))
        .orderBy(desc(canteenDailyLogs.serviceDate), desc(canteenDailyLogs.id)),
    ]);

    const itemMap = new Map(items.map((i) => [i.id, i]));
    const enriched = logs.map((l) => {
      const it = itemMap.get(l.itemId);
      const mathValid = l.unitsPrepared === l.unitsSold + l.leftoverUnits || l.disposalNotes.length > 0;
      const uncensoredDemand = l.dayType === 'Closed' ? 0 : computeUncensoredDemand(l);
      const wasteCost = it ? Number((l.leftoverUnits * it.unitCost).toFixed(2)) : 0;
      const netProfit = it
        ? Number((l.unitsSold * it.sellingPrice - l.unitsPrepared * it.unitCost).toFixed(2))
        : 0;
      return {
        ...l,
        itemName: it?.name ?? 'Unknown Item',
        itemCode: it?.itemCode ?? '',
        mathValid,
        uncensoredDemand,
        wasteCost,
        netProfit,
      };
    });

    res.json({ logs: enriched });
  } catch (error) {
    console.error('Fetch canteen logs failed:', error);
    res.status(500).json({ error: 'Failed to load daily meal logs.' });
  }
});

app.post('/api/ml/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const serviceDate = String(req.body?.serviceDate ?? getTodayISO()).trim();
    const itemId = Number(req.body?.itemId);
    const unitsPrepared = Number(req.body?.unitsPrepared);
    const unitsSold = Number(req.body?.unitsSold);
    const leftoverUnits = Number(req.body?.leftoverUnits);
    const eventFlag = Boolean(req.body?.eventFlag);
    const dayType = String(req.body?.dayType ?? 'Normal').trim();
    const disposalNotes = String(req.body?.disposalNotes ?? '').trim();

    if (
      !Number.isInteger(itemId) ||
      itemId <= 0 ||
      Number.isNaN(unitsPrepared) ||
      Number.isNaN(unitsSold) ||
      Number.isNaN(leftoverUnits) ||
      unitsPrepared < 0 ||
      unitsSold < 0 ||
      leftoverUnits < 0
    ) {
      res.status(400).json({ error: 'Valid item and non-negative quantities are required.' });
      return;
    }

    // FR-01: Check prepared = sold + leftover unless disposal is documented
    if (unitsPrepared !== unitsSold + leftoverUnits && !disposalNotes) {
      res.status(400).json({
        error: 'FR-01 check failed: Prepared must equal Sold + Leftover unless disposal notes are documented.',
      });
      return;
    }

    const itemRows = await db
      .select()
      .from(canteenMenuItems)
      .where(and(eq(canteenMenuItems.id, itemId), eq(canteenMenuItems.ownerUid, uid)))
      .limit(1);

    if (itemRows.length === 0) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }

    const item = itemRows[0];
    const isCensored = dayType !== 'Closed' && leftoverUnits === 0 && unitsPrepared > 0;

    const inserted = await db
      .insert(canteenDailyLogs)
      .values({
        ownerUid: uid,
        serviceDate,
        mealSlot: item.mealSlot,
        itemId,
        unitsPrepared: Math.round(unitsPrepared),
        unitsSold: Math.round(unitsSold),
        leftoverUnits: Math.round(leftoverUnits),
        priceBand: item.priceBand,
        eventFlag,
        dayType,
        isCensored,
        disposalNotes,
      })
      .returning();

    res.status(201).json({ log: inserted[0] });
  } catch (error) {
    console.error('Create canteen log failed:', error);
    res.status(500).json({ error: 'Failed to save daily meal log.' });
  }
});

app.patch('/api/ml/logs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    const dayType = String(req.body?.dayType ?? 'Normal').trim();
    const unitsPrepared = Number(req.body?.unitsPrepared);
    const unitsSold = Number(req.body?.unitsSold);
    const leftoverUnits = Number(req.body?.leftoverUnits);
    const disposalNotes = String(req.body?.disposalNotes ?? '').trim();

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid log ID.' });
      return;
    }

    if (unitsPrepared !== unitsSold + leftoverUnits && !disposalNotes) {
      res.status(400).json({
        error: 'FR-01 check failed: Prepared must equal Sold + Leftover unless disposal notes are documented.',
      });
      return;
    }

    const isCensored = dayType !== 'Closed' && leftoverUnits === 0 && unitsPrepared > 0;
    const updated = await db
      .update(canteenDailyLogs)
      .set({
        dayType,
        unitsPrepared: Math.round(unitsPrepared),
        unitsSold: Math.round(unitsSold),
        leftoverUnits: Math.round(leftoverUnits),
        isCensored,
        disposalNotes,
      })
      .where(and(eq(canteenDailyLogs.id, id), eq(canteenDailyLogs.ownerUid, uid)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Log entry not found.' });
      return;
    }
    res.json({ log: updated[0] });
  } catch (error) {
    console.error('Update canteen log failed:', error);
    res.status(500).json({ error: 'Failed to update log.' });
  }
});

app.delete('/api/ml/logs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params['id']);
    const deleted = await db
      .delete(canteenDailyLogs)
      .where(and(eq(canteenDailyLogs.id, id), eq(canteenDailyLogs.ownerUid, uid)))
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Log entry not found.' });
      return;
    }
    res.json({ message: 'Log deleted.' });
  } catch (error) {
    console.error('Delete canteen log failed:', error);
    res.status(500).json({ error: 'Failed to delete log.' });
  }
});

app.post('/api/ml/reset-demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await ensureCanteenSeeded(uid, true);
    res.json({ message: '30-day canteen dataset restored and ready for ML training.' });
  } catch (error) {
    console.error('Reset canteen demo failed:', error);
    res.status(500).json({ error: 'Failed to restore canteen dataset.' });
  }
});

// ---------------------------------------------------------------------------
// Vite / Static Hosting Setup
// ---------------------------------------------------------------------------

async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShelfSense server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
