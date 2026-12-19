import { BarChart3, ExternalLink, Laptop, Router, Smartphone } from 'lucide-react';

interface UsageViewProps {
  onOpenRouterShortcut: (path: string) => void;
}

export function UsageView({ onOpenRouterShortcut }: UsageViewProps) {
  return (
    <div className="space-y-5">
      {/* Direct Honest Answer */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              استهلاك البيانات لكل جهاز غير مدعوم في Huawei DN8245V-56
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
              بعد مراجعة بنية الراوتر (شجرة TR-069 داخل سوفت وير WE)، لا توجد عدّادات
              جيجابايت مرتبطة بكل جهاز متصل على حدة. جدول{' '}
              <span className="font-mono dir-ltr inline-block text-slate-800">
                X_HW_LANDevice
              </span>{' '}
              و{' '}
              <span className="font-mono dir-ltr inline-block text-slate-800">
                LANHostConfigManagement
              </span>{' '}
              يحفظ فقط الاسم وIP وMAC وحالة الاتصال الحالية.
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            المتاح فقط في صفحة الراوتر هو إجمالي بيانات خط الـ WAN منذ آخر إعادة تشغيل.
          </span>
          <button
            type="button"
            onClick={() => onOpenRouterShortcut('/html/bbsp/waninfo/waninfo.asp')}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B2D90] inline-flex items-center gap-1.5"
          >
            <span>فتح إحصائيات الـ WAN</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Real-world Alternatives */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-3">
            <Smartphone className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1.5">
            تطبيق My WE لإجمالي الباقة
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            لمتابعة المتبقي من باقة الإنترنت الأرضي بدقة رسمية، استخدم تطبيق My WE أو
            بوابة WE الإلكترونية.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-3">
            <Laptop className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1.5">
            إحصائيات كل جهاز نفسه
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            في أندرويد وآيفون وويندوز وماك يوجد قسم جاهز في الإعدادات يعرض استهلاك شبكة
            الواي فاي لكل تطبيق وجهاز بدقة عالية.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-3">
            <Router className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1.5">
            راوتر إضافي بوضع Bridge
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            إذا كان قياس استهلاك كل جهاز ضرورياً يومياً، الحل الفعلي هو توصيل راوتر
            يدعم OpenWrt أو TP-Link / ASUS وتفعيل Bridge Mode على راوتر WE.
          </p>
        </div>
      </section>
    </div>
  );
}
