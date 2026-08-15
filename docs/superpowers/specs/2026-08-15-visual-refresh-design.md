# Visual Refresh — "Ink & Parchment" — Design

**Date:** 2026-08-15
**Status:** Approved (in brainstorming; visual companion mockups confirmed by user)

## Purpose

The app is fully functional (Foundation, Capture, Q&A, thread deletion, and the
Connections inbox are all shipped) but visually minimal: system-ui font,
neutral grays, one sparing accent color, no spacing/type scale, and a
literally-unstyled login page. This pass gives the app a deliberate,
cohesive visual identity — "warm & editorial," evoking a well-loved personal
notebook rather than a generic SaaS dashboard — without touching any
business logic, data model, or API surface.

## Scope

**In scope** — apply the new design tokens and restyle:
- `/login`
- App shell (`TabBar`, sidebar/bottom-bar layout)
- `/` (Ask): thread history sidebar, message bubbles, composer, mode toggle
- `/connections` (Connections inbox cards)

**Out of scope:**
- `/graph` — the `NodesList` component is an explicitly interim placeholder
  ("the visual graph arrives in Plan 4"); it is **not** getting a bespoke
  redesign in this pass. It still automatically inherits the new base tokens
  (background, text color, font, spacing unit) since those are set at the
  `:root`/`body` level and cascade to every page — so it won't look starkly
  broken next to the restyled shell, it just isn't a deliberate design target.
- Dark mode — staying light-only for now, per explicit decision. `:root {
  color-scheme: light dark }` will be narrowed to `light` so the OS dark
  preference doesn't fight the warm palette with unstyled dark-mode browser
  defaults.
- Any new components, routes, or behavior changes. Pure CSS/JSX styling.

## Design tokens

Expressed as CSS custom properties on `:root` in `globals.css`, so every
component reads from the same source instead of hardcoded values.

**Color**
| Token | Value | Use |
|---|---|---|
| `--bg` | `#f7f1e6` | Page background |
| `--surface` | `#efe6d6` | Cards, sidebar, secondary surfaces |
| `--surface-hover` | `#e3d3b8` | Hover/active state on surface |
| `--ink` | `#2b2620` | Primary text |
| `--ink-subtle` | `#6b6154` | Secondary/meta text |
| `--accent` | `#b5502f` | Primary actions, active states, user message bubbles |
| `--accent-contrast` | `#fdf6ec` | Text/icons on `--accent` |
| `--border` | `#ddd0ba` | Hairline borders |
| `--danger` | `#b5502f` at 18% opacity (existing thread-delete hover reuses accent tint rather than introducing a separate red) |

**Type**
- Headings: `'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif`
  — page titles at 28px (italic), section headings at 20px.
- Everything functional (body copy, buttons, inputs, labels, message bubbles):
  `system-ui, sans-serif` — 15px body, 13px subtle/meta text. Kept sans for
  legibility at small sizes on phone; the serif is reserved for headings so it
  reads as an accent, not a readability tax.

**Shape & spacing**
- 8px base spacing unit.
- 8px radius on buttons/inputs; 10–12px on cards and message bubbles.
- 1px hairline borders in `--border`; no drop shadows — flat, paper-like,
  not a floating-card look.

## Per-surface notes

- **Login** (`src/app/login/page.tsx`): currently 100% inline `style={{}}`
  with zero CSS classes. This gets converted to real classes (`.login-page`,
  `.login-card`, etc.) in `globals.css`, using the italic serif wordmark,
  bordered input, and solid accent button shown in the confirmed mockup.
- **Shell/TabBar** (`src/app/(app)/layout.tsx`, `TabBar` component,
  `.tabbar`/`.tab` classes): active tab gets `--surface-hover` background +
  `--accent`-tinted text (matching the mockup) instead of the current flat
  gray highlight.
- **ChatView** (`.threads`, `.thread`, `.msg.user`/`.msg.assistant`,
  `.composer`): user bubbles move from the current flat indigo to `--accent`;
  assistant bubbles to `--surface`; composer/input borders to `--border`;
  send button to `--accent`. Thread-delete "×" hover keeps its red-ish tint
  but sourced from `--accent` rather than a separate hardcoded red, since
  the palette's accent already reads as "warm warning" at higher opacity.
- **ConnectionsInbox** (`.suggestions`, `.suggestion`, `.suggestion-actions`):
  cards move to `--surface` on `--bg`, Explore button uses `--accent`
  (primary action), Dismiss stays neutral/outlined.
- **Global** (`body`, `:root`): base font stack, `--bg`, `--ink` applied so
  `/graph`'s `NodesList` — untouched otherwise — still looks like part of
  the same app.

## Testing

This is a CSS/JSX-only visual change with no new logic, so the existing
Vitest suite (79 tests, none of which touch styling) should stay green
untouched. Verification is manual: run the dev server, visually check each
in-scope page in the browser (the same approach already used earlier this
session to confirm the Connections inbox and delete-thread features
against the live app). No new automated tests are being added for this
pass, consistent with the project's existing convention of not testing
React components/CSS.

## Non-goals (explicitly deferred)

- Dark mode variant of Ink & Parchment.
- Any redesign of `/graph`'s actual layout (it's due for a structural
  rebuild, not a restyle, in the future Plan 4 work).
- Icons/illustration — this pass is type + color + spacing only, no new
  visual assets.
