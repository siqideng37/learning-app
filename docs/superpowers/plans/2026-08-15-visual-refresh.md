# Visual Refresh ("Ink & Parchment") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the app a deliberate "warm & editorial" visual identity (Ink & Parchment: cream backgrounds, ink-brown text, rust-terracotta accent, serif headings over sans-serif body text) across Login, the app shell/tab bar, the Ask/chat flow, and the Connections inbox — pure CSS/JSX styling, zero behavior change.

**Architecture:** Define the palette/type/spacing values once as CSS custom properties on `:root` in `globals.css`, then apply them surface-by-surface by rewriting each surface's existing CSS rules to reference the tokens instead of their current hardcoded grays/indigo. Only one file needs a JSX change (`src/app/login/page.tsx`, which currently has zero CSS classes — everything is inline `style={{}}`); every other surface already has the class names it needs and only its CSS rules change.

**Tech Stack:** Next.js (App Router) + plain CSS (no CSS-in-JS, no Tailwind) in `src/app/globals.css`.

**Spec:** `docs/superpowers/specs/2026-08-15-visual-refresh-design.md`

## Global Constraints

- Color tokens (exact hex values, from the spec): `--bg #f7f1e6`, `--surface #efe6d6`, `--surface-hover #e3d3b8`, `--ink #2b2620`, `--ink-subtle #6b6154`, `--accent #b5502f`, `--accent-contrast #fdf6ec`, `--border #ddd0ba`.
- Heading font: `'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif`. Body/functional font: `system-ui, sans-serif`.
- Spacing unit 8px; radius 8px on buttons/inputs, 10–12px on cards/bubbles; 1px hairline borders in `--border`; **no drop shadows** anywhere (flat, paper-like).
- `:root { color-scheme: light dark; }` becomes `color-scheme: light;` — dark mode is explicitly out of scope for this pass.
- `src/app/(app)/graph/page.tsx` and `src/components/NodesList.tsx` get **no bespoke redesign** — don't touch their JSX or their page-specific classes (`.nodes`, `.node-search`, `.node-rows`, `.node-detail`). They will still visually shift somewhat because they share two utility classes (`.chip`, `.badge`) with in-scope surfaces (Task 6) and inherit the new global `body`/`h1`-`h3` rules (Task 1) — that's expected and matches the spec ("free cascade... won't look starkly broken"), not scope creep.
- No new automated tests. Verification per task is: `npx tsc --noEmit` (must stay clean), `npm test` (must stay at 79 passing), and a manual look at the running dev server. This matches the project's existing convention of not testing CSS/React components.
- Every task ends with a commit on the current branch (`feature/language-delete-connections`) — do not create new branches per task, do not push.

---

### Task 1: Design tokens + global base typography

**Files:**
- Modify: `src/app/globals.css:1-3` (the `:root`, `*`, and `body` rules at the top of the file)

**Interfaces:**
- Consumes: nothing (this is the foundation).
- Produces: CSS custom properties (`--bg`, `--surface`, `--surface-hover`, `--ink`, `--ink-subtle`, `--accent`, `--accent-contrast`, `--border`, `--font-serif`, `--font-sans`, `--radius-sm`, `--radius-md`) that every later task references by name. Also a global `h1, h2, h3` rule (serif, `--ink`; `h1` italic 28px, `h2` 20px, `h3` inherits size) that every page's existing `<h1>`/`<h2>`/`<h3>` tags pick up automatically — later tasks should NOT redeclare `font-family`/`color` on headings, only size/margin overrides where needed.

- [ ] **Step 1: Replace the top of `globals.css`**

Replace:
```css
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; }
```

With:
```css
:root {
  color-scheme: light;
  --bg: #f7f1e6;
  --surface: #efe6d6;
  --surface-hover: #e3d3b8;
  --ink: #2b2620;
  --ink-subtle: #6b6154;
  --accent: #b5502f;
  --accent-contrast: #fdf6ec;
  --border: #ddd0ba;
  --font-serif: 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif;
  --font-sans: system-ui, sans-serif;
  --radius-sm: 8px;
  --radius-md: 12px;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: var(--font-sans); background: var(--bg); color: var(--ink); }
h1, h2, h3 { font-family: var(--font-serif); color: var(--ink); margin: 0 0 8px; font-weight: 600; }
h1 { font-size: 28px; font-style: italic; }
h2 { font-size: 20px; font-style: normal; }
p { margin: 0 0 8px; }
```

