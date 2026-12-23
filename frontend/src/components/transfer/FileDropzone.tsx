import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileIcon, Upload, X } from 'lucide-react';
import { formatBytes } from '../../utils/formatters';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useTransferStore } from '../../stores/useTransferStore';
import { useI18n } from '../../i18n/I18nContext';
import { format } from '../../i18n/translations';
import { cn } from '../../utils/cn';

function fileKey(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

export function FileDropzone() {
  const pairState = useConnectionStore((s) => s.pairState);
  const webrtcState = useConnectionStore((s) => s.webrtcState);
  const displayName = useConnectionStore((s) => s.displayName);
  const sendOffer = useTransferStore((s) => s.sendOffer);
  const isSending = useTransferStore((s) => s.isSending);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useI18n();

  const canSelect = pairState === 'paired';
  const canSend = canSelect && webrtcState === 'connected' && !isSending;

  const addFiles = (newFiles: File[]) => {
    setSelectedFiles((prev) => {
      const existing = new Set(prev.map(fileKey));
      return [...prev, ...newFiles.filter((f) => !existing.has(fileKey(f)))];
    });
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (canSelect) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    // Moving over a child element fires dragleave on the parent: ignore it.
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (canSelect && e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFiles(Array.from(e.target.files));
    }
    // Allow choosing the same file again later
    e.target.value = '';
  };

  const handleSend = () => {
    if (selectedFiles.length === 0 || !canSend) return;
    void sendOffer(selectedFiles, displayName ?? '');
    setSelectedFiles([]);
  };

  const totalSize = selectedFiles.reduce((acc, f) => acc + f.size, 0);

  return (
    <section className="space-y-4">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition',
          !canSelect
            ? 'border-slate-800 bg-slate-900/20 opacity-50'
            : isDragging
              ? 'border-indigo-500 bg-indigo-500/10'
              : 'border-slate-700/80 bg-slate-900/40'
        )}
      >
        <Upload aria-hidden="true" className={cn('mb-3 size-10', isDragging ? 'text-indigo-400' : 'text-slate-400')} />
        <h2 className="text-sm font-medium text-slate-200">
          {canSelect ? t.files.dropzonePaired : t.files.dropzoneUnpaired}
        </h2>

        <input
          ref={inputRef}
          type="file"
          multiple
          tabIndex={-1}
          disabled={!canSelect}
          onChange={handleFileInput}
          className="hidden"
        />

        {canSelect ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-4 cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            {t.files.selectFilesButton}
          </button>
        ) : null}
      </div>

      {selectedFiles.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold text-slate-300">
              {t.files.selectedFiles} ({selectedFiles.length})
            </h3>
            <span className="font-mono text-slate-400">
              {t.files.totalLabel}: {formatBytes(totalSize)}
            </span>
          </div>

          <ul className="max-h-48 space-y-2 overflow-y-auto">
            {selectedFiles.map((file) => (
              <li
                key={fileKey(file)}
                className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950 p-2 text-xs"
              >
                <div className="flex items-center gap-2 truncate pr-2">
                  <FileIcon aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
                  <span className="truncate font-medium text-slate-200">{file.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-slate-400">{formatBytes(file.size)}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedFiles((prev) => prev.filter((f) => f !== file))}
                    aria-label={format(t.files.removeFile, { name: file.name })}
                    className="flex size-7 cursor-pointer items-center justify-center rounded text-slate-400 transition hover:bg-slate-800 hover:text-red-400"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? t.files.sendingButton : t.files.sendButton}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
