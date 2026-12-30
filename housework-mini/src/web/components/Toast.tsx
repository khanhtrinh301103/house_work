import { useCallback, useEffect, useRef, useState } from 'react';

export type Say = (text: string, bad?: boolean) => void;

// Green on success, red on error; hides after 5 s (DESIGN §6).
export function useToast() {
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say: Say = useCallback((text, bad = false) => {
    clearTimeout(timer.current);
    setToast({ text, bad });
    timer.current = setTimeout(() => setToast(null), 5000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const view = toast && (
    <div className="toast" role="status">
      <div className={toast.bad ? 'bad' : 'fine'}>
        <span>{toast.text}</span>
        <button type="button" onClick={() => setToast(null)}>Đóng</button>
      </div>
    </div>
  );
  return { say, view };
}
