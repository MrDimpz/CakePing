import React, { useState } from 'react';
import { CornerDownLeft, Terminal } from 'lucide-react';
import type { GuildConfig, SlashCommandResult, SlashCommandSpec } from '../types/api';

interface SlashCommandsViewProps {
  guild: GuildConfig;
  specs: SlashCommandSpec[];
  onExecute: (command: string) => Promise<SlashCommandResult>;
}

interface CommandHistoryItem {
  id: string;
  command: string;
  result: SlashCommandResult;
  executedAt: string;
}

export function SlashCommandsView({ guild, specs, onExecute }: SlashCommandsViewProps) {
  const [commandInput, setCommandInput] = useState('/birthday upcoming days:14');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<CommandHistoryItem[]>([]);

  const handleRun = async (e?: React.FormEvent, explicitCommand?: string) => {
    if (e) e.preventDefault();
    const cmd = (explicitCommand ?? commandInput).trim();
    if (!cmd) return;
    setError(null);
    setRunning(true);
    try {
      const result = await onExecute(cmd);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          command: cmd,
          result,
          executedAt: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 14),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute slash command.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Interactive Slash Command Console
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Execute the exact <span className="font-mono text-xs text-slate-800">/birthday</span>{' '}
            slash command handlers registered for <span className="font-medium text-slate-900">{guild.guildName}</span>.
            Mutations persist directly to the server schedule.
          </p>
        </div>

        <form onSubmit={handleRun} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Terminal className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="/birthday set user:alex_m date:1998-06-21 timezone:UTC-05:00"
              className="w-full pl-10 pr-4 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
            />
          </div>
          <button
            type="submit"
            disabled={running}
            className="px-4 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <CornerDownLeft className="w-4 h-4" />
            <span>{running ? 'Running...' : 'Run Command'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-slate-500 mr-1">Quick try:</span>
          {specs.slice(0, 5).map((spec) => (
            <button
              key={spec.subcommand}
              type="button"
              onClick={() => {
                setCommandInput(spec.example);
                void handleRun(undefined, spec.example);
              }}
              className="px-2.5 py-1 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              /birthday {spec.subcommand}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {history.length > 0 && (
          <div className="mt-4 rounded-xl bg-slate-900 text-slate-100 p-4 space-y-4 max-h-96 overflow-y-auto">
            {history.map((item) => (
              <div key={item.id} className="space-y-2 pb-4 border-b border-slate-800 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between gap-4 text-xs font-mono">
                  <span className="text-indigo-300 truncate">{item.command}</span>
                  <span className="text-slate-500 shrink-0 tabular-nums">{item.executedAt}</span>
                </div>
                <div className="rounded-md bg-slate-800/80 border border-slate-700 p-3.5">
                  <div
                    className={`text-xs font-semibold ${
                      item.result.ok ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {item.result.title}
                  </div>
                  <p className="mt-1 text-sm text-slate-100">{item.result.reply}</p>
                  {item.result.fields && item.result.fields.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2.5 border-t border-slate-700/70">
                      {item.result.fields.map((field, idx) => (
                        <div key={`${field.name}-${idx}`}>
                          <div className="text-[11px] font-medium text-slate-400">{field.name}</div>
                          <div className="text-xs font-mono text-slate-100 mt-0.5">
                            {field.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Slash Command Reference
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically registered via Discord Application Commands API when DISCORD_BOT_TOKEN and DISCORD_CLIENT_ID are configured.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {specs.map((spec) => (
            <div key={spec.subcommand} className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="font-mono text-sm font-semibold text-slate-900">
                  {spec.command} {spec.subcommand}
                </div>
                <p className="text-sm text-slate-600">{spec.description}</p>
                <div className="font-mono text-xs text-slate-500">{spec.syntax}</div>
              </div>
              <button
                type="button"
                onClick={() => setCommandInput(spec.example)}
                className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start cursor-pointer"
              >
                Load Example
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
