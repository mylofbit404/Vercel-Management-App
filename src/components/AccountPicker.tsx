import { useState } from 'react';
import type { SavedAccount } from '../lib/types';
import { probeAccount } from '../lib/scope';
import { validateToken } from '../lib/validation';
import { TierBadge, ScopeBadge } from './ScopeBadge';
import { tierLabel } from '../lib/scope';
import { useToast } from './Toast';
import { ConfirmDialog } from './ConfirmDialog';

interface AccountPickerProps {
  accounts: SavedAccount[];
  onSelect: (account: SavedAccount) => void;
  onAdd: (account: SavedAccount) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onLogout: () => void;
  onReprobe: (account: SavedAccount) => Promise<SavedAccount | null>;
}

function randomId(): string {
  return `acct_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function AccountPicker({ accounts, onSelect, onAdd, onRemove, onLogout, onReprobe }: AccountPickerProps): JSX.Element {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<SavedAccount | null>(null);
  const [reprobing, setReprobing] = useState<string | null>(null);

  async function handleAdd(): Promise<void> {
    const trimmedLabel = label.trim() || 'Vercel account';
    const tokenError = validateToken(token);
    if (tokenError) { toast.push('error', tokenError); return; }

    setBusy(true);
    try {
      const profile = await probeAccount(token.trim(), trimmedLabel, randomId());
      const account: SavedAccount = {
        id: profile.id,
        label: trimmedLabel,
        token: token.trim(),
        scope: profile.scope,
        tier: profile.tier,
        plan: profile.plan,
        lastVerifiedAt: profile.lastVerifiedAt ?? Date.now()
      };
      if (profile.teamId !== undefined) account.teamId = profile.teamId;
      if (profile.teamName !== undefined) account.teamName = profile.teamName;
      if (profile.teamSlug !== undefined) account.teamSlug = profile.teamSlug;
      if (profile.projectId !== undefined) account.projectId = profile.projectId;
      if (profile.projectName !== undefined) account.projectName = profile.projectName;

      await onAdd(account);
      setLabel('');
      setToken('');
      setAdding(false);
      toast.push('success', `Added ${trimmedLabel}. ${tierLabel(account.tier)}.`);
    } catch (error) {
      toast.push('error', `Could not verify API key: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleReprobe(account: SavedAccount): Promise<void> {
    setReprobing(account.id);
    try {
      await onReprobe(account);
    } finally {
      setReprobing(null);
    }
  }

  return (
    <main className="auth-screen" id="main">
      <section className="auth-card wide" aria-labelledby="accounts-title">
        <header className="auth-header">
          <h1 id="accounts-title">Choose a Vercel account</h1>
          <p className="muted">Pick a saved account, or add a new API key. Each entry shows scope, free/paid tier, and team.</p>
        </header>

        {accounts.length === 0 ? (
          <div className="empty-state">
            <p>No saved accounts yet.</p>
            <p className="muted">Add a Vercel access token to get started. Tokens are encrypted on this device.</p>
          </div>
        ) : (
          <ul className="account-list">
            {accounts.map((account) => (
              <li key={account.id} className="account-item">
                <div className="account-main">
                  <div className="account-title">
                    <strong>{account.label}</strong>
                    <TierBadge tier={account.tier} plan={account.plan} />
                    <ScopeBadge scope={account.scope} />
                  </div>
                  <div className="account-meta muted">
                    <span>Team: {account.teamName ?? account.teamSlug ?? 'Personal / none'}</span>
                    {account.projectName ? <span>Project: {account.projectName}</span> : null}
                  </div>
                </div>
                <div className="account-actions">
                  <button type="button" className="btn btn-primary" onClick={() => onSelect(account)}>Use account</button>
                  <button type="button" className="btn btn-ghost" disabled={reprobing === account.id} onClick={() => handleReprobe(account)}>
                    {reprobing === account.id ? 'Checking...' : 'Re-check'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-danger-text" onClick={() => setRemoveTarget(account)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {!adding ? (
          <button type="button" className="btn btn-secondary btn-block" onClick={() => setAdding(true)}>Add new API key</button>
        ) : (
          <section className="add-account" aria-labelledby="add-account-title">
            <h2 id="add-account-title">Add a Vercel API key</h2>
            <label className="field">
              <span className="field-label">Label</span>
              <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Personal Hobby" autoComplete="off" />
            </label>
            <label className="field">
              <span className="field-label">Vercel access token</span>
              <input
                className="input"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="vcp_..."
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <p className="muted small">Create tokens in Vercel: Account, Settings, Tokens. Choose the narrowest scope (Full Account, Team, or Project). The value is shown once. Never paste a token you cannot revoke.</p>
            <div className="row-actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={handleAdd}>{busy ? 'Verifying...' : 'Verify and add'}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          </section>
        )}

        <button type="button" className="btn btn-ghost btn-block" onClick={onLogout}>Sign out of app</button>
      </section>

      <ConfirmDialog
        open={removeTarget !== null}
        title="Remove saved account"
        description={`Remove "${removeTarget?.label ?? ''}" from this device? This only deletes the local copy; it does not revoke the Vercel token. Revoke it in Vercel to fully disable it.`}
        confirmLabel="Remove"
        danger
        onConfirm={async () => { if (removeTarget) { await onRemove(removeTarget.id); setRemoveTarget(null); } }}
        onCancel={() => setRemoveTarget(null)}
      />
    </main>
  );
}
