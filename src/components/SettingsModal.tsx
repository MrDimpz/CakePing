import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { GuildConfig, TimezoneOption } from '../types/api';

interface AddServerModalProps {
  open: boolean;
  timezones: TimezoneOption[];
  onClose: () => void;
  onCreate: (payload: {
    guildId: string;
    guildName: string;
    notificationChannelId: string;
    notificationChannelName: string;
    upcomingDaysBefore: number;
    dayOfHour: number;
    defaultTimezoneOffset: number;
  }) => Promise<GuildConfig>;
}

export function AddServerModal({ open, timezones, onClose, onCreate }: AddServerModalProps) {
  const [guildName, setGuildName] = useState('');
  const [guildId, setGuildId] = useState('');
  const [channelName, setChannelName] = useState('#birthdays');
  const [channelId, setChannelId] = useState('');
  const [upcomingDaysBefore, setUpcomingDaysBefore] = useState(3);
  const [dayOfHour, setDayOfHour] = useState(9);
  const [defaultTimezoneOffset, setDefaultTimezoneOffset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({
        guildName,
        guildId,
        notificationChannelName: channelName,
        notificationChannelId: channelId,
        upcomingDaysBefore,
        dayOfHour,
        defaultTimezoneOffset,
      });
      setGuildName('');
      setGuildId('');
      setChannelName('#birthdays');
      setChannelId('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Connect Discord Server
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Server Name
              </label>
              <input
                type="text"
                required
                value={guildName}
                onChange={(e) => setGuildName(e.target.value)}
                placeholder="Engineering Guild"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Discord Guild ID
              </label>
              <input
                type="text"
                required
                value={guildId}
                onChange={(e) => setGuildId(e.target.value)}
                placeholder="120488291047281920"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Notification Channel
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
                Discord Channel ID
              </label>
              <input
                type="text"
                required
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                placeholder="120488291047281924"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upcoming Lead Days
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
                Day-Of Hour (0-23)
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

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Default Offset
              </label>
              <select
                value={defaultTimezoneOffset}
                onChange={(e) => setDefaultTimezoneOffset(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {timezones.map((tz) => (
                  <option key={tz.label} value={tz.offsetMinutes}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Connecting...' : 'Add Server'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
