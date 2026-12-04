import { registerTool } from '@/src/core/registry';
import { mountTimeProgress } from './timeProgress';

export const TOOL_ID = 'time-progress';

/** Gauge — Options card icon. */
const gaugeIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h18"/><path d="M3 17h11" stroke-width="3.5"/><path d="M7 8h10"/><path d="M12 8V4"/></svg>`;

const WARN_OPTIONS = ['0.7', '0.8', '0.9'];

registerTool({
  id: TOOL_ID,
  name: 'Progreso de tiempo',
  description:
    'Barra fina en el borde inferior de las tarjetas con estimación: tiempo registrado frente a estimado. Ámbar al acercarse y roja al pasarse.',
  icon: gaugeIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'warnAt',
      label: 'Aviso a partir de',
      description: 'Porcentaje del estimado desde el que la barra se pone ámbar.',
      type: 'select',
      defaultValue: '0.8',
      options: [
        { value: '0.7', label: '70 %' },
        { value: '0.8', label: '80 %' },
        { value: '0.9', label: '90 %' },
      ],
    },
  ],
  mountBoard: ({ config }) =>
    mountTimeProgress({
      warnAt: Number(
        WARN_OPTIONS.includes(String(config.warnAt)) ? config.warnAt : 0.8,
      ),
    }),
});
