import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'subtle';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass =
    variant === 'sidebar'
      ? 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900 transition-colors whitespace-nowrap'
      : 'inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        {isInstallable ? (
          <Download className="h-4 w-4 text-amber-600 shrink-0" />
        ) : (
          <Smartphone className="h-4 w-4 text-stone-400 shrink-0" />
        )}
        <span>Install app</span>
      </button>

      {showGuide && (
        <div
          data-modal-root="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div
            className="fixed inset-0 bg-stone-900/35 backdrop-blur-[1px]"
            onClick={() => setShowGuide(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm rounded-xl border border-stone-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h2 id="install-guide-title" className="font-display text-base font-semibold text-stone-900">
                Install Pinmark
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-sm text-stone-600 list-decimal list-inside leading-relaxed">
                <li>Tap the <strong>Share</strong> button in Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch Pinmark like a native app.</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-sm text-stone-600 list-decimal list-inside leading-relaxed">
                <li>Open Pinmark directly in Chrome or Edge on Android or desktop.</li>
                <li>Open the browser menu and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Confirm to install Pinmark as a standalone app with offline support.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-lg bg-stone-900 py-2 text-xs font-medium text-white hover:bg-stone-800 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
