import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BirthdayEntry,
  GuildConfig,
  GuildScheduleMetrics,
  TimezoneOption,
} from '../types/api';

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

interface ScheduleViewProps {
  guild: GuildConfig;
  birthdays: BirthdayEntry[];
  metrics: GuildScheduleMetrics;
  timezones: TimezoneOption[];
  loading: boolean;
  error: string | null;
  modalOpen: boolean;
  onOpenModal: () => void;
  onCloseModal: () => void;
  onSaveBirthday: (
    payload: {
      username: string;
      discordUserId?: string | null;
      birthMonth: number;
      birthDay: number;
      birthYear?: number | null;
      timezoneOffset: number;
      notes?: string | null;
    },
    editingId?: number | null
  ) => Promise<void>;
  onDeleteBirthday: (id: number, username: string) => Promise<void>;
  onNavigateCollate: () => void;
}

export function ScheduleView({
  guild,
  birthdays,
  metrics,
  timezones,
  loading,
  error,
  modalOpen,
  onOpenModal,
  onCloseModal,
  onSaveBirthday,
  onDeleteBirthday,
  onNavigateCollate,
}: ScheduleViewProps) {
  const [search, setSearch] = useState('');
  const [windowFilter, setWindowFilter] = useState<'all' | 'today' | 'upcoming' | 'month'>('all');
  const [sortBy, setSortBy] = useState<'soonest' | 'calendar' | 'name'>('soonest');
  const [editingEntry, setEditingEntry] = useState<BirthdayEntry | null>(null);

  // Modal form state
  const [username, setUsername] = useState('');
  const [discordUserId, setDiscordUserId] = useState('');
  const [birthMonth, setBirthMonth] = useState(1);
  const [birthDay, setBirthDay] = useState(1);
  const [birthYear, setBirthYear] = useState('');
  const [timezoneOffset, setTimezoneOffset] = useState(guild.defaultTimezoneOffset);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openCreateModal = () => {
    setEditingEntry(null);
    setUsername('');
    setDiscordUserId('');
    setBirthMonth(new Date().getMonth() + 1);
    setBirthDay(new Date().getDate());
    setBirthYear('');
    setTimezoneOffset(guild.defaultTimezoneOffset);
    setNotes('');
    setFormError(null);
    onOpenModal();
  };

  const openEditModal = (entry: BirthdayEntry) => {
    setEditingEntry(entry);
    setUsername(entry.username);
    setDiscordUserId(entry.discordUserId ?? '');
    setBirthMonth(entry.birthMonth);
    setBirthDay(entry.birthDay);
    setBirthYear(entry.birthYear ? String(entry.birthYear) : '');
    setTimezoneOffset(entry.timezoneOffset);
    setNotes(entry.notes ?? '');
    setFormError(null);
    onOpenModal();
  };

  const handleClose = () => {
    setEditingEntry(null);
    setFormError(null);
    onCloseModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await onSaveBirthday(
        {
          username: username.trim(),
          discordUserId: discordUserId.trim() || null,
          birthMonth,
          birthDay,
          birthYear: birthYear.trim() ? Number(birthYear.trim()) : null,
          timezoneOffset,
          notes: notes.trim() || null,
        },
        editingEntry?.id ?? null
      );
      handleClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save birthday.');
    } finally {
      setSaving(false);
    }
  };

  const filteredBirthdays = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = birthdays.filter((entry) => {
      if (windowFilter === 'today' && !entry.schedule.isToday) return false;
      if (windowFilter === 'upcoming' && !entry.schedule.isUpcoming && !entry.schedule.isToday) {
        return false;
      }
      if (windowFilter === 'month' && entry.schedule.daysUntil > 30) return false;
      if (!q) return true;
      return (
        entry.username.toLowerCase().includes(q) ||
        entry.timezoneLabel.toLowerCase().includes(q) ||
        (entry.notes ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'soonest') return a.schedule.daysUntil - b.schedule.daysUntil;
      if (sortBy === 'calendar') {
        if (a.birthMonth !== b.birthMonth) return a.birthMonth - b.birthMonth;
        return a.birthDay - b.birthDay;
      }
      return a.username.localeCompare(b.username);
    });
  }, [birthdays, search, windowFilter, sortBy]);

  const handleExportCsv = () => {
    const header = 'username,date,timezone,discord_user_id,notes';
    const rows = filteredBirthdays.map((b) => {
      const mm = String(b.birthMonth).padStart(2, '0');
      const dd = String(b.birthDay).padStart(2, '0');
      const dateStr = b.birthYear ? `${b.birthYear}-${mm}-${dd}` : `${mm}-${dd}`;
      const escapedNotes = (b.notes ?? '').replace(/"/g, '""');
      return `"${b.username}",${dateStr},${b.timezoneLabel},${b.discordUserId ?? ''},"${escapedNotes}"`;
    });
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${guild.guildName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-birthdays.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4-column hairline-divided KPI bar */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Scheduled Members</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.totalMembers}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Channel {guild.notificationChannelName}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Celebrating Today</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-indigo-600 tabular-nums">
            {metrics.todayCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Local day-of window ({String(guild.dayOfHour).padStart(2, '0')}:00)
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Next 7 Days</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {metrics.nextSevenDaysCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Advance alert set to {guild.upcomingDaysBefore}d prior
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Alerts Dispatched</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {metrics.deliveriesSentCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Recent deliveries logged
          </p>
        </div>
      </section>

      {/* Main data table container */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1 sm:flex-none">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member, timezone, or note..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'today', label: 'Today' },
                  { id: 'upcoming', label: `Within ${guild.upcomingDaysBefore}d` },
                  { id: 'month', label: '30 Days' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWindowFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    windowFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <select
              aria-label="Sort birthdays"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'soonest' | 'calendar' | 'name')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="soonest">Sort: Soonest first</option>
              <option value="calendar">Sort: Jan – Dec</option>
              <option value="name">Sort: Member A – Z</option>
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredBirthdays.length === 0}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="divide-y divide-slate-200">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="px-5 py-3.5 flex items-center justify-between gap-4 animate-pulse">
                <div className="h-4 w-36 bg-slate-200 rounded" />
                <div className="h-4 w-24 bg-slate-200 rounded" />
                <div className="h-4 w-28 bg-slate-200 rounded" />
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : filteredBirthdays.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 font-display text-base font-semibold text-slate-900">
              {birthdays.length === 0 ? 'No birthdays scheduled yet' : 'No matching members'}
            </h3>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              {birthdays.length === 0
                ? 'Add individual server members or collate an existing list of usernames and dates.'
                : 'Try adjusting your search query or switching back to the All filter.'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Member</span>
              </button>
              {birthdays.length === 0 && (
                <button
                  type="button"
                  onClick={onNavigateCollate}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Bulk Collate List
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Member</th>
                  <th className="py-3 px-4">Birthday</th>
                  <th className="py-3 px-4">Time Zone &amp; Local Time</th>
                  <th className="py-3 px-4 text-right">Countdown</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredBirthdays.map((entry) => {
                  const dateLabel = `${SHORT_MONTHS[entry.birthMonth - 1]} ${entry.birthDay}${
                    entry.birthYear ? `, ${entry.birthYear}` : ''
                  }`;
                  const sourceLabel =
                    entry.source === 'bulk_import'
                      ? 'Bulk collate'
                      : entry.source === 'slash_command'
                        ? 'Slash command'
                        : entry.source === 'web_form'
                          ? 'Web form'
                          : entry.source === 'discord_modal'
                            ? 'Discord modal'
                            : 'Dashboard';

                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900">@{entry.username}</div>
                        {(entry.notes || entry.discordUserId) && (
                          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                            {entry.notes && <span>{entry.notes}</span>}
                            {entry.notes && entry.discordUserId && <span aria-hidden="true">·</span>}
                            {entry.discordUserId && (
                              <span className="font-mono text-[11px] text-slate-400">
                                ID {entry.discordUserId}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs font-medium text-slate-800 tabular-nums">
                          {dateLabel}
                        </span>
                        {entry.schedule.turningAge !== null && (
                          <span className="text-xs text-slate-500 ml-2 tabular-nums">
                            · Turns {entry.schedule.turningAge}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs text-slate-800 tabular-nums">
                          {entry.timezoneLabel}
                        </span>
                        <span className="text-xs text-slate-500 ml-2 font-mono tabular-nums">
                          · {entry.schedule.localTimeFormatted} local
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap font-mono text-xs tabular-nums">
                        {entry.schedule.isToday ? (
                          <span className="font-semibold text-indigo-700">Today (Day-Of)</span>
                        ) : entry.schedule.isUpcoming ? (
                          <span className="font-semibold text-amber-700">
                            In {entry.schedule.daysUntil}d (Upcoming)
                          </span>
                        ) : (
                          <span className="text-slate-600">In {entry.schedule.daysUntil}d</span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-500">
                        {sourceLabel}
                      </td>

                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            aria-label={`Edit ${entry.username}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteBirthday(entry.id, entry.username)}
                            aria-label={`Delete ${entry.username}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Birthday Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {editingEntry ? `Edit @${editingEntry.username}` : 'Add Member Birthday'}
              </h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close modal"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                  {formError}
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
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="maya_chen"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Discord User ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={discordUserId}
                    onChange={(e) => setDiscordUserId(e.target.value)}
                    placeholder="892341098234109821"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Month</label>
                  <select
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                    placeholder="1996"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Member Time Zone Offset
                </label>
                <select
                  value={timezoneOffset}
                  onChange={(e) => setTimezoneOffset(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {timezones.map((tz) => (
                    <option key={tz.label} value={tz.offsetMinutes}>
                      {tz.label} — {tz.regionHint}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Design moderator, prefers morning greeting"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingEntry ? 'Save Changes' : 'Schedule Birthday'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
