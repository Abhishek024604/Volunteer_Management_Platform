import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarDays,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchValue, setSearchValue] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const alertsQuery = useQuery({
    queryKey: ['alerts'],
    queryFn: api.alerts,
    refetchInterval: 30_000,
  });

  const alertCount = alertsQuery.data?.count ?? 0;
  const isCoordinator = user?.role === 'coordinator';
  const initials = (user?.name ?? 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchValue.trim();
    navigate(q ? `/shifts?q=${encodeURIComponent(q)}` : '/shifts');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive
      ? 'relative nav-active-rail flex items-center justify-between px-6 py-2.5 text-sm font-semibold text-[#0E5B64] bg-[#F4FAFA]'
      : 'flex items-center justify-between px-6 py-2.5 text-sm font-medium text-[#475569] hover:text-[#0E5B64] hover:bg-[#F8FAFB] transition-colors';

  const sidebarContent = (
    <>
      <div>
        <Link to="/" onClick={() => setDrawerOpen(false)} className="px-6 mb-7 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl brand-gradient flex items-center justify-center text-white shadow-sm">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 18V8a7 7 0 0 1 14 0v10" />
              <path d="M9 18v-5a3 3 0 0 1 6 0v5" />
            </svg>
          </div>
          <div>
            <div className="font-semibold text-[17px] leading-tight tracking-tight text-[#0D1117]">Harbor</div>
            <div className="text-xs text-[#64748B]">Metro Mutual Aid</div>
          </div>
        </Link>

        <div className="px-6 mb-2 text-xs font-medium tracking-wider uppercase text-[#94A3B8]">Menu</div>
        <nav className="space-y-1 mb-7">
          <NavLink to="/" end onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-3">
              <LayoutGrid className="w-[18px] h-[18px]" />
              Dashboard
            </span>
          </NavLink>

          <NavLink to="/shifts" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-3">
              <CalendarDays className="w-[18px] h-[18px]" />
              Schedule
            </span>
            {isCoordinator && (
              <span
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDrawerOpen(false);
                  navigate('/shifts?create=1');
                }}
                className="w-6 h-6 rounded-full bg-[#0D1117] text-white flex items-center justify-center text-xs font-semibold hover:bg-[#1E293B]"
                title="Create shift"
              >
                <Plus className="w-3.5 h-3.5" />
              </span>
            )}
          </NavLink>

          <NavLink to="/programs" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-3">
              <FolderKanban className="w-[18px] h-[18px]" />
              Programs
            </span>
          </NavLink>

          <NavLink to="/alerts" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-3">
              <AlertTriangle className="w-[18px] h-[18px]" />
              Alerts
            </span>
            {alertCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#FDEEEE] text-[#B91C1C] tabular-nums">
                {alertCount}
              </span>
            )}
          </NavLink>
        </nav>

        <div className="px-6 mb-2 text-xs font-medium tracking-wider uppercase text-[#94A3B8]">General</div>
        <nav className="space-y-1">
          {isCoordinator && (
            <NavLink to="/volunteers" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
              <span className="flex items-center gap-3">
                <Users className="w-[18px] h-[18px]" />
                Volunteers
              </span>
            </NavLink>
          )}
          <NavLink to="/guide" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-3">
              <BookOpen className="w-[18px] h-[18px]" />
              App Guide
            </span>
          </NavLink>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-[#D9534F] hover:bg-[#FDEEEE]/60 transition-colors text-left"
          >
            <LogOut className="w-[18px] h-[18px]" />
            Log Out
          </button>
        </nav>
      </div>

      <div className="px-5 mt-5">
        <div className="brand-gradient rounded-2xl p-4 text-white shadow-sm">
          <div className="text-sm font-semibold leading-snug tabular-nums">
            {alertCount > 0 ? `${alertCount} Shift${alertCount === 1 ? '' : 's'} Understaffed` : 'Upcoming Shifts Staffed'}
          </div>
          <p className="text-xs text-white/80 mt-1 leading-relaxed">
            {alertCount > 0
              ? 'Open or partially filled within the next 72 hours.'
              : 'No unstaffed shifts in the next 3 days.'}
          </p>
          <Link
            to="/alerts"
            onClick={() => setDrawerOpen(false)}
            className="mt-3.5 block w-full text-center py-2 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white text-xs font-medium transition-colors"
          >
            Review Alerts
          </Link>
        </div>
      </div>
    </>
  );

  return (
    <div className="h-screen overflow-hidden flex flex-col lg:flex-row bg-[#F4F7F8]">
      {/* Mobile Header */}
      <header className="lg:hidden shrink-0 flex items-center justify-between px-4 py-3 bg-white border-b border-[#E6ECEF]">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg brand-gradient flex items-center justify-center text-white font-semibold text-sm shadow-sm">
            H
          </div>
          <span className="font-semibold text-[16px] tracking-tight text-[#0D1117]">Harbor</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/alerts"
            className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#FDEEEE] text-[#B91C1C] tabular-nums"
          >
            Alerts ({alertCount})
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="p-2 rounded-lg border border-[#E6ECEF] text-[#475569]"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[244px] lg:shrink-0 h-full overflow-y-auto no-scrollbar bg-white border-r border-[#E6ECEF] flex-col justify-between py-6 select-none">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/30" onClick={() => setDrawerOpen(false)} />
          <div className="relative w-[260px] bg-white h-full py-6 flex flex-col justify-between shadow-xl z-10 overflow-y-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full text-[#64748B] hover:bg-[#F4F7F8]"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <header className="hidden lg:flex shrink-0 items-center justify-between px-8 h-[72px] bg-white border-b border-[#E6ECEF]">
          <form onSubmit={handleSearchSubmit} className="relative w-[360px] max-w-full">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              type="text"
              placeholder="Search shifts, programs, locations..."
              className="w-full pl-10 pr-14 py-2 rounded-full bg-[#F4F7F8] border border-transparent focus:border-[#0E5B64]/30 focus:bg-white focus:outline-none text-xs text-[#111827] placeholder-[#94A3B8]"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-xs text-[#64748B]">
              ⌘F
            </span>
          </form>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/alerts')}
              className="w-9 h-9 rounded-full bg-[#F4F7F8] hover:bg-[#EAEFF2] flex items-center justify-center text-[#475569] relative"
              title="Understaffed alerts"
            >
              <Bell className="w-4 h-4" />
              {alertCount > 0 && <span className="w-2 h-2 rounded-full bg-[#D9534F] absolute top-2 right-2" />}
            </button>

            <div className="flex items-center gap-2.5 pl-3 border-l border-[#E6ECEF]">
              <div className="w-9 h-9 rounded-full bg-[#0E5B64] text-white flex items-center justify-center text-xs font-semibold">
                {initials}
              </div>
              <div className="leading-tight">
                <div className="text-xs font-semibold text-[#111827]">{user?.name}</div>
                <div className="text-xs text-[#64748B] capitalize">{user?.role}</div>
              </div>
            </div>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          <main className="px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
