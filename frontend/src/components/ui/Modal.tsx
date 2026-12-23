import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  readonly open: boolean;
  readonly title: string;
  /** Called when the user dismisses the dialog with Esc or the back gesture. */
  readonly onDismiss: () => void;
  readonly children: ReactNode;
}

/**
 * Native modal <dialog>: the browser provides focus containment, the inert
 * page, Esc handling and focus return to the invoker.
 */
export function Modal({ open, title, onDismiss, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={onDismiss}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl"
    >
      {open ? (
        <div className="space-y-5">
          <h1 id={titleId} className="text-base font-semibold">
            {title}
          </h1>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
