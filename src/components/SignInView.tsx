import { Cake, CalendarClock, Globe, ShieldCheck, Terminal, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function SignInView() {
  const { signInWithGoogle, loading, authError } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 border-b border-slate-200 bg-white px-6 lg:px-10 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <Cake className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CakePing
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Slash Commands
          </a>
          <a href="#security" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Architecture
          </a>
        </nav>

        <button
          type="button"
          onClick={signInWithGoogle}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
        >
          {loading ? 'Signing in...' : 'Admin Sign In'}
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-10 py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-indigo-600 mb-3">
              Discord Birthday Bot · Admin Console
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
              Never miss a server member’s birthday across global time zones.
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-2xl">
              CakePing collates existing member lists, schedules upcoming and day-of reminders in
              custom Discord channels, and pairs <span className="font-mono text-slate-800 text-sm">/birthday</span>{' '}
              slash commands with a structured admin dashboard.
            </p>

            <div id="capabilities" className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-8 border-t border-slate-200">
              <div className="flex items-start gap-3">
                <Upload className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Bulk Member Collation</h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    Paste CSVs, Discord logs, or mixed date formats and deduplicate existing records automatically.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Globe className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">UTC Time Zone Offsets</h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    Every member celebrates on their local calendar day and hour, including leap-year handling.
                  </p>
                </div>
              </div>

              <div id="workflow" className="flex items-start gap-3">
                <Terminal className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Slash Command Control</h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    Manage entries, channels, and batch imports via <span className="font-mono text-xs text-slate-800">/birthday</span> commands or the console.
                  </p>
                </div>
              </div>

              <div id="security" className="flex items-start gap-3">
                <CalendarClock className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Upcoming &amp; Day-Of Alerts</h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    Deliver advance reminders and birthday greetings to dedicated Discord channels with full delivery logs.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-2.5 text-slate-900">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                <h2 className="font-display text-xl font-semibold">Sign in to Admin Console</h2>
              </div>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Authenticate with Google to manage your Discord servers, scheduled dates, notification channels, and service logs.
              </p>

              {authError && (
                <div
                  role="alert"
                  className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                >
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={loading}
                className="mt-6 w-full py-3 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.2 12.17 3.2 7.03 3.2 2.86 7.37 2.86 12.5s4.17 9.3 9.31 9.3c5.37 0 8.94-3.78 8.94-9.1 0-.61-.07-1.08-.16-1.6z"
                  />
                </svg>
                <span>{loading ? 'Authenticating...' : 'Continue with Google'}</span>
              </button>

              <div className="mt-6 pt-6 border-t border-slate-200 space-y-2.5 text-xs text-slate-500">
                <p>Protected with short-lived JWT sessions and per-admin server isolation.</p>
                <p>Sessions stay in memory and can be refreshed or revoked at any time.</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
