import { useMemo, useRef, useState } from 'react';
import { accentStrong, contrastRatio } from '@/src/core/color';
import type { ToolSettingsExtraProps } from '@/src/core/types';
import { THEME_CONFIG_KEYS } from './fields';
import {
  FONT_STACKS,
  THEME_FONTS,
  normalizeName,
  parseThemeOptions,
  type ThemeOptions,
} from './options';
import { columnCss, themeState } from './state';
import { themeCss } from './theme';
import styles from './settingsExtra.module.css';

/**
 * Tema moderno — extra block in Options: live preview, contrast check of the
 * custom style, background image, and export / import of the theme.
 */

const EXPORT_KIND = 'opokanbantools-theme';
/** Longest side of the stored background image. */
const MAX_IMAGE_SIDE = 1920;
/** Stored images above this size are re-encoded with less quality. */
const MAX_IMAGE_BYTES = 900_000;

// ── Preview ─────────────────────────────────────────────────────────────────

const PREVIEW_COLUMNS = [
  { id: 'c1', name: 'Sprint' },
  { id: 'c2', name: 'In progress' },
  { id: 'c3', name: 'Review' },
  { id: 'c4', name: 'Done' },
];

type MockTask = { name: string; color: string; labels?: string[]; time?: string; avatar?: string };

const PREVIEW_LANES: Array<{ name: string; cells: MockTask[][] }> = [
  {
    name: 'Fuegos',
    cells: [
      [{ name: 'Error al pagar con tarjeta', color: 'red', labels: ['bug'], avatar: 'AM' }],
      [{ name: 'Login caído en Android', color: 'orange', labels: ['app'], time: '1h 20m / 2h', avatar: 'LG' }],
      [],
      [{ name: 'Timeout en exámenes', color: 'green', time: '45m' }],
    ],
  },
  {
    name: 'Producto',
    cells: [
      [
        { name: 'Nueva home de tests', color: 'blue', labels: ['web', 'diseño'] },
        { name: 'Buscador de temas', color: 'yellow', avatar: 'JR' },
      ],
      [{ name: 'Estadísticas por oposición', color: 'purple', labels: ['web'], time: '3h / 5h', avatar: 'AM' }],
      [{ name: 'Modo offline', color: 'cyan', labels: ['app'], avatar: 'LG' }],
      [
        { name: 'Exportar resultados', color: 'magenta' },
        { name: 'Ajustes de cuenta', color: 'brown' },
      ],
    ],
  },
];

const esc = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Just enough of KanbanFlow's own layout for the theme to dress up. */
const PREVIEW_BASE_CSS = `
html, body { margin: 0; height: 100%; }
body { font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; overflow: hidden; position: relative; background: var(--okt-bg); color: var(--okt-text); }
.board-background { position: absolute; inset: 0; z-index: 0; }
#header { position: relative; z-index: 1; display: flex; align-items: center; gap: 14px; height: 30px; padding: 0 12px; background: #2c3e50; color: #fff; font-weight: 600; font-size: 12px; }
#header .menuLinks-item { opacity: .8; font-weight: 500; }
.boardHeader { color: var(--board-boardHeaderColor); position: relative; z-index: 1; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; }
.boardHeader-boardName { font-size: 15px; font-weight: 700; }
.boardHeader-shortcutIcons { margin-left: auto; display: flex; gap: 6px; opacity: .6; }
.boardHeader-shortcutIcons span { width: 16px; height: 16px; border-radius: 4px; background: currentColor; opacity: .35; }
#board-wrapper { position: absolute; z-index: 1; top: 68px; left: 0; right: 0; bottom: 0; overflow: hidden; padding: 0 8px; }
.board-table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
.board-swimlane-topHeader, .board-swimlane-header { width: 26px; padding: 0; }
.board-swimlane-header-inner { writing-mode: vertical-rl; transform: rotate(180deg); padding: 8px 4px; }
.board-swimlane-name { margin: 0; font-size: 12px; }
th.columnHeader { padding: 8px 10px; text-align: left; background: var(--board-headerCellBgColor); color: var(--board-headerNameColor); }
.board-table { background: var(--board-tableBgColor); }
.columnHeader-name { margin: 0; font-size: 14px; }
td.board-taskListCell { vertical-align: top; padding: 2px 0 6px; }
.task { display: block; }
.task-labels { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }
.task-label { display: inline-flex; align-items: center; height: 17px; padding: 0 6px; border-radius: 4px; font-size: 11px; }
.task-iconRow { display: flex; align-items: center; gap: 6px; min-height: 22px; padding-bottom: 6px; }
.task-icons { display: flex; gap: 4px; }
.task-icon { width: 10px; height: 10px; border-radius: 2px; background: currentColor; opacity: .3; }
.task-iconFlexSpacer { flex: 1; }
.task-time { font-size: 10px; }
.task-avatar { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: #64748b; color: #fff; font-size: 9px; font-weight: 700; }
.task-addedToColumn { font-size: 10px; padding-bottom: 6px; }
`;

