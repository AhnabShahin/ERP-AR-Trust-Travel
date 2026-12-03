'use client';

import React from 'react';
import { DatabaseZap, RefreshCcw } from 'lucide-react';

export interface DatabaseOfflineNoticeProps {
  /** 'ar' renders the Arabic copy. Defaults to English. */
  lang?: 'en' | 'ar';
  /** Compact inline banner (for dashboard views) vs. the full-page template. */
  variant?: 'page' | 'banner';
  className?: string;
}

/**
 * Shown when the API / MySQL database cannot be reached. Instead of silently
 * rendering an empty catalogue (which looks like "no services"), the site is
 * explicit that the data source is offline — the way a real production site
 * behaves when its database is down.
 */
export const DatabaseOfflineNotice: React.FC<DatabaseOfflineNoticeProps> = ({
  lang = 'en',
  variant = 'page',
  className = '',
}) => {
  const ar = lang === 'ar';
  const title = ar ? 'قاعدة البيانات غير متصلة' : 'Database Not Connected';
  const body = ar
    ? 'تعذّر الوصول إلى الخادم وقاعدة البيانات الآن، لذلك لا يمكن تحميل الخدمات والباقات المباشرة. يتم عرض هذه الرسالة بدلاً من بيانات تجريبية. يُرجى المحاولة لاحقاً.'
    : 'We could not reach the server and live database right now, so tours, packages and services cannot be loaded. This message is shown instead of placeholder data. Please try again shortly.';
  const retry = ar ? 'إعادة المحاولة' : 'Retry connection';

  if (variant === 'banner') {
    return (
      <div
        dir={ar ? 'rtl' : 'ltr'}
        className={`flex items-start gap-3 rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-amber-800 dark:text-amber-200 ${className}`}
      >
        <DatabaseZap className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="font-bold text-sm">{title}</p>
          <p className="text-xs leading-relaxed opacity-90">{body}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className={`min-h-[70vh] flex items-center justify-center px-4 py-20 ${className}`}
    >
      <div className="w-full max-w-lg text-center rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 shadow-xl px-8 py-12">
        <div className="mx-auto mb-6 w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <DatabaseZap className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{body}</p>
        <button
          type="button"
          onClick={() => {
            if (typeof window !== 'undefined') window.location.reload();
          }}
          className="mt-7 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0D3A48] to-[#14495A] hover:from-[#14495A] hover:to-[#1C5E73] text-[#E7CF8A] border border-[#C0AB6F]/40 font-semibold text-sm transition-all active:scale-95 cursor-pointer"
        >
          <RefreshCcw className="w-4 h-4" />
          <span>{retry}</span>
        </button>
      </div>
    </div>
  );
};

export default DatabaseOfflineNotice;
