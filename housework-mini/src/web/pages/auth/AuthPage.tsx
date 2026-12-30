import { useRef, useState, type KeyboardEvent } from 'react';
import type { FieldErrors, PublicUser } from '../../../shared/contracts';
import { api } from '../../api/client';

type Field = 'username' | 'password' | 'confirm';
const EMPTY = { username: '', password: '', confirm: '' };

// Screens 01-04. Markup, classes and text follow document/housework-design/html/01..04.
export function AuthPage({ onLogin }: { onLogin: (u: PublicUser) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState<FieldErrors>({});
  const [formMsg, setFormMsg] = useState('');
  const [notice, setNotice] = useState('');
  const [showPw, setShowPw] = useState(false);
  const busy = useRef(false);

  const switchTo = (m: 'login' | 'register') => {
    setMode(m); setF(EMPTY); setErr({}); setFormMsg(''); setNotice(''); setShowPw(false);
  };
  const set = (k: Field) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((s) => ({ ...s, [k]: v }));
    setErr((s) => ({ ...s, [k]: '' }));
  };

  async function submit() {
    if (busy.current) return;
    busy.current = true;
    try {
      if (mode === 'login') {
        const r = await api<{ user: PublicUser }>('/auth/login', { username: f.username, password: f.password });
        if (r.ok) return onLogin(r.data.user);
        setErr(r.data.errors ?? {}); setFormMsg(r.data.msg ?? ''); setNotice('');
      } else {
        const r = await api<{ username: string }>('/auth/register', f);
        if (!r.ok) { setErr(r.data.errors ?? {}); setFormMsg(r.data.msg ?? ''); return; }
        setMode('login'); setF({ ...EMPTY, username: r.data.username }); setErr({}); setFormMsg(''); setShowPw(false);
        setNotice('Đăng ký thành công. Hãy đăng nhập.');
      }
    } finally {
      busy.current = false;
    }
  }
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') void submit(); };
  const login = mode === 'login';

  const input = (k: Field, label: string, auto: string, pw = false) => (
    <div className="field">
      <label htmlFor={`hw-main-${k}`}>{label}</label>
      {k === 'password' ? (
        <div className="pw">
          <input id="hw-main-password" type={showPw ? 'text' : 'password'} autoComplete={auto} value={f.password} onChange={set('password')} onKeyDown={enter} />
          <button type="button" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{showPw ? 'Ẩn' : 'Hiện'}</button>
        </div>
      ) : (
        <input id={`hw-main-${k}`} type={pw ? (showPw ? 'text' : 'password') : undefined} autoComplete={auto} autoCapitalize={pw ? undefined : 'none'}
          value={f[k]} onChange={set(k)} onKeyDown={enter} />
      )}
      {err[k] && <span className="err" role="alert">{err[k]}</span>}
    </div>
  );

  return (
    <main className="auth"><div className="box">
      <div className="brand" style={{ fontSize: 24 }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#5b4475" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M9 15l2.2 2.2L15.5 13" /></svg>
        <span>Housework</span>
      </div>
      <div className="panel col">
        <h1>{login ? 'Đăng nhập' : 'Đăng ký'}</h1>
        {login && notice && <p className="note ok" role="status">{notice}</p>}
        {formMsg && <p className="note bad" role="alert">{formMsg}</p>}
        {input('username', 'Tên đăng nhập', 'username')}
        {input('password', 'Mật khẩu', login ? 'current-password' : 'new-password')}
        {!login && input('confirm', 'Nhập lại mật khẩu', 'new-password', true)}
        <button type="button" className="btn" onClick={() => void submit()}>{login ? 'Đăng nhập' : 'Đăng ký'}</button>
      </div>
      <div className="row" style={{ justifyContent: 'center', gap: 4 }}>
        <span className="mute">{login ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'}</span>
        <button type="button" className="link" onClick={() => switchTo(login ? 'register' : 'login')}>{login ? 'Đăng ký' : 'Đăng nhập'}</button>
      </div>
    </div></main>
  );
}
