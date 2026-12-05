import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { LogOut, ChevronDown, User as UserIcon } from 'lucide-react';
import { useAuth } from './AuthContext.js';

export const UserMenu: React.FC = () => {
  const { user, enforced, logout } = useAuth();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
  }, []);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, closeMenu]);

  // Close on Escape key and return focus to trigger
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeMenu]);

  const handleLogout = async () => {
    closeMenu();
    await logout();
    navigate('/login', { replace: true });
  };

  // UserMenu is only rendered when enforced && user
  if (!enforced || !user) {
    return null;
  }

  const initial = user.username ? user.username.charAt(0).toUpperCase() : 'U';

  return (
    <div ref={menuRef} className="relative inline-block text-left" data-testid="user-menu">
      <button
        ref={triggerRef}
        type="button"
        id="user-menu-button"
        data-testid="user-menu-button"
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-label={`User menu for ${user.username}`}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2 p-1 min-h-[40px] rounded-xl border border-theme-border bg-theme-surface hover:bg-theme-surface-active text-theme-text transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime select-none"
      >
        <div
          role="img"
          aria-label={`Avatar: ${initial}`}
          className="w-7 h-7 rounded-lg bg-forest text-cream dark:bg-lime dark:text-forest flex items-center justify-center text-xs font-semibold shrink-0 shadow-xs"
        >
          {initial}
        </div>
        <span className="text-xs font-medium max-w-[100px] truncate hidden sm:inline-block">
          {user.username}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-theme-text-muted shrink-0 mr-1" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          aria-labelledby="user-menu-button"
          data-testid="user-menu-dropdown"
          className="absolute right-0 mt-2 w-56 rounded-xl border border-theme-border bg-theme-surface shadow-lg z-50 py-1.5 focus:outline-none animate-in fade-in zoom-in-95 duration-100"
        >
          {/* User info display */}
          <div className="px-3.5 py-2 border-b border-theme-border">
            <p className="text-xs font-medium text-theme-text-muted uppercase tracking-wider">
              Signed in as
            </p>
            <p
              className="text-xs font-semibold text-theme-text truncate mt-0.5"
              data-testid="user-menu-username"
            >
              {user.username}
            </p>
          </div>

          {/* Action items */}
          <div className="pt-1">
            <Link
              to="/app/account"
              role="menuitem"
              data-testid="user-menu-account-link"
              onClick={closeMenu}
              className="w-full text-left px-3.5 py-2 text-xs text-theme-text hover:bg-theme-surface-active flex items-center gap-2 transition-colors focus:outline-none focus-visible:bg-theme-surface-active"
            >
              <UserIcon className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
              <span>Account</span>
            </Link>
            <button
              type="button"
              role="menuitem"
              data-testid="user-menu-logout-button"
              onClick={handleLogout}
              className="w-full text-left px-3.5 py-2 text-xs text-theme-text hover:bg-theme-surface-active flex items-center gap-2 transition-colors focus:outline-none focus-visible:bg-theme-surface-active"
            >
              <LogOut className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
export default UserMenu;
