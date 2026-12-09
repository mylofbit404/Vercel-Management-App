import { useEffect, useState } from 'react';
import { Sidebar, type DashboardView } from './Sidebar';
import { Overview } from './Overview';
import { Projects } from './Projects';
import { AddProject } from './AddProject';
import { Deployments } from './Deployments';
import { PublicDomains } from './PublicDomains';
import { AccountView } from './AccountView';
import { SettingsView } from './SettingsView';
import { ProjectDetail } from './ProjectDetail';
import { listTeams } from '../lib/vercel';
import type { AccountProfile, AppRole, SavedAccount, VercelProject, VercelTeam } from '../lib/types';
import type { Theme } from '../lib/storage';
import { appLogout } from '../lib/session';

interface DashboardProps {
  account: SavedAccount;
  profile: AccountProfile;
  accounts: SavedAccount[];
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  onSwitchAccount: () => void;
  onRemoveAccount: (id: string) => Promise<void>;
  onLogout: () => void;
  appRole?: AppRole;
}

export function Dashboard({ account, profile, accounts, theme, onThemeChange, onSwitchAccount, onRemoveAccount, onLogout, appRole = 'admin' }: DashboardProps): JSX.Element {
  const canMutate = appRole !== 'viewer';
  const [view, setView] = useState<DashboardView>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [teams, setTeams] = useState<VercelTeam[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | undefined>(account.teamId ?? profile.teamId);

  const token = account.token;

  useEffect(() => {
    let cancelled = false;
    if (profile.scope !== 'full-account') return;
    listTeams(token).then((list) => { if (!cancelled) setTeams(list); }).catch(() => { if (!cancelled) setTeams([]); });
    return () => { cancelled = true; };
  }, [token, profile.scope]);

  function navigate(next: DashboardView): void {
    setOpenProjectId(null);
    setView(next);
  }

  async function handleLogout(): Promise<void> {
    await appLogout();
    onLogout();
  }

  const teamId = profile.scope === 'project' ? undefined : activeTeamId;

  return (
    <div className="app-shell">
      <header className="topbar">
        <button type="button" className="btn btn-ghost menu-toggle" aria-label={mobileOpen ? 'Close menu' : 'Open menu'} aria-expanded={mobileOpen} onClick={() => setMobileOpen((v) => !v)}>
          {mobileOpen ? 'Close' : 'Menu'}
        </button>
        <span className="topbar-title">Vercel Management App</span>
        <button type="button" className="btn btn-ghost" onClick={onSwitchAccount}>Switch account</button>
      </header>

      <div className="app-body">
        <Sidebar view={view} onNavigate={navigate} profile={profile} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} appRole={appRole} />

        <main className="content" id="main">
          {profile.scope === 'full-account' && teams.length > 0 && view !== 'settings' ? (
            <div className="team-switcher">
              <label className="field inline">
                <span className="field-label">Team</span>
                <select className="input" value={activeTeamId ?? ''} onChange={(e) => setActiveTeamId(e.target.value || undefined)}>
                  <option value="">Personal</option>
                  {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </label>
            </div>
          ) : null}

          {openProjectId ? (
            <ProjectDetail
              profile={profile}
              token={token}
              teamId={teamId}
              projectId={openProjectId}
              onBack={() => setOpenProjectId(null)}
              onDeleted={() => { setOpenProjectId(null); setView('projects'); }}
            />
          ) : (
            <>
              {view === 'overview' ? <Overview profile={profile} token={token} teamId={teamId} /> : null}
              {view === 'projects' ? <Projects profile={profile} token={token} teamId={teamId} onOpen={(p: VercelProject) => setOpenProjectId(p.id)} onOpenLogs={(id: string) => setOpenProjectId(id)} /> : null}
              {view === 'add-project' && canMutate ? <AddProject profile={profile} token={token} teamId={teamId} onCreated={(id) => { setOpenProjectId(id); setView('projects'); }} /> : null}
              {view === 'deployments' ? <Deployments profile={profile} token={token} teamId={teamId} /> : null}
              {view === 'domains' ? <PublicDomains profile={profile} token={token} teamId={teamId} /> : null}
              {view === 'account' ? <AccountView profile={profile} token={token} /> : null}
              {view === 'settings' ? (
                <SettingsView
                  accounts={accounts}
                  activeAccountId={account.id}
                  theme={theme}
                  onThemeChange={onThemeChange}
                  onRemoveAccount={onRemoveAccount}
                  onSwitchAccount={onSwitchAccount}
                  onLogout={handleLogout}
                />
              ) : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