export function previewDocument(options: ThemeOptions, systemDark: boolean): string {
  const state = themeState(options, {
    systemDark,
    minute: new Date().getHours() * 60 + new Date().getMinutes(),
    board: { id: '', name: '' },
  });
  const attrs = Object.entries(state.attrs)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => ` ${k}="${esc(v!)}"`)
    .join('');
  const style = Object.entries(state.props)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');

  const task = (t: MockTask) => `
    <div class="task taskBorderColor-${t.color}">
      <div class="task-name">${esc(t.name)}</div>
      ${t.labels?.length ? `<div class="task-labels">${t.labels.map((l) => `<span class="task-label">${esc(l)}</span>`).join('')}</div>` : ''}
      <div class="task-iconRow">
        <span class="task-icons"><span class="task-icon"></span><span class="task-icon"></span></span>
        ${t.time ? `<span class="task-timeWrapper"><span class="task-time">${esc(t.time)}</span></span>` : ''}
        <span class="task-iconFlexSpacer"></span>
        ${t.avatar ? `<span class="task-avatars"><span class="task-avatar">${esc(t.avatar)}</span></span>` : ''}
      </div>
    </div>`;

  const head = `<tr><td class="board-swimlane-topHeader"></td>${PREVIEW_COLUMNS.map(
    (c, i) =>
      `<th class="columnHeader${i === 0 ? ' column-first' : ''}" data-columnid="${c.id}"><h2 class="columnHeader-name">${c.name}</h2></th>`,
  ).join('')}</tr>`;
  const rows = PREVIEW_LANES.map((lane) => {
    const color = options.laneColors.get(normalizeName(lane.name));
    const laneAttr = color ? ` data-okt-lane style="--okt-lane: ${color}"` : '';
    return `<tr${laneAttr}><th class="board-swimlane-header"><div class="board-swimlane-header-inner"><h2 class="board-swimlane-name">${lane.name}</h2></div></th>${lane.cells
      .map((cell, i) => `<td class="board-taskListCell" data-columnid="${PREVIEW_COLUMNS[i]!.id}">${cell.map(task).join('')}</td>`)
      .join('')}</tr>`;
  }).join('');

  return `<!doctype html><html class="okt-theme"${attrs} style="${esc(style)}"><head><meta charset="utf-8">
<style>${PREVIEW_BASE_CSS}</style><style>${themeCss}</style><style>${state.css}</style><style>${columnCss(options, PREVIEW_COLUMNS)}</style>
</head><body>
<div class="board-background"></div>
<div id="header" class="header"><span>KanbanFlow</span><span class="menuLinks-item">Tableros</span><span class="menuLinks-item">Informes</span></div>
<div class="boardHeader"><span class="boardHeader-boardName truncate">Vista previa</span><span class="boardHeader-shortcutIcons"><span></span><span></span><span></span></span></div>
<div id="board-wrapper" class="board-wrapper-swimlanes"><table class="board-table"><tbody>${head}${rows}</tbody></table></div>
</body></html>`;
}

// ── Installed font ──────────────────────────────────────────────────────────

