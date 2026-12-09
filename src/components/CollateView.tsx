import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Layers, Sparkles } from 'lucide-react';
import type { CollationPreview, GuildConfig, TimezoneOption } from '../types/api';

const SAMPLE_BATCH = `username,date,timezone,notes
@hannah_lee, 1995-04-18, UTC-08:00, Community host
marcus_dev - Nov 28 (EST)
aisha_k | 07/04/1999 | UTC+05:30 | Moderation team
carlos_m: March 3, 2001 (UTC+01:00)
naomi_t 12/14 JST
maya_chen, 1996-12-06, UTC-08:00, Existing member update check`;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

interface CollateViewProps {
  guild: GuildConfig;
  timezones: TimezoneOption[];
  onPreview: (
    rawText: string,
    defaultTimezoneOffset: number
  ) => Promise<CollationPreview>;
  onCommit: (
    rawText: string,
    defaultTimezoneOffset: number,
    conflictStrategy: 'skip' | 'overwrite'
  ) => Promise<{ result: { inserted: number; updated: number; skipped: number }; invalidCount: number }>;
}

export function CollateView({ guild, timezones, onPreview, onCommit }: CollateViewProps) {
  const [rawText, setRawText] = useState('');
  const [defaultTzOffset, setDefaultTzOffset] = useState(guild.defaultTimezoneOffset);
  const [conflictStrategy, setConflictStrategy] = useState<'overwrite' | 'skip'>('overwrite');
  const [preview, setPreview] = useState<CollationPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitMessage, setCommitMessage] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
        setPreview(null);
        setCommitMessage(null);
      }
    };
    reader.readAsText(file);
  };

  const handleRunPreview = async () => {
    if (!rawText.trim()) {
      setError('Paste existing usernames and dates or upload a CSV/text file first.');
      return;
    }
    setError(null);
    setCommitMessage(null);
    setLoading(true);
    try {
      const result = await onPreview(rawText, defaultTzOffset);
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse input.');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!rawText.trim()) return;
    setError(null);
    setCommitting(true);
    try {
      const { result, invalidCount } = await onCommit(rawText, defaultTzOffset, conflictStrategy);
      setCommitMessage(
        `Collation saved: ${result.inserted} new member(s) added, ${result.updated} updated, ${result.skipped} skipped${
          invalidCount > 0 ? `, ${invalidCount} invalid row(s) ignored` : ''
        }.`
      );
      setPreview(null);
      setRawText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to commit collated entries.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Collate Existing Usernames &amp; Birthdays
            </h2>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Paste CSV tables, JSON arrays, or mixed Discord channel lists (such as{' '}
              <span className="font-mono text-xs text-slate-800">@alice - Nov 28 (EST)</span> or{' '}
              <span className="font-mono text-xs text-slate-800">bob, 1995-04-12, UTC+01:00</span>).
              CakePing normalizes dates, resolves time zones, and deduplicates existing entries.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setRawText(SAMPLE_BATCH);
                setPreview(null);
                setCommitMessage(null);
                setError(null);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load Sample</span>
            </button>

            <label className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
              <FileUp className="w-3.5 h-3.5" />
              <span>Upload CSV/TXT</span>
              <input
                type="file"
                accept=".csv,.txt,.tsv,.json"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {commitMessage && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{commitMessage}</span>
          </div>
        )}

        <textarea
          rows={9}
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (preview) setPreview(null);
          }}
          placeholder={`alice, 1998-04-15, UTC-05:00\n@bob - Nov 28 (PST)\npriya_k | 07/04/1995 | IST`}
          className="w-full p-4 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
        />

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Fallback Time Zone (when omitted)
              </label>
              <select
                value={defaultTzOffset}
                onChange={(e) => setDefaultTzOffset(Number(e.target.value))}
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {timezones.map((tz) => (
                  <option key={tz.label} value={tz.offsetMinutes}>
                    {tz.label} — {tz.regionHint}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Existing Member Conflicts
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setConflictStrategy('overwrite')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    conflictStrategy === 'overwrite'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Update Existing
                </button>
                <button
                  type="button"
                  onClick={() => setConflictStrategy('skip')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    conflictStrategy === 'skip'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Skip Existing
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleRunPreview}
              disabled={loading || !rawText.trim()}
              className="px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>{loading ? 'Parsing...' : 'Preview Collation'}</span>
            </button>

            <button
              type="button"
              onClick={handleCommit}
              disabled={committing || !preview || preview.validRows.length === 0}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {committing
                ? 'Saving...'
                : preview
                  ? `Commit ${preview.validRows.length} Entry(s)`
                  : 'Commit Entries'}
            </button>
          </div>
        </div>
      </section>

      {preview && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Collation Preview
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
              <span className="text-emerald-700 font-medium">{preview.summary.newCount} new</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 font-medium">
                {preview.summary.existingConflictCount} existing match
              </span>
              <span aria-hidden="true">·</span>
              <span>{preview.summary.duplicateInBatchCount} batch duplicate</span>
              <span aria-hidden="true">·</span>
              <span className="text-red-700 font-medium">{preview.summary.invalidCount} invalid</span>
            </div>
          </div>

          {preview.validRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Line</th>
                    <th className="py-2.5 px-4">Member</th>
                    <th className="py-2.5 px-4">Parsed Date</th>
                    <th className="py-2.5 px-4">Time Zone</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {preview.validRows.map((row) => (
                    <tr key={`${row.lineNumber}-${row.normalizedUsername}`}>
                      <td className="py-2.5 px-5 font-mono text-xs text-slate-400 tabular-nums">
                        {row.lineNumber}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">@{row.username}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-800 tabular-nums">
                        {SHORT_MONTHS[row.birthMonth - 1]} {row.birthDay}
                        {row.birthYear ? `, ${row.birthYear}` : ''}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                        {row.timezoneLabel}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium">
                        {row.status === 'new' && (
                          <span className="text-emerald-700">Insert new</span>
                        )}
                        {row.status === 'existing_conflict' && (
                          <span className="text-amber-700">
                            {conflictStrategy === 'overwrite' ? 'Update existing' : 'Skip existing'}
                          </span>
                        )}
                        {row.status === 'duplicate_in_batch' && (
                          <span className="text-slate-500">Deduplicate in batch</span>
                        )}
                      </td>
                      <td className="py-2.5 px-5 text-xs text-slate-500">{row.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {preview.invalidRows.length > 0 && (
            <div className="p-5 bg-red-50/60 border-t border-red-200">
              <h4 className="text-xs font-semibold text-red-900 mb-2">
                Skipped Invalid Lines ({preview.invalidRows.length})
              </h4>
              <ul className="space-y-1.5 text-xs text-red-800">
                {preview.invalidRows.map((inv) => (
                  <li key={`${inv.lineNumber}-${inv.raw}`} className="font-mono">
                    Line {inv.lineNumber}: &ldquo;{inv.raw}&rdquo; — {inv.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
