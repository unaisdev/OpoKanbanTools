/**
 * "Test A/B en Firebase": the experiment draft, its validation and the text
 * the modal copies. Firebase has no public API to create A/B experiments, so
 * the draft is prepared here and entered in the Firebase console.
 */

export type ValueType = 'string' | 'number' | 'boolean' | 'json';
export type Platform = 'android' | 'ios' | 'web';

export type Variant = { name: string; value: string };

export type ExperimentDraft = {
  name: string;
  description: string;
  /** Remote Config parameter key (must already exist in Firebase). */
  parameter: string;
  valueType: ValueType;
  /** First entry is the baseline. */
  variants: Variant[];
  platforms: Platform[];
  /** Share of the targeted users included in the experiment (1–100). */
  percent: number;
  /** Extra targeting (app version, country, audience…), free text. */
  targeting: string;
  goal: string;
  otherGoals: string;
};

export const MAX_VARIANTS = 8;

export const PLATFORMS: Platform[] = ['android', 'ios', 'web'];

/** Prefix used in experiment names, as the team already does in Firebase. */
export const PLATFORM_TAG: Record<Platform, string> = {
  android: 'ANDROID',
  ios: 'iOS',
  web: 'WEB',
};

export const PLATFORM_LABEL: Record<Platform, string> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Web',
};

export const VALUE_TYPE_LABEL: Record<ValueType, string> = {
  string: 'Cadena',
  number: 'Número',
  boolean: 'Booleano',
  json: 'JSON',
};

/** Firebase's built-in goals; any Analytics event name also works. */
export const GOAL_SUGGESTIONS = [
  'Usuarios sin fallos',
  'Retención (1 día)',
  'Retención (2-3 días)',
  'Retención (4-7 días)',
  'Retención (8-14 días)',
  'Retención (15+ días)',
  'Ingresos por compras',
  'Ingresos totales estimados',
  'Participación de los usuarios',
];

const PARAMETER_RE = /^[A-Za-z_][A-Za-z0-9_]{0,255}$/;

export const kanbanUrl = (taskId: string | null): string =>
  taskId ? `https://kanbanflow.com/t/${taskId}` : '';

export const consoleUrl = (projectId: string): string =>
  `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/experiments/list`;

/** Task title without leading tags such as `[US-Task]`. */
export function cleanTitle(title: string): string {
  return title.replace(/^(\s*\[[^\]]*\]\s*)+/, '').trim() || title.trim();
}

export function parsePlatforms(text: string): Platform[] {
  const wanted = text.toLowerCase();
  return PLATFORMS.filter((p) => wanted.includes(p));
}

export function variantLetter(index: number): string {
  return String.fromCharCode('A'.charCodeAt(0) + index - 1);
}

export function defaultDraft(args: {
  title: string;
  taskId: string | null;
  platforms: Platform[];
  goal: string;
}): ExperimentDraft {
  const name = cleanTitle(args.title);
  const link = kanbanUrl(args.taskId);
  return {
    name,
    description: link ? `${name}\nKanban: ${link}` : name,
    parameter: '',
    valueType: 'string',
    variants: [
      { name: 'Baseline', value: '' },
      { name: 'Variant A', value: '' },
    ],
    platforms: args.platforms.length ? args.platforms : ['android', 'ios'],
    percent: 100,
    targeting: '',
    goal: args.goal,
    otherGoals: '',
  };
}

export function experimentName(draft: ExperimentDraft, platform: Platform): string {
  return `[${PLATFORM_TAG[platform]}] ${draft.name.trim()}`;
}

/** Equal split, as Firebase proposes by default; sums exactly 100. */
export function weights(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(100 / count);
  return Array.from({ length: count }, (_, i) => base + (i < 100 - base * count ? 1 : 0));
}

