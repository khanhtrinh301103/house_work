import type { ApiError } from '../../shared/contracts';

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; data: ApiError };

// Same-origin JSON call to /api. A network failure comes back as status 0 with a Vietnamese message.
export async function api<T>(path: string, body?: unknown, method?: 'PUT' | 'DELETE'): Promise<ApiResult<T>> {
  try {
    const res = await fetch('/api' + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    return res.ok ? { ok: true, status: res.status, data: data as T } : { ok: false, status: res.status, data: data as ApiError };
  } catch {
    return { ok: false, status: 0, data: { msg: 'Không kết nối được máy chủ. Hãy thử lại.' } };
  }
}
