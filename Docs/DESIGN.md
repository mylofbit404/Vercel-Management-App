# Design

AntiSlop. Not generic AI output.

## Design Read

A calm, restrained operations console for a trusted admin tool. Neutral slate chrome with one deliberate accent; dense-but-readable information; mobile-first; light and dark; no gradients, glass, glow, decorative icons, fake data, or marketing slop. Identity motif: a thin accent left bar on emphasized panels (scope banner, danger zone uses danger color) and tabular `dl` key/value rows. Real Vercel data only; honest empty/unknown states.

## Dials

- ENERGY: 1 (calm, precise; Linear/GOV.UK register)
- RHYTHM: 2 (consistent spacing with sectional breaks; varied stat/card density)
- MOTION: 2 (**purposeful animation + rich layout**; `@keyframes` entrance/slide/pop/slide-in; hover lift; focus; sidebar/toast/dialog; no endless loops; no slop; **`prefers-reduced-motion` disables**; stable layout). User requested richer UI + animation.

## Palette (max 2-3 core + 1 accent; WCAG AA verified)

- Core: `#0a0a0a` text / `#fafafa` bg / `#ffffff` surface / `#f0f0f0` surface-2 / `#d4d4d4` border (light)
- Core dark: `#fafafa` / `#0a0a0a` / `#141414` / `#1f1f1f` / `#2a2a2a`
- Muted: `#525252` light / `#a3a3a3` dark
- **Accent: emerald `#047857` light / `#10b981` dark** (not blue-purple; not Vercel black-clone; contrast >=4.5)
- Semantic: danger `#b91c1c` light / `#f87171` dark; status badges (ready/building/error/canceled); tier badges free/paid/unknown
- Focus ring accent, 3px, `focus-visible`

## Type

System UI sans; mono for ids/urls/tokens-names; fluid `clamp()` h1; no huge tracked uppercase; no monospace-everything; no fixed-px-only scaling; readable at 200% zoom; min tap 44px.

## Layout

Mobile-first; breakpoint ~820px; grid `auto-fit/minmax`; no fixed-width children; no horizontal overflow; collapsible labelled mobile menu; sticky compact topbar; content reflows; panels/cards vary; no 12-col forcing; no bento; no template FAQ/testimonials; no fake stats (real numbers or none).

## Components

Buttons real; forms labelled; `ConfirmDialog` (Esc, backdrop, focus, `role=dialog`, `aria-modal`, type-to-confirm); toast `aria-live`; `aria-current`, `aria-pressed`, `aria-expanded`, `role=tab`, `aria-labelledby`; segmented controls; capability `[on]/[off]` (not color-only); badges only when informative; no emoji; no em dash; no arrows on every button; no left-stripe decoration except accent bar with meaning.

## States

Every async view: **loading**, **empty**, **error** (cause + next action); disabled reasons (`title`); honest `unknown`. No filler feeds. Real content only.

## Accessibility

WCAG AA contrast; keyboard; visible focus; no removed outlines; labels; skip-link; `noscript`; `prefers-reduced-motion`; semantic HTML; no color-only signals; mobile keyboard; no clipping.

## Anti-slop

No em dash. No emoji. No fake content. No navbar to nowhere. No non-functional controls. No "AI" branding slop. No vulnerabilities theater.

## v1.8.0 update

- Motion: staggered entrances on every card/section/sidebar item, hover lift/shine, eye pop, error shake; Public domains top cards count up and replay entrances on Refresh. All disabled under `prefers-reduced-motion`; touch devices get no hover transforms.
- Breakpoints: phone single-column (<=820px sidebar overlay), tablet 821-1100px (narrower sidebar, two-column grids), desktop >1100px. Verified at 390/768/1024/1440 with no horizontal overflow.
