import {
  AccessSchedule,
  CommandLogEntry,
  ConnectedDevice,
  GitHubReleaseInfo,
  LineStats,
  MacFilterState,
  RouterCredentials,
  WifiNetworkInfo,
} from '../types/router';
import { DAY_OPTIONS } from '../data/huaweiDn8245v';

/**
 * Native bridge injected by our Android APK (MainActivity.kt).
 * When present, all router HTTP/CGI requests run directly inside Android
 * with zero CORS or Mixed-Content blocks.
 */
export interface AndroidRouterBridge {
  login(host: string, username: string, password: string): string;
  getDevicesRaw(): string;
  setMacBlocked(mac: string, block: boolean): string;
  setMacFilterMode?(policy: string): string;
  getLineStatsRaw?(): string;
  getWifiInfoRaw?(): string;
  rebootRouter?(): string;
  applyParentalSchedule?(
    mac: string,
    mode: string,
    startTime: string,
    endTime: string,
    daysCsv: string,
    enabled: boolean
  ): string;
  openRouterWeb(path: string): void;
  getVersionName?(): string;
  getLocalIpAddress?(): string;
  setProtectedMac?(mac: string): void;
  getLastHttpDebug?(): string;
  inspectWlanFilterPage?(): string;
  logout?(): string;
}

declare global {
  interface Window {
    AndroidRouter?: AndroidRouterBridge;
  }
}

export function hasNativeAndroidBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.AndroidRouter);
}

function encodeBase64(value: string): string {
  try {
    return window.btoa(unescape(encodeURIComponent(value)));
  } catch {
    return '';
  }
}

export function normalizeRouterHost(rawHost: string): string {
  const cleaned = rawHost
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return cleaned || '192.168.1.1';
}

export function getRouterBaseUrl(rawHost: string): string {
  return `https://${normalizeRouterHost(rawHost)}`;
}

export function isPageHttps(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:';
}

export function buildCommandId(): string {
  return `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function formatTimeNow(): string {
  return new Date().toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function buildLoginRequestSpec(creds: RouterCredentials): CommandLogEntry {
  const base = getRouterBaseUrl(creds.host);
  const maskedPass = creds.password
    ? `${encodeBase64(creds.password).slice(0, 4)}***`
    : '<base64>';
  return {
    id: buildCommandId(),
    timestamp: formatTimeNow(),
    action: 'تسجيل الدخول (/asp/Login.asp)',
    method: 'POST',
    url: `${base}/asp/Login.asp`,
    body: `UserName=${encodeURIComponent(creds.username)}&PassWord=${maskedPass}&Language=english&x.X_HW_Token=<rand_token>`,
    statusNote: hasNativeAndroidBridge()
      ? 'يجلب الرمز من /asp/GetRandCount.asp ثم يسجل الدخول مباشرة عبر تطبيق الأندرويد.'
      : 'يتطلب جلب الرمز أولاً من /asp/GetRandCount.asp',
  };
}

export function buildBlockMacRequestSpec(
  host: string,
  mac: string,
  block: boolean,
  noteOverride?: string
): CommandLogEntry {
  const base = getRouterBaseUrl(host);
  if (block) {
    return {
      id: buildCommandId(),
      timestamp: formatTimeNow(),
      action: `حظر الجهاز ${mac}`,
      method: 'POST',
      url: `${base}/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
      body: `x.SourceMACAddress=${mac}&x.SSIDName=SSID1&x.X_HW_Token=<onttoken>`,
      statusNote: noteOverride || 'يُرسل رمز onttoken جديداً من wlanmacfilter.asp قبل الحفظ.',
    };
  }
  return {
    id: buildCommandId(),
    timestamp: formatTimeNow(),
    action: `فك حظر الجهاز ${mac}`,
    method: 'POST',
    url: `${base}/html/bbsp/wlanmacfilter/del.cgi?RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
    body: `InternetGatewayDevice.X_HW_Security.WLANMacFilter.{id}=&x.X_HW_Token=<onttoken>`,
    statusNote: noteOverride || 'يحذف قاعدة الـ MAC المطابقة من القائمة السوداء.',
  };
}

export function buildScheduleRequestSpec(
  host: string,
  schedule: AccessSchedule
): CommandLogEntry {
  const base = getRouterBaseUrl(host);
  const repeatDays = schedule.days.join(',');
  return {
    id: buildCommandId(),
    timestamp: formatTimeNow(),
    action: `حفظ جدول زمني (${schedule.title})`,
    method: 'POST',
    url: `${base}/html/bbsp/parentalctrl/parentalctrltime.asp`,
    body: `x.MAC=${schedule.deviceMac}&x.Mode=${schedule.mode}&x.StartTime=${schedule.startTime}&x.EndTime=${schedule.endTime}&x.RepeatDay=${repeatDays}&x.Enable=${schedule.enabled ? 1 : 0}&x.X_HW_Token=<onttoken>`,
    statusNote: 'يعتمد على مسار الرقابة الأبوية الخاص بإصدار الفيرموير.',
  };
}

export interface LiveLoginResult {
  ok: boolean;
  reason?: 'mixed-content' | 'cors-or-unreachable' | 'auth-failed';
  message: string;
  privilegeLevel?: string;
  isAdmin?: boolean;
  loginDebug?: HttpDebugRecord;
}

/**
 * Attempts a real session login:
 * 1) Inside our Android APK -> uses native AndroidRouter bridge directly against 192.168.1.1!
 * 2) In browser -> uses optional local bridge proxy or reports honest CORS/HTTPS limitation.
 */
export async function attemptRouterLogin(
  creds: RouterCredentials
): Promise<LiveLoginResult> {
  const host = normalizeRouterHost(creds.host);

  // Native Android APK path — real direct LAN connection!
  if (hasNativeAndroidBridge() && window.AndroidRouter) {
    try {
      const rawJson = window.AndroidRouter.login(host, creds.username, creds.password);
      const parsed = JSON.parse(rawJson) as {
        ok?: boolean;
        message?: string;
        privilegeLevel?: string;
        isAdmin?: boolean;
        loginDebug?: HttpDebugRecord;
      };
      if (parsed.ok) {
        return {
          ok: true,
          message: parsed.message || 'تم الاتصال براوتر WE بنجاح!',
          privilegeLevel: parsed.privilegeLevel,
          isAdmin: parsed.isAdmin,
          loginDebug: parsed.loginDebug,
        };
      }
      return {
        ok: false,
        reason: 'auth-failed',
        message:
          parsed.message ||
          'تعذّر تسجيل الدخول. تأكد من الاتصال بواي فاي الراوتر وصحة اسم المستخدم وكلمة المرور.',
        loginDebug: parsed.loginDebug,
      };
    } catch {
      return {
        ok: false,
        reason: 'cors-or-unreachable',
        message: 'حدث خطأ أثناء الاتصال المباشر بالراوتر من تطبيق الأندرويد.',
      };
    }
  }

  const proxy = creds.proxyUrl.trim().replace(/\/+$/, '');

  if (proxy) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${proxy}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host,
          username: creds.username,
          password: creds.password,
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) {
        return {
          ok: false,
          reason: 'auth-failed',
          message: 'الوسيط المحلي رد برفض الدخول. تأكد من اسم المستخدم وكلمة المرور.',
        };
      }
      const data = (await res.json()) as { ok?: boolean; hasCookie?: boolean };
      if (data.ok && data.hasCookie) {
        return { ok: true, message: 'تم الاتصال بالراوتر عبر الوسيط المحلي بنجاح.' };
      }
      return {
        ok: false,
        reason: 'auth-failed',
        message: 'لم يرجع الراوتر جلسة دخول صالحة. راجع بيانات الدخول.',
      };
    } catch {
      return {
        ok: false,
        reason: 'cors-or-unreachable',
        message: 'تعذّر الوصول إلى رابط الوسيط المحلي. تأكد أن السكربت يعمل على نفس الجهاز.',
      };
    }
  }

  if (isPageHttps()) {
    return {
      ok: false,
      reason: 'mixed-content',
      message:
        'المتصفح يعمل عبر HTTPS ولذلك يمنع الاتصال المباشر بعنوان http://' +
        host +
        ' (Mixed Content + CORS). استخدم تطبيق الأندرويد أو وضع المعاينة أو الوسيط المحلي.',
    };
  }

  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3500);
    await fetch(`http://${host}/asp/GetRandCount.asp`, {
      method: 'GET',
      credentials: 'include',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    return {
      ok: false,
      reason: 'cors-or-unreachable',
      message:
        'وصل الطلب للشبكة لكن الراوتر لا يرسل ترويسات CORS للمتصفح، لذا يلزم تطبيق الأندرويد أو الوسيط المحلي.',
    };
  } catch {
    return {
      ok: false,
      reason: 'cors-or-unreachable',
      message:
        'تعذّر الوصول مباشرة إلى ' +
        host +
        ' من المتصفح بسبب قيود CORS أو لأن الجهاز ليس على نفس شبكة الواي فاي.',
    };
  }
}

