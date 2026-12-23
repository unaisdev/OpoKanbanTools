import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { accentStrong, normalizeHex } from '@/src/core/color';
import type { SettingsField, ToolDefinition, ToolRuntimeState } from '@/src/core/types';
import { Toggle } from './Toggle';
import styles from './ToolCard.module.css';

type Props = {
  tool: ToolDefinition;
  state: ToolRuntimeState;
  onToggle: (enabled: boolean) => void;
  onConfigChange: (config: Record<string, unknown>) => void;
  busy?: boolean;
};

/**
 * Color field: preset swatches + free picker (native color input) + hex box.
 * The native picker fires `input` continuously while dragging; we only
 * preview locally and persist on `change` (picker closed / value committed),
 * so the board is not re-themed on every mouse move.
 */
function ColorField({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SettingsField;
  value: unknown;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const fallback = normalizeHex(field.defaultValue) ?? '#6366f1';
  const committed = normalizeHex(value) ?? fallback;
  const [draft, setDraft] = useState(committed);
  const [hexText, setHexText] = useState(committed);
  const pickerRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setDraft(committed);
    setHexText(committed);
  }, [committed]);

  const commit = (next: string) => {
    const hex = normalizeHex(next);
    if (!hex) {
      setHexText(draft);
      return;
    }
    setDraft(hex);
    setHexText(hex);
    if (hex !== committed) onChangeRef.current(hex);
  };

  useEffect(() => {
    const el = pickerRef.current;
    if (!el) return;
    const handleChange = () => commit(el.value);
    el.addEventListener('change', handleChange);
    return () => el.removeEventListener('change', handleChange);
  });

  const presets = field.options ?? [];
  const isPreset = presets.some((opt) => normalizeHex(opt.value) === draft);
  const presetLabel = presets.find((opt) => normalizeHex(opt.value) === draft)
    ?.label;

  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{field.label}</span>
      {field.description ? (
        <span className={styles.fieldHint}>{field.description}</span>
      ) : null}
      <div className={styles.colorRow} role="radiogroup" aria-label={field.label}>
        {presets.map((opt) => {
          const hex = normalizeHex(opt.value) ?? opt.value;
          const selected = hex === draft;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={opt.label}
              title={opt.label}
              disabled={disabled}
              className={styles.swatch}
              data-selected={selected || undefined}
              style={{ background: hex }}
              onClick={() => commit(hex)}
            />
          );
        })}
        <label
          className={styles.swatch}
          data-custom
          data-selected={!isPreset || undefined}
          title="Color personalizado"
          style={!isPreset ? { background: draft } : undefined}
        >
          <input
            ref={pickerRef}
            type="color"
            className={styles.colorInput}
            value={draft}
            disabled={disabled}
            aria-label="Color personalizado"
            onChange={(e) => {
              setDraft(e.target.value);
              setHexText(e.target.value);
            }}
          />
          {isPreset ? <span className={styles.swatchPlus}>+</span> : null}
        </label>
      </div>
      <div className={styles.colorMeta}>
        <input
          className={`${styles.control} ${styles.hexInput}`}
          type="text"
          spellCheck={false}
          maxLength={7}
          disabled={disabled}
          value={hexText}
          aria-label="Código hexadecimal"
          onChange={(e) => setHexText(e.target.value)}
          onBlur={() => commit(hexText)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit(hexText);
            if (e.key === 'Escape') setHexText(draft);
          }}
        />
        <span
          className={styles.colorPreview}
          style={{ background: accentStrong(draft) }}
        >
          {presetLabel ?? 'Personalizado'}
        </span>
      </div>
    </div>
  );
}

