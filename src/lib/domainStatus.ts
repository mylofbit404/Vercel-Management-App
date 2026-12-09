import { csrfHeader } from './session';

export interface DomainProbeResult {
  domain: string;
  reachable: boolean;
  httpStatus: number | null;
}

export async function checkDomain(domain: string, signal?: AbortSignal): Promise<DomainProbeResult> {
  const res = await fetch(`/api/domain-status?domain=${encodeURIComponent(domain)}`, {
    credentials: 'same-origin',
    headers: { ...csrfHeader() },
    signal
  });
  if (!res.ok) throw new Error(`Domain check failed (${res.status})`);
  const data = (await res.json()) as { reachable?: boolean; httpStatus?: number | null };
  const httpStatus = data.httpStatus ?? null;
  // Defense in depth: a responding 404/5xx error page is NOT a live site,
  // even if an older server build reports reachable:true for any response.
  const codeSaysDown = httpStatus !== null && httpStatus >= 400 && httpStatus !== 401 && httpStatus !== 403 && httpStatus !== 405;
  return { domain, reachable: Boolean(data.reachable) && !codeSaysDown, httpStatus };
}

/** Probe many domains with limited concurrency; calls onResult per domain. Never throws. */
export async function probeDomains(
  domains: readonly string[],
  onResult: (r: DomainProbeResult) => void,
  concurrency = 5
): Promise<void> {
  const queue = [...domains];
  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, async () => {
    while (queue.length > 0) {
      const domain = queue.shift();
      if (!domain) break;
      try {
        onResult(await checkDomain(domain));
      } catch {
        onResult({ domain, reachable: false, httpStatus: null });
      }
    }
  });
  await Promise.all(workers);
}