const FONT_PROBE = 'mmmmmmmmmmlli1WQ@#ÁÑ';

/** Whether `family` is installed: its text width differs from a generic font. */
function hasFont(ctx: CanvasRenderingContext2D, family: string): boolean {
  return (['monospace', 'serif', 'sans-serif'] as const).some((generic) => {
    ctx.font = `40px ${generic}`;
    const base = ctx.measureText(FONT_PROBE).width;
    ctx.font = `40px "${family}", ${generic}`;
    return ctx.measureText(FONT_PROBE).width !== base;
  });
}

/** First family of a stack installed on this computer, or null. */
function installedFont(stack: string): string | null {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  for (const [, family] of stack.matchAll(/'([^']+)'/g)) {
    if (family && hasFont(ctx, family)) return family;
  }
  return null;
}

function FontNote({ options }: { options: ThemeOptions }) {
  const stack = options.font === 'custom' ? options.customFont : FONT_STACKS[options.font];
  const found = useMemo(() => (stack ? installedFont(stack) : null), [stack]);
  if (options.font === 'system') return null;
  if (!stack) {
    return <p className={styles.hint}>Escribe el nombre de la fuente en «Otra fuente instalada».</p>;
  }
  const label = THEME_FONTS.find((f) => f.value === options.font)?.label.split(' — ')[0];
  return (
    <p className={styles.hint} data-tone={found ? 'ok' : 'warn'}>
      {found ? (
        <>
          Fuente en este equipo: <strong style={{ fontFamily: `'${found}'` }}>{found}</strong>
        </>
      ) : (
        <>
          {options.font === 'custom'
            ? 'Esa fuente no está instalada en este equipo (revisa el nombre)'
            : `Ninguna fuente de «${label}» está instalada en este equipo`}
          : se usa la genérica del navegador.
        </>
      )}
    </p>
  );
}

// ── Contrast check ──────────────────────────────────────────────────────────

function ContrastRow({ label, a, b }: { label: string; a: string; b: string }) {
  const ratio = contrastRatio(a, b);
  const level = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'Solo texto grande' : 'Insuficiente';
  const tone = ratio >= 4.5 ? 'ok' : ratio >= 3 ? 'warn' : 'bad';
  return (
    <li className={styles.contrastRow}>
      <span className={styles.contrastSample} style={{ background: b, color: a }}>
        Aa
      </span>
      <span className={styles.contrastLabel}>{label}</span>
      <span className={styles.contrastValue} data-tone={tone}>
        {ratio.toFixed(1)}:1 · {level}
      </span>
    </li>
  );
}

// ── Background image ────────────────────────────────────────────────────────

async function imageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let quality = 0.85;
  let url = canvas.toDataURL('image/jpeg', quality);
  while (url.length > MAX_IMAGE_BYTES && quality > 0.4) {
    quality -= 0.15;
    url = canvas.toDataURL('image/jpeg', quality);
  }
  return url;
}

// ── Export / import ─────────────────────────────────────────────────────────

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Known keys of an exported theme (or a bare config object). */
function parseImport(text: string): Record<string, unknown> {
  const data = JSON.parse(text) as unknown;
  if (!data || typeof data !== 'object') throw new Error('El archivo no es un tema.');
  const raw = (data as { kind?: string; config?: unknown }).kind === EXPORT_KIND
    ? (data as { config: unknown }).config
    : data;
  if (!raw || typeof raw !== 'object') throw new Error('El archivo no es un tema.');
  const config: Record<string, unknown> = {};
  for (const key of THEME_CONFIG_KEYS) {
    const value = (raw as Record<string, unknown>)[key];
    const ok =
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      value === null ||
      (Array.isArray(value) && value.every((v) => typeof v === 'string'));
    if (value !== undefined && ok) config[key] = value;
  }
  if (!Object.keys(config).length) throw new Error('El archivo no tiene opciones del tema.');
  return config;
}

// ── Block ───────────────────────────────────────────────────────────────────

