import { useEffect, useState } from 'react';
import { Bug, Check, Copy, FileCode2, RefreshCw } from 'lucide-react';
import {
  fetchNativeLastHttpDebug,
  hasNativeAndroidBridge,
  inspectNativeWlanFilterForm,
  NativeHttpDebugInfo,
  WlanFilterInspectInfo,
} from '../lib/huaweiClient';
import { CommandLogEntry, ConnectionMode } from '../types/router';

interface RouterDebugPanelProps {
  mode: ConnectionMode;
  commandLog: CommandLogEntry[];
}

type DebugSlot = 'lastFailed' | 'lastLogin' | 'lastPost' | 'lastRequest';

export function RouterDebugPanel({ mode, commandLog }: RouterDebugPanelProps) {
  const [debugInfo, setDebugInfo] = useState<NativeHttpDebugInfo | null>(() =>
    fetchNativeLastHttpDebug()
  );
  const [slot, setSlot] = useState<DebugSlot>('lastFailed');
  const [wlanInspect, setWlanInspect] = useState<WlanFilterInspectInfo | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [copied, setCopied] = useState(false);

  const isNative = hasNativeAndroidBridge();

  useEffect(() => {
    setDebugInfo(fetchNativeLastHttpDebug());
  }, [commandLog.length, mode]);

  const handleRefreshDebug = () => {
    setDebugInfo(fetchNativeLastHttpDebug());
  };

  const handleInspectWlanPage = () => {
    setInspecting(true);
    window.setTimeout(() => {
      const info = inspectNativeWlanFilterForm();
      setWlanInspect(info);
      setDebugInfo(fetchNativeLastHttpDebug());
      setInspecting(false);
    }, 30);
  };

  const selectedRecord = debugInfo ? debugInfo[slot] : undefined;
  const activeRecord = debugInfo
    ? selectedRecord && (selectedRecord.url || selectedRecord.response)
      ? selectedRecord
      : debugInfo.lastPost.url
      ? debugInfo.lastPost
      : debugInfo.lastRequest
    : null;

  const fallbackEntry = commandLog[0] || null;

  const displayMethod = activeRecord?.method || fallbackEntry?.method || '—';
  const displayCode = activeRecord?.code ?? 0;
  const displayTime = activeRecord?.time || fallbackEntry?.timestamp || '';
  const displayUrl = activeRecord?.url || fallbackEntry?.url || '';
  const displayBody = activeRecord?.body || fallbackEntry?.body || '';
  const displayResponse = activeRecord?.response || fallbackEntry?.statusNote || '';

  const buildReportText = () => {
    const parts: string[] = [];
    parts.push(`=== HTTP DEBUG (${slot}) ===`);
    parts.push(`Time: ${displayTime}`);
    parts.push(`Request: ${displayMethod} ${displayUrl}`);
    parts.push(`Status: ${displayCode}`);
    parts.push(`Body:\n${displayBody || '(empty)'}`);
    parts.push(`Full Response:\n${displayResponse || '(empty)'}`);
    if (wlanInspect) {
      parts.push(`\n=== wlanmacfilter.asp INSPECT (HTTP ${wlanInspect.code}, ${wlanInspect.htmlLength}b) ===`);
      parts.push(`addAction: ${wlanInspect.addAction}`);
      parts.push(`setAction: ${wlanInspect.setAction}`);
      parts.push(`ssids: ${wlanInspect.ssids}`);
      parts.push(`templates: ${wlanInspect.templates}`);
      parts.push(`addParams: ${wlanInspect.addParams}`);
      if (wlanInspect.selects) parts.push(`selects:\n${wlanInspect.selects}`);
      if (wlanInspect.inputs) parts.push(`inputs:\n${wlanInspect.inputs}`);
      if (wlanInspect.jsSnippet) parts.push(`JS:\n${wlanInspect.jsSnippet}`);
      if (wlanInspect.rawBodyPreview) parts.push(`Raw:\n${wlanInspect.rawBodyPreview}`);
    }
    return parts.join('\n');
  };

  const handleCopyReport = async () => {
    try {
      await navigator.clipboard.writeText(buildReportText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
            <Bug className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              لوحة تشخيص طلبات الراوتر (Debug)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              تعرض رابط الطلب، الـ Body المرسل، والرد الكامل من الراوتر (مثل رسالة خطأ 403 ذات الـ 588 بايت).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isNative && (
            <button
              type="button"
              onClick={handleRefreshDebug}
              className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyReport}
            className="min-h-[36px] px-3 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ التقرير</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Slot selector */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 w-full sm:w-auto">
        {(
          [
            { id: 'lastFailed', label: 'آخر فشل (403/خطأ)' },
            { id: 'lastLogin', label: 'آخر تسجيل دخول' },
            { id: 'lastPost', label: 'آخر POST' },
            { id: 'lastRequest', label: 'آخر طلب عام' },
          ] as { id: DebugSlot; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSlot(item.id)}
            className={`flex-1 sm:flex-initial min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              slot === item.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!displayUrl ? (
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
          {mode === 'live'
            ? 'لا يوجد طلب مسجل بعد. جرّب حظر جهاز أو تغيير وضع القائمة ثم اضغط «تحديث».'
            : 'أنت في وضع المعاينة. عند الاتصال الفعلي بالراوتر سيظهر هنا الطلب والرد الكامل فوراً.'}
        </p>
      ) : (
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
            <span className="font-mono font-semibold dir-ltr">
              {displayMethod} · HTTP {displayCode || '—'}
            </span>
            {displayTime && (
              <span className="font-mono text-slate-500 tabular-nums dir-ltr">
                {displayTime}
              </span>
            )}
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-1">Request URL</div>
            <pre className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 dir-ltr text-left whitespace-pre-wrap break-all overflow-x-auto">
              {displayUrl}
            </pre>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-1">Request Body</div>
            <pre className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 dir-ltr text-left whitespace-pre-wrap break-all overflow-x-auto">
              {displayBody || '(empty)'}
            </pre>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-1">
              Full Response Body ({displayResponse.length} chars)
            </div>
            <pre className="max-h-60 p-3 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed dir-ltr text-left whitespace-pre-wrap break-all overflow-auto">
              {displayResponse || '(empty)'}
            </pre>
          </div>
        </div>
      )}

      {/* Inspect wlanmacfilter.asp live button & output */}
      <div className="pt-2 border-t border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-600">
            قراءة نموذج <span className="font-mono dir-ltr">wlanmacfilter.asp</span> وكود الجافاسكربت الفعلي
          </div>
          <button
            type="button"
            disabled={!isNative || inspecting}
            onClick={handleInspectWlanPage}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCode2 className="w-4 h-4 text-[#5B2D90]" />
            <span>{inspecting ? 'جارٍ الفحص...' : 'فحص صفحة wlanmacfilter.asp'}</span>
          </button>
        </div>

        {wlanInspect && (
          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 dir-ltr text-left whitespace-pre-wrap break-all">
              {`HTTP ${wlanInspect.code} (${wlanInspect.htmlLength}b)\naddAction: ${wlanInspect.addAction}\nsetAction: ${wlanInspect.setAction}\nssids: ${wlanInspect.ssids || '—'}\ntemplates: ${wlanInspect.templates || '—'}\naddParams: ${wlanInspect.addParams || '—'}${
                wlanInspect.selects ? `\n\n<select>:\n${wlanInspect.selects}` : ''
              }${wlanInspect.inputs ? `\n\n<input>:\n${wlanInspect.inputs}` : ''}`}
            </div>

            {wlanInspect.jsSnippet && (
              <pre className="max-h-64 p-3 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed dir-ltr text-left whitespace-pre-wrap break-all overflow-auto">
                {wlanInspect.jsSnippet}
              </pre>
            )}

            {wlanInspect.rawBodyPreview && (
              <pre className="max-h-48 p-3 rounded-xl bg-rose-950 text-rose-100 font-mono text-[11px] leading-relaxed dir-ltr text-left whitespace-pre-wrap break-all overflow-auto">
                {wlanInspect.rawBodyPreview}
              </pre>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
