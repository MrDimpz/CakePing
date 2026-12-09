import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Play, Save } from 'lucide-react';
import type {
  GuildConfig,
  NotificationDelivery,
  NotificationSweepSummary,
  TimezoneOption,
} from '../types/api';

interface ChannelsViewProps {
  guild: GuildConfig;
  timezones: TimezoneOption[];
  deliveries: NotificationDelivery[];
  loadingDeliveries: boolean;
  onUpdateGuild: (patch: Partial<GuildConfig>) => Promise<void>;
  onRunSweep: (force: boolean) => Promise<NotificationSweepSummary>;
}

export function ChannelsView({
  guild,
  timezones,
  deliveries,
  loadingDeliveries,
  onUpdateGuild,
  onRunSweep,
}: ChannelsViewProps) {
  const [guildName, setGuildName] = useState(guild.guildName);
  const [channelName, setChannelName] = useState(guild.notificationChannelName);
  const [channelId, setChannelId] = useState(guild.notificationChannelId);
  const [upcomingChannelName, setUpcomingChannelName] = useState(guild.upcomingChannelName ?? '');
  const [upcomingChannelId, setUpcomingChannelId] = useState(guild.upcomingChannelId ?? '');
  const [upcomingDaysBefore, setUpcomingDaysBefore] = useState(guild.upcomingDaysBefore);
  const [dayOfHour, setDayOfHour] = useState(guild.dayOfHour);
  const [defaultTimezoneOffset, setDefaultTimezoneOffset] = useState(guild.defaultTimezoneOffset);
  const [dayOfTemplate, setDayOfTemplate] = useState(guild.dayOfTemplate);
  const [upcomingTemplate, setUpcomingTemplate] = useState(guild.upcomingTemplate);
  const [mentionEveryone, setMentionEveryone] = useState(guild.mentionEveryone);
  const [isActive, setIsActive] = useState(guild.isActive);

  const [saving, setSaving] = useState(false);
  const [runningSweep, setRunningSweep] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setGuildName(guild.guildName);
    setChannelName(guild.notificationChannelName);
    setChannelId(guild.notificationChannelId);
    setUpcomingChannelName(guild.upcomingChannelName ?? '');
    setUpcomingChannelId(guild.upcomingChannelId ?? '');
    setUpcomingDaysBefore(guild.upcomingDaysBefore);
    setDayOfHour(guild.dayOfHour);
    setDefaultTimezoneOffset(guild.defaultTimezoneOffset);
    setDayOfTemplate(guild.dayOfTemplate);
    setUpcomingTemplate(guild.upcomingTemplate);
    setMentionEveryone(guild.mentionEveryone);
    setIsActive(guild.isActive);
  }, [guild]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await onUpdateGuild({
        guildName,
        notificationChannelName: channelName,
        notificationChannelId: channelId,
        upcomingChannelName: upcomingChannelName.trim() || null,
        upcomingChannelId: upcomingChannelId.trim() || null,
        upcomingDaysBefore,
        dayOfHour,
        defaultTimezoneOffset,
        dayOfTemplate,
        upcomingTemplate,
        mentionEveryone,
        isActive,
      });
      setStatusMessage('Notification channels and reminder settings saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save channel settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSweep = async () => {
    setRunningSweep(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const summary = await onRunSweep(true);
      setStatusMessage(
        `Sweep complete across ${summary.evaluatedMembers} member(s): ${summary.dayOfSent} day-of and ${summary.upcomingSent} upcoming notification(s) dispatched.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to run notification sweep.');
    } finally {
      setRunningSweep(false);
    }
  };

  const previewDayOf = `${mentionEveryone ? '@everyone ' : ''}${dayOfTemplate
    .replace(/\{mention\}/gi, '@maya_chen')
    .replace(/\{username\}/gi, 'maya_chen')
    .replace(/\{date\}/gi, 'Dec 6')
    .replace(/\{age\}/gi, '30')}`;

  const previewUpcoming = upcomingTemplate
    .replace(/\{mention\}/gi, '@devon_brooks')
    .replace(/\{username\}/gi, 'devon_brooks')
    .replace(/\{days\}/gi, String(upcomingDaysBefore))
    .replace(/\{date\}/gi, 'Dec 8')
    .replace(/\{age\}/gi, '32');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Channel &amp; Reminder Configuration
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                Guild ID {guild.guildId}
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Automated Reminders Active</span>
            </label>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Server Display Name
              </label>
              <input
                type="text"
                required
                value={guildName}
                onChange={(e) => setGuildName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Default Server Time Zone
              </label>
              <select
                value={defaultTimezoneOffset}
                onChange={(e) => setDefaultTimezoneOffset(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {timezones.map((tz) => (
                  <option key={tz.label} value={tz.offsetMinutes}>
                    {tz.label} — {tz.regionHint}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Primary Day-Of Channel
              </label>
              <input
                type="text"
                required
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="#birthdays"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Primary Channel Snowflake ID
              </label>
              <input
                type="text"
                required
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upcoming Digest Channel (Optional)
              </label>
              <input
                type="text"
                value={upcomingChannelName}
                onChange={(e) => setUpcomingChannelName(e.target.value)}
                placeholder="Defaults to primary channel"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upcoming Channel ID (Optional)
              </label>
              <input
                type="text"
                value={upcomingChannelId}
                onChange={(e) => setUpcomingChannelId(e.target.value)}
                placeholder="Leave blank to reuse primary ID"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upcoming Reminder Lead Window (Days)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={upcomingDaysBefore}
                onChange={(e) => setUpcomingDaysBefore(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Day-Of Celebration Hour (Member Local 0–23)
              </label>
              <input
                type="number"
                min={0}
                max={23}
                value={dayOfHour}
                onChange={(e) => setDayOfHour(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Day-Of Message Template
            </label>
            <textarea
              rows={2}
              value={dayOfTemplate}
              onChange={(e) => setDayOfTemplate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="mt-1 text-xs text-slate-500">
              Variables: <span className="font-mono">{'{mention}'}</span>,{' '}
              <span className="font-mono">{'{username}'}</span>,{' '}
              <span className="font-mono">{'{date}'}</span>,{' '}
              <span className="font-mono">{'{age}'}</span>
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Upcoming Alert Template
            </label>
            <textarea
              rows={2}
              value={upcomingTemplate}
              onChange={(e) => setUpcomingTemplate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="mt-1 text-xs text-slate-500">
              Variables: <span className="font-mono">{'{username}'}</span>,{' '}
              <span className="font-mono">{'{days}'}</span>,{' '}
              <span className="font-mono">{'{date}'}</span>
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mentionEveryone}
                onChange={(e) => setMentionEveryone(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Prefix day-of messages with @everyone</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Channel Settings'}</span>
            </button>
          </div>
        </form>

        {/* Live Discord Message Preview & Manual Sweep */}
        <div className="xl:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Discord Embed Preview
              </h3>
              <button
                type="button"
                onClick={handleSweep}
                disabled={runningSweep}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{runningSweep ? 'Running...' : 'Run Check Now'}</span>
              </button>
            </div>

            <div className="rounded-lg bg-slate-900 text-slate-100 p-4 space-y-4">
              <div>
                <div className="text-xs text-slate-400 font-mono mb-1.5">
                  {channelName || '#birthdays'} · Day-Of Notification
                </div>
                <div className="rounded-md bg-slate-800/90 border border-slate-700 p-3.5">
                  <div className="text-xs font-semibold text-indigo-300">
                    CakePing · Happy Birthday, maya_chen!
                  </div>
                  <p className="mt-1.5 text-sm text-slate-100 leading-relaxed">{previewDayOf}</p>
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400 font-mono mb-1.5">
                  {upcomingChannelName || channelName || '#birthdays'} · Upcoming Alert
                </div>
                <div className="rounded-md bg-slate-800/90 border border-slate-700 p-3.5">
                  <div className="text-xs font-semibold text-amber-300">
                    CakePing · Upcoming Birthday: devon_brooks
                  </div>
                  <p className="mt-1.5 text-sm text-slate-100 leading-relaxed">{previewUpcoming}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Delivery History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Notification Delivery History
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Every upcoming reminder and day-of alert dispatched for {guild.guildName}
            </p>
          </div>
        </div>

        {loadingDeliveries ? (
          <div className="p-6 text-sm text-slate-500">Loading delivery history...</div>
        ) : deliveries.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <BellRing className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="mt-2.5 text-sm font-medium text-slate-800">
              No notifications dispatched yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Click &ldquo;Run Check Now&rdquo; to evaluate today’s and upcoming birthdays across member time zones.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Timestamp</th>
                  <th className="py-2.5 px-4">Member</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Channel</th>
                  <th className="py-2.5 px-4">Message</th>
                  <th className="py-2.5 px-5 text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {deliveries.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-5 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(item.sentAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      @{item.username}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {item.notificationType === 'day_of' ? 'Day-Of' : 'Upcoming'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {item.channelName}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-md truncate">
                      {item.messageContent}
                    </td>
                    <td className="py-2.5 px-5 text-right text-xs font-medium whitespace-nowrap">
                      {item.status === 'sent' && <span className="text-emerald-700">Sent to Discord</span>}
                      {item.status === 'simulated' && <span className="text-indigo-700">Logged (Preview)</span>}
                      {item.status === 'failed' && (
                        <span className="text-red-700" title={item.errorMessage ?? ''}>
                          Failed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
