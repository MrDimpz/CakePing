import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import type { BirthdaySubmission, DiscordBotInfo, GuildConfig } from '../types/api';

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

interface MemberIntakeViewProps {
  guild: GuildConfig;
  discordBot: DiscordBotInfo | null;
  submissions: BirthdaySubmission[];
  loadingSubmissions: boolean;
  onUpdateGuild: (patch: Partial<GuildConfig>) => Promise<void>;
  onRotateSlug: () => Promise<void>;
  onPostDiscordPanel: (channelId?: string, webSubmitUrl?: string) => Promise<{
    status: 'sent' | 'simulated' | 'failed';
    channelName: string;
    errorMessage?: string;
  }>;
  onTestDiscordModal: (payload: {
    username: string;
    dateInput: string;
    timezoneInput?: string;
    notes?: string;
  }) => Promise<{ ok: boolean; title: string; message: string }>;
  onReviewSubmission: (submissionId: number, decision: 'approve' | 'reject') => Promise<void>;
  onOpenWebFormPreview: (slug: string) => void;
}

export function MemberIntakeView({
  guild,
  discordBot,
  submissions,
  loadingSubmissions,
  onUpdateGuild,
  onRotateSlug,
  onPostDiscordPanel,
  onTestDiscordModal,
  onReviewSubmission,
  onOpenWebFormPreview,
}: MemberIntakeViewProps) {
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [savingToggle, setSavingToggle] = useState(false);
  const [postingPanel, setPostingPanel] = useState(false);
  const [panelChannelId, setPanelChannelId] = useState(guild.notificationChannelId);
  const [panelFeedback, setPanelFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Interactive Discord popup modal simulator state
  const [modalPreviewOpen, setModalPreviewOpen] = useState(false);
  const [simUsername, setSimUsername] = useState('jordan_m');
  const [simDate, setSimDate] = useState('1998-04-15');
  const [simTimezone, setSimTimezone] = useState(guild.defaultTimezoneLabel);
  const [simNotes, setSimNotes] = useState('');
  const [simSubmitting, setSimSubmitting] = useState(false);
  const [simReply, setSimReply] = useState<{ ok: boolean; title: string; message: string } | null>(
    null
  );

  // Approval queue filter
  const [queueFilter, setQueueFilter] = useState<'pending' | 'all'>('pending');
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const shareUrl = guild.submissionSlug
    ? `${window.location.origin}/submit/${guild.submissionSlug}`
    : '';

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback selection ignored in restricted iframes
    }
  };

  const handleToggle = async (field: 'submissionEnabled' | 'requireApproval', value: boolean) => {
    setSavingToggle(true);
    try {
      await onUpdateGuild({ [field]: value });
    } finally {
      setSavingToggle(false);
    }
  };

  const handleRotate = async () => {
    setRotating(true);
    try {
      await onRotateSlug();
    } finally {
      setRotating(false);
    }
  };

  const handlePostPanel = async () => {
    setPostingPanel(true);
    setPanelFeedback(null);
    try {
      const posted = await onPostDiscordPanel(
        panelChannelId.trim() || undefined,
        guild.submissionEnabled && shareUrl ? shareUrl : undefined
      );
      if (posted.status === 'sent') {
        setPanelFeedback({
          kind: 'ok',
          text: `Posted interactive button card to ${posted.channelName}. Pin it in Discord so members can add their birthday anytime.`,
        });
      } else if (posted.status === 'simulated') {
        setPanelFeedback({
          kind: 'ok',
          text: `Preview ready for ${posted.channelName}. Connect DISCORD_BOT_TOKEN in Secrets to post live, or click "Add / Update My Birthday" in the preview below to test the popup form now.`,
        });
      } else {
        setPanelFeedback({
          kind: 'err',
          text: posted.errorMessage || 'Failed to post card to Discord.',
        });
      }
    } catch (err) {
      setPanelFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to post Discord card.',
      });
    } finally {
      setPostingPanel(false);
    }
  };

  const handleSimModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimSubmitting(true);
    setSimReply(null);
    try {
      const res = await onTestDiscordModal({
        username: simUsername.trim(),
        dateInput: simDate.trim(),
        timezoneInput: simTimezone.trim(),
        notes: simNotes.trim(),
      });
      setSimReply(res);
      if (res.ok) {
        setModalPreviewOpen(false);
      }
    } catch (err) {
      setSimReply({
        ok: false,
        title: 'Submission Error',
        message: err instanceof Error ? err.message : 'Unable to save entry.',
      });
    } finally {
      setSimSubmitting(false);
    }
  };

  const handleReview = async (id: number, decision: 'approve' | 'reject') => {
    setReviewingId(id);
    try {
      await onReviewSubmission(id, decision);
    } finally {
      setReviewingId(null);
    }
  };

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const visibleSubmissions =
    queueFilter === 'pending'
      ? submissions.filter((s) => s.status === 'pending')
      : submissions;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Option 1: In-Discord Button & Native Popup Modal */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2 text-slate-900">
                <MessageSquarePlus className="w-4 h-4 text-indigo-600 shrink-0" />
                <h2 className="font-display text-base font-semibold">
                  In-Discord Button &amp; Popup Form
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Post a pinned message card in Discord. Members click a button to open a native
                Discord popup form instead of typing slash commands.
              </p>
            </div>
          </div>

          {panelFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                panelFeedback.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {panelFeedback.text}
            </div>
          )}

          {/* Realistic Discord Pinned Card Preview */}
          <div className="rounded-lg bg-slate-900 text-slate-100 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>{guild.notificationChannelName} · Pinned Bot Card</span>
              <span>{discordBot?.connected ? 'Live Bot Ready' : 'Interactive Preview'}</span>
            </div>

            <div className="rounded-md bg-slate-800/90 border border-slate-700 p-4 space-y-2">
              <div className="text-sm font-semibold text-white">
                {guild.guildName} · Server Birthdays
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Click <span className="font-semibold text-white">Add / Update My Birthday</span>{' '}
                below to open a quick popup form—no slash commands needed. Include your time zone so
                reminders arrive on your exact calendar day.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSimReply(null);
                  setModalPreviewOpen(true);
                }}
                className="px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add / Update My Birthday
              </button>
              <span className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-700 rounded-md whitespace-nowrap shrink-0">
                Remove My Birthday
              </span>
              {guild.submissionEnabled && shareUrl && (
                <button
                  type="button"
                  onClick={() => guild.submissionSlug && onOpenWebFormPreview(guild.submissionSlug)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-700 hover:bg-slate-600 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open Web Form</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            {simReply && (
              <div
                className={`mt-2 p-3 rounded-md text-xs border ${
                  simReply.ok
                    ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
                    : 'bg-red-950/60 border-red-700 text-red-200'
                }`}
              >
                <div className="font-semibold">{simReply.title}</div>
                <p className="mt-0.5">{simReply.message}</p>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Discord Channel ID
              </label>
              <input
                type="text"
                value={panelChannelId}
                onChange={(e) => setPanelChannelId(e.target.value)}
                placeholder={guild.notificationChannelId}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="button"
              onClick={handlePostPanel}
              disabled={postingPanel}
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{postingPanel ? 'Posting...' : 'Post Card to Discord'}</span>
            </button>
          </div>

          <p className="text-xs text-slate-500">
            Tip: Admins can also post this card directly inside any Discord channel by running{' '}
            <span className="font-mono text-slate-700">/birthday panel</span>.
          </p>
        </section>

        {/* Option 2: Shareable Web Submission Link */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2 text-slate-900">
                <Link2 className="w-4 h-4 text-indigo-600 shrink-0" />
                <h2 className="font-display text-base font-semibold">
                  Shareable Member Web Form
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Share this link in your Discord welcome or birthdays channel. Members open a clean
                browser form with automatic time zone detection—no admin login required.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Server Submission Link
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-800"
              />
              <button
                type="button"
                onClick={handleCopy}
                disabled={!shareUrl}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => guild.submissionSlug && onOpenWebFormPreview(guild.submissionSlug)}
                disabled={!guild.submissionSlug || !guild.submissionEnabled}
                className="px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Form</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">Enable Public Web Link</div>
                <div className="text-xs text-slate-500">
                  Allow members with the link to submit or update their birthday
                </div>
              </div>
              <input
                type="checkbox"
                disabled={savingToggle}
                checked={guild.submissionEnabled}
                onChange={(e) => void handleToggle('submissionEnabled', e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Require Admin Approval Before Scheduling
                </div>
                <div className="text-xs text-slate-500">
                  Hold new web submissions in the review queue below until approved
                </div>
              </div>
              <input
                type="checkbox"
                disabled={savingToggle}
                checked={guild.requireApproval}
                onChange={(e) => void handleToggle('requireApproval', e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-slate-500">
              Rate-limited per IP. Rotate anytime to invalidate an old shared link.
            </p>
            <button
              type="button"
              onClick={handleRotate}
              disabled={rotating}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
              <span>{rotating ? 'Rotating...' : 'Rotate Link'}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Member Submissions Approval Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Web Form Submissions Queue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              {pendingCount} pending review · {submissions.length} total recorded
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setQueueFilter('pending')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                queueFilter === 'pending'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setQueueFilter('all')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                queueFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All History
            </button>
          </div>
        </div>

        {loadingSubmissions ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading submissions...</div>
        ) : visibleSubmissions.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              {queueFilter === 'pending'
                ? 'No pending member submissions'
                : 'No web form submissions yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {guild.requireApproval
                ? 'Submissions from your shareable web form will appear here for one-click approval.'
                : 'Auto-approve is active—web form submissions go straight into your birthday schedule. Turn on "Require Admin Approval" above to review entries first.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Member</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Time Zone</th>
                  <th className="py-2.5 px-4">Submitted</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {visibleSubmissions.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-3 px-5">
                      <div className="font-medium text-slate-900">@{sub.username}</div>
                      {sub.notes && <div className="text-xs text-slate-500">{sub.notes}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap tabular-nums">
                      {SHORT_MONTHS[sub.birthMonth - 1]} {sub.birthDay}
                      {sub.birthYear ? `, ${sub.birthYear}` : ''}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {sub.timezoneLabel}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(sub.submittedAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      {sub.status === 'pending' && <span className="text-amber-700">Pending</span>}
                      {sub.status === 'approved' && <span className="text-emerald-700">Approved</span>}
                      {sub.status === 'rejected' && <span className="text-red-700">Rejected</span>}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {sub.status === 'pending' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={reviewingId === sub.id}
                            onClick={() => void handleReview(sub.id, 'approve')}
                            className="px-3 py-1 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === sub.id}
                            onClick={() => void handleReview(sub.id, 'reject')}
                            className="px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Discord Popup Modal Simulator Dialog */}
      {modalPreviewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-slate-900 text-slate-100 border border-slate-700 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Add or Update Your Birthday
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Discord Native Popup Modal Preview · {guild.guildName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalPreviewOpen(false)}
                aria-label="Close modal preview"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSimModalSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Discord Member Username (Auto-filled by Discord live)
                </label>
                <input
                  type="text"
                  required
                  value={simUsername}
                  onChange={(e) => setSimUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Birthday (YYYY-MM-DD, MM-DD, or Nov 28)
                </label>
                <input
                  type="text"
                  required
                  value={simDate}
                  onChange={(e) => setSimDate(e.target.value)}
                  placeholder="e.g. 1998-04-15 or Nov 28"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Time Zone Offset (Optional)
                </label>
                <input
                  type="text"
                  value={simTimezone}
                  onChange={(e) => setSimTimezone(e.target.value)}
                  placeholder="e.g. EST, UTC+05:30, JST"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Optional Note
                </label>
                <input
                  type="text"
                  value={simNotes}
                  onChange={(e) => setSimNotes(e.target.value)}
                  placeholder="e.g. Prefers morning greeting"
                  className="w-full px-3 py-2 text-sm bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalPreviewOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={simSubmitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {simSubmitting ? 'Submitting...' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