export async function fetchLiveDevices(
  proxyUrl: string
): Promise<{
  devices: ConnectedDevice[];
  filterMode?: MacFilterState;
  filterMacs?: string[];
  diag?: string;
  error?: string;
  sampleSnippet?: string;
} | null> {
  // 1) Native Android APK path
  if (hasNativeAndroidBridge() && window.AndroidRouter) {
    try {
      const jsonStr = window.AndroidRouter.getDevicesRaw();
      const data = JSON.parse(jsonStr) as {
        ok?: boolean;
        devicesRaw?: string;
        macFilterRaw?: string;
        filterPolicy?: string;
        diag?: string;
        error?: string;
      };
      if (!data.devicesRaw && !data.diag && !data.error) return null;
      const filterSet = parseHuaweiBlockedMacs(data.macFilterRaw || '');
      const parsed = parseHuaweiUserDevInfo(data.devicesRaw || '', filterSet);
      const filterMode: MacFilterState | undefined =
        data.filterPolicy === 'off'
          ? 'off'
          : data.filterPolicy === 'whitelist'
          ? 'whitelist'
          : data.filterPolicy === 'blacklist'
          ? 'blacklist'
          : undefined;
      return {
        devices: parsed,
        filterMode,
        filterMacs: Array.from(filterSet),
        diag: data.diag,
        error: data.error,
        sampleSnippet: (data.devicesRaw || '').replace(/\s+/g, ' ').slice(0, 700),
      };
    } catch {
      return null;
    }
  }

  // 2) Optional local Node proxy path
  const proxy = proxyUrl.trim().replace(/\/+$/, '');
  if (!proxy) return null;
  try {
    const res = await fetch(`${proxy}/devices`);
    if (!res.ok) return null;
    const data = (await res.json()) as { raw?: string };
    if (!data.raw) return null;
    return { devices: parseHuaweiUserDevInfo(data.raw) };
  } catch {
    return null;
  }
}

export function setNativeMacBlocked(
  mac: string,
  addToList: boolean
): { ok: boolean; message: string; diag?: string } | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter) return null;
  try {
    const resJson = window.AndroidRouter.setMacBlocked(mac, addToList);
    const parsed = JSON.parse(resJson) as { ok?: boolean; message?: string; diag?: string };
    return {
      ok: Boolean(parsed.ok),
      message:
        parsed.message || (parsed.ok ? 'تم إرسال الأمر للراوتر بنجاح.' : 'تعذّر تنفيذ الأمر.'),
      diag: parsed.diag,
    };
  } catch {
    return { ok: false, message: 'فشل التواصل مع الراوتر لتنفيذ أمر القائمة.' };
  }
}

export function setNativeMacFilterMode(
  policy: MacFilterState
): { ok: boolean; message: string; diag?: string } | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.setMacFilterMode) return null;
  try {
    const resJson = window.AndroidRouter.setMacFilterMode(policy);
    const parsed = JSON.parse(resJson) as { ok?: boolean; message?: string; diag?: string };
    return {
      ok: Boolean(parsed.ok),
      message:
        parsed.message ||
        (parsed.ok ? 'تم تحديث وضع القائمة على الراوتر.' : 'تعذّر تغيير وضع القائمة.'),
      diag: parsed.diag,
    };
  } catch {
    return { ok: false, message: 'فشل التواصل مع الراوتر لتغيير وضع القائمة.' };
  }
}