export function ThemeSettingsExtra({ config, disabled, onConfigChange }: ToolSettingsExtraProps) {
  const options = useMemo(() => parseThemeOptions(config), [config]);
  const [systemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const srcDoc = useMemo(() => previewDocument(options, systemDark), [options, systemDark]);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const hasImage = typeof config.bgImage === 'string' && config.bgImage.length > 0;

  const onImage = async (file: File | undefined) => {
    if (!file) return;
    try {
      const url = await imageToDataUrl(file);
      onConfigChange({ bgImage: url });
      setMessage({ tone: 'ok', text: `Imagen guardada (${Math.round(url.length / 1024)} KB).` });
    } catch {
      setMessage({ tone: 'bad', text: 'No se pudo leer la imagen.' });
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const patch = parseImport(await file.text());
      onConfigChange(patch);
      setMessage({ tone: 'ok', text: `Tema importado: ${Object.keys(patch).length} opciones.` });
    } catch (err) {
      setMessage({
        tone: 'bad',
        text: err instanceof SyntaxError ? 'El archivo no es JSON válido.' : (err as Error).message,
      });
    }
  };

  const onExport = () => {
    const exported: Record<string, unknown> = {};
    for (const key of THEME_CONFIG_KEYS) if (config[key] !== undefined) exported[key] = config[key];
    download(
      'tema-kanbanflow.json',
      JSON.stringify({ kind: EXPORT_KIND, version: 1, config: exported }, null, 2),
    );
  };

  const strong = accentStrong(options.accent);

  return (
    <div className={styles.root}>
      <h4 className={styles.heading}>Vista previa</h4>
      <p className={styles.hint}>
        Un tablero de ejemplo con tus opciones actuales
        {options.mode === 'auto' ? ` (modo ${systemDark ? 'oscuro' : 'claro'} del sistema)` : ''}. El
        modo presentación y el tema por tablero solo se ven en KanbanFlow.
      </p>
      <FontNote options={options} />
      <iframe className={styles.preview} title="Vista previa del tema" srcDoc={srcDoc} sandbox="" />

      <h4 className={styles.heading}>Contraste</h4>
      <p className={styles.hint}>
        Relación de contraste WCAG: 4,5:1 es lo mínimo para texto normal (AA).
        {options.palette === 'custom' ? '' : ' Los colores del estilo propio solo se usan con el estilo «Personalizado».'}
      </p>
      <ul className={styles.contrast}>
        <ContrastRow label="Texto sobre tarjeta" a={options.customText} b={options.customCard} />
        <ContrastRow label="Texto sobre fondo" a={options.customText} b={options.customBg} />
        <ContrastRow label="Blanco sobre acento (cabecera, timer)" a="#ffffff" b={strong} />
      </ul>

      <h4 className={styles.heading}>Imagen de fondo</h4>
      <p className={styles.hint}>
        Se guarda en la extensión (reducida a {MAX_IMAGE_SIDE} px), no se sube a ningún sitio. Opacidad y
        desenfoque, en «Tablero».
      </p>
      <div className={styles.row}>
        {hasImage ? (
          <span className={styles.thumb} style={{ backgroundImage: `url("${String(config.bgImage)}")` }} />
        ) : null}
        <button
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={() => imageInput.current?.click()}
        >
          {hasImage ? 'Cambiar imagen' : 'Elegir imagen'}
        </button>
        {hasImage ? (
          <button
            type="button"
            className={styles.button}
            disabled={disabled}
            onClick={() => onConfigChange({ bgImage: null })}
          >
            Quitar
          </button>
        ) : null}
        <input
          ref={imageInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void onImage(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      <h4 className={styles.heading}>Compartir el tema</h4>
      <p className={styles.hint}>
        Exporta tus opciones a un archivo para el equipo; al importarlo se aplican todas (incluida la
        imagen de fondo, si la hay).
      </p>
      <div className={styles.row}>
        <button type="button" className={styles.button} onClick={onExport}>
          Exportar tema
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={() => importInput.current?.click()}
        >
          Importar tema…
        </button>
        <input
          ref={importInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void onImport(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {message ? (
        <p className={styles.message} data-tone={message.tone} role="status">
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
