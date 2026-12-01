import { useEffect, useRef } from 'react';
import { useConfirmStore } from '../store/confirmStore';

export function ConfirmDialog() {
  const request = useConfirmStore((s) => s.request);
  const answer = useConfirmStore((s) => s.answer);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!request) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') answer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request, answer]);

  if (!request) return null;
  return (
    <div className="modal-backdrop" onClick={() => answer(false)}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-msg"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(440px, 94vw)' }}
      >
        <h2 id="confirm-title">{request.title}</h2>
        <p id="confirm-msg">{request.message}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button ref={cancelRef} onClick={() => answer(false)}>
            Annuler
          </button>
          <button className={request.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
            {request.confirmLabel ?? 'Confirmer'}
          </button>
        </div>
      </div>
    </div>
  );
}
