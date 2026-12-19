import {
  AccessSchedule,
  ApiEndpointDoc,
  ConnectedDevice,
  DayCode,
  FeatureSupportItem,
  LineStats,
  RouterShortcut,
  WifiNetworkInfo,
} from '../types/router';

export const DAY_OPTIONS: { code: DayCode; label: string; jsDay: number }[] = [
  { code: 'sat', label: 'السبت', jsDay: 6 },
  { code: 'sun', label: 'الأحد', jsDay: 0 },
  { code: 'mon', label: 'الإثنين', jsDay: 1 },
  { code: 'tue', label: 'الثلاثاء', jsDay: 2 },
  { code: 'wed', label: 'الأربعاء', jsDay: 3 },
  { code: 'thu', label: 'الخميس', jsDay: 4 },
  { code: 'fri', label: 'الجمعة', jsDay: 5 },
];

export const FEATURE_SUPPORT_MATRIX: FeatureSupportItem[] = [
  {
    id: 'login',
    title: 'تسجيل الدخول وحفظ البيانات',
    support: 'supported',
    supportLabel: 'مدعوم',
    endpointOrPath: '/asp/GetRandCount.asp ← /login.cgi',
    summary:
      'الراوتر يستخدم جلسة Cookie مع رمز حماية (X_HW_Token) وكلمة سر مرمزة بـ Base64.',
    honestNote:
      'يمكن حفظ بيانات الدخول محلياً داخل المتصفح فقط (localStorage) دون إرسالها لأي خادم خارجي. على صفحة HTTPS سيمنع المتصفح الاتصال المباشر بـ http://192.168.1.1 إلا عبر وسيط محلي أو تطبيق أندرويد.',
  },
  {
    id: 'devices',
    title: 'قائمة الأجهزة المتصلة (الاسم، IP، MAC)',
    support: 'supported',
    supportLabel: 'مدعوم',
    endpointOrPath: '/html/bbsp/userdevinfo/getuserdevinfo.asp',
    summary:
      'يوفر الراوتر بيانات الأجهزة النشطة على الشبكة: الاسم، عنوان IP، عنوان MAC، وطريقة الاتصال (واي فاي أو كابل LAN).',
    honestNote:
      'يعمل فورياً عند وجود اتصال مباشر بالراوتر أو عبر الوسيط المحلي (proxy.mjs). في حالة المعاينة نعرض أجهزة تجريبية موضحة بوضوح.',
  },
  {
    id: 'mac-block',
    title: 'حظر وفك حظر أي جهاز',
    support: 'supported',
    supportLabel: 'مدعوم',
    endpointOrPath: '/html/bbsp/wlanmacfilter/wlanmacfilter.asp',
    summary:
      'الحظر يتم بإضافة عنوان MAC إلى القائمة السوداء (Blacklist) باستخدام add.cgi أو حذفه عبر del.cgi مع رمز onttoken.',
    honestNote:
      'يتطلب رمز onttoken جديداً من صفحة الإعدادات قبل كل طلب إضافة أو حذف. بعض الهواتف الحديثة تستخدم Random MAC، لذا يُنصح بتثبيت الماك الحقيقي للواي فاي المنزلي.',
  },
  {
    id: 'speed-limit',
    title: 'تحديد سرعة تحميل ورفع لكل جهاز',
    support: 'unsupported',
    supportLabel: 'غير مدعوم مباشرة',
    endpointOrPath: 'Advanced > Application > QoS',
    summary:
      'سوفت وير WE الرسمي لموديل Huawei DN8245V-56 لا يحتوي على خانة مباشرة لتحديد Mbps لكل جهاز منفرد.',
    honestNote:
      'البدائل الحقيقية: ضبط أولويات QoS العامة من داخل صفحة الراوتر، أو استخدام تطبيق HUAWEI AI Life (في بعض الإصدارات)، أو تقليل مود الخط (VDSL إلى ADSL2+) لتقليل السرعة الكلية للراوتر كله.',
  },
  {
    id: 'schedule',
    title: 'الجدول الزمني (قطع وفتح النت تلقائياً)',
    support: 'partial',
    supportLabel: 'مدعوم جزئياً',
    endpointOrPath: '/html/bbsp/parentalctrl/parentalctrltime.asp',
    summary:
      'يدعم الراوتر ميزة الرقابة الأبوية (Parental Control) لتقييد أوقات الاتصال بالإنترنت لأجهزة محددة عبر MAC address.',
    honestNote:
      'مسار وأسماء الحقول قد تختلف قليلاً حسب إصدار الفيرموير (مثل V500R022). تأكد من ضبط الوقت والمنطقة الزمنية للراوتر على توقيت القاهرة حتى تعمل المواعيد بدقة.',
  },
  {
    id: 'data-usage',
    title: 'استهلاك البيانات لكل جهاز',
    support: 'unsupported',
    supportLabel: 'غير مدعوم من الراوتر',
    endpointOrPath: 'X_HW_LANDevice / LANHostConfigManagement',
    summary:
      'راوتر Huawei DN8245V-56 لا يسجل عداد جيجابايت لكل جهاز متصل على حدة.',
    honestNote:
      'شجرة TR-069 داخل الراوتر تحتفظ ببيانات الاتصال الحالية فقط (IP وMAC والاسم) وليس سجل البايتات لكل عميل. المتاح في الراوتر هو إجمالي حركة الـ WAN فقط.',
  },
];