/** Error for one variant value, or null. */
export function valueError(type: ValueType, value: string): string | null {
  const v = value.trim();
  if (type === 'number') {
    return v !== '' && Number.isFinite(Number(v)) ? null : 'Tiene que ser un número.';
  }
  if (type === 'boolean') {
    return v === 'true' || v === 'false' ? null : 'Tiene que ser true o false.';
  }
  if (type === 'json') {
    try {
      JSON.parse(v);
      return null;
    } catch {
      return 'JSON no válido.';
    }
  }
  return null;
}

export type DraftErrors = {
  name?: string;
  parameter?: string;
  platforms?: string;
  percent?: string;
  variants: Array<string | null>;
  /** Non-blocking notes. */
  warnings: string[];
};

export function validate(draft: ExperimentDraft): DraftErrors {
  const errors: DraftErrors = { variants: [], warnings: [] };
  if (!draft.name.trim()) errors.name = 'Ponle un nombre.';
  if (!draft.parameter.trim()) errors.parameter = 'Escribe la clave de la remote config.';
  else if (!PARAMETER_RE.test(draft.parameter.trim())) {
    errors.parameter = 'Solo letras, números y _, sin empezar por número.';
  }
  if (!draft.platforms.length) errors.platforms = 'Elige al menos una plataforma.';
  if (!Number.isInteger(draft.percent) || draft.percent < 1 || draft.percent > 100) {
    errors.percent = 'Entre 1 y 100.';
  }
  errors.variants = draft.variants.map((v, i) =>
    i > 0 && !v.name.trim() ? 'Ponle un nombre.' : valueError(draft.valueType, v.value),
  );

  const seen = new Map<string, string>();
  for (const v of draft.variants) {
    const key = v.value.trim();
    const other = seen.get(key);
    if (other !== undefined) {
      errors.warnings.push(`«${other}» y «${v.name}» tienen el mismo valor.`);
    } else seen.set(key, v.name);
  }
  if (draft.valueType === 'string' && draft.variants.some((v) => !v.value.trim())) {
    errors.warnings.push('Hay variantes con el valor vacío.');
  }
  if (!draft.goal.trim()) errors.warnings.push('Sin objetivo principal: Firebase lo pide en el paso 3.');
  return errors;
}

export function hasErrors(errors: DraftErrors): boolean {
  return Boolean(
    errors.name ||
      errors.parameter ||
      errors.platforms ||
      errors.percent ||
      errors.variants.some(Boolean),
  );
}

/** Plain-text summary, in the order of the console's steps, one block per platform. */
export function summaryText(draft: ExperimentDraft, taskId: string | null): string {
  const split = weights(draft.variants.length);
  const blocks = draft.platforms.map((platform) => {
    const lines = [
      experimentName(draft, platform),
      '',
      '1. Variantes',
      `   Parámetro: ${draft.parameter.trim()} (${VALUE_TYPE_LABEL[draft.valueType]})`,
      ...draft.variants.map(
        (v, i) => `   ${v.name.trim() || `Variant ${variantLetter(i)}`} (${split[i]}%): ${v.value}`,
      ),
      '2. Segmentación',
      `   App: ${PLATFORM_LABEL[platform]}`,
      ...(draft.targeting.trim() ? [`   Condiciones: ${draft.targeting.trim()}`] : []),
      `   Usuarios expuestos: ${draft.percent}%`,
      '3. Objetivos',
      `   Principal: ${draft.goal.trim() || '—'}`,
      ...(draft.otherGoals.trim() ? [`   Otros: ${draft.otherGoals.trim()}`] : []),
      '4. Nombre y descripción',
      `   ${experimentName(draft, platform)}`,
      ...draft.description
        .trim()
        .split('\n')
        .map((l) => `   ${l}`),
    ];
    return lines.join('\n');
  });
  const link = kanbanUrl(taskId);
  return [blocks.join('\n\n———\n\n'), link && !draft.description.includes(link) ? `\nKanban: ${link}` : '']
    .filter(Boolean)
    .join('\n');
}
