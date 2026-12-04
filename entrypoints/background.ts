import '@/src/tools';
import {
  isOktRequest,
  isSettingsRequest,
  type OktEvent,
  type OktResponse,
} from '@/src/core/messaging';
import { checkForUpdate } from '@/src/core/release';
import type { PublicSettings } from '@/src/core/types';
import {
  clearSecret,
  getPublicSettings,
  getSecret,
  migrateOnInstall,
  setSecrets,
  setToolConfig,
  setToolEnabled,
} from '@/src/core/storage';
import {
  GitHubError,
  handleCiBuildAction,
} from '@/src/tools/ci-build/githubApi';
import { handleNativeAction } from '@/src/tools/herdr-task/nativeHost';
import { handlePrStatusAction } from '@/src/tools/pr-status/prApi';
import {
  SentryError,
  handleSentryAction,
} from '@/src/tools/sentry-resolve/sentryApi';

async function broadcastSettings(settings: PublicSettings): Promise<void> {
  const event: OktEvent = { type: 'SETTINGS_UPDATED', settings };
  const tabs = await browser.tabs.query({
    url: ['https://kanbanflow.com/*', 'https://*.kanbanflow.com/*'],
  });
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id == null) return;
      try {
        await browser.tabs.sendMessage(tab.id, event);
      } catch {
        // Tab may not have the content script yet
      }
    }),
  );
}

/**
 * Strip Origin/Referer on Sentry API calls so CSRF does not reject
 * chrome-extension://.
 *
 * Must ONLY touch the extension's own requests (made from the service worker,
 * i.e. not tied to any tab). Applied to every request it broke sentry.io
 * itself: the web app at {org}.sentry.io calls {region}.sentry.io/api/
 * cross-origin with credentials, and without Origin Sentry answers
 * `Access-Control-Allow-Origin: *`, which browsers reject for credentialed
 * requests → CORS errors and Sentry never loads.
 *
 * `tabIds` is only allowed on session rules, so this is a session rule
 * (re-installed on every service-worker start).
 */
const SENTRY_STRIP_ORIGIN_RULE_ID = 1001;

async function ensureSentryOriginRules(): Promise<void> {
  try {
    // Remove the old global dynamic rule left by previous versions.
    await browser.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [SENTRY_STRIP_ORIGIN_RULE_ID],
    });
    await browser.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [SENTRY_STRIP_ORIGIN_RULE_ID],
      addRules: [
        {
          id: SENTRY_STRIP_ORIGIN_RULE_ID,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [
              { header: 'Origin', operation: 'remove' },
              { header: 'Referer', operation: 'remove' },
            ],
          },
          condition: {
            regexFilter: '^https://([^/]+\\.)?sentry\\.io/api/',
            resourceTypes: ['xmlhttprequest', 'other'],
            // Only requests not tied to a tab (our service worker fetches).
            tabIds: [browser.tabs.TAB_ID_NONE],
            // Belt and braces: never touch requests started by Sentry pages.
            excludedInitiatorDomains: ['sentry.io'],
          },
        },
      ],
    });
  } catch (err) {
    console.warn('[OpoKanbanTools] Failed to install Sentry origin rules', err);
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void migrateOnInstall();
    void ensureSentryOriginRules();
  });

  void ensureSentryOriginRules();

  browser.action.onClicked.addListener(() => {
    void browser.runtime.openOptionsPage();
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isOktRequest(message)) return false;

    void (async () => {
      try {
        if (message.type === 'CHECK_UPDATE') {
          const token = await getSecret('github');
          const data = await checkForUpdate(token);
          const response: OktResponse = { ok: true, data };
          sendResponse(response);
          return;
        }

        if (!isSettingsRequest(message)) {
          const payload = message.payload ?? {};
          const data =
            message.type === 'SENTRY'
              ? await handleSentryAction(message.action, payload)
              : message.type === 'PR_STATUS'
                ? await handlePrStatusAction(message.action, payload)
                : message.type === 'NATIVE'
                  ? await handleNativeAction(message.action, payload)
                  : await handleCiBuildAction(message.action, payload);
          const response: OktResponse = { ok: true, data };
          sendResponse(response);
          return;
        }

        let settings;
        switch (message.type) {
          case 'GET_SETTINGS':
            settings = await getPublicSettings();
            break;
          case 'SET_TOOL_ENABLED':
            settings = await setToolEnabled(message.toolId, message.enabled);
            break;
          case 'SET_TOOL_CONFIG':
            settings = await setToolConfig(message.toolId, message.config);
            break;
          case 'SET_SECRETS':
            settings = await setSecrets(message.secrets);
            break;
          case 'CLEAR_SECRET':
            settings = await clearSecret(message.key);
            break;
          default:
            throw new Error('Unhandled message');
        }

        if (message.type !== 'GET_SETTINGS') {
          void broadcastSettings(settings);
        }

        const response: OktResponse = { ok: true, settings };
        sendResponse(response);
      } catch (err) {
        const response: OktResponse = {
          ok: false,
          error: err instanceof Error ? err.message : 'Storage error',
          status:
            err instanceof GitHubError || err instanceof SentryError
              ? err.status
              : undefined,
        };
        sendResponse(response);
      }
    })();

    return true;
  });
});