export const API_ENDPOINTS_DOCS: ApiEndpointDoc[] = [
  {
    id: 'rand-token',
    step: '01',
    title: 'جلب رمز الحماية الأولي (Anti-CSRF)',
    method: 'GET',
    path: '/asp/GetRandCount.asp',
    purpose: 'يجلب رمزاً عشوائياً (X_HW_Token) ويهيّئ جلسة الاتصال قبل تسجيل الدخول.',
    responseNote: 'نص عادي يحتوي على الرمز (قد يبدأ برمز BOM مخفي يجب حذفه بـ trim()).',
    support: 'supported',
  },
  {
    id: 'login',
    step: '02',
    title: 'تسجيل الدخول وإنشاء الجلسة',
    method: 'POST',
    path: '/login.cgi',
    purpose: 'يرسل اسم المستخدم وكلمة المرور المرمزة Base64 مع رمز الحماية للحصول على Session Cookie.',
    headers: 'Content-Type: application/x-www-form-urlencoded',
    bodyExample: 'UserName=admin&PassWord=<base64>&Language=english&x.X_HW_Token=<rand>',
    responseNote: 'يُرجع Cookie من النوع sid=... تُرسل في جميع الطلبات التالية.',
    support: 'supported',
  },
  {
    id: 'get-devices',
    step: '03',
    title: 'قراءة الأجهزة المتصلة',
    method: 'GET',
    path: '/html/bbsp/userdevinfo/getuserdevinfo.asp',
    purpose: 'يرجع مصفوفة JavaScript ببيانات الأجهزة (الاسم، IP، MAC، الواجهة، والحالة).',
    responseNote: 'يُحلَّل النص لاستخراج كائنات HostName وIpAddr وMacAddr وPortType وDevStatus.',
    support: 'supported',
  },
  {
    id: 'mac-page',
    step: '04',
    title: 'قراءة قائمة الحظر وتجديد onttoken',
    method: 'GET',
    path: '/html/bbsp/wlanmacfilter/wlanmacfilter.asp',
    purpose: 'يجلب قائمة الـ MAC المحظورة حالياً ويستخرج قيمة hidden input المسمى onttoken.',
    responseNote: 'إلزامي قبل أي أمر إضافة أو حذف؛ إعادة استخدام رمز قديم يؤدي لرفض الطلب.',
    support: 'supported',
  },
  {
    id: 'mac-add',
    step: '05',
    title: 'حظر جهاز (إضافة للقائمة السوداء)',
    method: 'POST',
    path: '/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp',
    purpose: 'يضيف عنوان MAC إلى فلتر الواي فاي لمنع الجهاز من الاتصال.',
    headers: 'Content-Type: application/x-www-form-urlencoded',
    bodyExample: 'x.SourceMACAddress=AA:BB:CC:DD:EE:FF&x.SSIDName=SSID1&x.X_HW_Token=<onttoken>',
    responseNote: 'يجب تفعيل وضع Blacklist من نفس المسار عبر set.cgi إن لم يكن مفعلاً.',
    support: 'supported',
  },
  {
    id: 'mac-del',
    step: '06',
    title: 'فك حظر جهاز (حذف من القائمة)',
    method: 'POST',
    path: '/html/bbsp/wlanmacfilter/del.cgi?RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp',
    purpose: 'يحذف قاعدة الحظر باستخدام مسار العنصر (Instance Path).',
    headers: 'Content-Type: application/x-www-form-urlencoded',
    bodyExample: 'InternetGatewayDevice.X_HW_Security.WLANMacFilter.1=&x.X_HW_Token=<onttoken>',
    responseNote: 'يعود الجهاز للاتصال بمجرد إعادة محاولة الربط بالواي فاي.',
    support: 'supported',
  },
  {
    id: 'parental-ctrl',
    step: '07',
    title: 'جدولة أوقات الإنترنت (Parental Control)',
    method: 'POST',
    path: '/html/bbsp/parentalctrl/parentalctrltime.asp',
    purpose: 'يضبط نوافذ السماح أو الحظر الزمنية المرتبطة بجهاز محدد داخل الراوتر.',
    bodyExample: 'x.TemplateName=...&x.StartTime=23:00&x.EndTime=07:00&x.RepeatDay=1,2,3,4,5,6,7&x.X_HW_Token=<onttoken>',
    responseNote: 'مسارات الرقابة الأبوية تختلف أحياناً في إصدارات WE؛ يُفضّل التحقق من صفحة الراوتر.',
    support: 'partial',
  },
  {
    id: 'reboot',
    step: '08',
    title: 'إعادة تشغيل الراوتر (أمر مرجعي)',
    method: 'POST',
    path: '/html/ssmp/accoutcfg/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/accoutcfg/ontmngt.asp',
    purpose: 'يعيد تشغيل الجهاز عند الحاجة باستخدام نفس آلية الجلسة والـ onttoken.',
    bodyExample: 'x.X_HW_Token=<onttoken>',
    responseNote: 'ينقطع الواي فاي لمدة دقيقة إلى دقيقتين أثناء إعادة التشغيل.',
    support: 'supported',
  },
];

