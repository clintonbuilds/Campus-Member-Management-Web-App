import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Flame,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  createDevotion,
  deleteDevotion,
  fetchAllDevotionsForAdmin,
  getTodayGmtDateString,
  seedStarterDevotions,
  selectDailyDevotionPost,
  toggleDevotionStatus,
  updateDevotion,
} from '../../lib/dataService';
import { DevotionDoc, DevotionStatus, DevotionType } from '../../types/aposa';

export function DevotionsPage() {
  const { user } = useAuth();
  const [devotions, setDevotions] = useState<DevotionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [typeFilter, setTypeFilter] = useState<'all' | DevotionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DevotionStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<DevotionDoc | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState<DevotionType>('devotion');
  const [formScripture, setFormScripture] = useState('');
  const [formScriptureQuote, setFormScriptureQuote] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formPrayerPoint, setFormPrayerPoint] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [formPublishDate, setFormPublishDate] = useState('');
  const [formStatus, setFormStatus] = useState<DevotionStatus>('published');
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [postToDelete, setPostToDelete] = useState<DevotionDoc | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const timerRef = useRef<number | null>(null);

  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setFeedback({ type, text });
    timerRef.current = window.setTimeout(() => setFeedback(null), 5000);
  };

  const loadDevotions = async () => {
    setLoading(true);
    try {
      const list = await fetchAllDevotionsForAdmin();
      setDevotions(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load devotions.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDevotions();
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const todayGmt = getTodayGmtDateString();

  const { post: todaysDevotion, isPinned: todaysDevotionPinned } = useMemo(
    () => selectDailyDevotionPost(devotions, 'devotion'),
    [devotions]
  );

  const { post: todaysMotivation, isPinned: todaysMotivationPinned } = useMemo(
    () => selectDailyDevotionPost(devotions, 'motivation'),
    [devotions]
  );

  const publishedDevotionCount = devotions.filter(
    (d) => d.type === 'devotion' && d.status === 'published'
  ).length;
  const publishedMotivationCount = devotions.filter(
    (d) => d.type === 'motivation' && d.status === 'published'
  ).length;

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devotions.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.scripture || '').toLowerCase().includes(q) ||
        (item.scriptureQuote || '').toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        (item.publishDate || '').includes(q)
      );
    });
  }, [devotions, typeFilter, statusFilter, searchQuery]);

  if (!user) return null;

  const openCreateModal = () => {
    setEditingPost(null);
    setFormTitle('');
    setFormType('devotion');
    setFormScripture('');
    setFormScriptureQuote('');
    setFormContent('');
    setFormPrayerPoint('');
    setFormAuthor(user.fullName || 'APOCASA Editorial Team');
    setFormPublishDate('');
    setFormStatus('published');
    setModalOpen(true);
  };

  const openEditModal = (post: DevotionDoc) => {
    setEditingPost(post);
    setFormTitle(post.title);
    setFormType(post.type);
    setFormScripture(post.scripture || '');
    setFormScriptureQuote(post.scriptureQuote || '');
    setFormContent(post.content);
    setFormPrayerPoint(post.prayerPoint || '');
    setFormAuthor(post.author);
    setFormPublishDate(post.publishDate || '');
    setFormStatus(post.status);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = {
        title: formTitle,
        type: formType,
        scripture: formScripture,
        scriptureQuote: formType === 'devotion' ? formScriptureQuote : '',
        content: formContent,
        prayerPoint: formPrayerPoint,
        author: formAuthor,
        publishDate: formPublishDate,
        status: formStatus,
      };
      if (editingPost) {
        await updateDevotion(editingPost.id, payload);
        notify(`Updated "${formTitle.trim()}".`);
      } else {
        await createDevotion(payload);
        notify(`Created "${formTitle.trim()}".`);
      }
      setModalOpen(false);
      await loadDevotions();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (post: DevotionDoc) => {
    if (togglingId) return;
    const nextStatus: DevotionStatus = post.status === 'published' ? 'draft' : 'published';
    setTogglingId(post.id);
    try {
      await toggleDevotionStatus(post.id, nextStatus);
      setDevotions((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, status: nextStatus } : p))
      );
      notify(
        nextStatus === 'published'
          ? `"${post.title}" is now Published in the rotation pool.`
          : `"${post.title}" moved to Drafts.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to change status.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!postToDelete || deletingId) return;
    setDeletingId(postToDelete.id);
    try {
      await deleteDevotion(postToDelete.id);
      setDevotions((prev) => prev.filter((p) => p.id !== postToDelete.id));
      notify(`Deleted "${postToDelete.title}".`);
      setPostToDelete(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete entry.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSeedStarterContent = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      const res = await seedStarterDevotions();
      await loadDevotions();
      if (res.addedCount === 0 && res.updatedCount === 0) {
        notify('All 30 devotions (with Bible verse quotes) and 30 motivations starter entries are already seeded.');
      } else if (res.addedCount === 0 && res.updatedCount > 0) {
        notify(`Updated ${res.updatedCount} starter devotion(s) with full Bible verse quotes.`);
      } else {
        notify(
          `Seeded ${res.addedCount} starter devotions & motivations${
            res.updatedCount > 0 ? ` and updated ${res.updatedCount} with Bible verse quotes` : ''
          } (${res.skippedCount} already up to date).`
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to seed starter content.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Daily Devotions &amp; Motivations
            </h1>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 ring-1 ring-blue-200">
              GMT Auto-Rotation
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Manage the Home page daily word &amp; motivation pool, pin entries to specific dates, or publish instant updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSeedStarterContent}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900 shadow-2xs transition hover:bg-amber-100 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4 text-amber-600" />
            {seeding ? 'Seeding Starter Content...' : 'Seed Starter Content'}
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563eb] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add New Entry
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Live Today Preview Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="w-full max-w-full min-w-0 rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-white to-white p-4 shadow-xs dark:border-blue-500/30 dark:from-blue-950/45 dark:via-slate-900 dark:to-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-blue-700 uppercase">
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">Today&apos;s Active Devotion ({todayGmt} GMT)</span>
            </span>
            <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
              {publishedDevotionCount} Published
            </span>
          </div>
          {todaysDevotion ? (
            <div className="mt-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-sm font-bold text-slate-900">{todaysDevotion.title}</h2>
                {todaysDevotionPinned && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                    <Pin className="h-2.5 w-2.5" /> Pinned Today
                  </span>
                )}
              </div>
              {todaysDevotion.scripture && (
                <p className="mt-0.5 break-words text-xs font-semibold text-blue-700">
                  {todaysDevotion.scripture}
                </p>
              )}
              {todaysDevotion.scriptureQuote && (
                <p className="mt-1 line-clamp-2 border-l-2 border-blue-400/60 pl-2.5 text-xs italic text-slate-700">
                  &ldquo;{todaysDevotion.scriptureQuote}&rdquo;
                </p>
              )}
              <p className="mt-1 line-clamp-2 break-words text-xs text-slate-600">{todaysDevotion.content}</p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              No published devotions yet. Click &ldquo;Seed Starter Content&rdquo; or add one above.
            </p>
          )}
        </div>

        <div className="w-full max-w-full min-w-0 rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/70 via-white to-white p-4 shadow-xs dark:border-amber-500/30 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-amber-800 uppercase">
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">Today&apos;s Active Motivation ({todayGmt} GMT)</span>
            </span>
            <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
              {publishedMotivationCount} Published
            </span>
          </div>
          {todaysMotivation ? (
            <div className="mt-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-sm font-bold text-slate-900">{todaysMotivation.title}</h2>
                {todaysMotivationPinned && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                    <Pin className="h-2.5 w-2.5" /> Pinned Today
                  </span>
                )}
              </div>
              {todaysMotivation.scripture && (
                <p className="mt-0.5 break-words text-xs font-semibold text-amber-800">
                  {todaysMotivation.scripture}
                </p>
              )}
              <p className="mt-1 line-clamp-2 break-words text-xs text-slate-600">{todaysMotivation.content}</p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              No published motivations yet. Click &ldquo;Seed Starter Content&rdquo; or add one above.
            </p>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'devotion', 'motivation'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  typeFilter === t
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t === 'all' ? 'All Types' : t === 'devotion' ? 'Devotions' : 'Motivations'}
              </button>
            ))}

            <span className="hidden h-4 w-px bg-slate-200 sm:inline-block" />

            {(['all', 'published', 'draft'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === st
                    ? 'bg-[#2563eb] text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {st === 'all' ? 'All Status' : st === 'published' ? 'Published' : 'Drafts'}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, scripture, date..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Entries List */}
        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-500">
              Loading devotions library...
            </div>
          ) : filteredList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">No entries match your filter.</p>
              <p className="mt-1 text-xs text-slate-500">
                Use &ldquo;Seed Starter Content&rdquo; to populate 60 starter posts or add a new entry.
              </p>
            </div>
          ) : (
            filteredList.map((post) => {
              const isFeaturedToday =
                post.id === todaysDevotion?.id || post.id === todaysMotivation?.id;
              return (
                <div
                  key={post.id}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition sm:flex-row sm:items-start ${
                    isFeaturedToday
                      ? 'border-blue-300 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          post.type === 'devotion'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {post.type}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          post.status === 'published'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {post.status}
                      </span>
                      {post.publishDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                          <Calendar className="h-2.5 w-2.5" />
                          Pinned: {post.publishDate}
                        </span>
                      )}
                      {isFeaturedToday && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          Live on Home Today
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h3 className="text-sm font-bold text-slate-900">{post.title}</h3>
                      {post.scripture && (
                        <span className="text-xs font-semibold text-blue-700">
                          ({post.scripture})
                        </span>
                      )}
                    </div>

                    {post.scriptureQuote && (
                      <blockquote className="line-clamp-2 border-l-2 border-amber-400/80 pl-2.5 text-xs italic text-slate-700">
                        &ldquo;{post.scriptureQuote}&rdquo;
                      </blockquote>
                    )}

                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {post.content}
                    </p>

                    <div className="text-[11px] text-slate-400">Author: {post.author}</div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={togglingId === post.id}
                      onClick={() => handleToggleStatus(post)}
                      title={
                        post.status === 'published' ? 'Move to Draft' : 'Publish to rotation'
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        post.status === 'published'
                          ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      {post.status === 'published' ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Unpublish
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Publish
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(post)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-blue-600" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => setPostToDelete(post)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                      aria-label={`Delete ${post.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-4"
        >
          <div className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {editingPost ? 'Edit Entry' : 'Add Devotion or Motivation'}
                </h2>
                <p className="text-xs text-slate-500">
                  Published items enter the automatic daily GMT rotation unless pinned to a specific date.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Category Type *
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as DevotionType)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="devotion">Daily Devotion</option>
                    <option value="motivation">Daily Motivation</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Status *
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as DevotionStatus)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="published">Published (Live / In Rotation)</option>
                    <option value="draft">Draft (Hidden)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Title *</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Strength Renewed for Exam Week"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Scripture Reference {formType === 'motivation' ? '(Optional)' : ''}
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={formScripture}
                      onChange={(e) => setFormScripture(e.target.value)}
                      placeholder="e.g. Philippians 4:13 (KJV)"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Author *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={formAuthor}
                      onChange={(e) => setFormAuthor(e.target.value)}
                      placeholder="e.g. APOCASA Editorial Team"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                {formType === 'devotion' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Bible Verse Text (Quote)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={formScriptureQuote}
                      onChange={(e) => setFormScriptureQuote(e.target.value)}
                      placeholder="Paste or type the full quoted Bible verse text..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Message Content *
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={5000}
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="Write the devotion reflection or campus motivation..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Prayer Point (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={formPrayerPoint}
                  onChange={(e) => setFormPrayerPoint(e.target.value)}
                  placeholder="e.g. Lord, grant every student clarity and calm peace throughout this week."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-indigo-950">
                    Pin to Specific Date (Optional GMT Override)
                  </label>
                  {formPublishDate && (
                    <button
                      type="button"
                      onClick={() => setFormPublishDate('')}
                      className="text-[11px] font-semibold text-indigo-700 hover:underline"
                    >
                      Clear Date Pin
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={formPublishDate}
                  onChange={(e) => setFormPublishDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-indigo-800/80">
                  Leave empty to keep this post in the automatic daily rotation pool. Set a YYYY-MM-DD date to override rotation on that special day (e.g., Exam Week or Sunday Service).
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#2563eb] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingPost ? 'Save Changes' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {postToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-2xl">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-bold text-slate-900">Delete Entry?</h3>
            <p className="mt-1 text-xs text-slate-600">
              Are you sure you want to permanently remove <strong>{postToDelete.title}</strong>?
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setPostToDelete(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deletingId ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

