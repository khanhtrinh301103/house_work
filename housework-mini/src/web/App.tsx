import { useEffect, useState } from 'react';
import type { PublicUser } from '../shared/contracts';
import { api } from './api/client';
import { AuthPage } from './pages/auth/AuthPage';
import { Shell } from './components/Shell';

export default function App() {
  // undefined = still asking the server whether a session exists.
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);

  useEffect(() => {
    void api<{ user: PublicUser }>('/auth/me').then((r) => setUser(r.ok ? r.data.user : null));
  }, []);

  async function logout() {
    await api('/auth/logout', {});
    setUser(null);
  }

  return (
    <div className="hw" style={{ height: '100vh' }}>
      {user === null && <AuthPage onLogin={setUser} />}
      {user && <Shell key={user.id} user={user} onLogout={() => void logout()} />}
    </div>
  );
}
