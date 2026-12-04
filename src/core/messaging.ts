import type { UpdateCheckResult } from './release';
import type { GlobalSecretKey, PublicSettings, Secrets } from './types';

export type OktSettingsRequest =
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_TOOL_ENABLED'; toolId: string; enabled: boolean }
  | { type: 'SET_TOOL_CONFIG'; toolId: string; config: Record<string, unknown> }
  | { type: 'SET_SECRETS'; secrets: Partial<Secrets> }
  | { type: 'CLEAR_SECRET'; key: GlobalSecretKey };

export type OktUpdateRequest = { type: 'CHECK_UPDATE' };

export type OktCiBuildRequest = {
  type: 'CI_BUILD';
  action: string;
  payload?: Record<string, unknown>;
};

export type OktSentryRequest = {
  type: 'SENTRY';
  action: string;
  payload?: Record<string, unknown>;
};

export type OktPrStatusRequest = {
  type: 'PR_STATUS';
  action: string;
  payload?: Record<string, unknown>;
};

export type OktNativeRequest = {
  type: 'NATIVE';
  action: string;
  payload?: Record<string, unknown>;
};

export type OktRequest =
  | OktSettingsRequest
  | OktUpdateRequest
  | OktCiBuildRequest
  | OktSentryRequest
  | OktPrStatusRequest
  | OktNativeRequest;

export type OktEvent = {
  type: 'SETTINGS_UPDATED';
  settings: PublicSettings;
};

export type OktResponse =
  | { ok: true; settings: PublicSettings }
  | { ok: true; data: unknown }
  | { ok: false; error: string; status?: number };

async function sendRaw(message: OktRequest): Promise<OktResponse> {
  return (await browser.runtime.sendMessage(message)) as OktResponse;
}

export async function sendMessage(
  message: OktSettingsRequest,
): Promise<PublicSettings> {
  const response = await sendRaw(message);
  if (!response?.ok) {
    throw new Error(
      !response || !('error' in response)
        ? 'Unknown messaging error'
        : response.error,
    );
  }
  if (!('settings' in response)) {
    throw new Error('Unexpected response shape');
  }
  return response.settings;
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const response = await sendRaw({ type: 'CHECK_UPDATE' });
  if (!response?.ok) {
    throw new Error(
      !response || !('error' in response)
        ? 'Unknown messaging error'
        : response.error,
    );
  }
  if (!('data' in response)) {
    throw new Error('Unexpected response shape');
  }
  return response.data as UpdateCheckResult;
}

export function isOktRequest(value: unknown): value is OktRequest {
  if (!value || typeof value !== 'object') return false;
  const type = (value as { type?: unknown }).type;
  return (
    type === 'GET_SETTINGS' ||
    type === 'SET_TOOL_ENABLED' ||
    type === 'SET_TOOL_CONFIG' ||
    type === 'SET_SECRETS' ||
    type === 'CLEAR_SECRET' ||
    type === 'CHECK_UPDATE' ||
    type === 'CI_BUILD' ||
    type === 'SENTRY' ||
    type === 'PR_STATUS' ||
    type === 'NATIVE'
  );
}

export function isSettingsRequest(
  value: OktRequest,
): value is OktSettingsRequest {
  return (
    value.type !== 'CI_BUILD' &&
    value.type !== 'SENTRY' &&
    value.type !== 'PR_STATUS' &&
    value.type !== 'NATIVE' &&
    value.type !== 'CHECK_UPDATE'
  );
}
