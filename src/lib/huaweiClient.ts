import {
  AccessSchedule,
  CommandLogEntry,
  ConnectedDevice,
  RouterCredentials,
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
  openRouterWeb(path: string): void;
  getVersionName?(): string;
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
  return `http://${normalizeRouterHost(rawHost)}`;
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
    action: 'تسجيل الدخول (login.cgi)',
    method: 'POST',
    url: `${base}/login.cgi`,
    body: `UserName=${encodeURIComponent(creds.username)}&PassWord=${maskedPass}&Language=english&x.X_HW_Token=<rand_token>`,
    statusNote: hasNativeAndroidBridge()
      ? 'تم التنفيذ مباشرة عبر تطبيق الأندرويد.'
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
      const parsed = JSON.parse(rawJson) as { ok?: boolean; message?: string };
      if (parsed.ok) {
        return {
          ok: true,
          message: parsed.message || 'تم الاتصال براوتر WE بنجاح!',
        };
      }
      return {
        ok: false,
        reason: 'auth-failed',
        message:
          parsed.message ||
          'تعذّر تسجيل الدخول. تأكد من الاتصال بواي فاي الراوتر وصحة اسم المستخدم وكلمة المرور.',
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
  diag?: string;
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
        diag?: string;
      };
      if (!data.devicesRaw && !data.diag) return null;
      const blockedSet = parseHuaweiBlockedMacs(data.macFilterRaw || '');
      const parsed = parseHuaweiUserDevInfo(data.devicesRaw || '', blockedSet);
      return {
        devices: parsed,
        diag: data.diag,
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
  block: boolean
): { ok: boolean; message: string } | null {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter) return null;
  try {
    const resJson = window.AndroidRouter.setMacBlocked(mac, block);
    const parsed = JSON.parse(resJson) as { ok?: boolean; message?: string };
    return {
      ok: Boolean(parsed.ok),
      message:
        parsed.message || (parsed.ok ? 'تم إرسال الأمر للراوتر بنجاح.' : 'تعذّر تنفيذ الأمر.'),
    };
  } catch {
    return { ok: false, message: 'فشل التواصل مع الراوتر لتنفيذ أمر الحظر.' };
  }
}

export function openNativeRouterWeb(path: string): boolean {
  if (!hasNativeAndroidBridge() || !window.AndroidRouter) return false;
  window.AndroidRouter.openRouterWeb(path);
  return true;
}

/**
 * Extracts MAC addresses listed in Huawei `wlanmacfilter.asp`.
 */
export function parseHuaweiBlockedMacs(raw: string): Set<string> {
  const blocked = new Set<string>();
  const macRegex = /([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}/g;
  const ctorRegex = /new\s+(?:stMacFilter|MacFilterInfo|WLANMacFilter)\(([\s\S]*?)\)/g;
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

function unescapeJsString(s: string): string {
  return s
    .replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) =>
      String.fromCharCode(parseInt(h, 16))
    )
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'");
}

function pickBestHostname(args: string[], mac: string, ip: string): string {
  for (const a of args) {
    const v = a.trim();
    if (!v) continue;
    if (v === ip || v.toUpperCase().replace(/-/g, ':') === mac) continue;
    if (/^InternetGatewayDevice\./i.test(v)) continue;
    if (/^(online|offline|dhcp|static|auto|wifi|eth|wired|wireless|unknown|\d+)$/i.test(v)) continue;
    if (/^(ssid\d+|lan\d+|wlan\d+|br\d+)$/i.test(v)) continue;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) continue;
    if (/^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(v)) continue;
    if (/^\d{2,}:\d{2,}/.test(v)) continue;
    if (v.length >= 2 && v.length <= 48 && /[a-zA-Z\u0600-\u06FF]/.test(v)) {
      return v;
    }
  }
  return `جهاز (${mac.slice(-5)})`;
}

/**
 * Robust parser for Huawei DN8245V-56 / EchoLife device endpoints.
 * Handles USERDevice(...), USERDeviceNew(...), DhcpInfo(...), LanUserDevInfo(...),
 * and JSON/object-literal fallback rows containing IPv4 + MAC pairs.
 */