export const ROUTER_SHORTCUTS: RouterShortcut[] = [
  {
    id: 'home',
    label: 'الصفحة الرئيسية',
    path: '/',
    description: 'شاشة الدخول والحالة العامة للراوتر.',
    color: 'violet',
  },
  {
    id: 'devices',
    label: 'الأجهزة المتصلة',
    path: '/html/bbsp/userdevinfo/userdevinfo.asp',
    description: 'قائمة الهواتف والكمبيوترات المتصلة بالشبكة.',
    color: 'blue',
  },
  {
    id: 'wifi',
    label: 'واي فاي 2.4G / 5G',
    path: '/html/amp/wlanbasic/WlanBasic.asp',
    description: 'تغيير اسم الشبكة وكلمة السر وإخفاء الـ SSID.',
    color: 'emerald',
  },
  {
    id: 'mac-filter',
    label: 'حظر MAC (واي فاي)',
    path: '/html/bbsp/wlanmacfilter/wlanmacfilter.asp',
    description: 'إضافة وإزالة الأجهزة من القائمة السوداء.',
    color: 'rose',
  },
  {
    id: 'parental',
    label: 'الرقابة الأبوية',
    path: '/html/bbsp/parentalctrl/parentalctrlstatus.asp',
    description: 'تحديد أوقات فصل الإنترنت عن أجهزة محددة.',
    color: 'amber',
  },
  {
    id: 'stats',
    label: 'حالة الخط والـ WAN',
    path: '/html/bbsp/waninfo/waninfo.asp',
    description: 'سرعة الخط وعنوان الـ IP الخارجي وإحصائيات الـ WAN.',
    color: 'cyan',
  },
  {
    id: 'qos',
    label: 'أولوية السرعة QoS',
    path: '/html/bbsp/qosspdt/qosspdt.asp',
    description: 'ضبط أولويات الشبكة والبدائل المتاحة للسرعة.',
    color: 'orange',
  },
  {
    id: 'dhcp',
    label: 'خادم DHCP و DNS',
    path: '/html/bbsp/dhcpservercfg/dhcp2.asp',
    description: 'ضبط نطاق العناوين وخوادم DNS للشبكة المنزلية.',
    color: 'indigo',
  },
  {
    id: 'firewall',
    label: 'جدار الحماية والأمان',
    path: '/html/bbsp/firewalllevel/firewalllevel.asp',
    description: 'مستوى الحماية ومنع الوصول الخارجي غير المرغوب.',
    color: 'teal',
  },
  {
    id: 'port-forward',
    label: 'فتح البورتات',
    path: '/html/bbsp/portmapping/portmapping.asp',
    description: 'Port Forwarding للألعاب أو الكاميرات المنزلية.',
    color: 'blue',
  },
  {
    id: 'time',
    label: 'توقيت الراوتر (مصر)',
    path: '/html/ssmp/sntpmngt/sntpmngt.asp',
    description: 'ضبط الوقت والمنطقة الزمنية لدقة الجدولة.',
    color: 'violet',
  },
  {
    id: 'backup',
    label: 'النسخ الاحتياطي وإعادة التشغيل',
    path: '/html/ssmp/cfgfile/cfgfile.asp',
    description: 'حفظ نسخة من إعدادات الراوتر أو استعادتها.',
    color: 'emerald',
  },
];

