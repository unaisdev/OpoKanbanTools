# OpoKanbanTools

Chrome extension (Manifest V3) that adds custom **action bubbles** next to an open KanbanFlow task, backed by a plugin architecture and an options page for credentials and tool toggles.

Ships the plugin architecture, admin panel, **CI Build** (GitHub Actions from a KanbanFlow task), **Sentry Actions** (resolve / assign / comment from the task rail), **Board Timer** (start / stop the task timer straight from the board cards), **Tema moderno** (a modern light / dark theme for KanbanFlow), **Abrir** (open the task's branch in Herdr or Orca) and **Test A/B en Firebase** (prepare a Remote Config experiment from the task).

## Stack

- [WXT](https://wxt.dev) + React 19 + TypeScript
- `chrome.storage.local` for settings and secrets
- Background service worker as the only place that will call external APIs (future tools)

## Install (beta from GitHub Releases)

Shipped as an unpacked Chrome MV3 zip (not Chrome Web Store).

1. Open the latest [Release](https://github.com/unaisdev/OpoKanbanTools/releases)
2. Download `opo-kanban-tools-<version>-chrome.zip`
3. Unzip to a stable folder (keep it; Chrome loads from that path)
4. `chrome://extensions` → **Developer mode** → **Load unpacked** → select the unzipped folder
5. Open **Options**, paste credentials, enable tools

GitHub also attaches **Source code (zip/tar.gz)** on every release if you need the repo snapshot.

### Publish a release

1. Bump `version` in `package.json` (must match the tag without `v`)
2. Commit, then tag and push:

```bash
git tag v0.0.2
git push origin v0.0.2
```

3. `.github/workflows/release.yml` builds the zip, typechecks, and creates a GitHub Release  
   (`0.x` tags are marked as **prerelease / beta** automatically)

Local zip without publishing:

```bash
pnpm zip   # → .output/opo-kanban-tools-<version>-chrome.zip
```

### Updates from Releases

| Approach | Status for this project |
| --- | --- |
| **In-app check** (Options banner) | ✅ Implemented — polls GitHub Releases API; if the repo is private, uses the stored GitHub token |
| **Silent CRX auto-update** (`update_url` + signed `.crx`) | ⚠️ Possible but limited — Chrome on Windows/macOS blocks installing/updating non–Web Store CRXs for normal users; works mainly with **enterprise policy** or some Linux setups |
| **Chrome Web Store** | Best real auto-update path later; not used for this private beta |

Practical beta flow: Options shows **Update available** → open the release → download zip → replace folder / reload extension on `chrome://extensions`.

## Develop

```bash
pnpm install
pnpm dev
```

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select `.output/chrome-mv3` (WXT prints the path on start)
4. Click the toolbar icon (compact settings popup; **Abrir en pestaña ↗** or right-click → **Options** opens the full page)
5. Paste a GitHub token under **Global credentials** (`actions:read` + `actions:write`)
6. Enable **CI Build** and/or **Sentry Actions**
7. Open a task with the `pr:app` label on [kanbanflow.com](https://kanbanflow.com) — the CI Build bubble should appear on the side rail

```bash
pnpm build    # production build
pnpm compile  # typecheck
pnpm zip      # production zip for manual install / Releases
```

## Architecture

```
entrypoints/
  background.ts           # messaging + storage
  kanbanflow.content.ts   # inject bubbles/modals on KanbanFlow
  options/                # admin UI (full page, opens in a tab)
  popup/                  # same UI, compact, on toolbar click
src/
  core/                   # types, registry, storage, messaging
  inject/                 # DOM observer, bubble bar, modal host, task parser
  tools/                  # one folder per tool (register on import)
  ui/                     # shared options components + design tokens
```

### Plugin contract

Register a tool from `src/tools/<id>/index.ts` and import it in `src/tools/index.ts`:

```ts
import { registerTool } from '@/src/core/registry';

registerTool({
  id: 'ci-build',
  name: 'CI Build',
  description: '…',
  icon: `<svg>…</svg>`,
  defaultEnabled: false,
  settingsFields: [/* admin fields */],
  usesGlobalSecrets: ['github'],
  canShow: (task) => Boolean(task.links.githubPr),
  renderModal: (props) => /* React node */,
});
```

In Options, a tool's fields are edited as a draft: nothing is saved while typing, and **Aplicar cambios** (or ⌘/Ctrl+Enter) saves only the edited keys over the latest stored config, so a change saved meanwhile elsewhere (another tab, a board header button) is kept. **Descartar** drops the draft, and leaving the page with unapplied edits asks first. Fields can be grouped with `section`, `checklist` stores a `string[]`, and `renderSettingsExtra` adds a tool's own block (it edits the same draft).

`TaskContext` is scraped from the open task (title, description, labels, parsed GitHub/Sentry links). Refine selectors in `src/inject/taskParser.ts` and `src/inject/bubbleBar.ts` against live KanbanFlow DOM when building real tools.

### Security notes

- Secret **values** never leave the service worker / options page.
- Content scripts receive `PublicSettings` (toggles, config, `secretStatus` booleans only).
- Future API calls (GitHub, Sentry) must be proxied through `background.ts`.

## CI Build tool

Port of the standalone **KanbanFlow → GitHub CI Build** extension into `src/tools/ci-build/`:

- Bubble only when the task has the configured label (default `pr:app`)
- Resolves the branch from a GitHub PR link or `branch`/`rama` hint in the task, then falls back to KanbanFlow task id in the PR body / title search
- Reads `workflow_dispatch` inputs from the workflow YAML (fallback defaults)
- Dispatches App Testing Environments, tracks runs per task, cancel + build number copy

Config lives in the tool’s Options fields (`owner` / `repo` / `workflow` / offset). The GitHub token is the shared **Global credentials** secret.

## Sentry Actions tool

Per-action controls on the linked Sentry issue: **resolve in next release**, **assign** the token user, and **comment** with the KanbanFlow task URL (`https://kanbanflow.com/t/{id}`). Each action reports idle / running / success / already-done / error on its own.

1. Paste a Sentry auth token under **Global credentials** (`event:read` + `event:write`, or admin)
2. Enable **Sentry Actions** in Options
3. Open a KanbanFlow task whose title/description contains a Sentry issue URL — the bubble appears in the side rail
4. Run the actions you need from the modal (already-done states are detected on load)

## Board Timer tool

Adds a ▶/■ button to every task card **on the board** to start or stop the KanbanFlow timer without opening the task. No credentials needed; disabled by default (opt-in from Options).

- The button sits in the card's bottom-right corner (the last row keeps room for it); ▶ appears on hover (or always, with the **Mostrar siempre el botón** option); the card whose timer is running always shows a red ■
- Clicking ▶ on another task while the timer is running stops the current one and starts the new one
- Works through KanbanFlow's own UI (card context menu → *Start timer*, header *Stop* button), so it uses whatever mode the timer is in (stopwatch / pomodoro) and the time is logged as usual
- Selectors live in `src/tools/board-timer/kanbanTimer.ts`; the board decoration in `boardTimer.ts`

Settings fields support `text`, `password`, `boolean`, `select` and `color` (preset swatches from `options` + free picker, stored as `#rrggbb`).

Board-level tools use the optional `mountBoard({ config })` hook of the plugin contract (must return a cleanup function). Tools without `renderModal` get no side-rail bubble.

## Tema moderno (modern theme)

Modern restyle of KanbanFlow, toggled from Options (disabled by default). No credentials needed.

Options are grouped in sections (Apariencia, Estilo personalizado, Tarjetas y texto, Tablero, Tarea abierta, Otros), followed by a live preview, a contrast check, the background image and export / import.

- **Apariencia**: *Sistema* (follows the OS light / dark setting live), *Claro*, *Oscuro* or *Por horario* (dark between **Oscuro desde** and **Oscuro hasta**, e.g. 20:00–08:00, checked every minute; the range may cross midnight)
- **Botón claro / oscuro en la cabecera** (on by default): a button next to the board header icons cycles *Sistema → Claro → Oscuro* and saves the choice in Options
- **Estilo**: *Moderno*, *Sepia* (warm paper tones), *Nord* (cool arctic blues), *Solarized*, *Alto contraste* (accessibility: black / white, stronger borders, bolder names, visible focus), *Trello* (saturated blue board with white board name and swimlane names, flat grey lists and white borderless cards), *Catppuccin* (Latte / Mocha pastels), *Dracula* (night purples; Alucard in light mode), *Gruvbox* (warm retro), *Bosque* (soft greens) or *Personalizado*. Every style has a light and a dark variant picked by **Apariencia**; palettes only redefine tokens (`palettes.css`); `--okt-on-board` is the text color on the board background, for palettes with a colored board
- **Estilo personalizado**: pick the background, card and text colors; every other token (surfaces, lines, chips, secondary text) is mixed from those three, and a dark background switches the theme to dark mode. Options shows the WCAG contrast of text on card, text on background and white on the accent
- **Tema por tablero**: one line per board, `name or id | style | #accent` (style and accent optional), e.g. `[DEV] Squads | nord | #14b8a6`
- **Color de acento**: preset swatches (índigo, azul, verde azulado, esmeralda, violeta, rosa, naranja, pizarra) or **any color** via the picker / hex box — used for the top header, the task selected in the timer, add-task buttons, selection and menus. A darker variant is derived automatically so white text on the header / timer keeps WCAG AA contrast (4.5:1), even for light picks like yellow
- **Tarjetas compactas**: tighter cards to fit more tasks on screen
- **Columnas en tarjetas** (on by default): each column is a rounded panel (header + its cells in every swimlane) separated from the others, Trello-like; swimlanes split the panel with a hairline and the swimlane names sit on the board background
- **Fuente**: *Sistema* (KanbanFlow's) or one of 15 stacks of fonts installed with macOS, Windows or Linux (KanbanFlow's CSP blocks web fonts), after modernfontstacks.com: neogrotesque, humanist, geometric, classical, rounded, highly legible (Atkinson Hyperlegible / Verdana), condensed, serif, reading serif, old-style serif, didone, slab, monospace, typewriter and handwritten. Each stack tries several families in order (`FONT_STACKS` in `options.ts`). **Otra fuente instalada** takes any installed family by name (comma list; names are sanitized). Options shows which family of the chosen stack is installed on this computer (canvas measurement), and code keeps its monospace font
- **Tamaño del texto**: 90 %, 100 %, 110 % or 125 % for card names, labels, card details and column headers
- **Esquinas**: *Rectas*, *Suaves*, *Redondeadas* (default) or *Muy redondeadas*, for cards and columns
- **Color de la tarea en la tarjeta**: how much the task color tints the card: the style's own, none, medium or strong
- **Franja de color**: left (default), thick left, top, or none (tint only)
- **Sombras de las tarjetas**: soft (default), none (flat cards) or strong (lift on hover)
- **Cabecera**: accent gradient (default) or solid accent
- **Fondo del tablero**: the style's plain color, tinted with the accent, dots or grid
- **Separación entre columnas** (with *Columnas en tarjetas*): narrow, normal or wide
- **Ocultar en las tarjetas**: hide card parts on the board (icons, time, avatars, labels, subtasks, «Added to column», created date, due dates, custom fields); the opened task still shows them
- **Colores de tarea propios**: remap KanbanFlow's task colors, one `color = #hex` per line (English or Spanish names: `amarillo = #facc15`)
- **Modo daltónico**: a pattern per task color on the stripe (stripes, dots, checks, crosshatch…; green and white stay solid), so colors can be told apart without hue
- **Color por columna** / **Color por swimlane**: `name = #hex` lines (defaults: Sprint grey, In progress blue, Review purple, Review Fail red, Done green; Fuegos red); columns get a top bar and a light tint on their cells, swimlanes a side band, a colored name and a light row tint
- **Columnas terminadas** (default `Done`): cards there can be *atenuadas* or *en gris* (back to normal on hover), and the column can be narrower (240 or 180 px) so the others get the space
- **Imagen de fondo**: upload an image in Options; it is resized to 1920 px, stored in the extension (never uploaded anywhere) and drawn behind the board with the chosen opacity and blur
- **Lectura de la descripción**: *Cómoda* (bigger text, more line height, lines capped at 72 characters) or *Cómoda con fuente serif*
- **Modo presentación** (on by default): header button or Alt+Shift+P; big bold text, no KanbanFlow header, board header or tool bars, more contrast, and Modo foco paused so the whole board shows. Esc or the floating pill exits
- **Vista previa**: a sample board in Options rendered with the same stylesheets and state as the board, updated live as options change
- **Exportar / importar**: download the theme as `tema-kanbanflow.json` to share with the team; importing applies every known option (unknown keys are ignored)
- **Animaciones** (on by default): turn off to drop transitions and animations on the page, those of the other tools included
- **Comentarios en tarjetas** (on by default): each task comment is one card (avatar, author, date, text and reactions together) instead of a loose header plus a speech bubble; your own comments get an accent edge, and the react / more buttons show on hover
- Cards become white (or dark) surfaces with a colored left stripe and a soft tint of the task color, rounded corners and hover elevation; labels are pills; dashed separators become hairlines; the column task count is a pill
- KanbanFlow already exposes its board palette as `--board-*` CSS variables, so the theme remaps those and only restyles components where variables are not enough. Every rule is scoped under `html.okt-theme`, so disabling the tool restores the original look instantly
- **Opened task** (task dialog) and add-task dialog redesigned natively in light and dark: colored top stripe + soft tint from the task color, property tiles (color, members, labels, times, custom fields), pill labels, description in a panel, clean section headers, comment bubbles, rounded floating action buttons and a blurred backdrop
- Other KanbanFlow modals (settings, reports, confirmations) are rendered dark with an inversion filter in dark mode; images and avatars are re-inverted to keep their real colors
- Styles live in `src/tools/modern-theme/theme.css` (board), `taskDialog.css` (opened task), `palettes.css`, `custom.css` (personalization) and `extras.css` (board extras, presentation). Option lists and parsing in `options.ts`; `state.ts` turns options into the attributes, custom properties and generated CSS shared by the board and the Options preview; `boardExtras.ts` handles column / swimlane colors, header buttons and presentation mode; `settingsExtra.tsx` is the Options block

## Board insights (herramientas del tablero)

**Polling tab** (`src/inject/pollingTab.ts`): with the board open in several tabs, only one does the periodic refreshes (Avisos en tarjetas, Relaciones entre tareas, Estado de PR, PRs apiladas, Errores de Sentry), so more tabs do not mean more requests. It is the focused tab; with none focused, the last one keeps the role while visible (heartbeat in `localStorage` every 10 s, taken over after 30 s of silence or at once when it is hidden). Hidden tabs never poll. Loading what a tab has never shown is not a refresh, so each tab still does that; a tab that gains the role catches up on stale data at once.

Opt-in board tools (disabled by default, enable them in Options). They only decorate the board, work with or without **Tema moderno** (they use its tokens when present) and clean up completely when disabled.

- **Progreso de tiempo** (`time-progress`): thin bar on the bottom edge of every card with an estimate, from KanbanFlow's `2h 56m / 4h` time chip. Accent color below the warning threshold (70 / 80 / 90 %), amber from it, red over the estimate (the time chip turns red too). Tooltip with % and time left / exceeded
- **Colores de etiquetas** (`label-colors`): labels colored by prefix (`tp:us` and `tp:bug` share a color, `pr:app` / `pr:aula` another), on cards and in the opened task. Stable automatic color per prefix or custom `prefijo=#color` pairs; numeric labels (`22`, `23`…) can be shown as neutral sprint tags (`S22`). Optional one-row mode: card labels stay on a single line that scrolls sideways, fading on the edges that hide labels
- **Tareas estancadas** (`stale-tasks`): `Nd` badge (amber / red) on cards that have been in the same column for too long. Thresholds and columns configurable (empty = all but the first and last column); counts business days by default. Age comes from KanbanFlow's *Added to column* line when shown, else from the board data embedded in the page, else from when the card was first seen in its new column (moves after page load)
- **Modo foco** (`focus-mode`): toggle in the board header (next to search / filter) that dims or hides the cards without your avatar. Remembered per browser (`localStorage`), synced across tabs. Paused (not turned off) while *Relaciones entre tareas*, *Horas por persona* or *Marcadores y notas* highlights cards, during a *Modo daily* and during *Tema moderno*'s presentation mode
- **Mi día** (`my-day`): calendar button in the board header that opens a panel with your tasks grouped by column (click one to open it), the task running in the timer, the time your timer logged today (in total and per task) and the tasks you finished today (Done's *Today* group). *Copiar para la daily* copies a plain-text summary with task links. Logged time is the page's snapshot of today's timer entries plus what the header timer counts after page load (stops, task switches). Options: done columns (default `Done`) and columns to leave out
- **Modo daily** (`daily-mode`): people button in the board header (or Alt+Shift+D) to run the daily one person at a time. **Squads** (Options, one per line: `Name | swimlanes | people`; swimlanes default to the squad's name, e.g. `Gremlins` matches `[US] Gremlins`; people optional, and when given they are exactly the participants) add a picker to choose which squad's daily to run, or the whole board; the last one is remembered (defaults: Gremlins and Bugbusters). It opens with the order (random, alphabetical or a fixed list from Options; you first, last or by the order), where a click marks who is not there today, **Barajar** reshuffles and **Añadir…** brings in a board user without tasks. Once started, a floating panel (drag it by its head; fold it to keep only the timer) shows the current person with a turn countdown (2 minutes by default, 1–5) that turns amber in the last 15 s and red with the time over, with two soft beeps (option) and, optionally, passing to the next person by itself. Their cards are highlighted on the board and the rest dimmed (or only ringed), the board scrolls to their first card, and the panel lists what they finished (Done groups) or moved since the last working day (*Desde el viernes* on Mondays; moves come from the page snapshot plus cards that changed column after page load; new tasks are told apart) and their tasks by column (click one to open it). Chips at the bottom show who has spoken (✓) and jump to anyone. ← / → change turn, P pauses. At the end, a summary with each person's time (red over the turn) and **Copiar resumen**. Participants without a squad: people with tasks outside Done in the chosen swimlanes (part of the name) or every board user; in every case minus a list of names to leave out. Clicking outside the panel (or Esc) closes it; while a daily runs it is only hidden: the turn timer and the highlight go on, the header button shows a green dot, and clicking it brings the panel back (the × ends the daily). Clicks inside an open task do not count as outside. A running daily survives a reload or an Options change (`sessionStorage`). *Modo foco* and *Horas por persona*'s highlight pause meanwhile
- **Marcadores y notas** (`bookmarks`): a star on each card (on hover; always visible once marked) marks the tasks you want to come back to, and the open task gets a star next to its close (X) button and a **Nota privada** box above the description that saves as you type. Both are only yours: they are stored in the extension's local storage (`okt.bookmarks`), never sent anywhere, and synced across tabs and boards. Cards with a note show a note icon (the note on hover; click opens the task with the note focused) or its first lines under the labels (option). A star button in the board header, with the count of marked cards on this board, lists them (marked first, with column and note) plus those on other boards or archived (opened by link in a new tab), unmarks them, and **Atenuar las tarjetas sin marcar** dims the rest (remembered per browser; Modo foco pauses meanwhile). Options shows how many there are, exports them to a JSON file, imports one (merged, newest entry wins) and deletes them all (two clicks)
- **Búsqueda global** (`quick-search`): ⌘K / Ctrl+K (outside text fields, so ⌘K for links in the visual editor still works) opens a palette over every task of the board, also those in collapsed swimlanes and Done groups. Every word must match the title, a label, a member, the column, the swimlane or the task ID (case and accent-insensitive); title matches rank first and are highlighted. Results show the task color, column · swimlane · people and labels. ↑↓ move, Enter opens the task, ⌘/Ctrl+Enter opens it in a new tab, Esc closes. With an empty query it lists the tasks opened recently on this board. Options: columns to leave out, and also open with `/`
- **Avisos en tarjetas** (`task-notifications`): cards with unread KanbanFlow notifications get a badge in the card's badge row: a **bell** for comments (mentions, comments on watched tasks, reactions) and an **info** icon for changes (assigned / unassigned, moved, due dates, subtasks), with a count when there are several. Hover for who did what and when (and the comment text); click to open the task. The list comes from KanbanFlow's own notification endpoints (`/notification-unread-count`, then `/notification-notifications` only when there are unread ones), checked every 3 minutes by the polling tab (see *Polling tab* below), when the page loads and right after using KanbanFlow's bell. Opening a task hides its badges in this browser; reading the notifications in KanbanFlow's bell clears them. Option to show only the bell
- **Tareas OKR** (`okr-tasks`): cards with an OKR label (`okr:<objective>`, prefix configurable) get a ring in their objective's color and a badge on the top-left corner naming the objective (stable automatic color per objective or custom `objetivo=#color` pairs), and the `okr:…` label becomes a solid pill. A target button in the board header opens a menu to filter the board: all tasks, only OKR tasks, one objective (with live counts) or tasks without OKR; the rest are dimmed or hidden (option). Remembered per browser, synced across tabs, combines with *Modo foco*
- **Horas por persona** (`estimate-summary`): chips in the middle of the board header with each person's estimated hours (or pending: estimate − time spent) summed from the live cards, plus the board total; columns to leave out are configurable (default `Done`). Hover a chip for the name, tasks with and without estimate, time spent, what is left, share of the capacity and the hours per column. A fold button leaves only the total, your chip and **+N**; the menu button picks who is shown (*Todos*, *Solo yo* or *Personas elegidas* from a list), what is summed (estimated, pending or logged hours), the order (hours, name, me first), first names and hiding *Sin asignar*. Those menu choices are saved in this browser (`localStorage`, synced across tabs) over the Options defaults, with a button to go back to them. Clicking a chip highlights that person's cards and dims the rest (Modo foco pauses meanwhile; click again or Esc to clear). Options: the defaults above, split shared tasks between their members, click to highlight, and a per-person capacity: each chip fills up to its share and turns red above it. Members come from the card avatars (or the page snapshot for default avatars and running timers)
- **Burndown del sprint** (`sprint-burndown`): chip in the board header with what is left of the sprint, a sparkline and whether the team is ahead of or behind the ideal line (✓ / ▲ / ▲▲, with text). Click opens a panel with the full chart (remaining vs ideal per working day, crosshair tooltip with what was finished and added that day) and a table view. Sprints repeat from a start date and a length (1–4 weeks); counts estimated hours (finished tasks without estimate use their time spent) or tasks. The history comes from the page snapshot (`createdTimestamp`, `dateFinished`, estimates), so it needs no stored data and works on the first visit; tasks finished after the page loaded take the day of their Done group. The panel also lists **each person** (avatar, sparkline, remaining / initial and status); click a row to see that person's chart (the team row brings the whole team back). Members come from the card avatars (or the page snapshot). Options: swimlanes (e.g. your squad), done columns and columns left out, whether the header chip shows the team or **my** burndown, and whether a shared task is split between its members or counts whole for each. It warns when Done is only partly loaded for the sprint
- **Estado de PR** (`pr-status`): badge with the GitHub PR linked in the task's **Link PR** custom field (name configurable): open / draft / merged / closed, checks dot (green / red / pulsing) and review (✓ approved, ± changes requested). Click opens the PR. Statuses are fetched by the service worker with **one GraphQL request per 25 PRs**, cached ~4 min and refreshed every 5 min while the tab is visible. Needs the shared GitHub token with **Pull requests: Read** (and **Commit statuses: Read** for checks); without it the badge still links to the PR and the tooltip explains what is missing. The last column (Done) is skipped by default
- **PRs apiladas** (`pr-stack`): groups tasks whose GitHub PRs are stacked (a PR whose base branch is another task's PR branch is its child, at any depth). The top task lists its child PRs (state dot, number, task name and column when it differs; click opens the task) and the child cards in the same column and swimlane are hidden behind it; **N PRs apiladas** shows or hides them. Children in other columns keep their card with a **↳ #parent** badge that opens the parent task. Uses the same PR link field and service-worker GraphQL lookup as Estado de PR (base and head branch added to it) and the shared GitHub token. Done is skipped by default (`excludeColumns`)
- **Relaciones entre tareas** (`task-relations`): makes KanbanFlow's own task relations (*Relates to*, *Depends on*, *Required by*) visible. Cards with relations get a badge with finished / total related tasks (green when all are done), a red **Espera N** when a dependency is unfinished and an amber **Bloquea N** when unfinished tasks depend on this one. Hovering the badge highlights the related cards (outline per relation type) and dims the rest; clicking it lists them grouped by type with their live column (or board, for other boards) and opens them (other boards in a new tab); **Resaltar en el tablero** keeps the highlight with a legend bar at the bottom (Esc or × to clear). While cards are highlighted (hover, list or pinned), *Modo foco* is paused so related cards dimmed or hidden by it show up; in its hide style the board is scrolled so the hovered card stays under the pointer. Focus mode comes back as is when the highlight ends. In the open task, the *Relations* section gets a progress bar, the Espera / Bloquea flags, a state chip per relation (*Terminada*, *Pendiente*, *Espera a esta*) and **Resaltar en el tablero**, which closes the task and highlights its relations. KanbanFlow's *Show board view* (mini board of the related tasks) gets richer tiles: relation type and state, and for tasks of this board their labels, time spent / estimate (red when over), members and the PR / Sentry badges of their card; column headers get a count and a ✓ when they count as done, and columns are narrowed so three fit in the dialog. **Ocultar terminadas** hides the finished relations in both views (and columns, swimlanes or boards left empty), remembered per browser. Lists come from KanbanFlow's `/task/<id>/relations` (the call the task dialog makes) for the cards that show the relations icon, one request at a time (it answers 429 to bursts), cached 30 min per board in `localStorage` and shared live with the other tabs. Nothing is requested while the tab is hidden; refreshing a list already loaded is left to the polling tab; and at most 200 requests per hour go out in this browser (every tab and board together; a task opened by hand is always loaded); a relation added or removed in the open task reloads both tasks. Options: done columns, columns without badge (default `Done`) and the hover highlight
- **Errores de Sentry** (`sentry-errors`): cards whose description (or a custom field) links Sentry issues (`…sentry.io/issues/REACTWEBAPP-3CM`, short or numeric IDs, up to 8 per task) get a badge with the events and users affected (summed when there are several, `×N`). Red when an issue is unresolved and had events in the last 24 h, amber when unresolved, green when resolved, gray when ignored or without data. Hover lists each issue (short ID, status, events, users, last seen, title); click opens it in Sentry. Issues are read by the service worker with the global Sentry token (the one *Sentry Actions* uses), 3 at a time, cached 10 min and refreshed while the tab is visible; links come from the page snapshot and are re-read when you open a task. Done is left out by default (option)
- **Done compacto** (`compact-done`): in columns grouped by date (Done) only the newest N groups stay open; the rest collapse to their label with a task count. Click (or Enter) on a group label to open / close it
- **Tarjeta ampliada** (`task-expand`): button next to the open task's close (X) that widens the task dialog (KanbanFlow's is 600px) up to 960px, 1240px, the full available width or a custom width typed in Options (*Personalizado*: pixels such as `1100`, or a share of the window such as `85%`; at least 600px or 30 %), always leaving room for the side buttons, and shows the full description (no 250px cut / "show more"). A second button (or Alt+Shift+F) puts the task in **full screen**: the dialog fills the window except the strip where KanbanFlow draws the side buttons and, with the timer panel open, a gap on the left for it; the description is shown whole (option, on by default). Both states are remembered for the next tasks (optional)
- **Secciones plegables** (`collapsible-sections`): in an open task, H1, H2 and H3 headings (and paragraphs that are only bold text, optional) fold or unfold everything below them up to the next heading of the same or higher level, with a chevron and, when folded, a count of hidden blocks. Click (or Enter) on a heading; Alt+click folds / unfolds them all. Clicking a heading does not open KanbanFlow's editor, and the description is never changed. When folding makes a long description fit, KanbanFlow's 250px cut is dropped. Options: bold paragraphs as headings, also in comments, start folded, and remember the state per task in this browser (60 days)

- **Aviso de fuegos** (`fire-alert`): when the fires swimlane (default **Fuegos**; names configurable, case / accent / emoji-insensitive) is collapsed but still has tasks outside the last column (Done), the row gets a red tint and a pulsing **🔥 N fuegos** pill (click it to expand the swimlane), and the count of each column with fires turns red. Option **Áreas** (one per line, `name | labels | color`; defaults: **app** `pr:app` blue, **front** `front` purple, **aula** `pr:aula` teal; a trailing `*` matches label prefixes) adds a colored chip per area next to the pill ("app 2", "aula 1"…), and the row, pill and column counts take the area's color when all their fires share one (red when mixed or without area). KanbanFlow keeps a collapsed swimlane's tasks in the DOM, so the count is live. Option to count Done too

- **Copiar enlace** (`task-link`): button next to the open task's close (X) (and next to *Tarjeta ampliada*'s) that copies the task link (`https://kanbanflow.com/t/<id>`) to the clipboard, with a short "Enlace copiado" confirmation. The URL is read from KanbanFlow's own *More → Task URL* popover, opened invisibly. Option **Qué se copia**: only the URL, a Markdown link `[Title](URL)`, or a rich link with the task title (pastes as a titled link in Slack, Google Docs, email…; plain URL elsewhere)

- **Selector de emoji** (`emoji-picker`, on by default): a smiley button in every KanbanFlow text editor (task description, new and edited comments; Write and Visual mode, next to the formatting help) and in *Marcadores y notas*' private note. It opens a picker with a search box (Spanish words, accents ignored, prefix per word: `fies` finds 🎉 and 🥳), category tabs (Trabajo first: ✅ ❌ ⚠️ 🐛 🔥 🚀…) and a *Recientes* row (last 24, in `localStorage`). The emoji goes in at the caret as one undoable step (`execCommand('insertText')`), so KanbanFlow and the visual editor pick it up as typing. Keyboard: arrows move through the grid, Enter inserts, Esc closes and returns to the text; Shift+click keeps it open. Option **Cerrar al elegir un emoji**. In KanbanFlow's editors the picker is mounted inside the editor: KanbanFlow saves and closes an editor on any click outside it (a capture `click` listener on the document), so a picker under `<body>` would save the description on the first click. The list is hand-picked (~590 emoji) in `src/tools/emoji-picker/data.ts`
- **Ancho de columnas** (`column-resize`, on by default): drag the right edge of a column header to resize the column. On a normal board the edge moves width between the column and the next one, so the board keeps filling the window and the cards reflow while you drag (the last column has no edge; resize it from the one before). Widths are stored per board in the page's `localStorage` (`okt-column-widths:<boardId>`) and rendered as percentages of the board, so they survive a reload, keep their proportions when the window changes size and follow in other open tabs of the board. On a board with KanbanFlow's *fixed columns* setting (horizontal scroll) only the dragged column changes, in pixels. Double-click an edge to return to the automatic widths; with the edge focused, ← / → move it by 20 px and Delete resets. Collapsed columns keep KanbanFlow's width; a column without a stored width (new or just expanded) gets the average share. Minimum 120 px per column
- **Editor visual** (`wysiwyg-editor`): adds a **Visual** tab next to KanbanFlow's *Write / Preview* when editing a task description or a comment. WYSIWYG editing with a format toolbar (H1–H3, bold, italic, strikethrough, inline code, link ⌘/Ctrl+K, bullet / numbered lists, `[ ]` tasks, quote, code block, separator, clear formatting), Markdown shortcuts while typing (`- `, `1. `, `## `, `> `, ```` ``` ````, `[] `), Tab / Shift+Tab to indent lists, ⌘/Ctrl+Enter to save and clean paste (formatting from other apps is normalized). It is a layer over KanbanFlow's own textarea: every change is converted to Markdown (`marked` + `turndown`, tuned to KanbanFlow's renderer: GFM, single newline = line break, tables, `~~`) and written back, so Save / Cancel, attachments and image upload keep working and tasks are still stored as Markdown. Opening and saving without changes never rewrites the text; once you edit, the whole text is re-serialized (`- ` bullets, `**bold**`, `*italic*`, fenced code, tight lists). Mode (Visual / Write) is remembered per browser or fixed from Options
  - **Task lists**: `- [ ]` / `- [x]` items are real checkboxes. In the visual editor you toggle them with a click (toolbar button or `[] ` shortcut to create one, Enter continues the list with a new task, Enter on an empty task ends it). In the opened task's description (without editing) they can be checked / unchecked directly: the change is saved through KanbanFlow's own editor (opens it, flips that `[ ]` in the Markdown, presses Save), so permissions, history and real-time sync work as with a manual edit. If the description changed meanwhile, nothing is saved and the checkbox reverts. Option **Marcar tareas desde la descripción** (on by default)
  - **`/` menu**: typing `/` at the start of a line (or after a space) opens a filterable block menu (headings, lists, task, quote, code block, table, separator, plain text and the templates). Arrows + Enter / Tab to pick, Escape to close (without closing the task).
  - **Italic & sub-lists, as KanbanFlow reads them**: KanbanFlow shows `*text*` as **bold**, so italic is saved as `_text_` (existing `*text*` shows bold in the editor too). Tab / Shift+Tab in a list nest the item inside the previous one as a bullet sub-list (`◦`, then `▪`, like KanbanFlow), saved as indented Markdown.
  - **@mentions**: in the visual editor `@` opens a menu of board members (round avatar + name, initials when there is no photo; type to filter, arrows + Enter) that inserts `@Full Name` like KanbanFlow. KanbanFlow's own dropdown (which would open in a corner, from the hidden textarea) stays hidden while the visual editor has the focus; in Write mode it is kept, redesigned with avatars.
  - **Selection toolbar**: bold, italic, strikethrough, inline code and link next to the selected text. Option **Barra de formato al seleccionar texto** (on by default).
  - **Tables**: insert a GFM table from the toolbar or `/tabla`; Tab / Shift+Tab move between cells (Tab in the last cell adds a row), Enter goes to the cell below. While the caret is in a table a floating menu above it inserts rows (above / below) and columns (left / right), removes the row / column or the whole table. Saved as `| a | b |` Markdown (`|` escaped, no line breaks inside cells).
  - **Templates**: Option **Plantillas** (multi-line): each template starts with a `[[Name]]` line followed by its Markdown. Inserted from the toolbar's template button or the `/` menu (replaces the content when empty, otherwise goes after the current block). Defaults: Bug, Historia de usuario, Checklist de hecho.
  - **Plantilla por tipo**: Option **Plantilla por tipo** (one `label=Template` line per type; defaults `tp:bug=Bug`, `tp:us=Historia de usuario`; empty turns it off). When an opened task has no description and one of its labels maps to a template, a card under the properties offers *Usar plantilla*: it opens KanbanFlow's description editor (the sidebar's *Add → Description*) with the template, ready to fill in; nothing is saved until you press Save. × hides the offer for that task until reload
  - **Drafts**: unsaved text (visual or Write) is kept in the page's localStorage per task and editor (description, new comment, edited comment); when editing again a banner offers *Restaurar* / *Descartar* (and warns if the saved text changed since). Save or Cancel clears it; drafts expire after 14 days. Option **Guardar borradores** (on by default).
  - **Full screen & status bar**: full-screen writing (Fullscreen API, ⌘/Ctrl+Enter still saves, Esc exits) and a word counter / draft status under the editor.

Shared infrastructure in `src/inject/`:

- `domWatcher.ts`: one `MutationObserver` for every board tool (`watchElements(selector, cb)`, batched per animation frame, ignores OpoKanbanTools' own `data-okt` nodes), plus the shared card badge row and style helpers
- `boardData.ts`: parses the `kf_board.bootstrap({...})` data KanbanFlow embeds in the board page (columns, users, custom fields, `columnAddTimestamp` per task). It is a snapshot from page load: tools prefer the live DOM and only use it as a complement

## Abrir (`abrir`)

Side-rail button in the opened task (disabled by default) that opens the task on **this machine**. Option **Abrir en** picks the manager. Another manager later is a new option in that select and a host action next to `app-task` / `orca-task`. A saved `herdr-task` toggle is copied to `abrir` the first time settings load.

- **App de Herdr** (default, the desktop app on herdr-core): the dialog proposes the branch, editable: a branch linked in the task, or `type/scope-` from the `tp:` / `pr:` labels plus a slug of the title; the *Generar en inglés* button replaces the description with an English kebab-case one written by `claude -p` through the host (Haiku, no tools, no MCP servers; the output is validated as a slug). It says whether the branch is new, already local/remote or already has a worktree. The *Base* field (suggestions from `origin`'s branches, fetched when the dialog opens, and the local ones; empty means `origin/main`) picks where a new branch starts. On confirm the host creates the git worktree in the app's worktree folder (`worktrees.directory` in `~/.config/herdr-app/settings.json`, default `~/.herdr/worktrees/<repo>/<branch with / → ->`, same as the app's own *New worktree*): a new branch starts from the base without upstream, an existing local or `origin` branch is checked out. Then it opens a space for it in the app (`herdr-app do space.new`, opening Herdr if it is closed) with Claude and, on the right, a `setup · metro` pane running `setup-worktree.sh`: copies what `.worktreeinclude` lists, clones `.yarn/cache` and `node_modules` from the main checkout (APFS copy-on-write), `yarn install`, and `yarn app:metro` if port 8081 is free. If the worktree already has a space, it is shown instead.
- **Herdr TUI**: opens a new tab in the TUI workspace of the main checkout, starts Claude and submits `/herdr-task https://kanbanflow.com/t/<id>`; the skill asks the branch name and does the rest there.
- **Orca**: the same branch and base dialog. If Orca already has a worktree of that branch, it is shown (`orca worktree activate`). Otherwise Orca creates it (`orca worktree create --branch --activate --no-parent --setup run`): an existing local or `origin` branch is checked out, a new one starts from the base. Herdr's worktree folder and `setup-worktree.sh` are not used. A branch checked out in the main checkout, or in a worktree Orca does not own, is refused.

A browser extension cannot start local programs, so it goes through a small **native messaging host** (`native-host/okt_herdr_host.py`):

1. Copy the extension ID from `chrome://extensions` (the dialog shows the exact command).
2. From the OpoKanbanTools folder run `./native-host/install.sh <extension-id>` (add `brave`, `edge`, `arc`, `dia`, `chrome-beta` or `chromium` for another browser). It copies the host and `setup-worktree.sh` to `~/.local/share/opokanbantools/` with absolute `python3` / `herdr` / `herdr-app` / `orca` paths and registers `com.opokanbantools.herdr` for that extension ID only. Re-run it after updating the extension if the dialog says the connector is outdated (Orca needs host version 5).
3. Quit the browser completely and open it again. Reloading the extension is not enough: the browser only reads native hosts at startup.

The checkout path is per machine and is not shared. The dialog lists the repos Orca has on this computer and remembers the one you pick in this browser. If that list is empty, type the main checkout. The first time, and only when the path was never set (or is still the old `~/Workspace/react-web-app` default), a single local `react-web-app` clone is selected for you. **Ruta de Orca** is optional: empty searches `PATH` and `Orca.app` in `/Applications` or `~/Applications`; otherwise paste the binary or the `.app`. The host only accepts an alphanumeric task ID, a branch name that passes `git check-ref-format` and a path to a git main checkout; commands run without a shell (the setup pane quotes its arguments). TUI mode needs the Herdr server running and the `herdr-task` skill installed for Claude.

## Test A/B en Firebase (`firebase-ab`)

Side-rail button in the opened task (disabled by default) that prepares a Firebase A/B test on a Remote Config parameter. Firebase has no public API to create experiments (the Remote Config REST API and the CLI only get, list and delete them), so the tool builds the experiment and you enter it in the console.

- **Remote config**: the parameter key, typed by hand (it must already exist in Firebase), and the value type: string, number, boolean or JSON.
- **Variantes**: Baseline plus up to 7 variants, each with its value (validated for its type) and the equal split Firebase proposes. Renaming and removing variants is allowed.
- **Segmentación**: Android / iOS / Web (one experiment per platform, named `[ANDROID] …`, `[iOS] …`, `[WEB] …` like the existing ones), the share of users exposed and optional extra conditions.
- **Objetivos**: main goal (Firebase's built-in metrics are suggested; any Analytics event works) and other goals.
- **Nombre y descripción**: the task title without its `[…]` tags, and a description with the KanbanFlow link.

**Para pegar en Firebase** lists each value with a *Copiar* button, in the order of the console's steps. **Copiar resumen** copies the whole plan as text; **Copiar y abrir Firebase** also opens A/B Testing in the project (then *Crear experimento → Remote Config*). The draft is kept per task in this browser until **Restablecer**.

Options: Firebase project (default `opositatest-1358`), default platforms (`android, ios`) and default main goal.

## Adding another tool later

1. Create `src/tools/<id>/` with `index.ts` + modal component
2. Import the module from `src/tools/index.ts`
3. Add host permissions in `wxt.config.ts`
4. Add message types in `src/core/messaging.ts` and handlers in `background.ts` that use `getSecret()`
5. Parse links from `task.links` / extend `taskParser.ts` as needed

**GitHub Actions reminder:** listing workflows needs `actions:read`; *dispatching* workflows needs `actions:write` on a fine-grained PAT.

## License

Private — OpositaTest / internal use.
