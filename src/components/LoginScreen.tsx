import { useState, FormEvent } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Server,
  ShieldAlert,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { RouterCredentials } from '../types/router';
import {
  getRouterBaseUrl,
  hasNativeAndroidBridge,
  HttpDebugRecord,
  isPageHttps,
} from '../lib/huaweiClient';
import routerIconUrl from '../assets/images/we_router_icon.png';

interface LoginScreenProps {
  initialCredentials: RouterCredentials;
  loading: boolean;
  errorMessage: string | null;
  loginDebug?: HttpDebugRecord | null;
  onLogin: (creds: RouterCredentials) => void;
  onEnterPreview: (creds: RouterCredentials) => void;
  onOpenRouterWeb: (creds: RouterCredentials) => void;
  onClearSaved: () => void;
}

export function LoginScreen({
  initialCredentials,
  loading,
  errorMessage,
  loginDebug,
  onLogin,
  onEnterPreview,
  onOpenRouterWeb,
  onClearSaved,
}: LoginScreenProps) {
  const [host, setHost] = useState(initialCredentials.host || '192.168.1.1');
  const [username, setUsername] = useState(initialCredentials.username || 'admin');
  const [password, setPassword] = useState(initialCredentials.password || '');
  const [rememberPassword, setRememberPassword] = useState(
    initialCredentials.rememberPassword
  );
  const [proxyUrl, setProxyUrl] = useState(initialCredentials.proxyUrl || '');
  const [showPassword, setShowPassword] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(Boolean(initialCredentials.proxyUrl));
  const [showLoginDebug, setShowLoginDebug] = useState(true);
  const [copiedDebug, setCopiedDebug] = useState(false);

  const currentCreds: RouterCredentials = {
    host: host.trim() || '192.168.1.1',
    username: username.trim(),
    password,
    rememberPassword,
    proxyUrl: proxyUrl.trim(),
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onLogin(currentCreds);
  };

  const nativeMode = hasNativeAndroidBridge();
  const httpsBlocked = !nativeMode && isPageHttps() && !proxyUrl.trim();

  const hasLoginDebug = Boolean(loginDebug && (loginDebug.url || loginDebug.response));

  const handleCopyLoginDebug = async () => {
    if (!loginDebug) return;
    const report = [
      `=== LOGIN DEBUG (${loginDebug.time || ''}) ===`,
      `Request: ${loginDebug.method || 'POST'} ${loginDebug.url || ''}`,
      `HTTP Status: ${loginDebug.code ?? 0}`,
      `Request Body:\n${loginDebug.body || '(empty)'}`,
      `Full Router Response & Trace:\n${loginDebug.response || '(empty)'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(report);
      setCopiedDebug(true);
      window.setTimeout(() => setCopiedDebug(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-h-dvh bg-[#F5F7FA] px-4 py-8 sm:py-12 flex flex-col justify-center">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Main Login Card */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <img
                src={routerIconUrl}
                alt="شعار مدير راوتر WE"
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-xs"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
                  مدير راوتر WE — DN8245V-56
                </h1>
                <p className="text-sm text-slate-500">
                  الاتصال من على نفس شبكة الواي فاي المنزلية
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="router-host"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  عنوان الراوتر
                </label>
                <div className="relative">
                  <input
                    id="router-host"
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder="192.168.1.1"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono text-sm dir-ltr text-left focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/25 focus:border-[#5B2D90]"
                    required
                  />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  الافتراضي لراوترات WE هو{' '}
                  <span className="font-mono dir-ltr inline-block">192.168.1.1</span>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="router-user"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    اسم المستخدم
                  </label>
                  <input
                    id="router-user"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono text-sm dir-ltr text-left focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/25 focus:border-[#5B2D90]"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="router-pass"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      id="router-pass"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="الموجودة أسفل الراوتر"
                      className="w-full min-h-[46px] pr-3.5 pl-12 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/25 focus:border-[#5B2D90]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer select-none text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={rememberPassword}
                    onChange={(e) => setRememberPassword(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#5B2D90] focus:ring-[#5B2D90]"
                  />
                  <span>حفظ بيانات الدخول على هذا الجهاز</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    onClearSaved();
                    setPassword('');
                    setProxyUrl('');
                    setHost('192.168.1.1');
                    setUsername('admin');
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 text-xs font-semibold text-slate-500 hover:text-rose-600 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>مسح البيانات المحفوظة</span>
                </button>
              </div>

              {/* Optional Local Proxy Section (web browser only) */}
              {!nativeMode && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-semibold text-[#5B2D90] hover:underline"
                  >
                    <Server className="w-3.5 h-3.5" />
                    <span>إعداد متقدم: رابط الوسيط المحلي (لتجاوز CORS)</span>
                    {showAdvanced ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {showAdvanced && (
                    <div className="mt-2 pt-3 border-t border-slate-100">
                      <label
                        htmlFor="proxy-url"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        رابط الوسيط المحلي (اختياري)
                      </label>
                      <input
                        id="proxy-url"
                        type="url"
                        value={proxyUrl}
                        onChange={(e) => setProxyUrl(e.target.value)}
                        placeholder="http://127.0.0.1:8787"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono text-sm dir-ltr text-left focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/25 focus:border-[#5B2D90]"
                      />
                      <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                        يمكنك نسخ سكربت الوسيط المحلي من تبويب «مسارات الـ API» وتشغيله على
                        كمبيوتر أو Termux متصل بنفس الواي فاي للاتصال الفعلي بالراوتر.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm text-right space-y-3"
                >
                  <div className="flex items-start gap-2.5 leading-relaxed">
                    <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {proxyUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setProxyUrl('');
                          setShowAdvanced(false);
                        }}
                        className="min-h-[40px] px-3 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors"
                      >
                        مسح رابط الوسيط
                      </button>
                    )}
                    <a
                      href={getRouterBaseUrl(host)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 rounded-lg bg-[#5B2D90] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#4A2277] transition-colors"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>فتح {getRouterBaseUrl(host)} مباشرة</span>
                    </a>
                    {hasLoginDebug && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowLoginDebug((v) => !v)}
                          className="min-h-[40px] px-3 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100 transition-colors"
                        >
                          <Bug className="w-3.5 h-3.5" />
                          <span>{showLoginDebug ? 'إخفاء تفاصيل الدخول' : 'عرض طلب ورد الدخول'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyLoginDebug}
                          className="min-h-[40px] px-3 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100 transition-colors"
                        >
                          {copiedDebug ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              <span>تم نسخ الرد</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>نسخ رد الراوتر</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>

                  {hasLoginDebug && showLoginDebug && loginDebug && (
                    <div className="pt-2 border-t border-amber-200/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-amber-900 font-mono dir-ltr">
                        <span>
                          {loginDebug.method || 'POST'} · HTTP {loginDebug.code || '—'}
                        </span>
                        {loginDebug.time && <span>{loginDebug.time}</span>}
                      </div>
                      <pre className="p-2 rounded-lg bg-white/90 border border-amber-200 font-mono text-[11px] text-slate-800 dir-ltr text-left whitespace-pre-wrap break-all overflow-x-auto">
                        {`${loginDebug.url || ''}\n\nBody:\n${loginDebug.body || '(empty)'}`}
                      </pre>
                      <pre className="max-h-56 p-2.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed dir-ltr text-left whitespace-pre-wrap break-all overflow-auto">
                        {loginDebug.response || '(empty response)'}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] active:scale-[0.99] text-white font-semibold text-sm transition-colors disabled:opacity-60"
                >
                  {loading ? 'جاري محاولة الاتصال بالراوتر...' : 'اتصال بالراوتر'}
                </button>

                <div className={`grid grid-cols-1 gap-2.5 ${nativeMode ? '' : 'sm:grid-cols-2'}`}>
                  {!nativeMode && (
                    <button
                      type="button"
                      onClick={() => onEnterPreview(currentCreds)}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors"
                    >
                      تجربة الواجهة (وضع معاينة)
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenRouterWeb(currentCreds)}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Globe className="w-4 h-4 text-slate-600" />
                    <span>صفحة الراوتر بالداخل</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              تُحفظ البيانات محلياً في متصفحك فقط ولا تُرسل إلى أي سيرفر خارجي.
            </span>
          </div>
        </section>

        {/* Honest Summary Sidebar */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div>
            <h2 className="text-base font-bold text-slate-900 mb-2">
              تقرير صريح عن راوتر Huawei DN8245V-56
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              قبل البدء، هذه هي الحقيقة التقنية لمسارات وإمكانيات سوفت وير WE لهذا
              الموديل:
            </p>

            <ul className="divide-y divide-slate-100 text-sm">
              <li className="py-3 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-1" />
                <div>
                  <span className="font-semibold text-slate-900">الأجهزة وحظر MAC</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    مدعوم عبر مسارات CGI مع رمز <span className="font-mono dir-ltr">onttoken</span>.
                  </span>
                </div>
              </li>
              <li className="py-3 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0 mt-1" />
                <div>
                  <span className="font-semibold text-slate-900">الجدول الزمني (Parental Control)</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    مدعوم جزئياً حسب إصدار الفيرموير داخل إعدادات الرقابة الأبوية.
                  </span>
                </div>
              </li>
              <li className="py-3 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-1" />
                <div>
                  <span className="font-semibold text-slate-900">تحديد سرعة لكل جهاز</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    غير متوفر مباشرة في واجهة WE الرسمية؛ البديل هو QoS أو تطبيق AI Life.
                  </span>
                </div>
              </li>
              <li className="py-3 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-1" />
                <div>
                  <span className="font-semibold text-slate-900">استهلاك البيانات لكل جهاز</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    غير مدعوم من الراوتر؛ يعرض إجمالي استهلاك الخط فقط.
                  </span>
                </div>
              </li>
            </ul>
          </div>

          {httpsBlocked && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed space-y-2">
              <p className="font-semibold text-slate-900">ملاحظة مهمة حول المتصفح</p>
              <p>
                التطبيق يعمل حالياً عبر رابط <span className="font-mono dir-ltr">HTTPS</span>،
                لذلك تمنع المتصفحات طلب البيانات مباشرة من{' '}
                <span className="font-mono dir-ltr">{getRouterBaseUrl(host)}</span>. يمكنك
                استخدام وضع المعاينة أو تشغيل الوسيط المحلي أو فتح صفحة الراوتر مباشرة:
              </p>
              <a
                href={getRouterBaseUrl(host)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#5B2D90] hover:underline pt-1"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>فتح {getRouterBaseUrl(host)} في نافذة جديدة</span>
              </a>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
