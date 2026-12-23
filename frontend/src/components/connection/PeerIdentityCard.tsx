import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2 } from 'lucide-react';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useI18n } from '../../i18n/I18nContext';
import { logger } from '../../utils/logger';
import { cn } from '../../utils/cn';

type CopyResult = 'copied' | 'failed' | null;

const COPY_FEEDBACK_MS = 2000;

export function PeerIdentityCard() {
  const displayName = useConnectionStore((s) => s.displayName);
  const connectionState = useConnectionStore((s) => s.connectionState);
  const [copyResult, setCopyResult] = useState<CopyResult>(null);
  const feedbackTimer = useRef<number | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    return () => {
      if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!displayName) return;
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    setCopyResult(null);
    try {
      await navigator.clipboard.writeText(displayName);
      setCopyResult('copied');
    } catch (err) {
      logger.warn('[Identity] Clipboard write failed:', err);
      setCopyResult('failed');
    }
    feedbackTimer.current = window.setTimeout(() => setCopyResult(null), COPY_FEEDBACK_MS);
  };

  const isOnline = connectionState === 'connected';
  const statusLabel = isOnline ? t.identity.online : connectionState === 'connecting' ? t.identity.connecting : t.identity.offline;

  return (
    <section
      aria-labelledby="identity-title"
      className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:flex-row sm:items-center"
    >
      <div>
        <h2 id="identity-title" className="text-xs font-medium text-slate-400">
          {t.identity.title}
        </h2>
        {displayName ? (
          <p className="font-mono text-sm font-semibold tracking-wide">{displayName}</p>
        ) : (
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
            {t.identity.connecting}
          </p>
        )}
      </div>

      <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
        <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-400">
          <span
            aria-hidden="true"
            className={cn(
              'size-2 rounded-full',
              isOnline ? 'bg-emerald-500' : connectionState === 'connecting' ? 'bg-amber-500 motion-safe:animate-pulse' : 'bg-red-500'
            )}
          />
          <span>{statusLabel}</span>
        </div>

        {displayName ? (
          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              aria-label={t.identity.copyAriaLabel}
              className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              {copyResult === 'copied' ? (
                <Check aria-hidden="true" className="size-3.5 text-emerald-400" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
              <span>{t.identity.copyButton}</span>
            </button>
            {/* Live region outside the button: a button's children are not reliably announced */}
            <span role="status" className={cn('text-xs', copyResult === 'failed' ? 'text-red-400' : 'text-emerald-400')}>
              {copyResult === 'copied' ? t.identity.copied : copyResult === 'failed' ? t.identity.copyFailed : ''}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
