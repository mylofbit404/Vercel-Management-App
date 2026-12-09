import { planLabel, scopeLabel, tierLabel } from '../lib/scope';
import type { Plan, Tier, TokenScope } from '../lib/types';

export function TierBadge({ tier, plan }: { tier: Tier; plan: Plan }): JSX.Element {
  const cls = tier === 'free' ? 'badge badge-free' : tier === 'paid' ? 'badge badge-paid' : 'badge badge-unknown';
  return (
    <span className={cls} title={`Plan: ${planLabel(plan)}`}>
      {tierLabel(tier)}{plan !== 'unknown' ? ` · ${planLabel(plan)}` : ''}
    </span>
  );
}

export function ScopeBadge({ scope }: { scope: TokenScope }): JSX.Element {
  return <span className="badge badge-scope">{scopeLabel(scope)}</span>;
}
