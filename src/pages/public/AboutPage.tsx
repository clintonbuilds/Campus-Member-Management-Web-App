import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, Clock, Compass, Users } from 'lucide-react';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-[#0d246b] via-[#1545b5] to-[#2166ed] p-5 text-white shadow-md sm:p-10">
        <div className="text-xs font-bold tracking-widest text-blue-200 uppercase">
          About Our Fellowship
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-4xl">
          APOCASA — Campus Fellowship
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-blue-100 sm:text-base">
          APOCASA is a vibrant student and associates campus fellowship,
          raising spiritually grounded leaders across all 8 campus residential halls from Level 100
          through Level 400 and into our Alumni network.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-slate-700">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
            <Compass className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Our Mission</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            To win campus students for Christ, ground them in sound Apostolic doctrine, and equip
            them for excellence in academics and ministry.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-slate-700">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">8 Hall Families</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Each of the 8 campus halls has dedicated Hall Executives who shepherd residents, visit
            first-timers, and lead weekly hall prayer cells.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-slate-700">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
            <BookOpen className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Lifecycle Growth</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            From Freshers&apos; Welcome in Level 100 to graduation in Level 400, members remain
            connected in our lifelong Alumni fellowship.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Clock className="h-5 w-5 text-blue-600" />
          Regular Gatherings &amp; Services
        </h2>
        <div className="mt-5 divide-y divide-slate-100">
          <div className="flex flex-col justify-between py-3 sm:flex-row sm:items-center">
            <span className="font-semibold text-slate-900">Fellowship Prayers</span>
            <span className="text-sm text-slate-600">
              Mondays, Tuesdays &amp; Fridays • 9:00 PM
            </span>
          </div>
          <div className="flex flex-col justify-between py-3 sm:flex-row sm:items-center">
            <span className="font-semibold text-slate-900">Denominational Service</span>
            <span className="text-sm text-slate-600">
              Every Two Weeks (Sundays) • 10:00 AM
            </span>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/events"
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            <CalendarDays className="h-4 w-4" />
            View Fellowship Events
          </Link>
          <Link
            to="/checkin"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Meeting QR Check-In
          </Link>
        </div>
      </div>
    </div>
  );
}