export function buildFilterModeRequestSpec(
  host: string,
  policy: MacFilterState,
  noteOverride?: string
): CommandLogEntry {
  const base = getRouterBaseUrl(host);
  const body =
    policy === 'off'
      ? 'x.WlanMacFilterRight=0&x.X_HW_Token=<onttoken>'
      : `x.WlanMacFilterRight=1&x.MacFilterPolicy=${policy === 'whitelist' ? 1 : 0}&x.X_HW_Token=<onttoken>`;
  return {
    id: buildCommandId(),
    timestamp: formatTimeNow(),
    action:
      policy === 'off'
        ? 'إيقاف فلترة MAC بالكامل'
        : policy === 'whitelist'
        ? 'تفعيل القائمة البيضاء (Whitelist)'
        : 'تفعيل القائمة السوداء (Blacklist)',
    method: 'POST',
    url: `${base}/html/bbsp/wlanmacfilter/set.cgi?x=InternetGatewayDevice.X_HW_Security&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
    body,
    statusNote:
      noteOverride || 'يتطلب رمز onttoken جديداً من صفحة wlanmacfilter.asp.',
  };
}

export function openNativeRouterWeb(path: string): boolean {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter) return false;
  window.AndroidRouter.openRouterWeb(path);
  return true;
}

export function getNativeLocalIp(): string | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.getLocalIpAddress) return null;
  try {
    const ip = window.AndroidRouter.getLocalIpAddress().trim();
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? ip : null;
  } catch {
    return null;
  }
}

export function syncNativeProtectedMac(mac: string | null): void {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.setProtectedMac) return;
  try {
    window.AndroidRouter.setProtectedMac(mac ? mac.toUpperCase().replace(/-/g, ':') : '');
  } catch {
    // Ignore native bridge error
  }
}

/**
 * Extracts MAC addresses listed in Huawei `wlanmacfilter.asp`.
 */
export function parseHuaweiBlockedMacs(raw: string): Set<string> {
  const blocked = new Set<string>();
  const macRegex = /([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}/g;
  const ctorRegex = /new\s+(?:stMacFilter\w*|MacFilterInfo\w*|WLANMacFilter\w*)\(([\s\S]*?)\)/g;
  let match: RegExpExecArray | null;
  while ((match = ctorRegex.exec(raw)) !== null) {
    const m = match[1].match(macRegex);
    if (m) {
      for (const addr of m) {
        blocked.add(addr.toUpperCase().replace(/-/g, ':'));
      }
    }
  }
  return blocked;
}

function decodeHuaweiEscapes(s: string): string {
  return s
    .replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) =>
      String.fromCharCode(parseInt(h, 16))
    )
    .replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) =>
      String.fromCharCode(parseInt(h, 16))
    )
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'");
}

function unescapeJsString(s: string): string {
  return decodeHuaweiEscapes(s);
}

function splitJsArgs(argList: string): string[] {
  const result: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < argList.length; i++) {
    const ch = argList[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\') {
      current += ch;
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ',') {
      result.push(unescapeJsString(current.trim()));
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim().length > 0 || argList.trimEnd().endsWith(',')) {
    result.push(unescapeJsString(current.trim()));
  }
  return result;
}

interface HuaweiCtorRecord {
  ctorName: string;
  args: string[];
  fields: Record<string, string>;
}

/**
 * Extracts `function Ctor(p0, p1, ...) { this.Field = p0; ... }` definitions
 * and binds `new Ctor(v0, v1, ...)` calls into named field maps so positional
 * Huawei ASP tuples decode cleanly regardless of firmware version.
 */
function extractHuaweiCtorRecords(
  raw: string,
  ctorNames: string[]
): HuaweiCtorRecord[] {
  const paramMap = new Map<string, string[]>();
  const propMap = new Map<string, Record<number, string>>();

  const fnRegex =
    /function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{([\s\S]{0,4000}?)\}/g;
  let fnMatch: RegExpExecArray | null;
  while ((fnMatch = fnRegex.exec(raw)) !== null) {
    const name = fnMatch[1];
    if (!ctorNames.some((n) => n.toLowerCase() === name.toLowerCase())) continue;
    const params = fnMatch[2]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    paramMap.set(name.toLowerCase(), params);

    const body = fnMatch[3];
    const indexToField: Record<number, string> = {};
    const assignRegex = /this\.([A-Za-z0-9_]+)\s*=\s*([A-Za-z0-9_]+)\s*;/g;
    let am: RegExpExecArray | null;
    while ((am = assignRegex.exec(body)) !== null) {
      const pIdx = params.indexOf(am[2]);
      if (pIdx >= 0) {
        indexToField[pIdx] = am[1];
      }
    }
    propMap.set(name.toLowerCase(), indexToField);
  }

  const nameGroup = ctorNames.join('|');
  const newRegex = new RegExp(`new\\s+(${nameGroup})\\(([\\s\\S]*?)\\)`, 'gi');
  const records: HuaweiCtorRecord[] = [];
  let m: RegExpExecArray | null;
  while ((m = newRegex.exec(raw)) !== null) {
    const ctorName = m[1];
    const key = ctorName.toLowerCase();
    const args = splitJsArgs(m[2]);
    const fields: Record<string, string> = {};
    const params = paramMap.get(key) || [];
    const mappedProps = propMap.get(key) || {};
    for (let i = 0; i < args.length; i++) {
      const val = args[i];
      if (mappedProps[i]) fields[mappedProps[i]] = val;
      if (params[i] && !fields[params[i]]) fields[params[i]] = val;
    }
    records.push({ ctorName, args, fields });
  }
  return records;
}

function isRandomizedMac(mac: string): boolean {
  const secondChar = mac.charAt(1).toUpperCase();
  return secondChar === '2' || secondChar === '6' || secondChar === 'A' || secondChar === 'E';
}

function scoreDeviceName(raw: string, mac: string, ip: string): number {
  const v = raw.trim();
  if (!v || v.length < 2 || v.length > 64) return -1;
  if (v === ip || v.toUpperCase().replace(/-/g, ':') === mac) return -1;
  if (/^InternetGatewayDevice\./i.test(v)) return -1;
  if (/^(--|-|n\/?a|none|null|undefined|unknown|true|false|yes|no|all|any)$/i.test(v)) return -1;
  if (/^(online|offline|active|inactive|connected|disconnected|idle)$/i.test(v)) return -1;
  if (/^(dhcp|static|auto|manual|ipv4|ipv6|bridge|route|router|ap|sta|internet)$/i.test(v)) return -1;
  if (/^(wifi|wi-fi|wireless|eth|ethernet|wired|lan|wan|2\.4g|5g|2\.4ghz|5ghz|dual)$/i.test(v)) return -1;
  if (/^(ssid\d*|lan\d+|wlan\d+|wan\d+|br\d+|ppp\d*|ath\d+|wl\d+|rai\d+|ra\d+|port\d+)$/i.test(v)) return -1;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) return -1;
  if (/^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(v)) return -1;
  if (/^[0-9A-Fa-f:]+::[0-9A-Fa-f:]*$/.test(v)) return -1;
  if (/^0x[0-9A-Fa-f]+$/i.test(v)) return -1;
  if (/^\d+([.:/ -]\d+)*$/.test(v)) return -1;
  if (/^\d+\s*(d|h|m|s|day|days|hr|hrs|min|mins|sec|secs)\b/i.test(v)) return -1;
  if (!/[a-zA-Z\u0600-\u06FF]/.test(v)) return -1;

  // Low-priority generic DHCP class / device type tokens (only use if no real HostName exists)
  if (/^(android-dhcp|dhcpcd|udhcp|msft\s*\d|huawei:android|linux\b)/i.test(v)) return 12;
  if (/^(other|normal|default|generic|device|host|client|pc|stb|computer|smartphone|phone|mobile|tablet|tv|console|iot|camera|printer)$/i.test(v)) {
    return 10;
  }

  let score = 80;
  if (/[\u0600-\u06FF]/.test(v)) score += 10;
  if (/[-\s_]/.test(v) || /\d/.test(v)) score += 4;
  return score;
}

function pickBestDeviceName(
  args: string[],
  mac: string,
  ip: string,
  isUserDeviceLayout: boolean
): { name: string; score: number } {
  let bestName = '';
  let bestScore = -1;

  for (let i = 0; i < args.length; i++) {
    const raw = args[i];
    const base = scoreDeviceName(raw, mac, ip);
    if (base < 0) continue;

    let adjusted = base;
    if (isUserDeviceLayout && base >= 80) {
      // Classic Huawei USERDevice layout:
      // Domain(0), IpAddr(1), MacAddr(2), Port(3), IpType(4), DevType(5),
      // DevStatus(6), PortType(7), Time(8), HostName(9), ..., UserDevAlias(11+)
      if (i === 9) adjusted += 25;
      else if (i >= 10) adjusted += 15;
      else if (i === 5) adjusted -= 20;
    }

    if (adjusted > bestScore) {
      bestScore = adjusted;
      bestName = raw.trim();
    }
  }

  if (bestScore >= 0 && bestName) {
    return { name: bestName, score: bestScore };
  }
  return { name: `جهاز (${mac.slice(-5)})`, score: 0 };
}

function detectCategory(hostname: string): ConnectedDevice['category'] {
  if (/tv|samsung.*tv|lg|tcl|sony|bravia|roku|chromecast|firetv|androidtv|webos/i.test(hostname)) {
    return 'tv';
  }
  if (/iphone|android|galaxy|redmi|xiaomi|poco|oppo|realme|vivo|huawei|honor|infinix|tecno|oneplus|pixel|phone|sm-[agns]/i.test(hostname)) {
    return 'phone';
  }
  if (/desktop|laptop|macbook|imac|pc-|win-|thinkpad|latitude|inspiron|pavilion|lenovo|dell|hp-|asus|acer|msi/i.test(hostname)) {
    return 'laptop';
  }
  if (/tab|ipad|matepad/i.test(hostname)) {
    return 'tablet';
  }
  if (/ps4|ps5|playstation|xbox|nintendo|switch/i.test(hostname)) {
    return 'console';
  }
  return 'other';
}

function extractExplicitNameFromSnippet(
  snippet: string,
  mac: string,
  ip: string
): { name: string; score: number } | null {
  const fieldPatterns: { regex: RegExp; bonus: number }[] = [
    { regex: /["']?UserDevAlias["']?\s*[:=]\s*["']([^"']{1,64})["']/i, bonus: 35 },
    { regex: /["']?(?:HostName|DeviceName|DevName|Alias)["']?\s*[:=]\s*["']([^"']{1,64})["']/i, bonus: 25 },
    { regex: /["']?Name["']?\s*[:=]\s*["']([^"']{1,64})["']/i, bonus: 15 },
  ];

  let bestName = '';
  let bestScore = -1;
  for (const { regex, bonus } of fieldPatterns) {
    const m = snippet.match(regex);
    if (!m) continue;
    const candidate = unescapeJsString(m[1]).trim();
    const base = scoreDeviceName(candidate, mac, ip);
    if (base < 0) continue;
    const total = base + bonus;
    if (total > bestScore) {
      bestScore = total;
      bestName = candidate;
    }
  }
  if (bestScore >= 0) return { name: bestName, score: bestScore };
  return null;
}

const REGEX_5G_PORT =
  /\b5\s*g(?:hz)?\b|5\.0\s*g|ssid[-_\s]?[5-8]\b|wlan[-_\s]?[5-8]\b|wlan2\b|\bath[2-9]\b|\brai\d*\b|\bwl1\b|\b11ac\b|\b11ax\b|\b11na\b|\b11a\b|vht/i;
const REGEX_LAN_PORT =
  /\blan[-_\s]?[1-8]\b|\beth(?:ernet)?[-_\s]?\d*\b|\bwired\b/i;
const REGEX_24G_PORT =
  /2\.4\s*g(?:hz)?|ssid[-_\s]?[1-4]\b|wlan[-_\s]?[1-4]\b|\bath[01]\b|\bra0\b|\bwl0\b|\b11n\b|\b11bg\b|\b11b\b|\b11g\b/i;

/**
 * Robust parser for Huawei DN8245V-56 / EchoLife device endpoints.
 * Handles USERDevice(...), USERDeviceNew(...), DhcpInfo(...), LanUserDevInfo(...),
 * JSON/object-literal IP+MAC rows, and WLAN associated-station enrichment (2.4G vs 5G).
 */
export function parseHuaweiUserDevInfo(
  rawInput: string,
  blockedSet: Set<string> = new Set()
): ConnectedDevice[] {
  const raw = decodeHuaweiEscapes(rawInput);
  const deviceMap = new Map<
    string,
    { device: ConnectedDevice; nameScore: number; hasSpecificPort: boolean }
  >();

  const upsertDevice = (
    macRaw: string,
    ip: string,
    hostname: string,
    nameScore: number,
    isOnline: boolean,
    portInfo: string
  ) => {
    const mac = macRaw.toUpperCase().replace(/-/g, ':');
    if (mac === '00:00:00:00:00:00' || mac === 'FF:FF:FF:FF:FF:FF') return;

    const has5g = REGEX_5G_PORT.test(portInfo);
    const has24g = REGEX_24G_PORT.test(portInfo);
    const hasLan = REGEX_LAN_PORT.test(portInfo);
    const hasSpecificPort = has5g || has24g || hasLan;
    const connectionType: ConnectedDevice['connectionType'] = has5g
      ? 'wifi-5g'
      : has24g
      ? 'wifi-2.4g'
      : hasLan
      ? 'lan'
      : 'wifi-2.4g';

    const isBlocked = blockedSet.has(mac);
    const signalLabel =
      connectionType === 'lan'
        ? 'كابل Ethernet'
        : connectionType === 'wifi-5g'
        ? 'Wi-Fi 5GHz'
        : 'Wi-Fi 2.4GHz';

    const existing = deviceMap.get(mac);
    if (existing) {
      if (nameScore > existing.nameScore) {
        existing.device.hostname = hostname;
        existing.device.category = detectCategory(hostname);
        existing.nameScore = nameScore;
      }
      if ((!existing.device.ip || existing.device.ip === '0.0.0.0') && ip && ip !== '0.0.0.0') {
        existing.device.ip = ip;
      }
      if (has5g || (!existing.hasSpecificPort && hasSpecificPort)) {
        existing.device.connectionType = connectionType;
        existing.device.signalLabel =
          existing.nameScore === 0 && isRandomizedMac(mac)
            ? `${signalLabel} · MAC عشوائي`
            : signalLabel;
        existing.hasSpecificPort = hasSpecificPort;
      }
      if (!isBlocked && isOnline && !existing.device.online) {
        existing.device.online = true;
        existing.device.leaseOrUptime = 'متصل الآن';
      }
      return;
    }

    const fallbackNote =
      nameScore === 0 && isRandomizedMac(mac)
        ? 'عنوان MAC خاص (اضغط القلم للتسمية)'
        : isBlocked
        ? 'محظور من القائمة السوداء'
        : isOnline
        ? 'متصل الآن'
        : 'غير متصل حالياً';

    deviceMap.set(mac, {
      nameScore,
      hasSpecificPort,
      device: {
        mac,
        ip,
        hostname,
        connectionType,
        category: detectCategory(hostname),
        online: isOnline && !isBlocked,
        blocked: isBlocked,
        leaseOrUptime: fallbackNote,
        signalLabel:
          nameScore === 0 && isRandomizedMac(mac)
            ? `${signalLabel} · MAC عشوائي`
            : signalLabel,
      },
    });
  };

  // Pass 1: Huawei constructor tuples (quote-aware)
  const tupleRegex =
    /new\s+(USERDevice|USERDeviceInfo|USERDeviceNew|stLanUserDevInfo|DhcpInfo|DHCPStaticInfo|DhcpHostInfo)\(([\s\S]*?)\)/g;
  let match: RegExpExecArray | null;

  while ((match = tupleRegex.exec(raw)) !== null) {
    const ctorName = match[1];
    const args = splitJsArgs(match[2]);
    const ip = args.find((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a)) || '0.0.0.0';
    const rawMac = args.find((a) => /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(a));
    if (!rawMac) continue;
    const mac = rawMac.toUpperCase().replace(/-/g, ':');
    const isUserDevLayout =
      /USERDevice/i.test(ctorName) &&
      args.length >= 9 &&
      /^InternetGatewayDevice\./i.test(args[0] || '');
    const picked = pickBestDeviceName(args, mac, ip, isUserDevLayout);
    const isOnline = args.some((a) => a.toLowerCase() === 'online' || a.toLowerCase() === 'active');
    const nonDomainArgs = args.filter((a) => !/^InternetGatewayDevice\./i.test(a));
    const portInfo = nonDomainArgs
      .filter((a) =>
        /ssid|wlan|ath\d+|wl\d+|rai\d*|ra\d+|5\s*g|2\.4\s*g|\blan[-_]?\d+\b|\beth\b|ethernet|wifi|11ac|11ax|11n|11a\b/i.test(
          a
        )
      )
      .join(' ');
    upsertDevice(mac, ip, picked.name, picked.score, isOnline, portInfo);
  }

  // Pass 2: Explicit key-value & IP+MAC line scan
  const rowPatterns = [
    {
      regex:
        /[^\n;{}]*?(\b192\.168\.\d{1,3}\.\d{1,3}\b)[^\n;{}]*?((?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2})[^\n;{}]*/g,
      ipGroup: 1,
      macGroup: 2,
    },
    {
      regex:
        /[^\n;{}]*?((?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2})[^\n;{}]*?(\b192\.168\.\d{1,3}\.\d{1,3}\b)[^\n;{}]*/g,
      ipGroup: 2,
      macGroup: 1,
    },
  ];
  for (const { regex, ipGroup, macGroup } of rowPatterns) {
    let rMatch: RegExpExecArray | null;
    while ((rMatch = regex.exec(raw)) !== null) {
      const snippet = rMatch[0];
      const ip = rMatch[ipGroup];
      const mac = rMatch[macGroup].toUpperCase().replace(/-/g, ':');
      const explicit = extractExplicitNameFromSnippet(snippet, mac, ip);
      let chosenName = explicit?.name || '';
      let chosenScore = explicit?.score ?? -1;

      if (!explicit) {
        const quoted = Array.from(snippet.matchAll(/["']([^"']{2,64})["']/g)).map((m) =>
          unescapeJsString(m[1])
        );
        const fallbackPicked = pickBestDeviceName(quoted, mac, ip, false);
        chosenName = fallbackPicked.name;
        chosenScore = fallbackPicked.score;
      }

      const isOnline = !/offline|inactive/i.test(snippet);
      const cleanedSnippet = snippet.replace(/InternetGatewayDevice\.[^\s"',;)]+/gi, ' ');
      const portInfo = REGEX_5G_PORT.test(cleanedSnippet)
        ? 'SSID5 5G'
        : REGEX_24G_PORT.test(cleanedSnippet)
        ? 'SSID1 2.4G'
        : REGEX_LAN_PORT.test(cleanedSnippet)
        ? 'LAN1'
        : '';
      upsertDevice(mac, ip, chosenName, chosenScore, isOnline, portInfo);
    }
  }

  // Pass 3: Enrich existing devices' 2.4G vs 5G band from WLAN associated-device data
  // (e.g. stAssociatedDevice / AssociatedDevice / wlaninfo.asp / DOM_STA rows that omit IP)
  const staCtorRegex =
    /new\s+(?:stAssociatedDevice|AssociatedDevice|stStaInfo|StaInfo|WlanSta|stWlanSta|stWifiSta)\(([\s\S]*?)\)/gi;
  let staMatch: RegExpExecArray | null;
  while ((staMatch = staCtorRegex.exec(raw)) !== null) {
    const args = splitJsArgs(staMatch[1]);
    const rawMac = args.find((a) => /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(a));
    if (!rawMac) continue;
    const mac = rawMac.toUpperCase().replace(/-/g, ':');
    const existing = deviceMap.get(mac);
    if (!existing) continue;

    const domain = args[0] || '';
    const nonDomain = args.filter((a) => !/^InternetGatewayDevice\./i.test(a)).join(' ');
    const wlanIdxMatch = domain.match(/WLANConfiguration\.(\d+)/i);
    const wlanIdx = wlanIdxMatch ? Number(wlanIdxMatch[1]) : 0;
    const staIs5g = REGEX_5G_PORT.test(nonDomain) || wlanIdx >= 5;
    const staIs24g = !staIs5g && (REGEX_24G_PORT.test(nonDomain) || (wlanIdx >= 1 && wlanIdx <= 4));

    if (staIs5g) {
      existing.device.connectionType = 'wifi-5g';
      existing.device.signalLabel =
        existing.nameScore === 0 && isRandomizedMac(mac)
          ? 'Wi-Fi 5GHz · MAC عشوائي'
          : 'Wi-Fi 5GHz';
      existing.hasSpecificPort = true;
    } else if (staIs24g && !existing.hasSpecificPort) {
      existing.device.connectionType = 'wifi-2.4g';
      existing.device.signalLabel =
        existing.nameScore === 0 && isRandomizedMac(mac)
          ? 'Wi-Fi 2.4GHz · MAC عشوائي'
          : 'Wi-Fi 2.4GHz';
      existing.hasSpecificPort = true;
    }
  }

  // Also check any MAC lines inside <!-- DOM_STA --> / wlaninfo sections
  const staSectionMatch = raw.match(/<!--\s*(?:DOM_STA|\/html\/amp\/wlaninfo\/[\s\S]*?)-->([\s\S]*?)(?=<!--|$)/gi);
  if (staSectionMatch) {
    const staText = staSectionMatch.join('\n');
    const lineMacRegex = /[^\n]*?((?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2})[^\n]*/g;
    let lm: RegExpExecArray | null;
    while ((lm = lineMacRegex.exec(staText)) !== null) {
      const mac = lm[1].toUpperCase().replace(/-/g, ':');
      const existing = deviceMap.get(mac);
      if (!existing) continue;
      const lineClean = lm[0].replace(/InternetGatewayDevice\.[^\s"',;)]+/gi, ' ');
      if (REGEX_5G_PORT.test(lineClean) || /WLANConfiguration\.[5-8]\b/i.test(lm[0])) {
        existing.device.connectionType = 'wifi-5g';
        existing.device.signalLabel =
          existing.nameScore === 0 && isRandomizedMac(mac)
            ? 'Wi-Fi 5GHz · MAC عشوائي'
            : 'Wi-Fi 5GHz';
        existing.hasSpecificPort = true;
      }
    }
  }

  return Array.from(deviceMap.values()).map((entry) => entry.device);
}

/**
 * Checks if a schedule window is active right now (local browser clock).
 */
export function isScheduleCurrentlyActive(
  schedule: AccessSchedule,
  now: Date = new Date()
): boolean {
  if (!schedule.enabled || schedule.days.length === 0) return false;
  const currentJsDay = now.getDay();
  const currentDay = DAY_OPTIONS.find((d) => d.jsDay === currentJsDay)?.code;
  if (!currentDay) return false;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = schedule.startTime.split(':').map(Number);
  const [eh, em] = schedule.endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;

  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return (
      schedule.days.includes(currentDay) &&
      currentMinutes >= startMin &&
      currentMinutes < endMin
    );
  }
  const prevJsDay = (currentJsDay + 6) % 7;
  const prevDay = DAY_OPTIONS.find((d) => d.jsDay === prevJsDay)?.code;
  return (
    (schedule.days.includes(currentDay) && currentMinutes >= startMin) ||
    (Boolean(prevDay) && schedule.days.includes(prevDay!) && currentMinutes < endMin)
  );
}

export function buildRebootRequestSpec(
  host: string,
  noteOverride?: string
): CommandLogEntry {
  const base = getRouterBaseUrl(host);
  return {
    id: buildCommandId(),
    timestamp: formatTimeNow(),
    action: 'إعادة تشغيل الراوتر (ResetBoard)',
    method: 'POST',
    url: `${base}/html/ssmp/reset/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/reset.asp`,
    body: 'x.X_HW_Token=<onttoken>',
    statusNote: noteOverride || 'ينقطع الاتصال لمدة دقيقة إلى دقيقتين أثناء إعادة التشغيل.',
  };
}

export function triggerNativeReboot(): { ok: boolean; message: string; diag?: string } | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.rebootRouter) return null;
  try {
    const raw = window.AndroidRouter.rebootRouter();
    const parsed = JSON.parse(raw) as { ok?: boolean; message?: string; diag?: string };
    return {
      ok: Boolean(parsed.ok),
      message: parsed.message || (parsed.ok ? 'تم إرسال أمر إعادة التشغيل.' : 'تعذّر إعادة التشغيل.'),
      diag: parsed.diag,
    };
  } catch {
    return { ok: false, message: 'فشل إرسال أمر إعادة التشغيل للراوتر.' };
  }
}

export function applyNativeParentalSchedule(
  schedule: AccessSchedule
): { ok: boolean; message: string } | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.applyParentalSchedule) return null;
  try {
    const daysCsv = schedule.days.join(',');
    const raw = window.AndroidRouter.applyParentalSchedule(
      schedule.deviceMac,
      schedule.mode,
      schedule.startTime,
      schedule.endTime,
      daysCsv,
      schedule.enabled
    );
    const parsed = JSON.parse(raw) as { ok?: boolean; message?: string };
    return {
      ok: Boolean(parsed.ok),
      message:
        parsed.message ||
        (parsed.ok ? 'تم إرسال الجدول الزمني للراوتر.' : 'تعذّر تطبيق الجدول على الراوتر.'),
    };
  } catch {
    return { ok: false, message: 'فشل إرسال الجدول الزمني للراوتر.' };
  }
}

function firstMatch(text: string, patterns: RegExp[]): string {
  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1] && m[1].trim() && m[1].trim() !== '--' && m[1].trim() !== '-') {
      return unescapeJsString(m[1]).trim();
    }
  }
  return '—';
}

function formatRateToMbps(val: string): string {
  const num = Number(val.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num > 1_000_000) return (num / 1_000_000).toFixed(1);
  if (num > 500) return (num / 1000).toFixed(1);
  return num.toFixed(1);
}

function formatDbValue(val: string): string {
  if (val === '—') return '—';
  const cleaned = val.replace(/[^\d.\-]/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return '—';
  // Huawei VDSL2 reports NoiseMargin / Attenuation in tenths of dB (e.g. 125 => 12.5 dB)
  if (!cleaned.includes('.') && num >= 60) {
    return (num / 10).toFixed(1);
  }
  return cleaned;
}

function formatUptimeArabic(raw: string): string {
  if (!raw || raw === '—') return '—';
  if (/^\d+$/.test(raw.trim())) {
    const totalSec = Number(raw.trim());
    if (!Number.isFinite(totalSec) || totalSec <= 0) return '—';
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    if (days > 0) return `${days} يوم و${hours} ساعة`;
    if (hours > 0) return `${hours} ساعة و${mins} دقيقة`;
    return `${mins} دقيقة`;
  }
  return raw.trim();
}

function isPublicIpv4(ip: string): boolean {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  if (
    ip === '0.0.0.0' ||
    ip.startsWith('127.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('10.') ||
    ip.startsWith('255.') ||
    ip.startsWith('169.254.')
  ) {
    return false;
  }
  return true;
}

function lookupField(fields: Record<string, string>, keys: string[]): string {
  const entries = Object.entries(fields);
  for (const key of keys) {
    const lower = key.toLowerCase();
    const hit = entries.find(([k]) => k.toLowerCase() === lower);
    if (hit && hit[1] && hit[1].trim() && hit[1].trim() !== '--' && hit[1].trim() !== '-') {
      return hit[1].trim();
    }
  }
  return '';
}

/**
 * Extracts WAN/DSL/DeviceInfo fields across Huawei DN8245V-56 formats:
 * 1) Decodes Huawei `\xHH` escapes across the entire payload
 * 2) Dynamically binds `function stDslInfo / WanInfo / WanPPP / stDeviceInfo` parameter names
 * 3) Matches key/value JS/JSON, rendered DOM text (`<!-- DOM_TEXT -->`), and positional tuples
 */
export function parseHuaweiLineStats(rawInput: string, diag?: string): LineStats {
  const raw = decodeHuaweiEscapes(rawInput);

  let model = firstMatch(raw, [
    /ProductName["']?\s*[:=]\s*["']([^"']{3,48})["']/i,
    /DeviceType["']?\s*[:=]\s*["']([^"']{3,48})["']/i,
    /ModelName["']?\s*[:=]\s*["']([^"']{3,48})["']/i,
    /"?model"?\s*:\s*"([^"]{3,48})"/i,
    /\b(DN8245V(?:-56)?|DG8045|HG\d{3,4}[A-Z0-9-]*|EG\d{3,4}[A-Z0-9-]*)\b/i,
  ]);
  let firmware = firstMatch(raw, [
    /SoftwareVersion["']?\s*[:=]\s*["']([^"']{3,64})["']/i,
    /SoftVersion["']?\s*[:=]\s*["']([^"']{3,64})["']/i,
    /"?SoftwareVersion"?\s*:\s*"([^"]{3,64})"/i,
    /\b(V\d{3}R\d{3}C\d{2}[A-Z0-9]*)\b/,
  ]);
  let uptime = firstMatch(raw, [
    /UpTime["']?\s*[:=]\s*["']?([^"',;}\n]{2,40})/i,
    /SysUpTime["']?\s*[:=]\s*["']?([^"',;}\n]{2,40})/i,
    /SystemUptime["']?\s*[:=]\s*["']?([^"',;}\n]{2,40})/i,
  ]);
  let wanIp = firstMatch(raw, [
    /ExternalIPAddress["']?\s*[:=]\s*["'](\d{1,3}(?:\.\d{1,3}){3})["']/i,
    /IPv4IPAddress["']?\s*[:=]\s*["'](\d{1,3}(?:\.\d{1,3}){3})["']/i,
    /IPAddress["']?\s*[:=]\s*["'](\d{1,3}(?:\.\d{1,3}){3})["']/i,
    /(?:WAN\s*IP|IPv4\s*Address|IP\s*Address)\s*[:\t ]+(\d{1,3}(?:\.\d{1,3}){3})/i,
  ]);
  if (wanIp !== '—' && !isPublicIpv4(wanIp)) wanIp = '—';

  let dns = firstMatch(raw, [
    /DNSServers["']?\s*[:=]\s*["']([^"']{7,48})["']/i,
    /IPv4PrimaryDNS["']?\s*[:=]\s*["'](\d{1,3}(?:\.\d{1,3}){3})["']/i,
    /IPv4DNS1["']?\s*[:=]\s*["'](\d{1,3}(?:\.\d{1,3}){3})["']/i,
    /IPv4DNSServer["']?\s*[:=]\s*["']([^"']{7,48})["']/i,
    /PrimaryDNS["']?\s*[:=]\s*["'](\d{1,3}(?:\.\d{1,3}){3})["']/i,
    /(?:Primary\s*DNS|DNS\s*Servers?)\s*[:\t ]+(\d{1,3}(?:\.\d{1,3}){3}(?:[,\s]+\d{1,3}(?:\.\d{1,3}){3})?)/i,
  ]);

  let downRaw = firstMatch(raw, [
    /DownstreamCurrRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /CurrDownRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownCurrRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /ActualDownRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownstreamRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownStreamCurrRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /LineRateDown["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Downstream\s+(?:Current|Actual|Sync)\s+Rate[^\d\n]{0,30}(\d{3,7}(?:\.\d+)?)/i,
    /Current\s+(?:Downstream|Down)\s+Rate[^\d\n]{0,30}(\d{3,7}(?:\.\d+)?)/i,
    /RxPower["']?\s*[:=]\s*["']?(-?\d+(?:\.\d+)?)/i,
  ]);
  let upRaw = firstMatch(raw, [
    /UpstreamCurrRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /CurrUpRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpCurrRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /ActualUpRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpstreamRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpStreamCurrRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /LineRateUp["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Upstream\s+(?:Current|Actual|Sync)\s+Rate[^\d\n]{0,30}(\d{3,7}(?:\.\d+)?)/i,
    /Current\s+(?:Upstream|Up)\s+Rate[^\d\n]{0,30}(\d{3,7}(?:\.\d+)?)/i,
    /TxPower["']?\s*[:=]\s*["']?(-?\d+(?:\.\d+)?)/i,
  ]);
  let maxDownRaw = firstMatch(raw, [
    /DownstreamMaxRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /MaxDownRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownMaxRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /AttainableDownRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Downstream\s+(?:Max|Attainable)\s+Rate[^\d\n]{0,30}(\d{3,7}(?:\.\d+)?)/i,
  ]);
  let maxUpRaw = firstMatch(raw, [
    /UpstreamMaxRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /MaxUpRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpMaxRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /AttainableUpRate["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Upstream\s+(?:Max|Attainable)\s+Rate[^\d\n]{0,30}(\d{3,7}(?:\.\d+)?)/i,
  ]);
  let snrDownDb = firstMatch(raw, [
    /DownstreamNoiseMargin["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownSnrMargin["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownMargin["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /SNRDown["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Downstream\s+(?:SNR|Noise)\s+Margin[^\d\n]{0,30}(\d{1,3}(?:\.\d+)?)/i,
    /Line\s+(?:Noise|SNR)\s+Margin\s*(?:\(Downstream\))?[^\d\n]{0,25}(\d{1,3}(?:\.\d+)?)/i,
  ]);
  let snrUpDb = firstMatch(raw, [
    /UpstreamNoiseMargin["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpSnrMargin["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpMargin["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /SNRUp["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Upstream\s+(?:SNR|Noise)\s+Margin[^\d\n]{0,30}(\d{1,3}(?:\.\d+)?)/i,
  ]);
  let attenuationDownDb = firstMatch(raw, [
    /DownstreamAttenuation["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /DownAttenuation["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Downstream\s+(?:Line\s+)?Attenuation[^\d\n]{0,30}(\d{1,3}(?:\.\d+)?)/i,
  ]);
  let attenuationUpDb = firstMatch(raw, [
    /UpstreamAttenuation["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /UpAttenuation["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i,
    /Upstream\s+(?:Line\s+)?Attenuation[^\d\n]{0,30}(\d{1,3}(?:\.\d+)?)/i,
  ]);

  let crcDown = firstMatch(raw, [
    /(?:DownstreamCRC|AtucCRCErrors|ATUC_?CRC|CRCDown|Downstream\s*CRC(?:\s*Errors?)?)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let crcUp = firstMatch(raw, [
    /(?:UpstreamCRC|AturCRCErrors|ATUR_?CRC|CRCUp|Upstream\s*CRC(?:\s*Errors?)?)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let crcSingle = firstMatch(raw, [
    /(?:CRCErrors|ShowtimeCRCErrors|CRCError|TotalCRC)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);

  let fecDown = firstMatch(raw, [
    /(?:DownstreamFEC|AtucFECErrors|ATUC_?FEC|FECDown|Downstream\s*FEC(?:\s*Errors?)?)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let fecUp = firstMatch(raw, [
    /(?:UpstreamFEC|AturFECErrors|ATUR_?FEC|FECUp|Upstream\s*FEC(?:\s*Errors?)?)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let fecSingle = firstMatch(raw, [
    /(?:FECErrors|FECCorrection|FECError|TotalFEC)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);

  let hecDown = firstMatch(raw, [
    /(?:DownstreamHEC|AtucHECErrors|ATUC_?HEC|HECDown|Downstream\s*HEC(?:\s*Errors?)?)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let hecUp = firstMatch(raw, [
    /(?:UpstreamHEC|AturHECErrors|ATUR_?HEC|HECUp|Upstream\s*HEC(?:\s*Errors?)?)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let hecSingle = firstMatch(raw, [
    /(?:HECErrors|HECError|TotalHEC)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);

  let esErrors = firstMatch(raw, [
    /(?:ErroredSecs|ShowtimeErroredSecs|ESErrors)["']?\s*[:=]\s*["']?(\d+)/i,
  ]);
  let modulation = firstMatch(raw, [
    /(?:ModulationType|StandardUsed|XdslMode|LineMode)["']?\s*[:=]\s*["']([^"']{2,32})["']/i,
  ]);

  // Pass 2: Dynamic Huawei JS constructor binding
  const dslRecords = extractHuaweiCtorRecords(raw, [
    'stDslInfo',
    'DslInfo',
    'DslInfoSt',
    'stDslCfg',
    'stPhyStatus',
    'stLineStats',
    'stXdslInfo',
    'XdslInfo',
    'DslInterfaceConfig',
  ]);
  for (const rec of dslRecords) {
    if (downRaw === '—') {
      const v = lookupField(rec.fields, [
        'DownstreamCurrRate',
        'CurrDownRate',
        'DownCurrRate',
        'ActualDownRate',
        'DownstreamRate',
        'LineRateDown',
      ]);
      if (v) downRaw = v;
    }
    if (upRaw === '—') {
      const v = lookupField(rec.fields, [
        'UpstreamCurrRate',
        'CurrUpRate',
        'UpCurrRate',
        'ActualUpRate',
        'UpstreamRate',
        'LineRateUp',
      ]);
      if (v) upRaw = v;
    }
    if (maxDownRaw === '—') {
      const v = lookupField(rec.fields, [
        'DownstreamMaxRate',
        'MaxDownRate',
        'DownMaxRate',
        'AttainableDownRate',
      ]);
      if (v) maxDownRaw = v;
    }
    if (maxUpRaw === '—') {
      const v = lookupField(rec.fields, [
        'UpstreamMaxRate',
        'MaxUpRate',
        'UpMaxRate',
        'AttainableUpRate',
      ]);
      if (v) maxUpRaw = v;
    }
    if (snrDownDb === '—') {
      const v = lookupField(rec.fields, [
        'DownstreamNoiseMargin',
        'DownSnrMargin',
        'DownMargin',
        'SNRDown',
      ]);
      if (v) snrDownDb = v;
    }
    if (snrUpDb === '—') {
      const v = lookupField(rec.fields, [
        'UpstreamNoiseMargin',
        'UpSnrMargin',
        'UpMargin',
        'SNRUp',
      ]);
      if (v) snrUpDb = v;
    }
    if (attenuationDownDb === '—') {
      const v = lookupField(rec.fields, ['DownstreamAttenuation', 'DownAttenuation']);
      if (v) attenuationDownDb = v;
    }
    if (attenuationUpDb === '—') {
      const v = lookupField(rec.fields, ['UpstreamAttenuation', 'UpAttenuation']);
      if (v) attenuationUpDb = v;
    }
    if (crcDown === '—') {
      const v = lookupField(rec.fields, ['DownstreamCRC', 'CRCDown', 'AtucCRCErrors']);
      if (v) crcDown = v;
    }
    if (crcUp === '—') {
      const v = lookupField(rec.fields, ['UpstreamCRC', 'CRCUp', 'AturCRCErrors']);
      if (v) crcUp = v;
    }
    if (crcSingle === '—') {
      const v = lookupField(rec.fields, ['CRCErrors', 'ShowtimeCRCErrors', 'CRC']);
      if (v) crcSingle = v;
    }
    if (fecDown === '—') {
      const v = lookupField(rec.fields, ['DownstreamFEC', 'FECDown', 'AtucFECErrors']);
      if (v) fecDown = v;
    }
    if (fecUp === '—') {
      const v = lookupField(rec.fields, ['UpstreamFEC', 'FECUp', 'AturFECErrors']);
      if (v) fecUp = v;
    }
    if (fecSingle === '—') {
      const v = lookupField(rec.fields, ['FECErrors', 'FEC']);
      if (v) fecSingle = v;
    }
    if (hecDown === '—') {
      const v = lookupField(rec.fields, ['DownstreamHEC', 'HECDown', 'AtucHECErrors']);
      if (v) hecDown = v;
    }
    if (hecUp === '—') {
      const v = lookupField(rec.fields, ['UpstreamHEC', 'HECUp', 'AturHECErrors']);
      if (v) hecUp = v;
    }
    if (esErrors === '—') {
      const v = lookupField(rec.fields, ['ErroredSecs', 'ES']);
      if (v) esErrors = v;
    }
    if (modulation === '—') {
      const v = lookupField(rec.fields, ['ModulationType', 'StandardUsed', 'XdslMode']);
      if (v) modulation = v;
    }
  }

  // Pass 3: Structured dslinfo.asp DOM table rows (`Label | col1 | col2` or `Label\tcol1\tcol2` or <tr><td>)
  const tableRows: string[][] = [];
  const pipeLines = raw.split(/\r?\n/);
  for (const line of pipeLines) {
    if (line.includes(' | ')) {
      tableRows.push(line.split(' | ').map((s) => s.trim()).filter(Boolean));
    } else if (line.includes('\t')) {
      const cols = line.split('\t').map((s) => s.trim()).filter(Boolean);
      if (cols.length >= 2) tableRows.push(cols);
    }
  }
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(raw)) !== null) {
    const cellRegex = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    const cols: string[] = [];
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(trMatch[1])) !== null) {
      const txt = cm[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (txt) cols.push(txt);
    }
    if (cols.length >= 2) tableRows.push(cols);
  }

  let upFirstInTable: boolean | null = null;
  const extractNum = (cell: string): string | null => {
    const m = cell.match(/-?\d+(?:\.\d+)?/);
    return m ? m[0] : null;
  };
  for (const cols of tableRows) {
    const rowJoined = cols.join(' ').toLowerCase();
    if (/upstream/.test(rowJoined) && /downstream/.test(rowJoined)) {
      const upIdx = cols.findIndex((c) => /upstream/i.test(c));
      const dnIdx = cols.findIndex((c) => /downstream/i.test(c));
      if (upIdx >= 0 && dnIdx >= 0 && upIdx !== dnIdx) {
        upFirstInTable = upIdx < dnIdx;
      }
      continue;
    }

    const label = cols[0].toLowerCase();
    if (cols.length >= 3) {
      const n1 = extractNum(cols[1]);
      const n2 = extractNum(cols[2]);
      if (n1 !== null && n2 !== null) {
        const assignPair = (
          isRate: boolean,
          setDown: (v: string) => void,
          setUp: (v: string) => void
        ) => {
          if (upFirstInTable === true) {
            setUp(n1);
            setDown(n2);
          } else if (upFirstInTable === false) {
            setDown(n1);
            setUp(n2);
          } else if (isRate) {
            const v1 = Number(n1);
            const v2 = Number(n2);
            if (v1 >= v2) {
              setDown(n1);
              setUp(n2);
            } else {
              setUp(n1);
              setDown(n2);
            }
          } else {
            // Default Huawei dslinfo.asp table order: Upstream | Downstream
            setUp(n1);
            setDown(n2);
          }
        };

        if (/current\s*rate|actual(?:\s*data)?\s*rate|line\s*rate|sync\s*rate/i.test(label) && !/max|attain/i.test(label)) {
          assignPair(
            true,
            (v) => { if (downRaw === '—') downRaw = v; },
            (v) => { if (upRaw === '—') upRaw = v; }
          );
        } else if (/max(?:\s*attainable)?\s*rate|attainable\s*(?:data\s*)?rate/i.test(label)) {
          assignPair(
            true,
            (v) => { if (maxDownRaw === '—') maxDownRaw = v; },
            (v) => { if (maxUpRaw === '—') maxUpRaw = v; }
          );
        } else if (/snr\s*margin|noise\s*margin|snrm/i.test(label)) {
          assignPair(
            false,
            (v) => { if (snrDownDb === '—') snrDownDb = v; },
            (v) => { if (snrUpDb === '—') snrUpDb = v; }
          );
        } else if (/attenuation/i.test(label)) {
          assignPair(
            false,
            (v) => { if (attenuationDownDb === '—') attenuationDownDb = v; },
            (v) => { if (attenuationUpDb === '—') attenuationUpDb = v; }
          );
        } else if (/\bcrc\b/i.test(label)) {
          assignPair(
            false,
            (v) => { if (crcDown === '—') crcDown = v; },
            (v) => { if (crcUp === '—') crcUp = v; }
          );
        } else if (/\bfec\b/i.test(label)) {
          assignPair(
            false,
            (v) => { if (fecDown === '—') fecDown = v; },
            (v) => { if (fecUp === '—') fecUp = v; }
          );
        } else if (/\bhec\b/i.test(label)) {
          assignPair(
            false,
            (v) => { if (hecDown === '—') hecDown = v; },
            (v) => { if (hecUp === '—') hecUp = v; }
          );
        }
      }
    } else if (cols.length === 2) {
      const val = cols[1];
      const numVal = extractNum(val);
      if (modulation === '—' && /modulation|standard|xdsl\s*mode|line\s*mode/i.test(label) && val !== '--') {
        modulation = val;
      } else if (numVal !== null) {
        if (/downstream.*(?:current|actual|line).*rate/i.test(label) && downRaw === '—') downRaw = numVal;
        else if (/upstream.*(?:current|actual|line).*rate/i.test(label) && upRaw === '—') upRaw = numVal;
        else if (/downstream.*(?:max|attain).*rate/i.test(label) && maxDownRaw === '—') maxDownRaw = numVal;
        else if (/upstream.*(?:max|attain).*rate/i.test(label) && maxUpRaw === '—') maxUpRaw = numVal;
        else if (/downstream.*(?:snr|noise).*margin/i.test(label) && snrDownDb === '—') snrDownDb = numVal;
        else if (/upstream.*(?:snr|noise).*margin/i.test(label) && snrUpDb === '—') snrUpDb = numVal;
        else if (/downstream.*attenuation/i.test(label) && attenuationDownDb === '—') attenuationDownDb = numVal;
        else if (/upstream.*attenuation/i.test(label) && attenuationUpDb === '—') attenuationUpDb = numVal;
        else if (/downstream.*\bcrc\b/i.test(label) && crcDown === '—') crcDown = numVal;
        else if (/upstream.*\bcrc\b/i.test(label) && crcUp === '—') crcUp = numVal;
        else if (/\bcrc\b/i.test(label) && crcSingle === '—') crcSingle = numVal;
        else if (/downstream.*\bfec\b/i.test(label) && fecDown === '—') fecDown = numVal;
        else if (/upstream.*\bfec\b/i.test(label) && fecUp === '—') fecUp = numVal;
        else if (/\bfec\b/i.test(label) && fecSingle === '—') fecSingle = numVal;
        else if (/downstream.*\bhec\b/i.test(label) && hecDown === '—') hecDown = numVal;
        else if (/upstream.*\bhec\b/i.test(label) && hecUp === '—') hecUp = numVal;
        else if (/\bhec\b/i.test(label) && hecSingle === '—') hecSingle = numVal;
        else if (/(?:errored\s*sec|\bes\b)/i.test(label) && esErrors === '—') esErrors = numVal;
      }
    }
  }

  const wanRecords = extractHuaweiCtorRecords(raw, [
    'WanPPP',
    'WanIP',
    'WanInfo',
    'WanInfoBak',
    'stWanInfo',
    'stWanData',
    'stWanList',
    'stWan',
    'WanPPPInfo',
    'WanIPInfo',
    'WanInfoSt',
  ]);
  for (const rec of wanRecords) {
    if (wanIp === '—') {
      const byField = lookupField(rec.fields, [
        'ExternalIPAddress',
        'IPv4IPAddress',
        'IPAddress',
        'WanIP',
      ]);
      const candidate = byField && isPublicIpv4(byField) ? byField : rec.args.find((a) => isPublicIpv4(a));
      if (candidate) wanIp = candidate;
    }
    if (dns === '—') {
      const byField = lookupField(rec.fields, [
        'IPv4PrimaryDNS',
        'DNSServers',
        'PrimaryDNS',
        'IPv4DNS1',
        'IPv4DNSServer',
        'IPv4DNSOverrideAllowed',
      ]);
      const candidate =
        (byField && /^\d{1,3}(\.\d{1,3}){3}/.test(byField) ? byField : undefined) ||
        rec.args.find(
          (a) =>
            /^\d{1,3}(\.\d{1,3}){3}(,\s*\d{1,3}(\.\d{1,3}){3})?$/.test(a) &&
            !a.startsWith('0.0.0.0') &&
            !a.startsWith('192.168.') &&
            !a.startsWith('255.') &&
            a !== wanIp
        );
      if (candidate) dns = candidate;
    }
  }

  if (firmware === '—' || model === '—') {
    const devRecords = extractHuaweiCtorRecords(raw, ['stDeviceInfo', 'DeviceInfo']);
    for (const rec of devRecords) {
      if (firmware === '—') {
        const fw = rec.args.find((a) => /^V\d{3}R\d{3}/i.test(a));
        if (fw) firmware = fw;
      }
      if (model === '—') {
        const md = rec.args.find((a) => /(DN8245|DG8045|HG\d+|EG\d+)/i.test(a));
        if (md) model = md;
      }
    }
  }

  const formatCounterSummary = (dn: string, up: string, single: string): string => {
    if (dn !== '—' && up !== '—') return `↓ ${dn} / ↑ ${up}`;
    if (dn !== '—') return dn;
    if (up !== '—') return up;
    return single;
  };

  const crcErrors = formatCounterSummary(crcDown, crcUp, crcSingle);
  const fecErrors = formatCounterSummary(fecDown, fecUp, fecSingle);
  const hecErrors = formatCounterSummary(hecDown, hecUp, hecSingle);

  const hasAnyMetric =
    downRaw !== '—' ||
    upRaw !== '—' ||
    wanIp !== '—' ||
    firmware !== '—' ||
    snrDownDb !== '—';
  const missingCoreLine = downRaw === '—' || wanIp === '—';
  const isConnected = wanIp !== '—' || /\bconnected\b/i.test(raw);
  const dslDomMatch = raw.match(/<!--\s*DOM_TEXT\s+[^\s]*dslinfo[^\s]*\s*-->([\s\S]*?)(?=<!--|$)/i);
  const dslSampleSource = dslDomMatch ? dslDomMatch[1] : raw;
  const compactSample =
    missingCoreLine && dslSampleSource.trim()
      ? `\n--- sample ---\n${dslSampleSource
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 500)}`
      : '';

  const isWindowLocationRedirect =
    /window\.location/i.test(raw) && !hasAnyMetric && !isConnected;

  return {
    model: model === '—' ? 'Huawei DN8245V-56' : model,
    firmware,
    uptime: formatUptimeArabic(uptime),
    wanIp,
    dns,
    downSpeedMbps: downRaw === '—' ? '—' : formatRateToMbps(downRaw),
    upSpeedMbps: upRaw === '—' ? '—' : formatRateToMbps(upRaw),
    maxDownMbps: maxDownRaw === '—' ? '—' : formatRateToMbps(maxDownRaw),
    maxUpMbps: maxUpRaw === '—' ? '—' : formatRateToMbps(maxUpRaw),
    snrDownDb: formatDbValue(snrDownDb),
    snrUpDb: formatDbValue(snrUpDb),
    attenuationDownDb: formatDbValue(attenuationDownDb),
    attenuationUpDb: formatDbValue(attenuationUpDb),
    crcErrors,
    fecErrors,
    hecErrors,
    esErrors,
    modulation,
    statusLabel: isWindowLocationRedirect
      ? 'أعاد الراوتر صفحة تحويل (window.location) بدل البيانات'
      : isConnected
      ? 'متصل بالإنترنت'
      : hasAnyMetric
      ? 'تمت قراءة بعض القيم من الراوتر'
      : 'لم تتطابق بيانات هذا الإصدار تلقائياً',
    sourceDiag: diag ? `${diag.trim()}${compactSample}` : undefined,
  };
}

export function fetchLiveLineStats(): LineStats | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.getLineStatsRaw) return null;
  try {
    const rawJson = window.AndroidRouter.getLineStatsRaw();
    const parsed = JSON.parse(rawJson) as {
      ok?: boolean;
      raw?: string;
      diag?: string;
      error?: string;
    };
    const stats = parseHuaweiLineStats(parsed.raw || '', parsed.diag);
    if (parsed.error) {
      return {
        ...stats,
        statusLabel: parsed.error,
        sourceDiag: [parsed.error, stats.sourceDiag].filter(Boolean).join('\n'),
      };
    }
    return stats;
  } catch {
    return null;
  }
}

const REGEX_WIFI_INTERFACE_NAME =
  /^(?:ath|wl|ra|rai|wlan|apcli|br)\d*(?:\.\d+)?$/i;
const REGEX_WIFI_NON_SSID =
  /^(?:InternetGatewayDevice.*|true|false|0|1|auto|none|open|shared|basic|wpa.*|wpa2.*|wpa3.*|psk.*|eap.*|11i|tkip.*|aes.*|both|up|down|disabled|enabled|11[abgnacx]+(?:\/[abgnacx]+)*|b\/g\/n|a\/n\/ac|2\.4g(?:hz)?|5g(?:hz)?|20mhz|40mhz|80mhz|160mhz|ssid\d+|eg|us|cn|eu|gb|de|sa|ae|all|high|medium|low|manual)$/i;

function isValidHumanSsid(candidate: string): boolean {
  const s = candidate.trim();
  if (s.length < 2 || s.length > 32) return false;
  if (REGEX_WIFI_INTERFACE_NAME.test(s)) return false;
  if (REGEX_WIFI_NON_SSID.test(s)) return false;
  if (/^\d+$/.test(s)) return false;
  if (/^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(s)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return false;
  return true;
}

export function parseHuaweiWifiInfo(rawInput: string): WifiNetworkInfo[] {
  const raw = decodeHuaweiEscapes(rawInput);
  const candidates: WifiNetworkInfo[] = [];

  const records = extractHuaweiCtorRecords(raw, [
    'stWlan',
    'stWlanWifi',
    'stWlanData',
    'WlanInfo',
    'stWlanInfo',
    'stWifiBasic',
    'stSSID',
    'stSSIDInfo',
    'stWlanSSID',
    'stAp',
    'WlanBasic',
    'WlanList',
  ]);

  for (const rec of records) {
    const args = rec.args;
    const fields = rec.fields;
    const domain = args[0] || fields['domain'] || '';
    const idxMatch = domain.match(/WLANConfiguration\.(\d+)/i);
    const idx = idxMatch ? Number(idxMatch[1]) : candidates.length + 1;

    // Resolve human SSID via bound parameter name first, then heuristic fallback skipping ath0/ath2!
    const fieldSsid = lookupField(fields, [
      'SSID',
      'ssid',
      'SSIDName',
      'WlanSsid',
      'Essid',
    ]);
    const ifaceName = lookupField(fields, ['Name', 'IfName', 'WlanIfName']) ||
      args.find((a) => REGEX_WIFI_INTERFACE_NAME.test(a)) ||
      '';
    const bandField = lookupField(fields, [
      'X_HW_RFBand',
      'RFBand',
      'Band',
      'Standard',
      'RegulatoryDomain',
    ]);
    const channelField = lookupField(fields, ['Channel', 'AutoChannelEnable']);

    const ssid =
      (fieldSsid && isValidHumanSsid(fieldSsid) ? fieldSsid : '') ||
      args.find((a, i) => i > 0 && isValidHumanSsid(a)) ||
      '';
    if (!ssid) continue;

    const joined = `${ifaceName} ${bandField} ${args.join(' ')}`;
    const chNum = Number(channelField);
    const hasExplicit24g =
      /\b2\.4\s*g|ath[01]\b|\bra0\b|\bwl0\b/i.test(`${ifaceName} ${bandField}`) ||
      (idx >= 1 && idx <= 4 && !/ath[2-9]|5\s*g|11ac|11ax|11a/i.test(joined) && !(Number.isFinite(chNum) && chNum >= 36));
    const is5g =
      idx >= 5 ||
      /5\s*g(?:hz)?|\bath[2-9]\b|\brai\d*\b|\bwl1\b|11ac|11ax|\b11a\b|a\/n\/ac|vht/i.test(joined) ||
      (Number.isFinite(chNum) && chNum >= 36) ||
      (!hasExplicit24g && /5g/i.test(ssid));

    const enableField = lookupField(fields, ['Enable', 'X_HW_ServiceEnable', 'Status']);
    const enabled =
      enableField === '0' || enableField.toLowerCase() === 'false' || enableField.toLowerCase() === 'disabled'
        ? false
        : !/\bdisabled\b/i.test(joined);

    const advField = lookupField(fields, ['SSIDAdvertisementEnabled', 'Hide', 'Hidden']);
    const hidden =
      advField === '0' ||
      advField.toLowerCase() === 'false' ||
      (/hide|hidden/i.test(joined) && /"1"|'1'|true/i.test(joined));

    const secSource =
      lookupField(fields, [
        'BeaconType',
        'WPAEncryptionModes',
        'IEEE11iEncryptionModes',
        'Security',
      ]) || joined;
    const security = /wpa3/i.test(secSource)
      ? 'WPA3'
      : /wpaandwpa2|wpa2.*wpa/i.test(secSource)
      ? 'WPA/WPA2-PSK'
      : /wpa2|11i/i.test(secSource)
      ? 'WPA2-PSK'
      : /wpa/i.test(secSource)
      ? 'WPA-PSK'
      : /none|basic|open/i.test(secSource) && !/wpa/i.test(secSource)
      ? 'مفتوحة'
      : 'مشفر';

    const channel =
      Number.isFinite(chNum) && chNum > 0 && chNum <= 165 ? `قناة ${chNum}` : 'تلقائي';

    candidates.push({
      index: idx,
      bandLabel: is5g ? 'Wi-Fi 5GHz' : 'Wi-Fi 2.4GHz',
      ssid,
      password: '',
      enabled,
      hidden,
      channel,
      security,
    });
  }

  // Fallback for DOM_WIFI text snapshots if constructors were stripped/empty
  if (candidates.length === 0) {
    const domWifiMatch = raw.match(/<!--\s*DOM_WIFI\s*-->([\s\S]*?)(?=<!--|$)/i);
    if (domWifiMatch) {
      const domText = domWifiMatch[1];
      const ssidMatches = Array.from(
        domText.matchAll(/(?:SSID\s*(?:Name)?|اسم\s*الشبكة)\s*[:\t ]+([^\n\r]{2,32})/gi)
      );
      ssidMatches.forEach((sm, i) => {
        const s = sm[1].trim();
        if (!isValidHumanSsid(s)) return;
        const around = domText.slice(Math.max(0, (sm.index ?? 0) - 80), (sm.index ?? 0) + 120);
        const is5g = i > 0 || /5\s*g/i.test(around) || /5\s*g/i.test(s);
        candidates.push({
          index: is5g ? 5 : 1,
          bandLabel: is5g ? 'Wi-Fi 5GHz' : 'Wi-Fi 2.4GHz',
          ssid: s,
          password: '',
          enabled: !/disabled|off|مقفول/i.test(around),
          hidden: /hide|hidden|مخف/i.test(around),
          channel: 'تلقائي',
          security: /wpa3/i.test(around) ? 'WPA3' : 'WPA2-PSK',
        });
      });
    }
  }

  // Deduplicate and prefer enabled primary SSIDs for both 2.4GHz and 5GHz
  const sorted = [...candidates].sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.index - b.index;
  });

  const finalResults: WifiNetworkInfo[] = [];
  const seenKeys = new Set<string>();
  for (const item of sorted) {
    const key = `${item.bandLabel}::${item.ssid}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    finalResults.push(item);
    if (finalResults.length >= 4) break;
  }

  return finalResults;
}

