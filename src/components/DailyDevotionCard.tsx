import { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Flame,
  Pin,
  Share2,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  fetchDailyDevotionByType,
  getMsUntilNextGmtMidnight,
  getTodayGmtDateString,
} from '../lib/dataService';
import { DevotionDoc, DevotionType } from '../types/aposa';

interface DailyDevotionCardProps {
  variant?: 'default' | 'login';
  shareUrl?: string;
}

interface CachedSelection {
  dayKey: string;
  post: DevotionDoc | null;
  isPinned: boolean;
}

export function DailyDevotionCard({
  variant = 'default',
  shareUrl,
}: DailyDevotionCardProps) {
  const isLogin = variant === 'login';
  const [activeTab, setActiveTab] = useState<DevotionType>('devotion');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selections, setSelections] = useState<Partial<Record<DevotionType, CachedSelection>>>(
    {}
  );
  const [loading, setLoading] = useState(true);

  const todayGmt = getTodayGmtDateString(nowMs);

  // Fetch active post for selected tab whenever tab changes or GMT date rolls over
  useEffect(() => {
    const existing = selections[activeTab];
    if (existing && existing.dayKey === todayGmt) {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    fetchDailyDevotionByType(activeTab, nowMs)
      .then((res) => {
        if (!active) return;
        setSelections((prev) => ({
          ...prev,
          [activeTab]: {
            dayKey: res.todayGmt,
            post: res.post,
            isPinned: res.isPinned,
          },
        }));
      })
      .catch(() => {
        // Fail gracefully if offline and uncached
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeTab, todayGmt, nowMs, selections]);

  // Preload the opposite tab silently after mount so tab switching is instant
  useEffect(() => {
    const otherTab: DevotionType = activeTab === 'devotion' ? 'motivation' : 'devotion';
    const existing = selections[otherTab];
    if (existing && existing.dayKey === todayGmt) return;

    let active = true;
    fetchDailyDevotionByType(otherTab, nowMs)
      .then((res) => {
        if (!active) return;
        setSelections((prev) => ({
          ...prev,
          [otherTab]: {
            dayKey: res.todayGmt,
            post: res.post,
            isPinned: res.isPinned,
          },
        }));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [activeTab, todayGmt, nowMs, selections]);

  // Auto-update precisely at midnight GMT (00:00:00 UTC)
  useEffect(() => {
    const msUntilMidnight = getMsUntilNextGmtMidnight(nowMs);
    const timer = window.setTimeout(() => {
      setSelections({});
      setNowMs(Date.now());
    }, msUntilMidnight);

    return () => window.clearTimeout(timer);
  }, [nowMs]);

  const currentSelection = selections[activeTab];
  const activePost = currentSelection?.post ?? null;
  const isPinned = Boolean(currentSelection?.isPinned);

  const formattedGmtDate = new Date(`${todayGmt}T00:00:00Z`).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const buildWhatsAppShareUrl = (post: DevotionDoc): string => {
    const fallbackOrigin =
      typeof window !== 'undefined' ? window.location.origin : 'https://self-service-74ee0.web.app';
    const resolvedUrl = shareUrl || fallbackOrigin;
    const label = post.type === 'devotion' ? 'Daily Devotion' : 'Daily Motivation';
    const scriptureLines = post.scriptureQuote
      ? [
          `"${post.scriptureQuote}"${post.scripture ? ` — _${post.scripture}_` : ''}`,
        ]
      : post.scripture
      ? [`_Scripture: ${post.scripture}_`]
      : [];

    const lines = [
      `*APOCASA ${label}* (${formattedGmtDate})`,
      `*${post.title}*`,
      ...scriptureLines,
      '',
      post.content,
      ...(post.prayerPoint ? ['', `*Prayer Point:* ${post.prayerPoint}`] : []),
      '',
      `— ${post.author}`,
      `Read more on APOCASA: ${resolvedUrl}`,
    ];
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  return (
    <section
      aria-label="Today's Word and Motivation"
      className={
        isLogin
          ? 'min-w-0 overflow-hidden rounded-2xl border border-amber-300/20 bg-gradient-to-br from-[#06112e]/85 via-[#0b1c48]/75 to-[#1e3a8a]/55 shadow-2xl shadow-black/30 backdrop-blur-xl'
          : 'min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/90'
      }
    >
      {/* Header Bar with Tab Switcher */}
      <div
        className={
          isLogin
            ? 'flex flex-col justify-between gap-3 border-b border-white/10 bg-white/[0.04] px-4 py-3.5 sm:flex-row sm:items-center sm:px-5'
            : 'flex flex-col justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-[#0b1c48]/[0.03] via-white to-amber-50/45 px-5 py-4 dark:border-slate-800 dark:from-[#0b1c48]/50 dark:via-slate-900 dark:to-amber-500/10 sm:flex-row sm:items-center sm:px-6'
        }
      >
        <div className="flex items-start gap-3">
          <div
            className={
              isLogin
                ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-400/15 text-amber-300 shadow-xs'
                : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0b1c48] to-[#1e3a8a] text-amber-300 shadow-xs'
            }
          >
            {activeTab === 'devotion' ? (
              <BookOpen className={isLogin ? 'h-4.5 w-4.5' : 'h-5 w-5'} />
            ) : (
              <Flame className={isLogin ? 'h-4.5 w-4.5' : 'h-5 w-5'} />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className={
                  isLogin
                    ? 'font-display text-sm font-bold tracking-wide text-white sm:text-base'
                    : 'font-display text-base font-bold text-[#0b1c48] sm:text-lg'
                }
              >
                Today&apos;s Word &amp; Motivation
              </h2>
              <span
                className={
                  isLogin
                    ? 'inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-blue-100'
                    : 'inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1e3a8a] ring-1 ring-blue-200/70'
                }
              >
                <Calendar className="h-3 w-3" />
                {formattedGmtDate} (GMT)
              </span>
            </div>
            {!isLogin && (
              <p className="mt-0.5 text-xs text-slate-500">
                Daily spiritual nourishment and campus encouragement, updated automatically at midnight GMT.
              </p>
            )}
          </div>
        </div>

        {/* Compact Tab Switcher */}
        <div
          role="tablist"
          aria-label="Daily devotion and motivation switcher"
          className={
            isLogin
              ? 'inline-flex w-full shrink-0 rounded-xl border border-white/15 bg-white/[0.06] p-1 sm:w-auto'
              : 'inline-flex w-full shrink-0 rounded-xl border border-slate-200 bg-slate-100/90 p-1 sm:w-auto'
          }
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'devotion'}
            onClick={() => setActiveTab('devotion')}
            className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition sm:flex-initial ${
              activeTab === 'devotion'
                ? isLogin
                  ? 'bg-[#2563eb] text-white shadow-xs'
                  : 'bg-[#0b1c48] text-white shadow-xs'
                : isLogin
                ? 'text-blue-100/80 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Daily Devotion
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'motivation'}
            onClick={() => setActiveTab('motivation')}
            className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition sm:flex-initial ${
              activeTab === 'motivation'
                ? isLogin
                  ? 'bg-amber-400 text-[#0b1c48] shadow-xs'
                  : 'bg-amber-500 text-white shadow-xs'
                : isLogin
                ? 'text-blue-100/80 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Daily Motivation
          </button>
        </div>
      </div>

      {/* Body Content */}
      <div className={isLogin ? 'p-4 sm:p-5' : 'p-5 sm:p-6'}>
        {loading && !activePost ? (
          <div className="space-y-3">
            <div className={`h-4 w-2/3 rounded-lg ${isLogin ? 'animate-pulse bg-white/10' : 'skeleton-shimmer'}`} />
            <div className={`h-3.5 w-36 rounded-lg ${isLogin ? 'animate-pulse bg-white/10' : 'skeleton-shimmer'}`} />
            <div className={`h-16 w-full rounded-xl ${isLogin ? 'animate-pulse bg-white/10' : 'skeleton-shimmer'}`} />
          </div>
        ) : !activePost ? (
          <div
            className={
              isLogin
                ? 'rounded-xl border border-dashed border-white/15 bg-white/[0.04] p-5 text-center'
                : 'rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center'
            }
          >
            <p className={`text-sm font-semibold ${isLogin ? 'text-white' : 'text-slate-700'}`}>
              No {activeTab === 'devotion' ? 'Daily Devotion' : 'Daily Motivation'} published yet.
            </p>
            <p className={`mt-1 text-xs ${isLogin ? 'text-blue-200/75' : 'text-slate-500'}`}>
              Fellowship leadership can publish or seed starter devotions from the Admin Devotions tab.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider uppercase ${
                      activeTab === 'devotion'
                        ? isLogin
                          ? 'bg-blue-400/20 text-blue-200 ring-1 ring-blue-300/30'
                          : 'bg-blue-50 text-[#1e3a8a] ring-1 ring-blue-200/80'
                        : isLogin
                        ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30'
                        : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80'
                    }`}
                  >
                    {activeTab === 'devotion' ? 'Daily Word' : 'Campus Motivation'}
                  </span>
                  {isPinned && (
                    <span
                      className={
                        isLogin
                          ? 'inline-flex items-center gap-1 rounded-full bg-indigo-400/20 px-2.5 py-0.5 text-[10px] font-bold text-indigo-200 ring-1 ring-indigo-300/30'
                          : 'inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200/80'
                      }
                    >
                      <Pin className="h-2.5 w-2.5" />
                      Featured Today
                    </span>
                  )}
                </div>
                <h3
                  className={
                    isLogin
                      ? 'font-display text-base font-bold tracking-tight text-white sm:text-xl'
                      : 'font-display text-lg font-bold tracking-tight text-[#0b1c48] sm:text-xl'
                  }
                >
                  {activePost.title}
                </h3>
              </div>

              {activePost.scripture && !activePost.scriptureQuote && (
                <span
                  className={
                    isLogin
                      ? 'inline-flex items-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-200'
                      : 'inline-flex items-center gap-1.5 rounded-xl border border-amber-200/90 bg-amber-50/70 px-3 py-1.5 text-xs font-bold text-[#0b1c48]'
                  }
                >
                  <BookOpen className={`h-3.5 w-3.5 shrink-0 ${isLogin ? 'text-amber-300' : 'text-amber-600'}`} />
                  {activePost.scripture}
                </span>
              )}
            </div>

            {activePost.scriptureQuote && (
              <blockquote
                className={
                  isLogin
                    ? 'rounded-r-xl border-l-4 border-amber-400 bg-white/[0.06] px-3.5 py-2.5 ring-1 ring-amber-300/15'
                    : 'rounded-r-xl border-l-4 border-[#0b1c48] bg-amber-50/55 px-4 py-3 ring-1 ring-amber-200/70 dark:border-amber-400 dark:bg-amber-400/10 dark:ring-amber-400/25'
                }
              >
                <p
                  className={
                    isLogin
                      ? 'text-xs leading-relaxed italic text-amber-50/95 sm:text-sm'
                      : 'text-sm leading-relaxed italic text-[#0b1c48] dark:text-amber-50/95 sm:text-[15px]'
                  }
                >
                  &ldquo;{activePost.scriptureQuote}&rdquo;
                </p>
                {activePost.scripture && (
                  <footer
                    className={`mt-1.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wide ${
                      isLogin ? 'text-amber-300' : 'text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    <span>— {activePost.scripture}</span>
                  </footer>
                )}
              </blockquote>
            )}

            <div
              className={
                isLogin
                  ? 'border-l-2 border-amber-400/60 pl-3.5 text-xs leading-relaxed text-blue-50/95 sm:text-[14px]'
                  : 'border-l-2 border-[#1e3a8a]/25 pl-4 text-sm leading-relaxed text-slate-700 dark:border-blue-400/35 dark:text-slate-200 sm:text-[15px]'
              }
            >
              <p className="whitespace-pre-line">{activePost.content}</p>
            </div>

            {activePost.prayerPoint && (
              <div
                className={
                  isLogin
                    ? 'rounded-xl border border-amber-300/25 bg-amber-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100'
                    : 'rounded-xl border border-amber-200/90 bg-amber-50/75 px-4 py-3 text-xs leading-relaxed text-amber-950 sm:text-sm'
                }
              >
                <span
                  className={`mb-0.5 block text-[10px] font-extrabold tracking-wider uppercase ${
                    isLogin ? 'text-amber-300' : 'text-amber-800'
                  }`}
                >
                  Prayer Point
                </span>
                {activePost.prayerPoint}
              </div>
            )}

            <div
              className={`flex flex-wrap items-center justify-between gap-3 border-t pt-3 ${
                isLogin ? 'border-white/10' : 'border-slate-100'
              }`}
            >
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isLogin ? 'text-blue-200/85' : 'text-slate-500'
                }`}
              >
                <UserCheck className={`h-3.5 w-3.5 ${isLogin ? 'text-amber-300/80' : 'text-slate-400'}`} />
                <span>By {activePost.author}</span>
              </div>

              <a
                href={buildWhatsAppShareUrl(activePost)}
                target="_blank"
                rel="noopener noreferrer"
                className={
                  isLogin
                    ? 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-emerald-400 active:scale-95'
                    : 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95'
                }
              >
                <Share2 className="h-3.5 w-3.5" />
                Share to WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
