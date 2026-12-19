import { useState, FormEvent } from 'react';
import {
  AlertCircle,
  Code2,
  Download,
  ExternalLink,
  Package,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { CommandLogEntry, ConnectionMode, GitHubReleaseInfo } from '../types/router';
import { fetchGithubReleases, normalizeGithubRepo } from '../lib/huaweiClient';
import { loadGithubRepo, saveGithubRepo } from '../lib/storage';
import { ApiGuideView } from './ApiGuideView';
import { RouterDebugPanel } from './RouterDebugPanel';
import routerIconUrl from '../assets/images/we_router_icon.png';

interface MoreViewProps {
  commandLog: CommandLogEntry[];
  appVersion: string;
  mode: ConnectionMode;
}

type MoreSubTab = 'about' | 'api';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function MoreView({ commandLog, appVersion, mode }: MoreViewProps) {
  const [subTab, setSubTab] = useState<MoreSubTab>('about');
  const [repoInput, setRepoInput] = useState<string>(() => loadGithubRepo());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [releases, setReleases] = useState<GitHubReleaseInfo[] | null>(null);
  const [totalDownloads, setTotalDownloads] = useState<number>(0);

  const handleFetchDownloads = async (e?: FormEvent) => {
    e?.preventDefault();
    const cleaned = normalizeGithubRepo(repoInput);
    saveGithubRepo(cleaned);
    setRepoInput(cleaned);
    setLoading(true);
    setError(null);
    try {
      const data = await fetchGithubReleases(cleaned);
      setReleases(data.releases);
      setTotalDownloads(data.totalDownloads);
    } catch (err) {
      setReleases(null);
      setTotalDownloads(0);
      setError(err instanceof Error ? err.message : 'تعذّر جلب بيانات التحميلات.');
    }
    setLoading(false);
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Segmented Control */}
      <div
        role="tablist"
        aria-label="أقسام المزيد"
        className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'about'}
          onClick={() => setSubTab('about')}
          className={`flex-1 sm:flex-initial min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            subTab === 'about'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Download className="w-4 h-4 text-amber-700" aria-hidden="true" />
          <span>التحميلات والتطبيق</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'api'}
          onClick={() => setSubTab('api')}
          className={`flex-1 sm:flex-initial min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            subTab === 'api'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Code2 className="w-4 h-4 text-violet-700" aria-hidden="true" />
          <span>مسارات الـ API والسجل</span>
        </button>
      </div>

      <RouterDebugPanel mode={mode} commandLog={commandLog} />

      {subTab === 'about' ? (
        <div className="space-y-5">
          {/* App Identity Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={routerIconUrl}
                alt="شعار مدير راوتر WE"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover shrink-0 shadow-xs"
              />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  مدير راوتر WE — DN8245V-56
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  الإصدار {appVersion} · يعمل محلياً بالكامل بدون أي سيرفر وسيط
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <Smartphone className="w-4 h-4" aria-hidden="true" />
              <span>جاهز للأندرويد</span>
            </div>
          </section>

          {/* Real GitHub Releases Download Counter */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  عدّاد تحميلات التطبيق (GitHub Releases)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  يقرأ العدد الحقيقي مباشرة من واجهة GitHub الرسمية للمستودع العام (بدون أي أرقام تقديرية أو حسابات خارجية).
                </p>
              </div>
            </div>

            <form onSubmit={handleFetchDownloads} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="mosharf104-png/اسم-المستودع"
                aria-label="اسم مستودع GitHub"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-mono dir-ltr text-left text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
              />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] px-5 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>جلب عدد التحميلات</span>
              </button>
            </form>

            {error && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {releases !== null && (
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div className="rounded-xl bg-slate-50 p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">إجمالي التحميلات الحقيقية</div>
                    <div className="text-3xl font-bold text-slate-900 tabular-nums mt-0.5">
                      {totalDownloads}
                    </div>
                  </div>
                  <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Package className="w-6 h-6" aria-hidden="true" />
                  </div>
                </div>

                {releases.length === 0 ? (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    لم يتم نشر أي Release بعد في هذا المستودع. ارفع ملف{' '}
                    <span className="font-mono dir-ltr">app-release.apk</span> داخل قسم{' '}
                    <strong>Releases</strong> في GitHub حتى يبدأ العدّاد تلقائياً.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {releases.map((rel) => (
                      <li key={rel.tagName} className="py-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <a
                            href={rel.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-bold text-[#5B2D90] hover:underline inline-flex items-center gap-1.5"
                          >
                            <span>{rel.name}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <span className="text-xs font-semibold text-slate-700 tabular-nums">
                            {rel.totalDownloads} تحميل
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span className="font-mono dir-ltr">{rel.tagName}</span>
                          {rel.publishedAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {new Date(rel.publishedAt).toLocaleDateString('ar-EG')}
                              </span>
                            </>
                          )}
                        </div>
                        {rel.assets.length > 0 && (
                          <div className="pt-1 space-y-1">
                            {rel.assets.map((asset) => (
                              <div
                                key={asset.name}
                                className="flex items-center justify-between gap-2 text-xs text-slate-600"
                              >
                                <span className="font-mono dir-ltr truncate">{asset.name}</span>
                                <span className="tabular-nums shrink-0">
                                  {formatBytes(asset.sizeBytes)} · {asset.downloadCount}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>
      ) : (
        <ApiGuideView commandLog={commandLog} />
      )}
    </div>
  );
}
