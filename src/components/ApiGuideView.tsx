import { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import {
  API_ENDPOINTS_DOCS,
  FEATURE_SUPPORT_MATRIX,
  LOCAL_PROXY_SCRIPT,
} from '../data/huaweiDn8245v';
import { CommandLogEntry } from '../types/router';

interface ApiGuideViewProps {
  commandLog: CommandLogEntry[];
}

export function ApiGuideView({ commandLog }: ApiGuideViewProps) {
  const [copiedBridge, setCopiedBridge] = useState(false);

  const handleCopyBridge = async () => {
    try {
      await navigator.clipboard.writeText(LOCAL_PROXY_SCRIPT);
      setCopiedBridge(true);
      window.setTimeout(() => setCopiedBridge(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-5">
      {/* Feature Support Matrix */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            مصفوفة الدعم الحقيقي لموديل Huawei DN8245V-56 (WE)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ملخص صريح لما يدعمه الراوتر فعلياً وما لا يدعمه دون أي وعود زائفة.
          </p>
        </div>

        <ul className="divide-y divide-slate-100">
          {FEATURE_SUPPORT_MATRIX.map((item) => (
            <li key={item.id} className="p-5 space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <span
                  className={`text-xs font-semibold ${
                    item.support === 'supported'
                      ? 'text-emerald-700'
                      : item.support === 'partial'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}
                >
                  {item.supportLabel}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-500 dir-ltr text-right">
                {item.endpointOrPath}
              </p>
              <p className="text-sm text-slate-700 leading-relaxed">{item.summary}</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                {item.honestNote}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Endpoints Reference */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            مسارات الـ API الداخلية (EchoLife CGI / ASP)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            الراوتر لا يملك REST/JSON API رسمي؛ كل الأوامر تمر عبر نماذج CGI محمية بـ
            Cookie ورمز onttoken متجدد.
          </p>
        </div>

        <ul className="divide-y divide-slate-100">
          {API_ENDPOINTS_DOCS.map((ep) => (
            <li key={ep.id} className="p-5 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {ep.step}. {ep.title}
                </h3>
                <span className="font-mono text-xs font-semibold text-slate-600 dir-ltr">
                  {ep.method}
                </span>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-xs text-slate-800 dir-ltr text-left overflow-x-auto">
                {ep.path}
              </div>

              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                {ep.purpose}
              </p>

              {ep.bodyExample && (
                <div className="bg-slate-900 text-slate-100 rounded-xl px-3 py-2 font-mono text-xs dir-ltr text-left overflow-x-auto">
                  {ep.bodyExample}
                </div>
              )}

              <p className="text-xs text-slate-500 leading-relaxed">
                {ep.responseNote}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Session Command Log */}
      {commandLog.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#5B2D90]" />
            <h2 className="text-base font-bold text-slate-900">
              سجل الأوامر المولّدة في هذه الجلسة ({commandLog.length})
            </h2>
          </div>
          <ul className="divide-y divide-slate-100">
            {commandLog.slice(0, 8).map((entry) => (
              <li key={entry.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{entry.action}</span>
                  <span className="text-slate-500 font-mono tabular-nums">
                    {entry.method} · {entry.timestamp}
                  </span>
                </div>
                <div className="font-mono text-slate-700 dir-ltr text-left break-all">
                  {entry.url}
                </div>
                {entry.body && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-slate-700 dir-ltr text-left break-all">
                    {entry.body}
                  </div>
                )}
                <p className="text-slate-500">{entry.statusNote}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Local Node.js Bridge Script */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              سكربت الوسيط المحلي (للربط الحقيقي من المتصفح)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              احفظ الملف باسم <span className="font-mono dir-ltr">bridge-dn8245v.mjs</span>{' '}
              وشغّله بـ <span className="font-mono dir-ltr">node bridge-dn8245v.mjs</span>{' '}
              على كمبيوتر أو Termux بنفس شبكة الواي فاي.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyBridge}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0"
          >
            {copiedBridge ? (
              <>
                <Check className="w-4 h-4 text-emerald-700" />
                <span>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>نسخ السكربت</span>
              </>
            )}
          </button>
        </div>

        <pre className="p-4 sm:p-5 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed overflow-x-auto dir-ltr text-left">
          <code>{LOCAL_PROXY_SCRIPT}</code>
        </pre>
      </section>
    </div>
  );
}
