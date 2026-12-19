import { AccessSchedule, MacFilterState, RouterCredentials } from '../types/router';
import { INITIAL_PREVIEW_SCHEDULES } from '../data/huaweiDn8245v';

const CREDS_KEY = 'we_dn8245v_credentials_v1';
const ALIASES_KEY = 'we_dn8245v_aliases_v1';
const SCHEDULES_KEY = 'we_dn8245v_schedules_v1';
const BLOCKED_KEY = 'we_dn8245v_blocked_macs_v1';
const ALLOWED_KEY = 'we_dn8245v_allowed_macs_v1';
const FILTER_MODE_KEY = 'we_dn8245v_filter_mode_v1';
const KNOWN_MACS_KEY = 'we_dn8245v_known_macs_v1';
const GITHUB_REPO_KEY = 'we_dn8245v_github_repo_v1';
const SELF_MAC_KEY = 'we_dn8245v_self_mac_v1';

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

export function loadKnownMacs(): string[] {
  return safeRead<string[]>(KNOWN_MACS_KEY, []);
}

export function saveKnownMacs(macs: string[]): void {
  safeWrite(KNOWN_MACS_KEY, Array.from(new Set(macs.map((m) => m.toUpperCase()))));
}

export function loadGithubRepo(): string {
  return safeRead<string>(GITHUB_REPO_KEY, '');
}

export function saveGithubRepo(repo: string): void {
  safeWrite(GITHUB_REPO_KEY, repo.trim());
}

export function loadMacFilterState(): MacFilterState {
  const mode = safeRead<string>(FILTER_MODE_KEY, 'blacklist');
  if (mode === 'off') return 'off';
  return mode === 'whitelist' ? 'whitelist' : 'blacklist';
}

export function saveMacFilterState(mode: MacFilterState): void {
  safeWrite(FILTER_MODE_KEY, mode);
}

export function loadAllowedMacs(): string[] {
  return safeRead<string[]>(ALLOWED_KEY, []);
}

export function saveAllowedMacs(macs: string[]): void {
  safeWrite(ALLOWED_KEY, Array.from(new Set(macs.map((m) => m.toUpperCase()))));
}

export function loadSelfMac(): string | null {
  const saved = safeRead<string | null>(SELF_MAC_KEY, null);
  return saved ? saved.toUpperCase().replace(/-/g, ':') : null;
}

export function saveSelfMac(mac: string | null): void {
  if (!mac) {
    try {
      window.localStorage.removeItem(SELF_MAC_KEY);
    } catch {
      // Ignore storage error
    }
    return;
  }
  safeWrite(SELF_MAC_KEY, mac.toUpperCase().replace(/-/g, ':'));
}
