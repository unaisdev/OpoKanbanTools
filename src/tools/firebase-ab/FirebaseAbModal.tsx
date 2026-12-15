import { useEffect, useMemo, useState } from 'react';
import type { ToolModalProps } from '@/src/core/types';
import {
  GOAL_SUGGESTIONS,
  MAX_VARIANTS,
  PLATFORM_LABEL,
  PLATFORMS,
  VALUE_TYPE_LABEL,
  consoleUrl,
  defaultDraft,
  experimentName,
  hasErrors,
  parsePlatforms,
  summaryText,
  validate,
  variantLetter,
  weights,
  type ExperimentDraft,
  type Platform,
  type ValueType,
} from './experiment';
import styles from './FirebaseAbModal.module.css';

export const DEFAULT_PROJECT_ID = 'opositatest-1358';
export const DEFAULT_PLATFORMS = 'android, ios';

const DRAFT_PREFIX = 'okt-firebase-ab:';

function loadDraft(taskId: string | null): ExperimentDraft | null {
  if (!taskId) return null;
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + taskId);
    return raw ? (JSON.parse(raw) as ExperimentDraft) : null;
  } catch {
    return null;
  }
}

function saveDraft(taskId: string | null, draft: ExperimentDraft | null): void {
  if (!taskId) return;
  try {
    if (draft) localStorage.setItem(DRAFT_PREFIX + taskId, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_PREFIX + taskId);
  } catch {
    // Storage full or blocked: the draft just is not remembered.
  }
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('data-okt', 'clipboard');
    area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/** Value placeholder per type. */
const VALUE_PLACEHOLDER: Record<ValueType, string> = {
  string: 'Texto',
  number: '0',
  boolean: '',
  json: '{ "clave": "valor" }',
};

export function FirebaseAbModal({ task, config }: ToolModalProps) {
  const projectId =
    (typeof config.projectId === 'string' && config.projectId.trim()) || DEFAULT_PROJECT_ID;
  const initial = useMemo(
    () =>
      defaultDraft({
        title: task.title,
        taskId: task.taskId,
        platforms: parsePlatforms(
          typeof config.platforms === 'string' ? config.platforms : DEFAULT_PLATFORMS,
        ),
        goal: typeof config.goal === 'string' ? config.goal.trim() : '',
      }),
    [task.title, task.taskId, config.platforms, config.goal],
  );
  const [draft, setDraft] = useState<ExperimentDraft>(
    () => ({ ...initial, ...loadDraft(task.taskId) }),
  );
  const [touched, setTouched] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => saveDraft(task.taskId, draft), [task.taskId, draft]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(null), 1600);
    return () => window.clearTimeout(t);
  }, [copied]);

  const errors = validate(draft);
  const invalid = hasErrors(errors);
  const split = weights(draft.variants.length);
  const show = (msg: string | undefined | null) =>
    touched && msg ? <p className={styles.fieldError}>{msg}</p> : null;

  const update = (patch: Partial<ExperimentDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const updateVariant = (index: number, patch: Partial<ExperimentDraft['variants'][number]>) =>
    setDraft((d) => ({
      ...d,
      variants: d.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    }));

  const setType = (valueType: ValueType) =>
    setDraft((d) => ({
      ...d,
      valueType,
      variants:
        valueType === 'boolean'
          ? d.variants.map((v, i) =>
              v.value === 'true' || v.value === 'false'
                ? v
                : { ...v, value: i === 0 ? 'false' : 'true' },
            )
          : d.variants,
    }));

  const addVariant = () =>
    setDraft((d) =>
      d.variants.length >= MAX_VARIANTS
        ? d
        : {
            ...d,
            variants: [
              ...d.variants,
              {
                name: `Variant ${variantLetter(d.variants.length)}`,
                value: d.valueType === 'boolean' ? 'true' : '',
              },
            ],
          },
    );

  const removeVariant = (index: number) =>
    setDraft((d) => ({ ...d, variants: d.variants.filter((_, i) => i !== index) }));

  const togglePlatform = (platform: Platform) =>
    setDraft((d) => ({
      ...d,
      platforms: d.platforms.includes(platform)
        ? d.platforms.filter((p) => p !== platform)
        : PLATFORMS.filter((p) => p === platform || d.platforms.includes(p)),
    }));

  const copyValue = async (key: string, text: string) => {
    if (await copy(text)) setCopied(key);
  };

  const copySummary = async (open: boolean) => {
    setTouched(true);
    if (invalid) return;
    const ok = await copy(summaryText(draft, task.taskId));
    setCopied(ok ? 'summary' : null);
    if (open) window.open(consoleUrl(projectId), '_blank', 'noopener');
  };

  const reset = () => {
    setDraft(initial);
    setTouched(false);
  };

  const copyBtn = (key: string, text: string, label = 'Copiar') => (
    <button
      type="button"
      className={styles.copyBtn}
      onClick={() => void copyValue(key, text)}
      disabled={!text.trim()}
      title={`Copiar: ${text}`}
    >
      {copied === key ? 'Copiado' : label}
    </button>
  );

  return (
    <div className={styles.root}>
      <p className={styles.explain}>
        Firebase no permite crear experimentos por API: aquí preparas el test y
        lo copias en la consola (<span className={styles.mono}>{projectId}</span>
        ). El parámetro de Remote Config tiene que existir antes.
      </p>

      <section className={styles.section}>
        <label className={styles.sectionTitle} htmlFor="okt-ab-param">
          Remote config
        </label>
        <div className={styles.inputRow}>
          <input
            id="okt-ab-param"
            className={`${styles.input} ${styles.mono}`}
            value={draft.parameter}
            onChange={(e) => update({ parameter: e.target.value.trim() })}
            placeholder="rc_app_nombre_del_parametro"
            spellCheck={false}
            autoComplete="off"
            autoFocus
          />
          <select
            className={styles.select}
            value={draft.valueType}
            onChange={(e) => setType(e.target.value as ValueType)}
            aria-label="Tipo de valor"
          >
            {(Object.keys(VALUE_TYPE_LABEL) as ValueType[]).map((t) => (
              <option key={t} value={t}>
                {VALUE_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        {show(errors.parameter)}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Variantes</div>
        {draft.variants.map((v, i) => (
          <div key={i} className={styles.variant}>
            <div className={styles.variantHead}>
              {i === 0 ? (
                <span className={styles.variantName}>Baseline</span>
              ) : (
                <input
                  className={`${styles.input} ${styles.variantNameInput}`}
                  value={v.name}
                  onChange={(e) => updateVariant(i, { name: e.target.value })}
                  aria-label={`Nombre de la variante ${i}`}
                />
              )}
              <span className={styles.weight}>{split[i]}%</span>
              {i > 0 && draft.variants.length > 2 ? (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => removeVariant(i)}
                  aria-label={`Quitar ${v.name}`}
                  title="Quitar variante"
                >
                  ×
                </button>
              ) : null}
            </div>
            {draft.valueType === 'boolean' ? (
              <select
                className={styles.select}
                value={v.value}
                onChange={(e) => updateVariant(i, { value: e.target.value })}
                aria-label={`Valor de ${v.name}`}
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : draft.valueType === 'json' ? (
              <textarea
                className={`${styles.textarea} ${styles.mono}`}
                value={v.value}
                onChange={(e) => updateVariant(i, { value: e.target.value })}
                placeholder={VALUE_PLACEHOLDER.json}
                spellCheck={false}
                rows={3}
                aria-label={`Valor de ${v.name}`}
              />
            ) : (
              <input
                className={styles.input}
                type="text"
                inputMode={draft.valueType === 'number' ? 'decimal' : undefined}
                value={v.value}
                onChange={(e) => updateVariant(i, { value: e.target.value })}
                placeholder={
                  i === 0 && draft.valueType === 'string'
                    ? 'Valor actual (control)'
                    : VALUE_PLACEHOLDER[draft.valueType]
                }
                aria-label={`Valor de ${v.name}`}
              />
            )}
            {show(errors.variants[i])}
          </div>
        ))}
        {draft.variants.length < MAX_VARIANTS ? (
          <button type="button" className={styles.linkBtn} onClick={addVariant}>
            + Añadir variante
          </button>
        ) : null}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Segmentación</div>
        <div className={styles.checks} role="group" aria-label="Plataformas">
          {PLATFORMS.map((p) => (
            <label key={p} className={styles.check}>
              <input
                type="checkbox"
                checked={draft.platforms.includes(p)}
                onChange={() => togglePlatform(p)}
              />
              {PLATFORM_LABEL[p]}
            </label>
          ))}
        </div>
        {show(errors.platforms)}
        <p className={styles.muted}>Un experimento por plataforma, como en Firebase.</p>
        <div className={styles.grid}>
          <label htmlFor="okt-ab-percent">Usuarios expuestos</label>
          <div className={styles.percent}>
            <input
              id="okt-ab-percent"
              className={styles.input}
              type="number"
              min={1}
              max={100}
              value={Number.isFinite(draft.percent) ? draft.percent : ''}
              onChange={(e) => update({ percent: Number.parseInt(e.target.value, 10) })}
            />
            <span>%</span>
          </div>
          <label htmlFor="okt-ab-targeting">Condiciones</label>
          <input
            id="okt-ab-targeting"
            className={styles.input}
            value={draft.targeting}
            onChange={(e) => update({ targeting: e.target.value })}
            placeholder="Opcional: versión ≥ 5.2, país ES, audiencia…"
          />
        </div>
        {show(errors.percent)}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Objetivos</div>
        <div className={styles.grid}>
          <label htmlFor="okt-ab-goal">Principal</label>
          <input
            id="okt-ab-goal"
            className={styles.input}
            list="okt-ab-goals"
            value={draft.goal}
            onChange={(e) => update({ goal: e.target.value })}
            placeholder="Métrica de Firebase o evento de Analytics"
          />
          <label htmlFor="okt-ab-other">Otros</label>
          <input
            id="okt-ab-other"
            className={styles.input}
            list="okt-ab-goals"
            value={draft.otherGoals}
            onChange={(e) => update({ otherGoals: e.target.value })}
            placeholder="Opcional, separados por comas"
          />
        </div>
        <datalist id="okt-ab-goals">
          {GOAL_SUGGESTIONS.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </section>

      <section className={styles.section}>
        <label className={styles.sectionTitle} htmlFor="okt-ab-name">
          Nombre y descripción
        </label>
        <input
          id="okt-ab-name"
          className={styles.input}
          value={draft.name}
          onChange={(e) => update({ name: e.target.value })}
        />
        {show(errors.name)}
        <p className={styles.muted}>
          Se le antepone la plataforma: {experimentName(draft, draft.platforms[0] ?? 'android')}
        </p>
        <textarea
          className={styles.textarea}
          value={draft.description}
          onChange={(e) => update({ description: e.target.value })}
          rows={3}
          aria-label="Descripción"
        />
      </section>

      {errors.warnings.length ? (
        <ul className={styles.warn}>
          {errors.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}

      {!invalid ? (
        <section className={styles.section}>
          <div className={styles.sectionTitle}>Para pegar en Firebase</div>
          <p className={styles.muted}>
            Crear experimento → Remote Config. Copia cada valor en su paso:
          </p>
          <dl className={styles.paste}>
            {draft.platforms.map((p) => (
              <div key={p} className={styles.pasteRow}>
                <dt>Nombre {PLATFORM_LABEL[p]}</dt>
                <dd className={styles.pasteValue}>{experimentName(draft, p)}</dd>
                <dd>{copyBtn(`name-${p}`, experimentName(draft, p))}</dd>
              </div>
            ))}
            <div className={styles.pasteRow}>
              <dt>Descripción</dt>
              <dd className={styles.pasteValue}>{draft.description}</dd>
              <dd>{copyBtn('description', draft.description)}</dd>
            </div>
            <div className={styles.pasteRow}>
              <dt>Parámetro</dt>
              <dd className={`${styles.pasteValue} ${styles.mono}`}>{draft.parameter}</dd>
              <dd>{copyBtn('parameter', draft.parameter)}</dd>
            </div>
            {draft.variants.map((v, i) => (
              <div key={i} className={styles.pasteRow}>
                <dt>{v.name || `Variant ${variantLetter(i)}`}</dt>
                <dd className={`${styles.pasteValue} ${styles.mono}`}>{v.value}</dd>
                <dd>{copyBtn(`variant-${i}`, v.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <div className={styles.footer}>
        <button type="button" className={styles.button} onClick={reset}>
          Restablecer
        </button>
        <span className={styles.spacer} />
        <button type="button" className={styles.button} onClick={() => void copySummary(false)}>
          {copied === 'summary' ? 'Resumen copiado' : 'Copiar resumen'}
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          onClick={() => void copySummary(true)}
          title="Copia el resumen y abre A/B Testing en la consola de Firebase"
        >
          Copiar y abrir Firebase
        </button>
      </div>
      {touched && invalid ? (
        <p className={styles.fieldError}>Revisa los campos marcados.</p>
      ) : null}
    </div>
  );
}
