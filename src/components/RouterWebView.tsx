import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { RouterCredentials } from '../types/router';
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
              صفحة الراوتر الأصلية (حل بديل)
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
                className="min-h-[42px] px-4 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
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

        {/* Shortcut Navigation Buttons */}
        <div className="flex flex-wrap gap-2 pt-1">
          {ROUTER_SHORTCUTS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                setCurrentPath(sc.path);
                if (nativeMode) openNativeRouterWeb(sc.path);
              }}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                currentPath === sc.path
                  ? 'bg-[#F3EEF9] border-[#5B2D90]/40 text-[#5B2D90]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>
      </section>

      {nativeMode ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-slate-900">
            اختر أي قسم بالأعلى لفتحه مباشرة داخل التطبيق
          </p>
          <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
            تفتح صفحة الراوتر الأصلية كشاشة داخلية مع زر «رجوع للتطبيق» عشان تقدر تعدّل
            إعدادات متقدمة (زي QoS أو الرقابة الأبوية) وترجع فوراً لواجهتنا العربية.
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
