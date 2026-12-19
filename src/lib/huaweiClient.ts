import {
  AccessSchedule,
  CommandLogEntry,
  ConnectedDevice,
  RouterCredentials,
} from '../types/router';
import { DAY_OPTIONS } from '../data/huaweiDn8245v';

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
    statusNote: 'يتطلب جلب الرمز أولاً من /asp/GetRandCount.asp',
  };
}

export function buildBlockMacRequestSpec(
  host: string,
  mac: string,
  block: boolean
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
      statusNote: 'يُرسل رمز onttoken جديداً من wlanmacfilter.asp قبل الحفظ.',
    };
  }
  return {
    id: buildCommandId(),
    timestamp: formatTimeNow(),
    action: `فك حظر الجهاز ${mac}`,
    method: 'POST',
    url: `${base}/html/bbsp/wlanmacfilter/del.cgi?RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
    body: `InternetGatewayDevice.X_HW_Security.WLANMacFilter.{id}=&x.X_HW_Token=<onttoken>`,
    statusNote: 'يحذف قاعدة الـ MAC المطابقة من القائمة السوداء.',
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
 * Attempts a real session login against a user-supplied local bridge proxy
 * (or directly over HTTP if running on the same LAN inside HTTP/WebView).
 */
export async function attemptRouterLogin(
  creds: RouterCredentials
): Promise<LiveLoginResult> {
  const host = normalizeRouterHost(creds.host);
  const proxy = creds.proxyUrl.trim().replace(/\/+$/, '');

  // If the user configured a local bridge (e.g. http://127.0.0.1:8787), use it first.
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

  // Direct browser attempt: honestly catch Mixed Content / CORS
  if (isPageHttps()) {
    return {
      ok: false,
      reason: 'mixed-content',
      message:
        'المتصفح يعمل عبر HTTPS ولذلك يمنع الاتصال المباشر بعنوان http://' +
        host +
        ' (Mixed Content + CORS). استخدم صفحة الراوتر بالداخل أو الوسيط المحلي أو وضع المعاينة.',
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
        'وصل الطلب للشبكة لكن الراوتر لا يرسل ترويسات CORS للمتصفح، لذا يلزم تشغيل الوسيط المحلي (proxy.mjs).',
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

export async function fetchLiveDevicesFromProxy(
  proxyUrl: string
): Promise<ConnectedDevice[] | null> {
  const proxy = proxyUrl.trim().replace(/\/+$/, '');
  if (!proxy) return null;
  try {
    const res = await fetch(`${proxy}/devices`);
    if (!res.ok) return null;
    const data = (await res.json()) as { raw?: string };
    if (!data.raw) return null;
    return parseHuaweiUserDevInfo(data.raw);
  } catch {
    return null;
  }
}

/**
 * Best-effort parser for Huawei DN8245V / EchoLife `getuserdevinfo.asp` output.
 */
export function parseHuaweiUserDevInfo(raw: string): ConnectedDevice[] {
  const devices: ConnectedDevice[] = [];
  const tupleRegex = /new\s+USERDevice\(([\s\S]*?)\)/g;
  let match: RegExpExecArray | null;

  while ((match = tupleRegex.exec(raw)) !== null) {
    const args = match[1]
      .split(',')
      .map((s) => s.trim().replace(/^["']|["']$/g, ''));
    // Typical Huawei EchoLife USERDevice signature includes IP, MAC, HostName, PortType, DevStatus
    const ip = args.find((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a)) || '0.0.0.0';
    const mac =
      args.find((a) => /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(a)) || '';
    if (!mac) continue;
    const hostname = args[1] || `Device-${mac.slice(-5)}`;
    const isOnline = args.some((a) => a.toLowerCase() === 'online');
    const portInfo = args.find((a) => /ssid|wlan|lan/i.test(a)) || '';
    const connectionType = /5g|ssid5|ssid2/i.test(portInfo)
      ? 'wifi-5g'
      : /lan/i.test(portInfo)
      ? 'lan'
      : 'wifi-2.4g';

    devices.push({
      mac: mac.toUpperCase().replace(/-/g, ':'),
      ip,
      hostname,
      connectionType,
      category: /tv/i.test(hostname)
        ? 'tv'
        : /iphone|android|galaxy|redmi|xiaomi/i.test(hostname)
        ? 'phone'
        : /desktop|laptop|macbook/i.test(hostname)
        ? 'laptop'
        : /tab|ipad/i.test(hostname)
        ? 'tablet'
        : /ps4|ps5|playstation|xbox/i.test(hostname)
        ? 'console'
        : 'other',
      online: isOnline,
      blocked: false,
      leaseOrUptime: isOnline ? 'متصل الآن' : 'غير متصل حالياً',
      signalLabel:
        connectionType === 'lan'
          ? 'كابل Ethernet'
          : connectionType === 'wifi-5g'
          ? 'Wi-Fi 5GHz'
          : 'Wi-Fi 2.4GHz',
    });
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
  // Overnight window (e.g., 22:00 -> 07:00)
  const prevJsDay = (currentJsDay + 6) % 7;
  const prevDay = DAY_OPTIONS.find((d) => d.jsDay === prevJsDay)?.code;
  return (
    (schedule.days.includes(currentDay) && currentMinutes >= startMin) ||
    (Boolean(prevDay) && schedule.days.includes(prevDay!) && currentMinutes < endMin)
  );
}
