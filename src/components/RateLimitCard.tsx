import { useEffect, useState } from 'react';
import { getLastRateLimit } from '../lib/api';
import type { RateLimit } from '../lib/types';

function refreshDateMs(rl: RateLimit): number | null {
  const raw = rl.reset ?? rl.retryAfter;
  if (rl.reset !== undefined) {
    // X-RateLimit-Reset is epoch seconds; tolerate ms too.
    if (rl.reset > 1e12) return rl.reset;
    if (rl.reset > 1e9) return rl.reset * 1000;
    return Date.now() + rl.reset * 1000;
  }
  if (raw !== undefined) return Date.now() + raw * 1000;
  return null;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return 'now';
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * API rate-limit card: remaining/limit, bar, and the EXACT refresh time.
 * Data comes from the most recent Vercel response headers (X-RateLimit-*, Retry-After).
 */
export function RateLimitCard(): JSX.Element {
  const [now, setNow] = useState<number>(() => Date.now());
  const rl = getLastRateLimit();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const hasData = rl.limit !== undefined || rl.remaining !== undefined;
  const limit = rl.limit ?? 0;
  const remaining = rl.remaining ?? 0;
  const pct = limit > 0 ? Math.max(0, Math.min(100, Math.round((remaining / limit) * 100))) : 0;
  const refreshMs = refreshDateMs(rl);
  const reached = hasData && remaining === 0;
  const refreshWhen = refreshMs
    ? refreshMs > now
      ? `${new Date(refreshMs).toLocaleTimeString()} (in ${formatCountdown(refreshMs - now)})`
      : `${new Date(refreshMs).toLocaleTimeString()} (window already reset, refresh the page)`
    : null;

  return (
    <div className={`stat-card anim-card${reached ? ' rate-reached' : ''}`} aria-label="API rate limit">
      <span className="stat-label">API rate limit remaining</span>
      <span className="stat-value nowrap-value">{hasData ? `${remaining} / ${limit}` : '-'}</span>
      {hasData ? (
        <>
          <span className="progress-track rate-track" aria-hidden="true">
            <span className={`progress-fill${reached ? ' fill-danger' : pct < 25 ? ' fill-warn' : ''}`} style={{ width: `${pct}%` }} />
          </span>
          <span className="muted small" aria-live="polite">
            {reached ? <><strong>Limit reached.</strong> </>
             : null}
            {refreshWhen ? <>Refreshes at <strong>{refreshWhen}</strong></> : 'No reset time in response headers yet.'}
            {rl.retryAfter !== undefined ? <> · Retry after {rl.retryAfter}s</> : null}
          </span>
        </>
      ) : (
        <span className="muted small">No rate-limit headers yet. Make a request first; the exact refresh time will appear here.</span>
      )}
    </div>
  );
}
