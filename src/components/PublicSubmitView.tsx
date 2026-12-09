import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Cake, CheckCircle2, Globe } from 'lucide-react';
import type { PublicSubmissionMeta } from '../types/api';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface PublicSubmitViewProps {
  slug: string;
  onExitPreview?: () => void;
}

export function PublicSubmitView({ slug, onExitPreview }: PublicSubmitViewProps) {
  const [meta, setMeta] = useState<PublicSubmissionMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [discordUserId, setDiscordUserId] = useState('');
  const [birthMonth, setBirthMonth] = useState(1);
  const [birthDay, setBirthDay] = useState(1);
  const [birthYear, setBirthYear] = useState('');
  const [timezoneOffset, setTimezoneOffset] = useState(0);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    status: 'scheduled' | 'pending_approval';
    message: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    const fetchMeta = async () => {
      try {
        const res = await fetch(`/api/submit/${encodeURIComponent(slug)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'This birthday form link is invalid or disabled.');
        }
        if (cancelled) return;
        const payload = data as PublicSubmissionMeta;
        setMeta(payload);

        // Pre-select the visitor's browser UTC offset if available in options
        const browserOffset = -new Date().getTimezoneOffset();
        const matchingOption = payload.timezones.find((t) => t.offsetMinutes === browserOffset);
        setTimezoneOffset(
          matchingOption ? matchingOption.offsetMinutes : payload.defaultTimezoneOffset
        );
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load form.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchMeta();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/submit/${encodeURIComponent(slug)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          discordUserId: discordUserId.trim() || null,
          birthMonth,
          birthDay,
          birthYear: birthYear.trim() ? Number(birthYear.trim()) : null,
          timezoneOffset,
          notes: notes.trim() || null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit your birthday.');
      }

      setConfirmation({
        status: data.status,
        message: data.message,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForAnother = () => {
    setUsername('');
    setDiscordUserId('');
    setBirthYear('');
    setNotes('');
    setConfirmation(null);
    setSubmitError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <Cake className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CakePing
          </span>
        </div>

        {onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Admin Console</span>
          </button>
        )}
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading server birthday form...
            </div>
          ) : loadError || !meta ? (
            <div className="p-10 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Submission Link Unavailable
              </h1>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                {loadError || 'This link may have been rotated or disabled by a server admin.'}
              </p>
            </div>
          ) : confirmation ? (
            <div className="p-8 sm:p-10 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h1 className="font-display text-xl font-semibold text-slate-900">
                {confirmation.status === 'pending_approval'
                  ? 'Submitted for Admin Review'
                  : 'Birthday Scheduled'}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
                {confirmation.message}
              </p>
              <div className="pt-3">
                <button
                  type="button"
                  onClick={resetForAnother}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Submit Another Update
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="px-6 sm:px-8 py-6 border-b border-slate-200">
                <p className="text-xs font-medium text-indigo-600">
                  {meta.guildName} · Member Birthday Form
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
                  Add or Update Your Birthday
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Enter your Discord handle, birthday, and local time zone so the bot celebrates on
                  your exact calendar day.
                  {meta.requireApproval && ' New entries are reviewed by a server admin first.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
                {submitError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Discord Username
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={64}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="your_discord_handle"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Discord User ID (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={22}
                      value={discordUserId}
                      onChange={(e) => setDiscordUserId(e.target.value)}
                      placeholder="For @mention tag"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Month</label>
                    <select
                      value={birthMonth}
                      onChange={(e) => setBirthMonth(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {MONTHS.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Day</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={31}
                      value={birthDay}
                      onChange={(e) => setBirthDay(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Year (Optional)
                    </label>
                    <input
                      type="number"
                      min={1900}
                      max={2100}
                      value={birthYear}
                      onChange={(e) => setBirthYear(e.target.value)}
                      placeholder="Hidden if blank"
                      className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1.5">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    <span>Your Local Time Zone</span>
                  </label>
                  <select
                    value={timezoneOffset}
                    onChange={(e) => setTimezoneOffset(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {meta.timezones.map((tz) => (
                      <option key={tz.label} value={tz.offsetMinutes}>
                        {tz.label} — {tz.regionHint}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Optional Note
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Favorite cake flavor or preferred nickname"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? 'Submitting...'
                      : meta.requireApproval
                        ? 'Submit for Approval'
                        : 'Save My Birthday'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
