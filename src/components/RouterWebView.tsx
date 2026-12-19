import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  Ban,
  CalendarClock,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  HardDrive,
  Home,
  Network,
  RefreshCw,
  Shield,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { RouterCredentials, RouterShortcut } from '../types/router';
import { ROUTER_SHORTCUTS } from '../data/huaweiDn8245v';
import {
  getRouterBaseUrl,
  hasNativeAndroidBridge,
  isPageHttps,
  openNativeRouterWeb,
} from '../lib/huaweiClient';

interface RouterWebViewProps {
  credentials: RouterCredentials;
  initialPath: string;
}

const SHORTCUT_ICONS = {
  home: Home,
  devices: Smartphone,
  wifi: Wifi,
  'mac-filter': Ban,
  parental: CalendarClock,
  stats: Activity,
  qos: Gauge,
  dhcp: Globe,
  firewall: Shield,
  'port-forward': Network,
  time: Clock,
  backup: HardDrive,
} as const;

const SHORTCUT_COLORS: Record<RouterShortcut['color'], string> = {
  violet: 'bg-violet-50 text-violet-700',
  blue: 'bg-sky-50 text-sky-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  cyan: 'bg-cyan-50 text-cyan-700',
  indigo: 'bg-indigo-50 text-indigo-700',
  teal: 'bg-teal-50 text-teal-700',
  orange: 'bg-orange-50 text-orange-700',
};

export function RouterWebView({ credentials, initialPath }: RouterWebViewProps) {
  const [currentPath, setCurrentPath] = useState(initialPath || '/');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [revealPassword, setRevealPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const nativeMode = hasNativeAndroidBridge();
  const baseUrl = getRouterBaseUrl(credentials.host);
  const fullUrl = `${baseUrl}${currentPath.startsWith('/') ? currentPath : `/${currentPath}`}`;
  const httpsWarning = !nativeMode && isPageHttps();

  const copyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              صفحة الراوتر الأصلية
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono dir-ltr text-right">
              {fullUrl}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {nativeMode ? (
              <button
                type="button"
                onClick={() => openNativeRouterWeb(currentPath)}
                className="min-h-[42px] px-4 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Globe className="w-4 h-4" />
                <span>فتح صفحة الراوتر داخل التطبيق</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>تحديث</span>
                </button>
                <a
                  href={fullUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>فتح في تبويب جديد</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </>
            )}
          </div>
        </div>

        {/* Copy Saved Credentials Row */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="inline-flex items-center gap-2 text-slate-600">
            <span>اسم المستخدم:</span>
            <span className="font-mono font-semibold text-slate-900 dir-ltr">
              {credentials.username || 'admin'}
            </span>
            <button
              type="button"
              onClick={() => copyText('user', credentials.username || 'admin')}
              className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-slate-100 inline-flex items-center justify-center text-slate-500"
              aria-label="نسخ اسم المستخدم"
            >
              {copiedField === 'user' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <span className="text-slate-300" aria-hidden="true">
            |
          </span>

          <div className="inline-flex items-center gap-2 text-slate-600">
            <span>كلمة المرور:</span>
            <span className="font-mono font-semibold text-slate-900 dir-ltr">
              {credentials.password
                ? revealPassword
                  ? credentials.password
                  : '••••••••'
                : 'غير محفوظة'}
            </span>
            {credentials.password && (
              <>
                <button
                  type="button"
                  onClick={() => setRevealPassword((v) => !v)}
                  className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-slate-100 inline-flex items-center justify-center text-slate-500"
                  aria-label="إظهار أو إخفاء كلمة المرور"
                >
                  {revealPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => copyText('pass', credentials.password)}
                  className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-slate-100 inline-flex items-center justify-center text-slate-500"
                  aria-label="نسخ كلمة المرور"
                >
                  {copiedField === 'pass' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Colorful Shortcuts Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
          {ROUTER_SHORTCUTS.map((sc) => {
            const Icon = SHORTCUT_ICONS[sc.id as keyof typeof SHORTCUT_ICONS] || Globe;
            const selected = currentPath === sc.path;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => {
                  setCurrentPath(sc.path);
                  if (nativeMode) openNativeRouterWeb(sc.path);
                }}
                className={`p-3 rounded-xl border text-right flex items-start gap-3 transition-all active:scale-[0.98] ${
                  selected
                    ? 'bg-[#F3EEF9] border-[#5B2D90]/40'
                    : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    SHORTCUT_COLORS[sc.color]
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {sc.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                    {sc.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {nativeMode ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-bold text-slate-900">
            اختر أي قسم بالأعلى لفتحه مباشرة داخل التطبيق
          </p>
          <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
            تفتح صفحة الراوتر الأصلية كشاشة داخلية مع زر «رجوع للتطبيق» عشان تعدّل
            الإعدادات المتقدمة وترجع فوراً لواجهتنا العربية.
          </p>
        </div>
      ) : (
        <>
          {httpsWarning && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-950 leading-relaxed">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <p>
                إذا ظهر الإطار بالأسفل فارغاً فهذا بسبب حماية المتصفح التي تمنع عرض صفحة{' '}
                <span className="font-mono dir-ltr">http://</span> داخل موقع{' '}
                <span className="font-mono dir-ltr">https://</span>. اضغط زر{' '}
                <strong>«فتح في تبويب جديد»</strong> بالأعلى أو استخدم تطبيق الأندرويد.
              </p>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <iframe
              key={`${fullUrl}-${reloadNonce}`}
              src={fullUrl}
              title="صفحة إدارة راوتر Huawei DN8245V-56"
              className="w-full h-[540px] sm:h-[620px] border-0 bg-slate-50"
              referrerPolicy="no-referrer"
            />
          </div>
        </>
      )}
    </div>
  );
}
