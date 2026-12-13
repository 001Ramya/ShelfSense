import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { canteenDailyLogs, canteenMenuItems, canteenOverrides } from './schema.ts';
import { addDaysISO, getTodayISO } from '../lib/inventory-helpers.ts';

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export async function ensureCanteenSeeded(ownerUid: string, force = false) {
  if (!force) {
    const existing = await db
      .select({ id: canteenMenuItems.id })
      .from(canteenMenuItems)
      .where(eq(canteenMenuItems.ownerUid, ownerUid))
      .limit(1);
    if (existing.length > 0) return;
  } else {
    await db.delete(canteenOverrides).where(eq(canteenOverrides.ownerUid, ownerUid));
    await db.delete(canteenDailyLogs).where(eq(canteenDailyLogs.ownerUid, ownerUid));
    await db.delete(canteenMenuItems).where(eq(canteenMenuItems.ownerUid, ownerUid));
  }

  const menuSeeds = [
    {
      ownerUid,
      itemCode: 'CAN-01',
      name: 'Masala Dosa with Chutney',
      mealSlot: 'Breakfast',
      priceBand: 'Budget',
      unitCost: 22,
      sellingPrice: 45,
      shortagePenalty: 14,
      shelfLifeHours: 4,
      maxSafeUnits: 190,
    },
    {
      ownerUid,
      itemCode: 'CAN-02',
      name: 'Idli Sambar Plate (3 pcs)',
      mealSlot: 'Breakfast',
      priceBand: 'Budget',
      unitCost: 16,
      sellingPrice: 35,
      shortagePenalty: 12,
      shelfLifeHours: 5,
      maxSafeUnits: 210,
    },
    {
      ownerUid,
      itemCode: 'CAN-03',
      name: 'Hyderabadi Veg Dum Biryani',
      mealSlot: 'Lunch',
      priceBand: 'Premium',
      unitCost: 52,
      sellingPrice: 110,
      shortagePenalty: 25,
      shelfLifeHours: 5,
      maxSafeUnits: 165,
    },
    {
      ownerUid,
      itemCode: 'CAN-04',
      name: 'South Indian Mini Meals',
      mealSlot: 'Lunch',
      priceBand: 'Standard',
      unitCost: 40,
      sellingPrice: 80,
      shortagePenalty: 18,
      shelfLifeHours: 5,
      maxSafeUnits: 185,
    },
    {
      ownerUid,
      itemCode: 'CAN-05',
      name: 'Paneer Tikka Roll',
      mealSlot: 'Snacks',
      priceBand: 'Premium',
      unitCost: 38,
      sellingPrice: 75,
      shortagePenalty: 20,
      shelfLifeHours: 4,
      maxSafeUnits: 130,
    },
    {
      ownerUid,
      itemCode: 'CAN-06',
      name: 'Crispy Onion Samosa (2 pcs)',
      mealSlot: 'Snacks',
      priceBand: 'Budget',
      unitCost: 11,
      sellingPrice: 25,
      shortagePenalty: 10,
      shelfLifeHours: 6,
      maxSafeUnits: 240,
    },
  ];

  const insertedItems = await db
    .insert(canteenMenuItems)
    .values(menuSeeds)
    .returning();

  const today = getTodayISO();
  const baseDemands: Record<string, number> = {
    'CAN-01': 95,
    'CAN-02': 110,
    'CAN-03': 82,
    'CAN-04': 98,
    'CAN-05': 58,
    'CAN-06': 125,
  };

  const logRows: Array<typeof canteenDailyLogs.$inferInsert> = [];

  // Generate 30 days (4+ weeks) of realistic canteen logs
  for (let offset = -30; offset <= -1; offset++) {
    const serviceDate = addDaysISO(today, offset);
    const dt = new Date(`${serviceDate}T00:00:00Z`);
    const dow = dt.getUTCDay(); // 0=Sun, 6=Sat

    let dayType: 'Normal' | 'Exam' | 'Weekend' | 'Closed' = 'Normal';
    if (dow === 0) {
      dayType = 'Closed';
    } else if (dow === 6) {
      dayType = 'Weekend';
    } else if (offset >= -16 && offset <= -12) {
      dayType = 'Exam';
    }

    // Realistic campus events on select weekdays
    const eventFlag =
      dayType === 'Normal' && (offset === -24 || offset === -18 || offset === -7 || offset === -3);

    for (let itemIdx = 0; itemIdx < insertedItems.length; itemIdx++) {
      const item = insertedItems[itemIdx];
      if (dayType === 'Closed') {
        logRows.push({
          ownerUid,
          serviceDate,
          mealSlot: item.mealSlot,
          itemId: item.id,
          unitsPrepared: 0,
          unitsSold: 0,
          leftoverUnits: 0,
          priceBand: item.priceBand,
          eventFlag: false,
          dayType: 'Closed',
          isCensored: false,
          disposalNotes: 'Sunday campus closure',
        });
        continue;
      }

      const base = baseDemands[item.itemCode] ?? 80;
      const trend = (offset + 30) * 0.25;
      const eventLift = eventFlag ? Math.round(base * 0.28) : 0;
      const examShift = dayType === 'Exam' ? -Math.round(base * 0.14) : 0;
      const weekendShift = dayType === 'Weekend' ? -Math.round(base * 0.34) : 0;
      const jitter = Math.round((deterministicNoise(offset * 17 + itemIdx * 31) - 0.5) * 14);

      const trueDemand = Math.max(15, Math.round(base + trend + eventLift + examShift + weekendShift + jitter));

      // Deliberately create realistic over-prep and sold-out (censored) days
      const forceSoldOut =
        (item.itemCode === 'CAN-03' && (offset === -5 || offset === -2 || eventFlag)) ||
        (item.itemCode === 'CAN-05' && (offset === -6 || offset === -3)) ||
        (item.itemCode === 'CAN-01' && offset === -4);

      const unitsPrepared = forceSoldOut
        ? Math.max(15, Math.round(trueDemand * 0.85))
        : Math.round(base + (dayType === 'Weekend' ? -20 : 12));

      const unitsSold = Math.min(unitsPrepared, trueDemand);
      const leftoverUnits = Math.max(0, unitsPrepared - unitsSold);
      const isCensored = leftoverUnits === 0 && unitsPrepared > 0;

      logRows.push({
        ownerUid,
        serviceDate,
        mealSlot: item.mealSlot,
        itemId: item.id,
        unitsPrepared,
        unitsSold,
        leftoverUnits,
        priceBand: item.priceBand,
        eventFlag,
        dayType,
        isCensored,
        disposalNotes: '',
      });
    }
  }

  await db.insert(canteenDailyLogs).values(logRows);
}
