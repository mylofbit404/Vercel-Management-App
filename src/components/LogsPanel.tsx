import { useMemo, useState } from 'react';
import { useAsync } from '../hooks/useAsync';
import { getDeploymentEvents, getRuntimeLogs } from '../lib/vercel';
import { eventText, formatEventTime } from '../lib/bulk';
import { useToast } from './Toast';
import { copyText } from '../lib/clipboard';
import type { DeploymentEvent, VercelDeployment } from '../lib/types';

interface LogsPanelProps {
  token: string;
  teamId?: string;
  deployment: VercelDeployment;
  inspectorUrl?: string;
}

type LogTab = 'build' | 'runtime';

export function LogsPanel({ token, teamId, deployment, inspectorUrl }: LogsPanelProps): JSX.Element {
  const toast = useToast();
  const [tab, setTab] = useState<LogTab>('build');
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState(false);

  const depId = deployment.id;
  const build = useAsync(
    () => (tab === 'build' ? getDeploymentEvents(token, depId, teamId, 500) : Promise.resolve([] as DeploymentEvent[])),
    [token, teamId, depId, tab]
  );
  const runtimeProjectId = deployment.projectId ?? deployment.name ?? '';
  const runtime = useAsync(
    () => (tab === 'runtime' && runtimeProjectId ? getRuntimeLogs(token, runtimeProjectId, depId, teamId) : Promise.resolve([] as DeploymentEvent[])),
    [token, teamId, depId, tab, runtimeProjectId]
  );

  const active = tab === 'build' ? build : runtime;
  const allLines = useMemo(() => {
    const list = active.data ?? [];
    return list.map((ev, i) => ({
      key: `${ev.id ?? ev.serial ?? i}`,
      time: formatEventTime(ev),
      type: ev.type ?? ev.payload?.info?.type ?? '',
      level: ev.level ?? '',
      text: eventText(ev)
    }));
  }, [active.data]);

  const lines = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return allLines;
    return allLines.filter((l) => `${l.time} ${l.type} ${l.level} ${l.text}`.toLowerCase().includes(q));
  }, [allLines, filter]);

  const plainText = useMemo(
    () => lines.map((l) => [l.time, l.type, l.level, l.text].filter(Boolean).join('  ')).join('\n'),
    [lines]
  );

  async function copyLogs(): Promise<void> {
    const text = plainText || allLines.map((l) => l.text).join('\n');
    if (!text) { toast.push('error', 'No log lines to copy yet.'); return; }
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      toast.push('success', `Copied ${lines.length} log line${lines.length === 1 ? '' : 's'}`);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.push('error', 'Copy failed. Select the logs and copy manually.');
    }
  }

  function downloadLogs(): void {
    const text = plainText || allLines.map((l) => l.text).join('\n');
    if (!text) { toast.push('error', 'No log lines to download yet.'); return; }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vercel-logs-${deployment.name ?? depId}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel logs-panel" aria-label={`Logs for ${deployment.name ?? depId}`}>
      <div className="section-head">
        <h3 className="logs-title">Logs: <span className="mono">{deployment.name ?? depId}</span></h3>
        <div className="row-actions wrap">
          <button type="button" className="btn btn-secondary" onClick={copyLogs}>{copied ? 'Copied' : 'Copy logs'}</button>
          <button type="button" className="btn btn-ghost" onClick={downloadLogs}>Download .log</button>
          <button type="button" className="btn btn-ghost" onClick={active.reload} disabled={active.loading}>Refresh</button>
          {inspectorUrl ? (
            <a className="btn btn-ghost" href={inspectorUrl} target="_blank" rel="noreferrer noopener">Open in Vercel</a>
          ) : deployment.inspectorUrl ? (
            <a className="btn btn-ghost" href={deployment.inspectorUrl} target="_blank" rel="noreferrer noopener">Open in Vercel</a>
          ) : null}
        </div>
      </div>

      <div className="segmented logs-tabs" role="tablist" aria-label="Log type">
        <button type="button" role="tab" aria-selected={tab === 'build'} className={tab === 'build' ? 'seg-active' : ''} onClick={() => setTab('build')}>Build logs</button>
        <button type="button" role="tab" aria-selected={tab === 'runtime'} className={tab === 'runtime' ? 'seg-active' : ''} onClick={() => setTab('runtime')}>Runtime logs</button>
      </div>

      <label className="field">
        <span className="field-label">Filter log lines</span>
        <input className="input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by text, type, or level" autoComplete="off" spellCheck={false} />
      </label>

      <p className="muted small" aria-live="polite">
        {active.loading ? 'Loading logs...' : `${lines.length} of ${allLines.length} line${allLines.length === 1 ? '' : 's'}`}
        {tab === 'runtime' ? ' Runtime logs are retained for a limited time by plan.' : ''}
      </p>

      {active.error ? <p className="form-error" role="alert">{active.error}</p> : null}

      {!active.loading && !active.error && allLines.length === 0 ? (
        <p className="muted">No {tab} logs yet for this deployment.</p>
      ) : null}

      {!active.loading && !active.error && allLines.length > 0 && lines.length === 0 ? (
        <p className="muted">No lines match the current filter.</p>
      ) : null}

      <pre className="logs-pre" aria-label={`${tab} log output`}>{lines.map((l) => (
        <span key={l.key} className={`log-line${l.level === 'error' ? ' log-error' : l.level === 'warning' ? ' log-warning' : ''}`}>
          {l.time ? <span className="log-time">{l.time}</span> : null}
          {l.type ? <span className="log-type">{l.type}</span> : null}
          <span>{l.text}</span>
        </span>
      ))}</pre>
    </section>
  );
}
