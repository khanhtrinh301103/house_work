import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskStatus } from '../../shared/contracts';
import { api } from '../api/client';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  available: 'Còn trống', in_progress: 'Đang làm', pending: 'Chờ duyệt', completed: 'Hoàn thành',
};

// Loads a response body and keeps it fresh: every 30 s while the tab is visible and when the tab regains focus
// (Architecture v0.2 §5). Every action replaces it with the server's answer via setData.
// path null = nothing to load (e.g. the Admin approvals list inside a Member shell).
export function useData<D>(path: string | null) {
  const [data, setData] = useState<D | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!path) return;
    const r = await api<D>(path);
    if (r.ok) { setData(r.data); setError(''); } else setError(r.data.msg ?? 'Không tải được dữ liệu.');
  }, [path]);
  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30_000);
    const onShow = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [load]);
  return { data, setData, error, load };
}

export function useList<T>(path: string) {
  const { data, setData, error, load } = useData<{ tasks: T[] }>(path);
  return { list: data?.tasks ?? null, setList: (tasks: T[]) => setData({ tasks }), error, load };
}

// Server clock in Unix seconds, ticking every second: countdowns follow the server, not the device clock.
export function useNow(serverNow: number | undefined) {
  const offset = useRef(0);
  useEffect(() => { if (serverNow) offset.current = serverNow * 1000 - Date.now(); }, [serverNow]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor((Date.now() + offset.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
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
