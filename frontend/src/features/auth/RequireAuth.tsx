import React from 'react';
import { Navigate, useLocation, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext.js';
import { Skeleton } from '../../components/ui/Skeleton.js';

export interface RequireAuthProps {
  children?: React.ReactNode;
}

export const RequireAuth: React.FC<RequireAuthProps> = ({ children }) => {
  const { status, enforced, user } = useAuth();
  const location = useLocation();

  // 1. While auth state is initializing: render skeleton, no flash of protected content
  if (status === 'loading') {
    return (
      <div
        className="min-h-screen bg-theme-bg p-6 space-y-4"
        data-testid="auth-loading-skeleton"
        aria-busy="true"
        aria-label="Checking authentication status"
      >
        <div className="max-w-7xl mx-auto space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  // 2. When accounts enforcement is dormant (enforced = false), allow full access
  if (!enforced) {
    return children ? <>{children}</> : <Outlet />;
  }

  // 3. When enforced = true, require authenticated user; otherwise redirect to /login?next=...
  if (!user) {
    const currentPath = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(currentPath)}`} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};

export default RequireAuth;
