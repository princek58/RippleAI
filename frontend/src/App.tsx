import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './lib/theme.js';
import { ProjectProvider } from './lib/projectContext.js';
import { ChatProvider } from './features/chat/ChatProvider.js';
import { AppShell } from './components/layout/AppShell.js';
import { OverviewPage } from './features/overview/OverviewPage.js';
import { ProjectsPage } from './features/projects/ProjectsPage.js';
import { DesignSystemPage } from './pages/DesignSystemPage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';
import { Skeleton } from './components/ui/Skeleton.js';
import { AccessGate } from './features/access/AccessGate.js';
import { AuthProvider, RequireAuth } from './features/auth/index.js';

const LandingPage = React.lazy(() =>
  import('./pages/LandingPage.js').then((m) => ({ default: m.LandingPage }))
);
const LoginPage = React.lazy(() => import('./features/auth/LoginPage.js'));
const SignupPage = React.lazy(() => import('./features/auth/SignupPage.js'));
const VerifyEmailPage = React.lazy(() => import('./features/auth/VerifyEmailPage.js'));
const ForgotPasswordPage = React.lazy(() => import('./features/auth/ForgotPasswordPage.js'));
const ResetPasswordPage = React.lazy(() => import('./features/auth/ResetPasswordPage.js'));
const AccountPage = React.lazy(() => import('./features/auth/AccountPage.js'));
const GraphPage = React.lazy(() => import('./features/graph/GraphPage.js'));
const InvestigationsPage = React.lazy(
  () => import('./features/investigations/InvestigationsPage.js')
);
const FixesPage = React.lazy(() => import('./features/fixes/FixesPage.js'));
const TestsPage = React.lazy(() => import('./features/tests/TestsPage.js'));
const ReportsPage = React.lazy(() => import('./features/reports/ReportsPage.js'));
const TourPage = React.lazy(() => import('./features/tour/TourPage.js'));

export function AppRoutes() {
  return (
    <AuthProvider>
      <ProjectProvider>
        <ChatProvider>
        <Routes>
        {/* Landing Page */}
        <Route
          path="/"
          element={
            <Suspense fallback={<div className="min-h-screen bg-theme-bg" data-testid="landing-lazy-fallback" />}>
              <LandingPage />
            </Suspense>
          }
        />

        {/* Auth Pages (Outside Dashboard Shell) */}
        <Route
          path="/login"
          element={
            <Suspense fallback={<div className="min-h-screen bg-theme-bg" data-testid="login-lazy-fallback" />}>
              <LoginPage />
            </Suspense>
          }
        />
        <Route
          path="/signup"
          element={
            <Suspense fallback={<div className="min-h-screen bg-theme-bg" data-testid="signup-lazy-fallback" />}>
              <SignupPage />
            </Suspense>
          }
        />
        <Route
          path="/verify-email"
          element={
            <Suspense fallback={<div className="min-h-screen bg-theme-bg" data-testid="verify-email-lazy-fallback" />}>
              <VerifyEmailPage />
            </Suspense>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <Suspense fallback={<div className="min-h-screen bg-theme-bg" data-testid="forgot-password-lazy-fallback" />}>
              <ForgotPasswordPage />
            </Suspense>
          }
        />
        <Route
          path="/reset-password"
          element={
            <Suspense fallback={<div className="min-h-screen bg-theme-bg" data-testid="reset-password-lazy-fallback" />}>
              <ResetPasswordPage />
            </Suspense>
          }
        />

        {/* App Shell and Section Routes (Guarded by RequireAuth) */}
        <Route
          path="/app"
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/app/overview" replace />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route
            path="tour"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="tour-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <TourPage />
              </Suspense>
            }
          />
          <Route path="projects" element={<ProjectsPage />} />
          <Route
            path="graph"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="graph-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <GraphPage />
              </Suspense>
            }
          />
          <Route
            path="investigations"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="investigations-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <InvestigationsPage />
              </Suspense>
            }
          />
          <Route
            path="fixes"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="fixes-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <FixesPage />
              </Suspense>
            }
          />
          <Route
            path="tests"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="tests-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <TestsPage />
              </Suspense>
            }
          />
          <Route
            path="reports"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="reports-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <ReportsPage />
              </Suspense>
            }
          />
          <Route
            path="account"
            element={
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" data-testid="account-lazy-fallback">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-96 w-full rounded-2xl" />
                  </div>
                }
              >
                <AccountPage />
              </Suspense>
            }
          />
        </Route>

        {/* Dev Design System Preview */}
        <Route path="/dev/design-system" element={<DesignSystemPage />} />

        {/* 404 Not Found */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </ChatProvider>
  </ProjectProvider>
    </AuthProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AccessGate>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AccessGate>
    </ThemeProvider>
  );
}
