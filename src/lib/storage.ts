import { AccessSchedule, RouterCredentials } from '../types/router';
import { INITIAL_PREVIEW_SCHEDULES } from '../data/huaweiDn8245v';

const CREDS_KEY = 'we_dn8245v_credentials_v1';
const ALIASES_KEY = 'we_dn8245v_aliases_v1';
const SCHEDULES_KEY = 'we_dn8245v_schedules_v1';
const BLOCKED_KEY = 'we_dn8245v_blocked_macs_v1';
const SPEED_NOTES_KEY = 'we_dn8245v_speed_notes_v1';

export const DEFAULT_CREDENTIALS: RouterCredentials = {
  host: '192.168.1.1',
  username: 'admin',
  password: '',
  rememberPassword: true,
  proxyUrl: '',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or privacy mode blocked — ignore silently.
  }
}

export function loadCredentials(): RouterCredentials {
  const saved = safeRead<Partial<RouterCredentials>>(CREDS_KEY, {});
  return {
    ...DEFAULT_CREDENTIALS,
    ...saved,
  };
}

export function saveCredentials(creds: RouterCredentials): void {
  const toPersist: RouterCredentials = {
    host: creds.host.trim() || '192.168.1.1',
    username: creds.username.trim(),
    password: creds.rememberPassword ? creds.password : '',
    rememberPassword: creds.rememberPassword,
    proxyUrl: creds.proxyUrl.trim(),
  };
  safeWrite(CREDS_KEY, toPersist);
}

export function clearSavedCredentials(): void {
  try {
    window.localStorage.removeItem(CREDS_KEY);
  } catch {
    // Ignore storage error
  }
}

export function loadDeviceAliases(): Record<string, string> {
  return safeRead<Record<string, string>>(ALIASES_KEY, {});
}

export function saveDeviceAliases(aliases: Record<string, string>): void {
  safeWrite(ALIASES_KEY, aliases);
}

export function loadSchedules(): AccessSchedule[] {
  return safeRead<AccessSchedule[]>(SCHEDULES_KEY, INITIAL_PREVIEW_SCHEDULES);
}

export function saveSchedules(schedules: AccessSchedule[]): void {
  safeWrite(SCHEDULES_KEY, schedules);
}

export function loadBlockedMacs(): string[] | null {
  return safeRead<string[] | null>(BLOCKED_KEY, null);
}

export function saveBlockedMacs(macs: string[]): void {
  safeWrite(BLOCKED_KEY, macs);
}

export interface SpeedPlanMap {
  [mac: string]: { downloadMbps: number; uploadMbps: number };
}

export function loadSpeedPlans(): SpeedPlanMap {
  return safeRead<SpeedPlanMap>(SPEED_NOTES_KEY, {});
}

export function saveSpeedPlans(plans: SpeedPlanMap): void {
  safeWrite(SPEED_NOTES_KEY, plans);
}
