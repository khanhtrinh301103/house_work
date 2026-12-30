import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskStatus } from '../../shared/contracts';
import { api } from '../api/client';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  available: 'Còn trống', in_progress: 'Đang làm', pending: 'Chờ duyệt', completed: 'Hoàn thành',
};

// Loads a list and keeps it fresh: every 30 s while the tab is visible and when the tab regains focus
// (Architecture v0.2 §5). Every action replaces the list with the server's answer.
export function useList<T>(path: string) {
  const [list, setList] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const r = await api<{ tasks: T[] }>(path);
    if (r.ok) { setList(r.data.tasks); setError(''); } else setError(r.data.msg ?? 'Không tải được dữ liệu.');
  }, [path]);
  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30_000);
    const onShow = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [load]);
  return { list, setList, error, load };
}

// The second click within 500 ms is ignored: after an action the card under the pointer may change (DESIGN §6).
export function useOnce() {
  const last = useRef(0);
  return useCallback((fn: () => unknown) => {
    if (Date.now() - last.current < 500) return;
    last.current = Date.now();
    void fn();
  }, []);
}
