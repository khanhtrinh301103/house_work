import { useState } from 'react';
import type { PublicUser } from '../../shared/contracts';
import { ApprovalsPage, type Approvals } from '../pages/admin/ApprovalsPage';
import { MembersPage } from '../pages/admin/MembersPage';
import { OverviewPage } from '../pages/admin/OverviewPage';
import { RewardsPage } from '../pages/admin/RewardsPage';
import { TasksPage } from '../pages/admin/TasksPage';
import { ChoresPage } from '../pages/member/ChoresPage';
import { MinePage } from '../pages/member/MinePage';
import { PointsPage } from '../pages/member/PointsPage';
import { RewardsPage as RedeemPage } from '../pages/member/RewardsPage';
import { useData } from '../pages/shared';
import { useToast } from './Toast';

// Icon paths and labels are copied from document/housework-design/source/Main.dc.html.
const I = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10',
  list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 1.5-2M4 12l1 1 1.5-2M4 18l1 1 1.5-2',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5V12l3 2',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.3M18 14.5c2.1.8 3.5 2.800 3.500 5.500',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3.500-5-1 .4.900 2 1 5 1M12 7c2-4 6-3.500 5-1-.4.900-2 1-5 1',
  mine: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.500 20.500c0-4 3.300-6 7.500-6 1.200 0 2.300.200 3.300.500M15.500 19l2 2 4-4.500',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7l1.500 3.300 3.500.400-2.600 2.400.700 3.500L12 14.800l-3.100 1.800.700-3.500L7 10.700l3.500-.400z',
  out: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
};
const BRAND = 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M9 15l2.2 2.2L15.5 13';

const PAGES = {
  ADMIN: [['overview', 'Tổng quan', I.home], ['tasks', 'Công việc', I.list], ['approvals', 'Chờ duyệt', I.clock], ['members', 'Thành viên', I.people], ['rewards', 'Phần thưởng', I.gift]],
  USER: [['chores', 'Công việc', I.list], ['mine', 'Việc của tôi', I.mine], ['points', 'Quỹ điểm', I.coin], ['redeem', 'Phần thưởng', I.gift]],
} as const;

const Icon = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const Brand = ({ size }: { size: number }) => (
  <div className="brand">
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={BRAND} /></svg>
    <span>Housework</span>
  </div>
);

export function Shell({ user, onLogout }: { user: PublicUser; onLogout: () => void }) {
  const pages = PAGES[user.role];
  const [page, setPage] = useState<string>(pages[0][0]);
  const admin = user.role === 'ADMIN';
  const { say, view: toast } = useToast();
  // Shared by the Chờ duyệt page and its nav badge; refreshed every 30 s like the pages.
  const approvals = useData<Approvals>(admin ? '/admin/approvals' : null);
  const pendingCount = approvals.data?.tasks.length ?? 0;
  const open = (id: string) => { setPage(id); if (id === 'approvals') void approvals.load(); };
  const content =
    page === 'overview' ? <OverviewPage go={open} /> :
    page === 'tasks' ? <TasksPage say={say} /> :
    page === 'approvals' ? <ApprovalsPage data={approvals.data} setData={approvals.setData} error={approvals.error} say={say} /> :
    page === 'chores' ? <ChoresPage say={say} /> :
    page === 'members' ? <MembersPage say={say} /> :
    page === 'mine' ? <MinePage say={say} goChores={() => setPage('chores')} /> :
    page === 'points' ? <PointsPage /> :
    page === 'rewards' ? <RewardsPage say={say} /> :
    page === 'redeem' ? <RedeemPage say={say} /> :
    null;

  return (
    <div className={'shell ' + (admin ? 'admin' : 'member')}>
      <header className="top">
        <Brand size={26} />
        <div className="who"><span className="mute sm">{user.username}</span><button type="button" className="link" style={{ padding: '6px 10px' }} onClick={onLogout}>Đăng xuất</button></div>
      </header>
      <nav className="nav" aria-label="Điều hướng chính">
        <Brand size={30} />
        <div className="items">
          {pages.map(([id, label, icon]) => (
            <button key={id} type="button" className="it" aria-current={id === page ? 'page' : undefined}
              onClick={() => open(id)}>
              <Icon d={icon} /><span>{label}</span>
              {id === 'approvals' && pendingCount > 0 && <span className="count">{pendingCount}</span>}
            </button>
          ))}
        </div>
        <div className="user"><div className="b">{user.username}</div><div>{admin ? 'Admin' : 'Thành viên'}</div></div>
        <button type="button" className="out" onClick={onLogout}><Icon d={I.out} /><span>Đăng xuất</span></button>
      </nav>
      <main className="main"><div className="in">{content}</div></main>
      {toast}
    </div>
  );
}