function FieldControl({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SettingsField;
  value: unknown;
  disabled?: boolean;
  onChange: (next: string | boolean | string[]) => void;
}) {
  if (field.type === 'checklist') {
    const fallback = Array.isArray(field.defaultValue) ? field.defaultValue : [];
    const selected = new Set(Array.isArray(value) ? (value as string[]) : fallback);
    return (
      <fieldset className={`${styles.field} ${styles.checklist}`}>
        <legend className={styles.fieldLabel}>{field.label}</legend>
        {field.description ? (
          <span className={styles.fieldHint}>{field.description}</span>
        ) : null}
        <div className={styles.checklistItems}>
          {(field.options ?? []).map((opt) => (
            <label key={opt.value} className={styles.checklistItem}>
              <input
                type="checkbox"
                checked={selected.has(opt.value)}
                disabled={disabled}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(opt.value);
                  else next.delete(opt.value);
                  onChange((field.options ?? []).map((o) => o.value).filter((v) => next.has(v)));
                }}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (field.type === 'boolean') {
    return (
      <Toggle
        label={field.label}
        checked={Boolean(value ?? field.defaultValue ?? false)}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (field.type === 'color') {
    return (
      <ColorField
        field={field}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  if (field.type === 'select') {
    return (
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{field.label}</span>
        {field.description ? (
          <span className={styles.fieldHint}>{field.description}</span>
        ) : null}
        <select
          className={styles.control}
          disabled={disabled}
          value={String(value ?? field.defaultValue ?? '')}
          onChange={(e) => onChange(e.target.value)}
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === 'textarea') {
    return (
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{field.label}</span>
        {field.description ? (
          <span className={styles.fieldHint}>{field.description}</span>
        ) : null}
        <textarea
          className={`${styles.control} ${styles.textarea}`}
          rows={10}
          spellCheck={false}
          placeholder={field.placeholder}
          disabled={disabled}
          value={String(value ?? field.defaultValue ?? '')}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }

  return (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>{field.label}</span>
      {field.description ? (
        <span className={styles.fieldHint}>{field.description}</span>
      ) : null}
      <input
        className={styles.control}
        type={field.type === 'password' ? 'password' : 'text'}
        placeholder={field.placeholder}
        disabled={disabled}
        value={String(value ?? field.defaultValue ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function configSummary(
  fields: SettingsField[],
  config: Record<string, unknown>,
): string {
  if (fields.length === 0) return 'No options';

  const bits = fields.slice(0, 3).map((field) => {
    const raw = config[field.key] ?? field.defaultValue;
    if (field.type === 'boolean') {
      return `${field.label}: ${raw ? 'on' : 'off'}`;
    }
    if (field.type === 'color') {
      const hex = normalizeHex(raw);
      const opt = field.options?.find((o) => normalizeHex(o.value) === hex);
      return `${field.label}: ${opt?.label ?? hex ?? '—'}`;
    }
    if (field.type === 'textarea') {
      const lines = String(raw ?? '').split('\n').filter((l) => l.trim()).length;
      return `${field.label}: ${lines ? `${lines} líneas` : '—'}`;
    }
    if (field.type === 'checklist') {
      const list = Array.isArray(raw) ? (raw as string[]) : [];
      return `${field.label}: ${list.length ? list.length : '—'}`;
    }
    if (field.type === 'select') {
      const opt = field.options?.find((o) => o.value === String(raw ?? ''));
      return `${field.label}: ${opt?.label ?? String(raw ?? '—')}`;
    }
    const text = String(raw ?? '').trim();
    return `${field.label}: ${text || '—'}`;
  });

  const extra = fields.length > 3 ? ` · +${fields.length - 3} more` : '';
  return bits.join(' · ') + extra;
}

/** Keys whose value in `draft` differs from `base` (any key order). */
function changedKeys(draft: Record<string, unknown>, base: Record<string, unknown>): string[] {
  return Object.keys(draft).filter(
    (key) => JSON.stringify(draft[key]) !== JSON.stringify(base[key]),
  );
}

export function ToolCard({
  tool,
  state,
  onToggle,
  onConfigChange,
  busy,
}: Props) {
  const [configOpen, setConfigOpen] = useState(false);
  const panelId = useId();
  const hasFields = tool.settingsFields.length > 0;

  // Edits go to a local draft and are saved with «Aplicar cambios»: saving on
  // every keystroke re-rendered the page busy (fields disabled) and the
  // focused field lost the keyboard.
  // `base` is the saved config the draft started from; only the keys edited
  // since then are applied, merged over the latest saved config, so a change
  // saved elsewhere meanwhile (another tab, the board header button…) stays.
  const saved = state.config;
  const [{ draft, base }, setEdit] = useState(() => ({ draft: saved, base: saved }));
  const edited = changedKeys(draft, base);
  const dirty = edited.length > 0;

  const setDraft = (update: (prev: Record<string, unknown>) => Record<string, unknown>) =>
    setEdit((prev) => ({ ...prev, draft: update(prev.draft) }));

  // Saved config changed: follow it, keeping unapplied edits on top.
  useEffect(() => {
    setEdit((prev) => {
      const keys = changedKeys(prev.draft, prev.base);
      if (!keys.length) return { draft: saved, base: saved };
      const draft = { ...saved };
      for (const key of keys) draft[key] = prev.draft[key];
      return { draft, base: saved };
    });
  }, [saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const apply = () => {
    if (!dirty || busy) return;
    const next = { ...saved };
    for (const key of edited) next[key] = draft[key];
    onConfigChange(next);
  };
  const discard = () => setEdit({ draft: saved, base: saved });

  return (
    <article className={styles.root} data-enabled={state.enabled || undefined}>
      <div className={styles.head}>
        <div className={styles.identity}>
          <div
            className={styles.icon}
            dangerouslySetInnerHTML={{
              __html:
                typeof tool.icon === 'string'
                  ? tool.icon
                  : '<span>•</span>',
            }}
          />
          <div>
            <h3 className={styles.name}>{tool.name}</h3>
            <p className={styles.description}>{tool.description}</p>
            {tool.usesGlobalSecrets?.length ? (
              <p className={styles.secrets}>
                Uses: {tool.usesGlobalSecrets.join(', ')}
              </p>
            ) : null}
          </div>
        </div>
        <Toggle
          label={state.enabled ? 'Visible' : 'Hidden'}
          checked={state.enabled}
          disabled={busy}
          onChange={onToggle}
        />
      </div>

      {hasFields ? (
        <div className={styles.config}>
          <button
            type="button"
            className={styles.configToggle}
            aria-expanded={configOpen}
            aria-controls={panelId}
            onClick={() => setConfigOpen((v) => !v)}
          >
            <span className={styles.configToggleLeft}>
              <span className={styles.chevron} aria-hidden>
                {configOpen ? '▾' : '▸'}
              </span>
              <span className={styles.configLabel}>Configuration</span>
            </span>
            {!configOpen ? (
              <span className={styles.configSummary}>
                {dirty ? (
                  <span className={styles.unsavedTag}>Cambios sin aplicar · </span>
                ) : null}
                {configSummary(tool.settingsFields, draft)}
              </span>
            ) : (
              <span className={styles.configHint}>Hide options</span>
            )}
          </button>

          {configOpen ? (
            <div
              className={styles.fields}
              id={panelId}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  apply();
                }
              }}
            >
              {tool.settingsFields.map((field, i) => {
                const prev = tool.settingsFields[i - 1];
                const heading =
                  field.section && field.section !== prev?.section ? field.section : null;
                return (
                  <Fragment key={field.key}>
                    {heading ? <h4 className={styles.sectionHeading}>{heading}</h4> : null}
                    <FieldControl
                      field={field}
                      value={draft[field.key]}
                      disabled={!state.enabled}
                      onChange={(next) =>
                        setDraft((prev) => ({ ...prev, [field.key]: next }))
                      }
                    />
                  </Fragment>
                );
              })}
              {tool.renderSettingsExtra
                ? tool.renderSettingsExtra({
                    config: draft,
                    disabled: !state.enabled,
                    onConfigChange: (patch) => setDraft((prev) => ({ ...prev, ...patch })),
                  })
                : null}
              {state.enabled ? (
                <div className={styles.applyBar} data-dirty={dirty || undefined}>
                  <span className={styles.applyStatus} role="status">
                    {busy && dirty
                      ? 'Guardando…'
                      : dirty
                        ? 'Cambios sin aplicar (⌘/Ctrl+Enter)'
                        : 'Todo guardado'}
                  </span>
                  <button
                    type="button"
                    className={styles.discardButton}
                    disabled={!dirty || busy}
                    onClick={discard}
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    className={styles.applyButton}
                    disabled={!dirty || busy}
                    onClick={apply}
                  >
                    Aplicar cambios
                  </button>
                </div>
              ) : null}
              {!state.enabled ? (
                <p className={styles.configDisabledNote}>
                  Enable the tool to edit these options.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
