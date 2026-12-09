import { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { ServiceLogEntry } from '../types/api';

interface LogsViewProps {
  logs: ServiceLogEntry[];
  loading: boolean;
  levelFilter: string;
  serviceFilter: string;
  searchFilter: string;
  onLevelChange: (level: string) => void;
  onServiceChange: (service: string) => void;
  onSearchChange: (search: string) => void;
  onRefresh: () => void;
}

const SERVICES = [
  { id: 'all', label: 'All Services' },
  { id: 'api', label: 'API' },
  { id: 'discord_bot', label: 'Discord Bot' },
  { id: 'scheduler', label: 'Scheduler' },
  { id: 'import', label: 'Collation / Import' },
  { id: 'auth', label: 'Auth' },
  { id: 'database', label: 'Database' },
];

export function LogsView({
  logs,
  loading,
  levelFilter,
  serviceFilter,
  searchFilter,
  onLevelChange,
  onServiceChange,
  onSearchChange,
  onRefresh,
}: LogsViewProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onLevelChange(lvl)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  levelFilter === lvl
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl === 'all' ? 'All Levels' : lvl.charAt(0).toUpperCase() + lvl.slice(1)}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by service"
            value={serviceFilter}
            onChange={(e) => onServiceChange(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {SERVICES.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.label}
              </option>
            ))}
          </select>

          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search action or message..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && logs.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading service logs...</div>
      ) : logs.length === 0 ? (
        <div className="p-12 text-center text-sm text-slate-500">
          No log entries match the current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Time</th>
                <th className="py-2.5 px-4">Level</th>
                <th className="py-2.5 px-4">Service</th>
                <th className="py-2.5 px-4">Action &amp; Message</th>
                <th className="py-2.5 px-5 text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {logs.map((log) => {
                const isExpanded = expandedId === log.id;
                return (
                  <tr
                    key={log.id}
                    onClick={() => log.metadata && setExpandedId(isExpanded ? null : log.id)}
                    className={log.metadata ? 'hover:bg-slate-50 cursor-pointer' : ''}
                  >
                    <td className="py-2.5 px-5 font-mono text-slate-500 whitespace-nowrap tabular-nums align-top">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium whitespace-nowrap align-top">
                      {log.level === 'error' && <span className="text-red-700">ERROR</span>}
                      {log.level === 'warn' && <span className="text-amber-700">WARN</span>}
                      {log.level === 'info' && <span className="text-slate-600">INFO</span>}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap align-top">
                      {log.service}
                    </td>
                    <td className="py-2.5 px-4 align-top">
                      <div className="font-mono text-slate-900 font-medium">{log.action}</div>
                      <div className="text-slate-600 mt-0.5">{log.message}</div>
                      {isExpanded && log.metadata && (
                        <pre className="mt-2 p-2.5 rounded-md bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                          {log.metadata}
                        </pre>
                      )}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums align-top">
                      {log.durationMs !== null ? `${log.durationMs} ms` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
