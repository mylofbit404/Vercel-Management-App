import { scopeLabel } from '../lib/scope';
import { TierBadge } from './ScopeBadge';
import type { AccountProfile, AppRole } from '../lib/types';

export type DashboardView = 'overview' | 'projects' | 'add-project' | 'deployments' | 'domains' | 'account' | 'settings';

const NAV: { id: DashboardView; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'projects', label: 'Projects' },
  { id: 'add-project', label: 'Add / bulk import' },
  { id: 'deployments', label: 'Deployments' },
  { id: 'domains', label: 'Public domains' },
  { id: 'account', label: 'Account and team' },
  { id: 'settings', label: 'Settings' }
];

interface SidebarProps {
  view: DashboardView;
  onNavigate: (view: DashboardView) => void;
  profile: AccountProfile;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  appRole?: AppRole;
}

export function Sidebar({ view, onNavigate, profile, mobileOpen, onCloseMobile, appRole = 'admin' }: SidebarProps): JSX.Element {
  const canMutate = appRole !== 'viewer';
  return (
    <nav className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`} aria-label="Primary">
      <div className="sidebar-account">
        <div className="sidebar-account-title">{profile.label}</div>
        <div className="sidebar-account-meta muted">
          {profile.teamName ? `Team: ${profile.teamName}` : 'Personal'}
        </div>
        <div className="sidebar-account-badges">
          <TierBadge tier={profile.tier} plan={profile.plan} />
          <span className="badge badge-scope">{scopeLabel(profile.scope)}</span>
        </div>
      </div>
      <ul className="nav-list">
        {NAV.map((item) => {
          const disabled = item.id === 'add-project' && (!profile.capabilities.canCreateProjects || !canMutate);
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`nav-item ${view === item.id ? 'nav-item-active' : ''}`}
                aria-current={view === item.id ? 'page' : undefined}
                disabled={disabled}
                title={disabled ? 'This token scope cannot create projects' : undefined}
                onClick={() => { onNavigate(item.id); onCloseMobile(); }}
              >
                {item.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
