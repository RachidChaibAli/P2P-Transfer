import { useId, useState, type FormEvent } from 'react';
import { Loader2, Unlink } from 'lucide-react';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useI18n } from '../../i18n/I18nContext';

export function ConnectForm() {
  const [target, setTarget] = useState('');
  const pairState = useConnectionStore((s) => s.pairState);
  const peerDisplayName = useConnectionStore((s) => s.peerDisplayName);
  const webrtcState = useConnectionStore((s) => s.webrtcState);
  const error = useConnectionStore((s) => s.error);
  const requestPair = useConnectionStore((s) => s.requestPair);
  const cancelRequest = useConnectionStore((s) => s.cancelRequest);
  const leavePair = useConnectionStore((s) => s.leavePair);
  const clearError = useConnectionStore((s) => s.clearError);
  const { t } = useI18n();
  const inputId = useId();
  const errorId = useId();

  const isPaired = pairState === 'paired';
  const isRequesting = pairState === 'outgoing_request';

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!target.trim() || isRequesting) return;
    requestPair(target);
  };

  return (
    <section aria-labelledby="connect-title" className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <h2 id="connect-title" className="text-base font-semibold">
        {t.connect.title}
      </h2>

      {isPaired ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs text-slate-400">{t.connect.connectedWith}</p>
            <p className="font-mono text-sm font-semibold text-slate-200">{peerDisplayName}</p>
            {webrtcState !== 'connected' ? (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-300">
                <Loader2 aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
                {t.connect.settingUpConnection}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={leavePair}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-400 transition hover:bg-red-500/20"
          >
            <Unlink aria-hidden="true" className="size-3.5" />
            {t.connect.disconnectButton}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor={inputId} className="block text-xs font-medium text-slate-300">
            {t.connect.inputLabel}
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id={inputId}
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                if (error) clearError();
              }}
              placeholder={t.connect.inputPlaceholder}
              disabled={isRequesting}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 disabled:opacity-60"
            />
            {isRequesting ? (
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-2 text-sm text-slate-300">
                  <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
                  {t.connect.waitingResponse}
                </span>
                <button
                  type="button"
                  onClick={cancelRequest}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  {t.connect.cancelRequest}
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={!target.trim()}
                className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t.connect.submitButton}
              </button>
            )}
          </div>
        </form>
      )}

      {error ? (
        <p id={errorId} role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-2.5 text-xs text-red-300">
          {t.errors[error]}
        </p>
      ) : null}
    </section>
  );
}