export const PREVIEW_LINE_STATS: LineStats = {
  model: 'Huawei DN8245V-56 (WE)',
  firmware: 'V500R022C10SPC200 (معاينة)',
  uptime: '3 أيام · 14 ساعة',
  wanIp: '156.210.48.92',
  dns: '163.121.128.134',
  downSpeedMbps: '30.4',
  upSpeedMbps: '3.2',
  maxDownMbps: '68.5',
  maxUpMbps: '18.4',
  snrDownDb: '14.2',
  snrUpDb: '12.6',
  attenuationDownDb: '18.5',
  attenuationUpDb: '9.1',
  crcErrors: '↓ 2 / ↑ 0',
  fecErrors: '↓ 148 / ↑ 12',
  hecErrors: '↓ 0 / ↑ 0',
  esErrors: '1',
  modulation: 'VDSL2 (17a)',
  statusLabel: 'متصل (VDSL2 — معاينة)',
};

export const PREVIEW_WIFI_NETWORKS: WifiNetworkInfo[] = [
  {
    index: 1,
    bandLabel: 'Wi-Fi 2.4GHz',
    ssid: 'WE_Home_2.4G',
    password: '••••••••',
    enabled: true,
    hidden: false,
    channel: 'تلقائي (6)',
    security: 'WPA2-PSK',
  },
  {
    index: 5,
    bandLabel: 'Wi-Fi 5GHz',
    ssid: 'WE_Home_5G',
    password: '••••••••',
    enabled: true,
    hidden: false,
    channel: 'تلقائي (36)',
    security: 'WPA2-PSK',
  },
];

export const DN8245V_HARDWARE_FEATURES: {
  id: string;
  title: string;
  detail: string;
  color: 'violet' | 'blue' | 'emerald' | 'amber' | 'cyan' | 'rose';
}[] = [
  {
    id: 'dual-band',
    title: 'Dual-Band AC1200',
    detail: 'يبث شبكتي 2.4GHz للمدى البعيد و5GHz للسرعة العالية معاً.',
    color: 'violet',
  },
  {
    id: 'vdsl',
    title: 'VDSL2 Super Vectoring',
    detail: 'يدعم بروفايل 35b للوصول لسرعات WE العالية على خطوط النحاس.',
    color: 'blue',
  },
  {
    id: 'gigabit',
    title: '4 منافذ Gigabit LAN',
    detail: 'سرعة سلكية حتى 1000 Mbps للكمبيوتر والبلايستيشن والشاشة.',
    color: 'emerald',
  },
  {
    id: 'usb',
    title: 'منفذ USB ومشاركة الملفات',
    detail: 'توصيل فلاشة أو هارد خارجي لمشاركته على الشبكة المنزلية (DLNA/Samba).',
    color: 'amber',
  },
  {
    id: 'multi-ssid',
    title: 'شبكات ضيوف متعددة',
    detail: 'إنشاء شبكة إضافية للضيوف معزولة عن أجهزتك الشخصية.',
    color: 'cyan',
  },
  {
    id: 'security',
    title: 'جدار حماية ورقابة أبوية',
    detail: 'فلترة MAC وجدولة زمنية لفصل النت وحماية الشبكة من التطفل.',
    color: 'rose',
  },
];

