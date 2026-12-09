import type { BulkItemResult, BulkSummary } from './types';

export interface BulkTask {
  id: string;
  label: string;
  run: () => Promise<void>;
}

/** Run tasks sequentially (protects rate limits), collecting per-item results. Never throws. */
export async function runBulk<T>(_items: readonly T[], tasks: BulkTask[]): Promise<BulkSummary> {
  const results: BulkItemResult[] = [];
  for (const task of tasks) {
    try {
      await task.run();
      results.push({ id: task.id, label: task.label, ok: true, message: 'Done' });
    } catch (error) {
      results.push({
        id: task.id,
        label: task.label,
        ok: false,
        message: error instanceof Error ? error.message : 'Failed'
      });
    }
  }
  const succeeded = results.filter((r) => r.ok).length;
  return {
    action: 'bulk',
    total: results.length,
    succeeded,
    failed: results.length - succeeded,
    results
  };
}

export function formatEventTime(ev: { created?: number; date?: number; payload?: { date?: number | string } }): string {
  const raw = ev.created ?? ev.date ?? ev.payload?.date;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (!n || !Number.isFinite(n)) return '';
  try {
    return new Date(n).toLocaleTimeString();
  } catch {
    return '';
  }
}

export function eventText(ev: {
  text?: string;
  type?: string;
  level?: string;
  payload?: { text?: string; info?: { name?: string; readyState?: string } };
}): string {
  const text = ev.text ?? ev.payload?.text ?? '';
  if (text) return text;
  const infoName = ev.payload?.info?.name;
  const state = ev.payload?.info?.readyState;
  if (infoName && state) return `${infoName}: ${state}`;
  if (infoName) return infoName;
  return ev.type ?? '';
}
