import React, { useState, useEffect } from 'react';
import { Outlet, Link, NavLink, useLocation } from 'react-router-dom';
import { Layers, Menu, X } from 'lucide-react';
import { TopPillNav, NAV_ITEMS } from './TopPillNav.js';
import { ProjectSwitcher } from './ProjectSwitcher.js';
import { ThemeToggle } from '../../lib/theme.js';
import { ChatCircle, ChatPanel } from '../../features/chat/index.js';
import { useAuthSafe, UserMenu, UnverifiedBanner } from '../../features/auth/index.js';

export const AppShell: React.FC = () => {
  const auth = useAuthSafe();
  const enforced = auth?.enforced ?? false;
  const user = auth?.user ?? null;
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  return (
    <div
      className="app-shell min-h-screen bg-theme-bg text-theme-text flex flex-col font-body transition-colors duration-150 motion-reduce:transition-none scroll-pt-20"
      data-app-shell="true"
    >
      {/* Top Header / App Shell */}
      <header className="sticky top-0 z-40 w-full border-b border-theme-border bg-theme-surface">
        <div className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 xl:px-8">
          <div className="flex items-center justify-between h-16 gap-2 sm:gap-3">
            {/* Left: Brand Logo & Project Switcher */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Link
                to="/"
                aria-label="Ripple AI Home"
                className="flex items-center gap-2 group focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-lg p-1 min-h-[40px] shrink-0"
              >
                <div className="w-8 h-8 rounded-lg bg-forest text-cream dark:bg-lime dark:text-forest flex items-center justify-center font-bold shadow-xs">
                  <Layers className="w-4 h-4" aria-hidden="true" />
                </div>
                <span className="font-heading font-bold text-lg tracking-tight text-theme-text hidden sm:inline-block whitespace-nowrap">
                  Ripple AI
                </span>
              </Link>

              <div className="h-5 w-px bg-theme-border hidden sm:block shrink-0" aria-hidden="true" />

              <ProjectSwitcher />
            </div>

            {/* Center: Desktop TopPillNav (>= xl 1280px so all 7 labels fit without clipping) */}
            <div className="hidden xl:flex items-center justify-center flex-1 min-w-0 px-2">
              <TopPillNav />
            </div>

            {/* Right: ThemeToggle, UserMenu/Avatar, Compact Menu Button (< xl) */}
            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle />

              {enforced && user ? (
                <UserMenu />
              ) : (
                <div
                  role="img"
                  aria-label="User avatar: RA"
                  title="Ripple AI User"
                  className="w-8 h-8 rounded-full bg-forest text-cream dark:bg-lime dark:text-forest flex items-center justify-center text-xs font-semibold select-none border border-theme-border shadow-xs"
                >
                  RA
                </div>
              )}

              <button
                type="button"
                data-testid="app-mobile-menu-button"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileNavOpen}
                aria-controls="app-mobile-nav-drawer"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                className="xl:hidden min-h-[40px] min-w-[40px] p-2 inline-flex items-center justify-center rounded-lg border border-theme-border bg-theme-surface text-theme-text hover:bg-theme-surface-active focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors duration-150 motion-reduce:transition-none"
              >
                {mobileNavOpen ? (
                  <X className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Menu className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Responsive Drawer Navigation (< xl 1280px) */}
          {mobileNavOpen && (
            <nav
              id="app-mobile-nav-drawer"
              data-testid="app-mobile-nav-drawer"
              aria-label="Mobile navigation"
              className="xl:hidden pb-3 pt-2 border-t border-theme-border grid grid-cols-2 sm:grid-cols-4 gap-1.5"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.href}
                  to={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) => {
                    const base =
                      'min-h-[44px] px-3 py-2 text-sm rounded-lg transition-colors duration-150 motion-reduce:transition-none flex items-center gap-2 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime border';
                    const activeStyle = isActive
                      ? 'font-bold bg-theme-nav-active-bg text-theme-nav-active-text border-theme-border shadow-xs'
                      : 'font-normal text-theme-text-muted hover:text-theme-text hover:bg-theme-surface-active border-transparent';
                    return `${base} ${activeStyle}`;
                  }}
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-theme-nav-active-text shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>{item.name}</span>
                      {isActive && <span className="sr-only">(current page)</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          )}
        </div>
      </header>

      {/* Unverified Email Alert Banner */}
      <UnverifiedBanner />

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 xl:px-8 py-6 pb-28">
        <Outlet />
      </main>

      {/* Ripple AI Chat */}
      <ChatCircle />
      <ChatPanel />
    </div>
  );
};
