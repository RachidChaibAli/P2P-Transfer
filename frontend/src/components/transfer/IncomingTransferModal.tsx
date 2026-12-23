import { useState } from 'react';
import { FileIcon } from 'lucide-react';
import { useTransferStore } from '../../stores/useTransferStore';
import { formatBytes } from '../../utils/formatters';
import { DirectDiskWriter } from '../../services/storageWriter';
import { useI18n } from '../../i18n/I18nContext';
import { format } from '../../i18n/translations';
import { logger } from '../../utils/logger';
import { Modal } from '../ui/Modal';

/** Files buffered in memory above this size can exhaust the tab (about 2x at completion). */
const MEMORY_WARNING_BYTES = 1024 ** 3;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function IncomingTransferModal() {
  const pendingOffer = useTransferStore((s) => s.pendingOffer);
  const acceptOffer = useTransferStore((s) => s.acceptOffer);
  const rejectOffer = useTransferStore((s) => s.rejectOffer);
  const [acceptFailed, setAcceptFailed] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const { t } = useI18n();

  const directDiskAvailable = DirectDiskWriter.isSupported();
  const filesCount = pendingOffer?.files.length ?? 0;
  const senderName = pendingOffer?.senderName || t.incomingTransfer.unknownSender;
  const summary =
    filesCount === 1
      ? format(t.incomingTransfer.wantsToSendSingular, { name: senderName })
      : format(t.incomingTransfer.wantsToSendPlural, { name: senderName, count: filesCount });
  // With direct disk support only the first file streams to disk; the rest are buffered in memory.
  const memoryFiles = (directDiskAvailable ? pendingOffer?.files.slice(1) : pendingOffer?.files) ?? [];
  const largeMemoryFiles = memoryFiles.filter((file) => file.size > MEMORY_WARNING_BYTES);
  const storageNote = !directDiskAvailable
    ? t.incomingTransfer.saveInMemory
    : filesCount > 1
      ? t.incomingTransfer.saveToDiskBatch
      : t.incomingTransfer.saveToDisk;

  const reject = () => {
    if (!pendingOffer) return;
    setAcceptFailed(false);
    rejectOffer(pendingOffer.offerId);
  };

  // showSaveFilePicker needs the click's user activation: call it before any other await.
  const handleAccept = async () => {
    if (!pendingOffer) return;
    const offerId = pendingOffer.offerId;
    const firstFile = pendingOffer.files[0];
    setAcceptFailed(false);
    setIsAccepting(true);

    try {
      let handle: FileSystemFileHandle | null = null;
      if (directDiskAvailable && firstFile) {
        try {
          handle = await DirectDiskWriter.requestFileHandle(firstFile.name);
        } catch (err) {
          if (isAbortError(err)) {
            // Cancelling the save dialog rejects the offer (storage-writer spec).
            rejectOffer(offerId, 'File destination selection cancelled by user');
            return;
          }
          throw err;
        }
      }
      await acceptOffer(offerId, handle);
    } catch (err) {
      logger.error('[Transfer] Could not accept offer:', err);
      setAcceptFailed(true);
    } finally {
      setIsAccepting(false);
    }
  };

  return (
    <Modal open={pendingOffer !== null} title={t.incomingTransfer.title} onDismiss={reject}>
      <p className="text-sm text-slate-300">{summary}</p>

      <ul className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-2">
        {pendingOffer?.files.map((file) => (
          <li
            key={file.id}
            className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5 text-xs"
          >
            <div className="flex items-center gap-2.5 truncate pr-2">
              <FileIcon aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
              <span className="truncate font-medium text-slate-200">{file.name}</span>
            </div>
            <span className="shrink-0 font-mono text-slate-400">{formatBytes(file.size)}</span>
          </li>
        ))}
      </ul>

      <div className="space-y-2 text-xs">
        <p className="flex items-center justify-between">
          <span className="text-slate-400">{t.incomingTransfer.totalSize}</span>
          <span className="font-mono font-semibold text-slate-200">{formatBytes(pendingOffer?.totalBytes ?? 0)}</span>
        </p>
        <p className={directDiskAvailable ? 'text-slate-400' : 'text-amber-300'}>{storageNote}</p>
        {largeMemoryFiles.length > 0 ? (
          <p className="font-medium text-amber-300">
            {format(t.incomingTransfer.memoryWarning, {
              files: largeMemoryFiles.map((file) => `${file.name} (${formatBytes(file.size)})`).join(', '),
            })}
          </p>
        ) : null}
      </div>

      {acceptFailed ? (
        <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-2.5 text-xs text-red-300">
          {t.incomingTransfer.acceptFailed}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={reject}
          disabled={isAccepting}
          className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
        >
          {t.incomingTransfer.rejectButton}
        </button>
        <button
          type="button"
          onClick={handleAccept}
          disabled={isAccepting}
          className="flex-1 cursor-pointer rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          {t.incomingTransfer.acceptButton}
        </button>
      </div>
    </Modal>
  );
}
