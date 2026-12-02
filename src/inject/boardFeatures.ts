import type { PublicSettings } from '@/src/core/types';
import { getAllTools } from '@/src/core/registry';

type ActiveFeature = {
  configKey: string;
  cleanup: () => void;
};

const active = new Map<string, ActiveFeature>();

/**
 * Mounts / unmounts board-level tool integrations (`ToolDefinition.mountBoard`)
 * according to the enabled state and config in settings.
 */
export function syncBoardFeatures(settings: PublicSettings): void {
  for (const tool of getAllTools()) {
    if (!tool.mountBoard) continue;

    const state = settings.tools[tool.id];
    const enabled = state?.enabled ?? tool.defaultEnabled;
    const config = state?.config ?? {};
    const configKey = JSON.stringify(config);
    const current = active.get(tool.id);

    if (current && (!enabled || current.configKey !== configKey)) {
      safeCleanup(tool.id, current);
      active.delete(tool.id);
    }

    if (enabled && !active.has(tool.id)) {
      try {
        const cleanup = tool.mountBoard({ config });
        active.set(tool.id, { configKey, cleanup });
      } catch (err) {
        console.warn(`[OpoKanbanTools] mountBoard failed for "${tool.id}"`, err);
      }
    }
  }
}

export function unmountBoardFeatures(): void {
  for (const [id, feature] of active) safeCleanup(id, feature);
  active.clear();
}

function safeCleanup(id: string, feature: ActiveFeature): void {
  try {
    feature.cleanup();
  } catch (err) {
    console.warn(`[OpoKanbanTools] board cleanup failed for "${id}"`, err);
  }
}
