import { appLogout } from '../lib/session';
import { wipeLocalData, type Theme } from '../lib/storage';
import { ConfirmDialog } from './ConfirmDialog';
import { useState } from 'react';
import type { SavedAccount } from '../lib/types';

interface SettingsViewProps {
  accounts: SavedAccount[];
  activeAccountId: string;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  onRemoveAccount: (id: string) => Promise<void>;
  onSwitchAccount: () => void;
  onLogout: () => void;
}

export function SettingsView({ accounts, activeAccountId, theme, onThemeChange, onRemoveAccount, onSwitchAccount, onLogout }: SettingsViewProps): JSX.Element {
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<SavedAccount | null>(null);

  return (
    <section aria-labelledby="settings-title">
      <h1 id="settings-title">Settings</h1>

      <section className="panel">
        <h2>Appearance</h2>
        <div className="segmented" role="group" aria-label="Theme">
          {(['system', 'light', 'dark'] as const).map((option) => (
            <button key={option} type="button" className={theme === option ? 'seg-active' : ''} aria-pressed={theme === option} onClick={() => onThemeChange(option)}>
              {option === 'system' ? 'System' : option === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Saved accounts</h2>
        <p className="muted small">Stored encrypted on this device only. Removing here does not revoke the Vercel token.</p>
        <ul className="account-list">
          {accounts.map((account) => (
            <li key={account.id} className="account-item">
              <div className="account-main">
                <strong>{account.label}{account.id === activeAccountId ? ' (active)' : ''}</strong>
                <span className="muted">Team: {account.teamName ?? 'Personal / none'}</span>
              </div>
              <div className="account-actions">
                <button type="button" className="btn btn-ghost" onClick={onSwitchAccount}>Switch</button>
                <button type="button" className="btn btn-ghost btn-danger-text" onClick={() => setConfirmRemove(account)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel danger-zone">
        <h2>Data</h2>
        <div className="row-actions wrap">
          <button type="button" className="btn btn-ghost" onClick={onSwitchAccount}>Switch account</button>
          <button type="button" className="btn btn-ghost" onClick={async () => { await appLogout(); onLogout(); }}>Sign out of app</button>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmWipe(true)}>Wipe local data</button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmWipe}
        title="Wipe local data"
        description="Remove all saved accounts, the encrypted vault, salt, and theme from this device, and sign out. This cannot be undone. Your Vercel tokens on Vercel are not revoked."
        confirmLabel="Wipe"
        danger
        onConfirm={async () => { wipeLocalData(); await appLogout(); setConfirmWipe(false); onLogout(); }}
        onCancel={() => setConfirmWipe(false)}
      />

      <ConfirmDialog
        open={confirmRemove !== null}
        title="Remove saved account"
        description={`Remove "${confirmRemove?.label ?? ''}" from this device? The Vercel token itself is not revoked.`}
        confirmLabel="Remove"
        danger
        onConfirm={async () => { if (confirmRemove) await onRemoveAccount(confirmRemove.id); setConfirmRemove(null); }}
        onCancel={() => setConfirmRemove(null)}
      />
    </section>
  );
}