export const PREVIEW_DEVICES: ConnectedDevice[] = [
  {
    mac: 'A4:5E:60:C1:8B:22',
    ip: '192.168.1.2',
    hostname: 'iPhone-Ahmed',
    alias: 'موبايل أحمد',
    connectionType: 'wifi-5g',
    category: 'phone',
    online: true,
    blocked: false,
    leaseOrUptime: 'متصل منذ 4 ساعات',
    signalLabel: 'ممتازة (-48 dBm)',
    plannedDownloadMbps: 15,
    plannedUploadMbps: 5,
  },
  {
    mac: 'DC:A6:32:4F:19:07',
    ip: '192.168.1.5',
    hostname: 'DESKTOP-WORK',
    alias: 'لاب توب الشغل',
    connectionType: 'lan',
    category: 'laptop',
    online: true,
    blocked: false,
    leaseOrUptime: 'متصل منذ 6 ساعات',
    signalLabel: 'كابل Ethernet',
    plannedDownloadMbps: 30,
    plannedUploadMbps: 10,
  },
  {
    mac: 'B8:27:EB:92:4D:11',
    ip: '192.168.1.8',
    hostname: 'Samsung-TV-Living',
    alias: 'شاشة الصالة',
    connectionType: 'wifi-5g',
    category: 'tv',
    online: true,
    blocked: false,
    leaseOrUptime: 'متصل منذ ساعة',
    signalLabel: 'جيدة (-61 dBm)',
    plannedDownloadMbps: 12,
    plannedUploadMbps: 2,
  },
  {
    mac: '3C:28:6D:08:7A:4E',
    ip: '192.168.1.12',
    hostname: 'Redmi-Tab-Kids',
    alias: 'تابلت الأطفال',
    connectionType: 'wifi-2.4g',
    category: 'tablet',
    online: true,
    blocked: false,
    leaseOrUptime: 'متصل منذ 45 دقيقة',
    signalLabel: 'جيدة (-58 dBm)',
    plannedDownloadMbps: 5,
    plannedUploadMbps: 1,
  },
  {
    mac: '00:1A:79:E4:55:90',
    ip: '192.168.1.19',
    hostname: 'PlayStation-5',
    alias: 'بلايستيشن 5',
    connectionType: 'lan',
    category: 'console',
    online: false,
    blocked: false,
    leaseOrUptime: 'آخر ظهور: منذ ساعتين',
    signalLabel: 'كابل Ethernet',
    plannedDownloadMbps: 25,
    plannedUploadMbps: 5,
  },
  {
    mac: '74:DA:38:21:6C:F3',
    ip: '192.168.1.24',
    hostname: 'android-unknown',
    alias: 'جهاز غير معروف',
    connectionType: 'wifi-2.4g',
    category: 'other',
    online: false,
    blocked: true,
    leaseOrUptime: 'محظور من القائمة السوداء',
    signalLabel: 'محظور',
  },
];

export const INITIAL_PREVIEW_SCHEDULES: AccessSchedule[] = [
  {
    id: 'sch-1',
    title: 'وقت النوم — تابلت الأطفال',
    deviceMac: '3C:28:6D:08:7A:4E',
    mode: 'block',
    startTime: '22:00',
    endTime: '07:00',
    days: ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'],
    enabled: true,
  },
  {
    id: 'sch-2',
    title: 'ساعات المذاكرة — بلايستيشن 5',
    deviceMac: '00:1A:79:E4:55:90',
    mode: 'block',
    startTime: '16:00',
    endTime: '20:00',
    days: ['sun', 'mon', 'tue', 'wed', 'thu'],
    enabled: true,
  },
];

export const LOCAL_PROXY_SCRIPT = `// bridge-dn8245v.mjs
// شغّله على كمبيوتر أو Termux متصل بنفس شبكة الواي فاي:
// node bridge-dn8245v.mjs
import http from 'node:http';

const PORT = 8787;
let sessionCookie = '';
let routerHost = '192.168.1.1';

async function routerFetch(path, options = {}) {
  const url = \`http://\${routerHost}\${path}\`;
  const headers = {
    Referer: \`http://\${routerHost}/\`,
    ...(sessionCookie ? { Cookie: sessionCookie } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(url, { ...options, headers });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length) {
    sessionCookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  }
  return res;
}

http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();

  if (req.method === 'POST' && req.url === '/login') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const { host, username, password } = JSON.parse(raw);
    routerHost = host || '192.168.1.1';
    const tokenRes = await routerFetch('/asp/GetRandCount.asp');
    const randToken = (await tokenRes.text()).replace(/^\\uFEFF/, '').trim();
    const b64Pass = Buffer.from(password, 'utf8').toString('base64');
    const body = new URLSearchParams({
      UserName: username,
      PassWord: b64Pass,
      Language: 'english',
      'x.X_HW_Token': randToken,
    });
    const loginRes = await routerFetch('/login.cgi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: loginRes.ok, hasCookie: Boolean(sessionCookie) }));
  }

  if (req.method === 'GET' && req.url === '/devices') {
    const devRes = await routerFetch('/html/bbsp/userdevinfo/getuserdevinfo.asp');
    const text = await devRes.text();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: devRes.ok, raw: text }));
  }

  res.writeHead(404).end('Not Found');
}).listen(PORT, '127.0.0.1', () => {
  console.log(\`WE Router Bridge running on http://127.0.0.1:\${PORT}\`);
});`;
