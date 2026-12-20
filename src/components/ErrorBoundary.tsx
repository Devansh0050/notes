import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import { getFirebaseUpgradeUrl, isQuotaExceededError } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isQuota: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '', isQuota: false };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? 'op'} on ${parsed.path})` : ''}`;
      }
    } catch {
      // Keep original message
    }
    return {
      hasError: true,
      errorMessage: readable,
      isQuota: isQuotaExceededError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught app error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 p-6">
        <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="space-y-1 min-w-0">
              <h1 className="font-display text-base font-semibold text-stone-900">
                {this.state.isQuota ? 'Daily cloud quota reached' : 'Something went wrong'}
              </h1>
              <p className="text-sm leading-relaxed text-stone-600 break-words">
                {this.state.isQuota
                  ? 'Free-tier Firestore daily quota has been reached and resets at midnight Pacific time.'
                  : this.state.errorMessage}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-stone-900 px-4 text-xs font-medium text-white hover:bg-stone-800 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload app</span>
            </button>
            {this.state.isQuota && (
              <a
                href={getFirebaseUpgradeUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <span>Open Firebase console</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }
}
