import { useCallback, useEffect, useMemo, useState } from 'react';
import { Login } from './components/Login';
import { AccountPicker } from './components/AccountPicker';
import { Dashboard } from './components/Dashboard';
import { Vault, loadTheme, saveTheme, wipeLocalData, type Theme } from './lib/storage';
import { probeAccount } from './lib/scope';
import { appLogout, appMe } from './lib/session';
import type { AccountProfile, AppRole, SavedAccount } from './lib/types';

type Stage = 'login' | 'accounts' | 'dashboard';

function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  const resolved = theme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
  root.setAttribute('data-theme', resolved);
}

export function App(): JSX.Element {
  const [stage, setStage] = useState<Stage>('login');
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [selected, setSelected] = useState<SavedAccount | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [appRole, setAppRole] = useState<AppRole>('admin');

  const vault = useMemo(() => new Vault(), []);

  useEffect(() => {
    applyTheme(theme);
    saveTheme(theme);
    if (theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = (): void => applyTheme('system');
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    }
    return undefined;
  }, [theme]);

  const persistAccounts = useCallback(async (next: SavedAccount[]) => {
    setAccounts(next);
    await vault.saveAccounts(next);
  }, [vault]);

  async function handleLoginSuccess(password: string): Promise<void> {
    await vault.unlock(password);
    const loaded = await vault.loadAccounts();
    setAccounts(loaded);
    const me = await appMe();
    setAppRole(me.role);
    setStage('accounts');
  }

  async function handleSelect(account: SavedAccount): Promise<void> {
    try {
      const result = await probeAccount(account.token, account.label, account.id);
      setSelected(account);
      setProfile(result);
      setStage('dashboard');
    } catch (error) {
      const fallback: AccountProfile = {
        id: account.id,
        label: account.label,
        scope: account.scope,
        tier: account.tier,
        plan: account.plan,
        capabilities: {
          canReadUser: false, canListTeams: false, canReadTeam: false, canCreateProjects: false,
          canUpdateProjects: false, canDeleteProjects: false, canDeploy: false, canReadBilling: false,
          canManageTeam: false, canManageDomains: false, canManageEnv: false, canMintTokens: false,
          notes: ['Live verification failed; showing last saved info.']
        }
      };
      if (account.teamId !== undefined) fallback.teamId = account.teamId;
      if (account.teamName !== undefined) fallback.teamName = account.teamName;
      if (account.teamSlug !== undefined) fallback.teamSlug = account.teamSlug;
      if (account.projectId !== undefined) fallback.projectId = account.projectId;
      if (account.projectName !== undefined) fallback.projectName = account.projectName;
      if (account.lastVerifiedAt !== undefined) fallback.lastVerifiedAt = account.lastVerifiedAt;
      fallback.lastError = error instanceof Error ? error.message : 'verification failed';
      setSelected(account);
      setProfile(fallback);
      setStage('dashboard');
    }
  }

  async function handleAdd(account: SavedAccount): Promise<void> {
    const next = [...accounts.filter((a) => a.id !== account.id), account];
    await persistAccounts(next);
  }

  async function handleRemove(id: string): Promise<void> {
    const next = accounts.filter((a) => a.id !== id);
    await persistAccounts(next);
  }

  async function handleReprobe(account: SavedAccount): Promise<SavedAccount | null> {
    try {
      const result = await probeAccount(account.token, account.label, account.id);
      const updated: SavedAccount = {
        id: account.id,
        label: account.label,
        token: account.token,
        scope: result.scope,
        tier: result.tier,
        plan: result.plan,
        lastVerifiedAt: result.lastVerifiedAt ?? Date.now()
      };
      if (result.teamId !== undefined) updated.teamId = result.teamId;
      if (result.teamName !== undefined) updated.teamName = result.teamName;
      if (result.teamSlug !== undefined) updated.teamSlug = result.teamSlug;
      if (result.projectId !== undefined) updated.projectId = result.projectId;
      if (result.projectName !== undefined) updated.projectName = result.projectName;
      await persistAccounts(accounts.map((a) => (a.id === account.id ? updated : a)));
      return updated;
    } catch {
      return null;
    }
  }

  async function handleLogout(): Promise<void> {
    vault.lock();
    setSelected(null);
    setProfile(null);
    setAccounts([]);
    setStage('login');
  }

  async function handleAppLogout(): Promise<void> {
    await appLogout();
    vault.lock();
    wipeLocalData();
    setSelected(null);
    setProfile(null);
    setAccounts([]);
    setStage('login');
  }

  // Allow restoring app session on reload but require re-unlock of vault.
  useEffect(() => {
    let cancelled = false;
    appMe().then((me) => {
      if (cancelled) return;
      setAppRole(me.role);
      if (!me.loggedIn && stage !== 'login') setStage('login');
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (stage === 'login') {
    return <Login onSuccess={handleLoginSuccess} />;
  }

  if (stage === 'accounts') {
    return (
      <AccountPicker
        accounts={accounts}
        onSelect={handleSelect}
        onAdd={handleAdd}
        onRemove={handleRemove}
        onLogout={handleAppLogout}
        onReprobe={handleReprobe}
      />
    );
  }

  if (selected && profile) {
    return (
      <Dashboard
        account={selected}
        profile={profile}
        accounts={accounts}
        theme={theme}
        onThemeChange={setTheme}
        onSwitchAccount={() => setStage('accounts')}
        onRemoveAccount={handleRemove}
        onLogout={handleLogout}
        appRole={appRole}
      />
    );
  }

  return <Login onSuccess={handleLoginSuccess} />;
}
