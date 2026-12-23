import { useConnectionStore } from '../../stores/useConnectionStore';
import { useI18n } from '../../i18n/I18nContext';
import { format } from '../../i18n/translations';
import { Modal } from '../ui/Modal';

export function IncomingPairModal() {
  const incomingRequest = useConnectionStore((s) => s.incomingRequest);
  const acceptPair = useConnectionStore((s) => s.acceptPair);
  const rejectPair = useConnectionStore((s) => s.rejectPair);
  const { t } = useI18n();

  return (
    <Modal open={incomingRequest !== null} title={t.incomingPair.title} onDismiss={rejectPair}>
      <p className="text-sm text-slate-300">
        {format(t.incomingPair.body, { name: incomingRequest?.fromDisplayName ?? '' })}
      </p>
      <div className="flex items-center gap-3">
        {/* Declining is the safe default for an unexpected request */}
        <button
          type="button"
          autoFocus
          onClick={rejectPair}
          className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-slate-700"
        >
          {t.incomingPair.rejectButton}
        </button>
        <button
          type="button"
          onClick={acceptPair}
          className="flex-1 cursor-pointer rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
        >
          {t.incomingPair.acceptButton}
        </button>
      </div>
    </Modal>
  );
}
