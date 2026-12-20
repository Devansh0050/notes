import { AlertCircle, Cloud, Loader2, Wand2 } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  error: string | null;
}

export function AuthGate({ onSignIn, isSigningIn, error }: AuthGateProps) {
  return (
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
      <header className="flex h-16 items-center justify-between px-6 lg:px-10 border-b border-stone-200 bg-white">
        <div className="flex items-center gap-2.5">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="3" y="3" width="18" height="18" rx="4" fill="#D97706" />
            <path d="M8 8.5H16M8 12H16M8 15.5H12.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="16.2" cy="15.5" r="1.4" fill="#FEF3C7" />
          </svg>
          <span className="font-display text-[17px] font-bold tracking-tight text-stone-900 whitespace-nowrap">
            Pinmark
          </span>
        </div>

        <PWAInstallButton variant="subtle" />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-[0_2px_12px_rgba(28,25,23,0.04)] space-y-6">
          <div className="space-y-2.5">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 text-balance">
              Your notes, summaries, and Watch List — synced in the cloud.
            </h1>
            <p className="text-sm leading-relaxed text-stone-600">
              Sign in with Google to save every note, bullet list, and checklist privately in Firebase Cloud Firestore across all your devices.
            </p>
          </div>

          <ul className="space-y-2.5 text-sm text-stone-700">
            <li className="flex items-start gap-2.5">
              <Cloud className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>Real-time cloud sync for notes, labels, and Watch List</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Wand2 className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>AI summaries, task extraction, and curated top-100 lists with IMDb ratings</span>
            </li>
          </ul>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="w-full h-11 flex items-center justify-center gap-3 rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 shadow-2xs hover:bg-stone-50 hover:border-stone-400 active:bg-stone-100 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            {isSigningIn ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-stone-500" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </>
            )}
          </button>

          <p className="text-center text-xs text-stone-400">
            Private workspace — only your signed-in Google account can access your notes.
          </p>
        </div>
      </main>
    </div>
  );
}