- [ ] **Step 2: Verify no type errors**

Run: `npx tsc --noEmit`
Expected: no output (clean).

- [ ] **Step 3: Verify the existing suite is untouched**

Run: `npm test`
Expected: `Test Files 21 passed (21)`, `Tests 79 passed (79)`.

- [ ] **Step 4: Manual check**

Run `npm run dev`, open `http://localhost:3000` in a browser (log in if needed). Confirm the page background is now warm cream, not stark white/OS default, and body text renders in the sans font. It's fine if buttons/other elements still look like the old gray theme — later tasks fix those.

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css
git commit -m "style: add Ink & Parchment design tokens and base typography"
```

---

### Task 2: Login page

**Files:**
- Modify: `src/app/login/page.tsx` (replace inline `style={{}}` with class names)
- Modify: `src/app/globals.css` (append new `.login-*` rules)

**Interfaces:**
- Consumes: `--bg`, `--ink`, `--ink-subtle`, `--accent`, `--accent-contrast`, `--border`, `--font-sans`, `--radius-sm` from Task 1; the global `h1` rule from Task 1 (the page title is an `<h1>`, so it inherits serif/italic/color for free — do not redeclare those on `.login-title`).
- Produces: `.login-page`, `.login-card`, `.login-title`, `.login-subtitle`, `.login-label`, `.login-input`, `.login-button` — used only by this page, no other task depends on them.

- [ ] **Step 1: Rewrite `src/app/login/page.tsx`**

```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(false);
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) router.replace("/");
    else setError(true);
  }

  return (
    <main className="login-page">
      <div className="login-card">
        <h1 className="login-title">Knowledge Graph</h1>
        <p className="login-subtitle">Sign in to keep learning</p>
        <form onSubmit={submit}>
          <label className="login-label" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="login-input"
            autoFocus
          />
          <button type="submit" className="login-button">Enter</button>
          {error && <p className="error">Wrong password.</p>}
        </form>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Append login styles to `globals.css`**

```css
.login-page { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; }
.login-card { width: 100%; max-width: 300px; }
.login-title { font-size: 28px; margin: 0 0 4px; }
.login-subtitle { font-family: var(--font-sans); font-style: normal; font-size: 13px; color: var(--ink-subtle); margin: 0 0 22px; }
.login-label { display: block; font-family: var(--font-sans); font-size: 13px; color: var(--ink); margin-bottom: 6px; }
.login-input { width: 100%; padding: 11px 13px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: #fffdf9; color: var(--ink); font: inherit; margin-bottom: 14px; }
.login-button { width: 100%; padding: 11px; border-radius: var(--radius-sm); border: none; background: var(--accent); color: var(--accent-contrast); font-family: var(--font-sans); font-size: 14px; font-weight: 600; cursor: pointer; }
```

- [ ] **Step 3: Verify no type errors**

Run: `npx tsc --noEmit`
Expected: no output (clean).

- [ ] **Step 4: Verify the existing suite is untouched**

Run: `npm test`
Expected: `Tests 79 passed (79)`.

- [ ] **Step 5: Manual check**

Open `http://localhost:3000/login` (log out first via the app, or open in a private/incognito window). Confirm it matches the confirmed mockup: italic serif "Knowledge Graph" title, cream background, bordered password input, solid rust-colored "Enter" button. Type a wrong password and confirm the error message still shows (now styled via `.error`, defined in Task 6 — it's fine if it's still the old crimson color until then).

- [ ] **Step 6: Commit**

```bash
git add src/app/login/page.tsx src/app/globals.css
git commit -m "style: restyle login page with Ink & Parchment tokens"
```

---

### Task 3: App shell + tab bar

**Files:**
- Modify: `src/app/globals.css` (rewrite `.shell`, `.content`, `.tabbar`, `.tab`, `.tab.active` and their `@media (min-width: 800px)` block)

**Interfaces:**
- Consumes: `--surface`, `--surface-hover`, `--ink-subtle`, `--accent`, `--border`, `--font-sans`, `--radius-sm` from Task 1.
- Produces: nothing new consumed elsewhere — `TabBar.tsx` already emits these class names unchanged (verified: it only toggles between `"tab"` and `"tab active"`, no JSX edit needed).

- [ ] **Step 1: Replace the shell/tabbar block in `globals.css`**

Replace:
```css
.shell { display: flex; flex-direction: column; min-height: 100vh; }
.content { flex: 1; padding: 16px; }
.tabbar {
  display: flex; gap: 4px; padding: 8px;
  border-top: 1px solid rgba(128,128,128,0.3);
  position: sticky; bottom: 0; background: Canvas;
}
.tab { flex: 1; text-align: center; padding: 10px; text-decoration: none;
  border-radius: 8px; color: inherit; }
.tab.active { background: rgba(128,128,128,0.18); font-weight: 600; }
@media (min-width: 800px) {
  .shell { flex-direction: row-reverse; }
  .content { padding: 32px; }
  .tabbar { flex-direction: column; border-top: none;
    border-right: 1px solid rgba(128,128,128,0.3);
    position: sticky; top: 0; height: 100vh; width: 200px; }
  .tab { flex: none; text-align: left; }
}
```

With:
```css
.shell { display: flex; flex-direction: column; min-height: 100vh; }
.content { flex: 1; padding: 16px; }
.tabbar {
  display: flex; gap: 4px; padding: 8px;
  border-top: 1px solid var(--border);
  position: sticky; bottom: 0; background: var(--surface);
}
.tab { flex: 1; text-align: center; padding: 10px; text-decoration: none;
  border-radius: var(--radius-sm); color: var(--ink-subtle); font-family: var(--font-sans); }
.tab.active { background: var(--surface-hover); color: var(--accent); font-weight: 600; }
@media (min-width: 800px) {
  .shell { flex-direction: row-reverse; }
  .content { padding: 32px; }
  .tabbar { flex-direction: column; border-top: none;
    border-right: 1px solid var(--border);
    position: sticky; top: 0; height: 100vh; width: 200px; }
  .tab { flex: none; text-align: left; }
}
```

- [ ] **Step 2: Verify no type errors**

Run: `npx tsc --noEmit`
Expected: no output (clean).

- [ ] **Step 3: Verify the existing suite is untouched**

Run: `npm test`
Expected: `Tests 79 passed (79)`.

- [ ] **Step 4: Manual check**

Log in, view any in-app page on a desktop-width window (≥800px) and confirm the sidebar is now cream-toned with the active tab highlighted in a warm tan background + rust text. Shrink the window below 640px (or check on phone) and confirm the tab bar still sits correctly at the bottom.

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css
git commit -m "style: restyle app shell and tab bar with Ink & Parchment tokens"
```

---

### Task 4: Ask/chat flow (thread list, messages, composer, mode toggle)

**Files:**
- Modify: `src/app/globals.css` (rewrite `.chat`, `.threads` and its descendants, `.conversation`, `.messages`, `.msg` and its variants, `.composer` and its descendants, `.mode-toggle` and its descendants, and the `@media (max-width: 640px)` block)

**Interfaces:**
- Consumes: `--surface`, `--surface-hover`, `--ink`, `--ink-subtle`, `--accent`, `--accent-contrast`, `--border`, `--font-sans`, `--radius-sm`, `--radius-md` from Task 1.
- Produces: nothing new consumed elsewhere — `ChatView.tsx` and `ThreadHistory.tsx` already emit all of these class names unchanged, no JSX edits in this task.

- [ ] **Step 1: Replace the chat/thread/message/composer block in `globals.css`**

Replace:
```css
.chat { display: flex; gap: 16px; align-items: flex-start; }
.threads { width: 200px; flex: none; }
.threads .new-thread { width: 100%; padding: 8px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); background: transparent; color: inherit; cursor: pointer; }
.threads ul { list-style: none; padding: 0; margin: 8px 0 0; }
.threads .thread-row { display: flex; align-items: center; gap: 2px; }
.threads .thread { flex: 1; min-width: 0; text-align: left; padding: 8px; border: none; background: transparent; color: inherit; border-radius: 8px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.threads .thread.active { background: rgba(128,128,128,0.18); font-weight: 600; }
.threads .thread-delete { flex: none; width: 24px; height: 24px; padding: 0; border: none; background: transparent; color: inherit; opacity: 0.5; border-radius: 6px; cursor: pointer; font-size: 14px; line-height: 1; }
.threads .thread-delete:hover { opacity: 1; background: rgba(220,38,38,0.18); }
.conversation { flex: 1; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.messages { display: flex; flex-direction: column; gap: 10px; }
.msg { padding: 10px 12px; border-radius: 10px; white-space: pre-wrap; max-width: 80%; }
.msg.user { align-self: flex-end; background: #4f46e5; color: white; }
.msg.assistant { align-self: flex-start; background: rgba(128,128,128,0.12); }
.msg.capture-note { align-self: stretch; max-width: 100%; background: transparent; padding: 0; }
.composer { display: flex; flex-direction: column; gap: 8px; }
.composer textarea { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); font: inherit; background: Canvas; color: inherit; }
.composer .send { align-self: flex-start; padding: 8px 16px; border-radius: 8px; border: none; background: #4f46e5; color: white; cursor: pointer; }
.composer .send:disabled { opacity: 0.6; cursor: default; }
@media (max-width: 640px) {
  .chat { flex-direction: column; }
  .threads { width: 100%; }
}
```

With:
```css
.chat { display: flex; gap: 16px; align-items: flex-start; }
.threads { width: 200px; flex: none; }
.threads .new-thread { width: 100%; padding: 8px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: transparent; color: var(--ink); cursor: pointer; font-family: var(--font-sans); }
.threads ul { list-style: none; padding: 0; margin: 8px 0 0; }
.threads .thread-row { display: flex; align-items: center; gap: 2px; }
.threads .thread { flex: 1; min-width: 0; text-align: left; padding: 8px; border: none; background: transparent; color: var(--ink-subtle); border-radius: var(--radius-sm); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-sans); }
.threads .thread.active { background: var(--surface-hover); color: var(--ink); font-weight: 600; }
.threads .thread-delete { flex: none; width: 24px; height: 24px; padding: 0; border: none; background: transparent; color: var(--ink-subtle); opacity: 0.6; border-radius: 6px; cursor: pointer; font-size: 14px; line-height: 1; }
.threads .thread-delete:hover { opacity: 1; background: rgba(181,80,47,0.18); color: var(--accent); }
.conversation { flex: 1; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.messages { display: flex; flex-direction: column; gap: 10px; }
.msg { padding: 10px 13px; border-radius: var(--radius-md); white-space: pre-wrap; max-width: 80%; font-family: var(--font-sans); font-size: 15px; }
.msg.user { align-self: flex-end; background: var(--accent); color: var(--accent-contrast); border-radius: var(--radius-md) var(--radius-md) 2px var(--radius-md); }
.msg.assistant { align-self: flex-start; background: var(--surface); color: var(--ink); border-radius: var(--radius-md) var(--radius-md) var(--radius-md) 2px; }
.msg.capture-note { align-self: stretch; max-width: 100%; background: transparent; padding: 0; }
.composer { display: flex; flex-direction: column; gap: 8px; }
.composer textarea { width: 100%; padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border); font: inherit; background: #fffdf9; color: var(--ink); }
.composer .send { align-self: flex-start; padding: 8px 16px; border-radius: var(--radius-sm); border: none; background: var(--accent); color: var(--accent-contrast); cursor: pointer; font-family: var(--font-sans); }
.composer .send:disabled { opacity: 0.6; cursor: default; }
@media (max-width: 640px) {
  .chat { flex-direction: column; }
  .threads { width: 100%; }
}
```

Note: `.mode-toggle` rules are NOT in this block — they currently live right after `.tabbar`'s media query in the file, next to `.capture`. Leave them for Task 6, where they're grouped with the rest of the Capture flow's styling.

- [ ] **Step 2: Verify no type errors**

Run: `npx tsc --noEmit`
Expected: no output (clean).

- [ ] **Step 3: Verify the existing suite is untouched**

Run: `npm test`
Expected: `Tests 79 passed (79)`.

- [ ] **Step 4: Manual check**

Open the Ask tab, start or open a thread with a few messages. Confirm: your own messages are rust-colored bubbles with cream text, assistant replies are tan/surface bubbles, the thread list's active item has a warm highlight, and the thread-delete "×" turns rust-tinted on hover (not the old red).

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css
git commit -m "style: restyle Ask/chat flow with Ink & Parchment tokens"
```

---

### Task 5: Connections inbox

**Files:**
- Modify: `src/app/globals.css` (rewrite `.suggestions`, `.suggestion`, `.suggestion p`, `.suggestion-actions` and its descendants)

**Interfaces:**
- Consumes: `--surface`, `--border`, `--ink`, `--ink-subtle`, `--accent`, `--font-sans`, `--radius-sm` from Task 1.
- Produces: nothing new consumed elsewhere — `ConnectionsInbox.tsx` already emits all of these class names unchanged, no JSX edits in this task.

- [ ] **Step 1: Replace the suggestions block in `globals.css`**

Replace:
```css
.suggestions { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; max-width: 640px; }
.suggestion { padding: 12px; border-radius: 8px; background: rgba(128,128,128,0.08); }
.suggestion p { margin: 0 0 8px; }
.suggestion-actions { display: flex; gap: 8px; }
.suggestion-actions button { padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); background: transparent; color: inherit; cursor: pointer; }
.suggestion-actions button:first-child { border-color: #4f46e5; color: #4f46e5; }
```

With:
```css
.suggestions { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; max-width: 640px; }
.suggestion { padding: 12px; border-radius: var(--radius-sm); background: var(--surface); border: 1px solid var(--border); }
.suggestion p { margin: 0 0 8px; font-family: var(--font-sans); font-size: 15px; color: var(--ink); }
.suggestion-actions { display: flex; gap: 8px; }
.suggestion-actions button { padding: 6px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: transparent; color: var(--ink-subtle); cursor: pointer; font-family: var(--font-sans); }
.suggestion-actions button:first-child { border-color: var(--accent); color: var(--accent); font-weight: 600; }
```

- [ ] **Step 2: Verify no type errors**

Run: `npx tsc --noEmit`
Expected: no output (clean).

- [ ] **Step 3: Verify the existing suite is untouched**

Run: `npm test`
Expected: `Tests 79 passed (79)`.

- [ ] **Step 4: Manual check**

Open the Connections tab (with at least one pending suggestion — the app already has a few real ones from earlier dev data). Confirm cards are cream/tan with a hairline border, and the "Explore" button reads in rust/accent color while "Dismiss" stays neutral.

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css
git commit -m "style: restyle Connections inbox with Ink & Parchment tokens"
```

---

### Task 6: Capture flow + shared utility classes (chip, badge, subtle, error, mode-toggle)

**Files:**
- Modify: `src/app/globals.css` (rewrite `.mode-toggle` and descendants, `.capture` and descendants, `.results` and descendants, `.chip`, `.chip.plane-language`, `.connections`, `.error`, `.subtle`, `.badge`)

**Interfaces:**
- Consumes: `--surface`, `--surface-hover`, `--border`, `--ink`, `--ink-subtle`, `--accent`, `--accent-contrast`, `--font-sans`, `--radius-sm` from Task 1.
- Produces: nothing new consumed elsewhere — `ChatView.tsx` (mode toggle), `CaptureResults.tsx` (`.results`, `.chip`, `.connections`), and `NodesList.tsx` (`.chip`, `.badge` only, per the Global Constraints note above) already emit all of these class names unchanged, no JSX edits in this task.

- [ ] **Step 1: Replace the mode-toggle/capture/results/chip/badge/subtle/error block in `globals.css`**

Replace:
```css
.mode-toggle { display: flex; gap: 4px; }
.mode-toggle button { padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); background: transparent; color: inherit; cursor: pointer; }
.mode-toggle button.on { background: rgba(128,128,128,0.2); font-weight: 600; }
.capture { display: flex; flex-direction: column; gap: 8px; max-width: 640px; }
.capture textarea { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); font: inherit; background: Canvas; color: inherit; }
.capture .submit { align-self: flex-start; padding: 8px 16px; border-radius: 8px; border: none; background: #4f46e5; color: white; cursor: pointer; }
.capture .submit:disabled { opacity: 0.6; cursor: default; }
.results { margin-top: 12px; padding: 12px; border-radius: 8px; background: rgba(128,128,128,0.08); }
.results .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.chip { padding: 3px 8px; border-radius: 999px; font-size: 13px; background: rgba(128,128,128,0.15); }
.chip.plane-language { background: rgba(79,70,229,0.18); }
.connections { margin: 8px 0 0; padding-left: 18px; }
.error { color: crimson; }
.subtle { opacity: 0.7; }
```

With:
```css
.mode-toggle { display: flex; gap: 4px; }
.mode-toggle button { padding: 6px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: transparent; color: var(--ink-subtle); cursor: pointer; font-family: var(--font-sans); }
.mode-toggle button.on { background: var(--surface-hover); color: var(--ink); font-weight: 600; }
.capture { display: flex; flex-direction: column; gap: 8px; max-width: 640px; }
.capture textarea { width: 100%; padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border); font: inherit; background: #fffdf9; color: var(--ink); }
.capture .submit { align-self: flex-start; padding: 8px 16px; border-radius: var(--radius-sm); border: none; background: var(--accent); color: var(--accent-contrast); cursor: pointer; font-family: var(--font-sans); }
.capture .submit:disabled { opacity: 0.6; cursor: default; }
.results { margin-top: 12px; padding: 12px; border-radius: var(--radius-sm); background: var(--surface); border: 1px solid var(--border); }
.results .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.chip { padding: 3px 8px; border-radius: 999px; font-size: 13px; background: var(--surface-hover); color: var(--ink); font-family: var(--font-sans); }
.chip.plane-language { background: rgba(181,80,47,0.18); color: var(--accent); }
.connections { margin: 8px 0 0; padding-left: 18px; font-family: var(--font-sans); color: var(--ink); }
.error { color: #a13e1f; font-family: var(--font-sans); }
.subtle { color: var(--ink-subtle); }
```

`.badge` is defined elsewhere in the file (next to `.node-detail`), not in this block — update it in place:

Replace:
```css
.badge { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: rgba(79,70,229,0.25); margin-left: 6px; }
```

With:
```css
.badge { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: rgba(181,80,47,0.2); color: var(--accent); margin-left: 6px; font-family: var(--font-sans); }
```

- [ ] **Step 2: Verify no type errors**

Run: `npx tsc --noEmit`
Expected: no output (clean).

- [ ] **Step 3: Verify the existing suite is untouched**

Run: `npm test`
Expected: `Tests 79 passed (79)`.

- [ ] **Step 4: Manual check**

On the Ask tab, switch to "Capture" mode, paste in some text, and submit. Confirm the mode toggle, textarea, and submit button all read in the new palette, and the resulting chips (new entity tags) are warm-toned. Then open the Graph tab and confirm it still renders sanely — background/text are now warm-toned (from Task 1's global rules) and any chips shown in the node detail panel match Task 6's new chip color; the rest of that page (search box, node list, detail panel background) is untouched and still uses the old neutral gray, which is expected (see Global Constraints).

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css
git commit -m "style: restyle capture flow and shared chip/badge/error/subtle utilities"
```

---

### Task 7: Full-app verification pass

**Files:** none (verification only, no code changes expected)

**Interfaces:**
- Consumes: the complete restyled app from Tasks 1–6.
- Produces: nothing — this is the final sign-off task.

- [ ] **Step 1: Run the full automated check**

Run: `npx tsc --noEmit`
Expected: no output (clean).

Run: `npm test`
Expected: `Test Files 21 passed (21)`, `Tests 79 passed (79)`.

- [ ] **Step 2: Run the dev server and walk every in-scope page**

Run: `npm run dev`, then in a browser:
1. `/login` — matches the confirmed mockup (italic serif title, bordered input, solid accent button).
2. `/` (Ask) — thread sidebar, message bubbles (user = accent/rust, assistant = surface/tan), composer, mode toggle, and (after a Capture) the results chips all read in the new palette.
3. `/connections` — suggestion cards read in the new palette, Explore button is accent-colored.
4. Desktop width (≥800px): sidebar tab bar on the right, active tab highlighted.
5. Phone width (<640px, or an actual phone): bottom tab bar, thread list stacks above the conversation.
6. `/graph` — loads without errors, base background/text/heading match the new palette (from Task 1's global rules), but the page's own layout (search box, node list, detail panel) is intentionally untouched.

- [ ] **Step 3: Report and stop**

If everything in Step 2 matches, the visual refresh is complete — no further commit needed (each task already committed its own change). Report the final state to the user.
