/**
 * Description templates, configured in Options as plain text:
 *
 *   [[Bug]]
 *   ## Qué pasa
 *   …
 *   [[Historia de usuario]]
 *   …
 *
 * Each `[[Name]]` line starts a template; its body (Markdown) runs until the
 * next `[[…]]` line.
 */

export type Template = {
  name: string;
  markdown: string;
};

export const DEFAULT_TEMPLATES = `[[Bug]]
## Qué pasa
Describe el error.

## Pasos para reproducirlo
1. Paso 1
2. Paso 2

## Resultado esperado
Qué debería pasar.

## Entorno
- Navegador / app: …
- Usuario o enlace: …

[[Historia de usuario]]
**Como** … **quiero** … **para** …

## Criterios de aceptación
- [ ] …
- [ ] …


[[Checklist de hecho]]
- [ ] Código revisado
- [ ] Tests añadidos o actualizados
- [ ] Probado en staging
- [ ] Documentación actualizada
`;

const HEADER = /^\s*\[\[(.+?)\]\]\s*$/;

export function parseTemplates(text: string): Template[] {
  const templates: Template[] = [];
  let current: { name: string; lines: string[] } | null = null;
  const push = () => {
    if (!current) return;
    const markdown = current.lines.join('\n').replace(/^\n+|\s+$/g, '');
    if (current.name && markdown) templates.push({ name: current.name, markdown });
  };
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(HEADER);
    if (header) {
      push();
      current = { name: (header[1] ?? '').trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  push();
  return templates;
}
