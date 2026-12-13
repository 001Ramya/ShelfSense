export type FreshnessStatus = 'Fresh' | 'Good' | 'Near Expiry' | 'Expired';

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysISO(baseDateISO: string, days: number): string {
  const [y, m, d] = baseDateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysUntilExpiry(expiryDateISO: string, todayISO = getTodayISO()): number {
  const [ey, em, ed] = expiryDateISO.split('-').map(Number);
  const [ty, tm, td] = todayISO.split('-').map(Number);
  if (!ey || !em || !ed || !ty || !tm || !td) return 0;
  const expiryUtc = Date.UTC(ey, em - 1, ed);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((expiryUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function classifyFreshness(
  expiryDateISO: string,
  nearExpiryThresholdDays = 7,
  todayISO = getTodayISO(),
): FreshnessStatus {
  const days = daysUntilExpiry(expiryDateISO, todayISO);
  if (days < 0) return 'Expired';
  if (days <= nearExpiryThresholdDays) return 'Near Expiry';
  if (days <= 21) return 'Good';
  return 'Fresh';
}

export function formatDateDDMMYYYY(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}