export function parseHuaweiUserDevInfo(
  raw: string,
  blockedSet: Set<string> = new Set()
): ConnectedDevice[] {
  const seen = new Set<string>();
  const devices: ConnectedDevice[] = [];

  const pushDevice = (
    macRaw: string,
    ip: string,
    hostname: string,
    isOnline: boolean,
    portInfo: string
  ) => {
    const mac = macRaw.toUpperCase().replace(/-/g, ':');
    if (seen.has(mac) || mac === '00:00:00:00:00:00' || mac === 'FF:FF:FF:FF:FF:FF') return;
    seen.add(mac);

    const connectionType = /5g|ssid5|ssid2|wlan2/i.test(portInfo)
      ? 'wifi-5g'
      : /^(lan|eth)/i.test(portInfo) || /ethernet/i.test(portInfo)
      ? 'lan'
      : 'wifi-2.4g';

    const isBlocked = blockedSet.has(mac);

    devices.push({
      mac,
      ip,
      hostname,
      connectionType,
      category: /tv|samsung|lg|tcl|sony/i.test(hostname)
        ? 'tv'
        : /iphone|android|galaxy|redmi|xiaomi|oppo|realme|vivo|huawei|phone|pixel/i.test(
            hostname
          )
        ? 'phone'
        : /desktop|laptop|macbook|pc-|win-/i.test(hostname)
        ? 'laptop'
        : /tab|ipad/i.test(hostname)
        ? 'tablet'
        : /ps4|ps5|playstation|xbox/i.test(hostname)
        ? 'console'
        : 'other',
      online: isOnline && !isBlocked,
      blocked: isBlocked,
      leaseOrUptime: isBlocked
        ? 'محظور من القائمة السوداء'
        : isOnline
        ? 'متصل الآن'
        : 'غير متصل حالياً',
      signalLabel:
        connectionType === 'lan'
          ? 'كابل Ethernet'
          : connectionType === 'wifi-5g'
          ? 'Wi-Fi 5GHz'
          : 'Wi-Fi 2.4GHz',
    });
  };

  // Pass 1: Huawei constructor tuples
  const tupleRegex =
    /new\s+(?:USERDevice|USERDeviceInfo|USERDeviceNew|stLanUserDevInfo|DhcpInfo|DHCPStaticInfo)\(([\s\S]*?)\)/g;
  let match: RegExpExecArray | null;

  while ((match = tupleRegex.exec(raw)) !== null) {
    const args = match[1]
      .split(',')
      .map((s) => unescapeJsString(s.trim().replace(/^["']|["']$/g, '')));
    const ip = args.find((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a)) || '0.0.0.0';
    const rawMac = args.find((a) => /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(a));
    if (!rawMac) continue;
    const hostname = pickBestHostname(args, rawMac.toUpperCase().replace(/-/g, ':'), ip);
    const isOnline = args.some((a) => a.toLowerCase() === 'online');
    const portInfo = args.find((a) => /ssid|wlan|lan|eth|wifi|5g/i.test(a)) || '';
    pushDevice(rawMac, ip, hostname, isOnline, portInfo);
  }

  // Pass 2: Fallback scan for any JSON/JS line containing both IPv4 (192.168.*) and MAC
  if (devices.length === 0) {
    const rowRegex =
      /[^\n;{}]*?(\b192\.168\.\d{1,3}\.\d{1,3}\b)[^\n;{}]*?((?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2})[^\n;{}]*/g;
    let rMatch: RegExpExecArray | null;
    while ((rMatch = rowRegex.exec(raw)) !== null) {
      const snippet = rMatch[0];
      const ip = rMatch[1];
      const mac = rMatch[2];
      const quoted = Array.from(snippet.matchAll(/["']([^"']{2,48})["']/g)).map((m) =>
        unescapeJsString(m[1])
      );
      const hostname = pickBestHostname(quoted, mac.toUpperCase().replace(/-/g, ':'), ip);
      const isOnline = !/offline/i.test(snippet);
      const portInfo = /5g|ssid5|ssid2/i.test(snippet)
        ? '5G'
        : /lan|eth/i.test(snippet)
        ? 'LAN'
        : 'WIFI';
      pushDevice(mac, ip, hostname, isOnline, portInfo);
    }
  }

  return devices;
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