export function fetchLiveWifiInfo(): WifiNetworkInfo[] | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.getWifiInfoRaw) return null;
  try {
    const rawJson = window.AndroidRouter.getWifiInfoRaw();
    const parsed = JSON.parse(rawJson) as { ok?: boolean; raw?: string };
    if (!parsed.raw) return null;
    return parseHuaweiWifiInfo(parsed.raw);
  } catch {
    return null;
  }
}

export function normalizeGithubRepo(input: string): string {
  return input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
}

/**
 * Fetches real release download counts directly from the public GitHub Releases API.
 * No API key required for public repositories.
 */
export async function fetchGithubReleases(repoInput: string): Promise<{
  releases: GitHubReleaseInfo[];
  totalDownloads: number;
}> {
  const slug = normalizeGithubRepo(repoInput);
  if (!slug || !/^[^/\s]+\/[^/\s]+$/.test(slug)) {
    throw new Error('اكتب اسم المستودع بصيغة owner/repo (مثال: mosharf104-png/we-router).');
  }

  const res = await fetch(`https://api.github.com/repos/${slug}/releases`, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (res.status === 404) {
    throw new Error('لم يتم العثور على المستودع. تأكد أنه Public وأن الاسم صحيح.');
  }
  if (!res.ok) {
    throw new Error(`تعذّر جلب بيانات التحميلات من GitHub (كود ${res.status}).`);
  }

  const data = (await res.json()) as {
    tag_name?: string;
    name?: string;
    published_at?: string;
    html_url?: string;
    assets?: {
      name?: string;
      download_count?: number;
      size?: number;
      browser_download_url?: string;
    }[];
  }[];

  const releases: GitHubReleaseInfo[] = (Array.isArray(data) ? data : []).map((r) => {
    const assets = (r.assets || []).map((a) => ({
      name: a.name || 'asset',
      downloadCount: Number(a.download_count || 0),
      sizeBytes: Number(a.size || 0),
      downloadUrl: a.browser_download_url || '',
    }));
    const releaseTotal = assets.reduce((sum, a) => sum + a.downloadCount, 0);
    return {
      tagName: r.tag_name || 'release',
      name: r.name || r.tag_name || 'إصدار',
      publishedAt: r.published_at || '',
      htmlUrl: r.html_url || `https://github.com/${slug}/releases`,
      assets,
      totalDownloads: releaseTotal,
    };
  });

  const totalDownloads = releases.reduce((sum, r) => sum + r.totalDownloads, 0);
  return { releases, totalDownloads };
}

export interface HttpDebugRecord {
  method: string;
  url: string;
  body: string;
  code: number;
  response: string;
  time: string;
}

export interface NativeHttpDebugInfo {
  lastRequest: HttpDebugRecord;
  lastPost: HttpDebugRecord;
  lastFailed: HttpDebugRecord;
  lastLogin?: HttpDebugRecord;
}

export function logoutNativeRouter(): void {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.logout) return;
  try {
    window.AndroidRouter.logout();
  } catch {
    // Ignore cleanup errors on logout
  }
}

export interface WlanFilterInspectInfo {
  ok: boolean;
  code: number;
  htmlLength: number;
  addAction: string;
  setAction: string;
  delAction: string;
  ssids: string;
  templates: string;
  addParams: string;
  inputs: string;
  selects: string;
  jsSnippet: string;
  rawBodyPreview: string;
  error?: string;
}

export function fetchNativeLastHttpDebug(): NativeHttpDebugInfo | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.getLastHttpDebug) return null;
  try {
    const raw = window.AndroidRouter.getLastHttpDebug();
    return JSON.parse(raw) as NativeHttpDebugInfo;
  } catch {
    return null;
  }
}

export function inspectNativeWlanFilterForm(): WlanFilterInspectInfo | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter?.inspectWlanFilterPage) return null;
  try {
    const raw = window.AndroidRouter.inspectWlanFilterPage();
    return JSON.parse(raw) as WlanFilterInspectInfo;
  } catch {
    return null;
  }
}

