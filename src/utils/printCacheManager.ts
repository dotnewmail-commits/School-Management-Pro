export interface PrintHistoryEntry {
  month: string;
  short: string;
  total: number;
  paid: number;
  balance: number;
  status: string;
  pay_date?: string;
  payments?: { amount: number; date: string }[];
}

interface CacheEntry<T> {
  value: T;
  ts: number;
}

const MAX_HISTORY_ENTRIES = 2500;
const MAX_BATCH_ENTRIES = 40;

class PrintCacheManager {
  private historyCache = new Map<string, CacheEntry<PrintHistoryEntry[]>>();
  private batchCache = new Map<string, CacheEntry<any>>();
  private version = 1;

  private historyKey(session: string, admissionNo: number): string {
    return `${this.version}:${session}:${admissionNo}`;
  }

  getHistory(session: string, admissionNo: number): PrintHistoryEntry[] | undefined {
    const k = this.historyKey(session, admissionNo);
    const hit = this.historyCache.get(k);
    if (!hit) return undefined;
    // Refresh LRU order
    this.historyCache.delete(k);
    this.historyCache.set(k, hit);
    return hit.value;
  }

  setHistoryBatch(session: string, map: Record<number, PrintHistoryEntry[]>): void {
    const now = Date.now();
    for (const [admStr, rows] of Object.entries(map || {})) {
      const adm = Number(admStr);
      if (!Number.isFinite(adm)) continue;
      const k = this.historyKey(session, adm);
      this.historyCache.delete(k);
      this.historyCache.set(k, { value: rows, ts: now });
    }
    while (this.historyCache.size > MAX_HISTORY_ENTRIES) {
      const oldest = this.historyCache.keys().next().value;
      if (oldest === undefined) break;
      this.historyCache.delete(oldest);
    }
  }

  getPreparedBatch<T>(key: string): T | undefined {
    const fullKey = `${this.version}:${key}`;
    const hit = this.batchCache.get(fullKey);
    if (!hit) return undefined;
    this.batchCache.delete(fullKey);
    this.batchCache.set(fullKey, hit);
    return hit.value as T;
  }

  setPreparedBatch<T>(key: string, value: T): void {
    const fullKey = `${this.version}:${key}`;
    this.batchCache.delete(fullKey);
    this.batchCache.set(fullKey, { value, ts: Date.now() });
    while (this.batchCache.size > MAX_BATCH_ENTRIES) {
      const oldest = this.batchCache.keys().next().value;
      if (oldest === undefined) break;
      this.batchCache.delete(oldest);
    }
  }

  invalidateAll(): void {
    this.version += 1;
    this.historyCache.clear();
    this.batchCache.clear();
  }

  invalidateStudent(session: string, admissionNo: number): void {
    this.historyCache.delete(this.historyKey(session, admissionNo));
    this.batchCache.clear();
  }

  getStats(): { historyCount: number; batchCount: number; version: number } {
    return {
      historyCount: this.historyCache.size,
      batchCount: this.batchCache.size,
      version: this.version,
    };
  }
}

export const printCacheManager = new PrintCacheManager();
