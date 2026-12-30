import { useEffect, useRef, type ReactNode } from 'react';

// .ov + .dlg from hw.css: bottom sheet under 700 px, centred above. Esc closes, focus goes to the first control.
export function Dialog({ label, small, alert, onClose, children }: {
  label: string; small?: boolean; alert?: boolean; onClose: () => void; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = alert
      ? box.current?.querySelector<HTMLElement>('.acts button:last-child')
      : box.current?.querySelector<HTMLElement>('input:not(:disabled), select');
    first?.focus({ preventScroll: true });
  }, [alert]);
  return (
    <div className="ov" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div ref={box} className={'dlg' + (small ? ' s' : '')} role={alert ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, text, yes, onYes, onNo }: {
  title: string; text: string; yes: string; onYes: () => void; onNo: () => void;
}) {
  return (
    <Dialog label={title} small alert onClose={onNo}>
      <h2>{title}</h2><p>{text}</p>
      <div className="acts">
        <button type="button" className="btn sec" onClick={onNo}>Quay lại</button>
        <button type="button" className="btn badfill" onClick={onYes}>{yes}</button>
      </div>
    </Dialog>
  );
}
