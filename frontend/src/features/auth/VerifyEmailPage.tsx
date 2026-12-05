import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';
import { extractAndStripTokenFromHash } from './tokenFromHash.js';
import { submitVerifyEmail } from './authApi.js';
import { useAuthSafe } from './AuthContext.js';
import { Button } from '../../components/ui/Button.js';
import { Card } from '../../components/ui/Card.js';

type VerifyState = 'verifying' | 'success' | 'invalid';

export const VerifyEmailPage: React.FC = () => {
  const auth = useAuthSafe();
  const user = auth?.user ?? null;
  const refreshUser = auth?.refreshUser;
  const navigate = useNavigate();
  const [state, setState] = useState<VerifyState>('verifying');
  const hasCalledApiRef = useRef(false);

  useEffect(() => {
    // Guard against React StrictMode double-invoking the effect
    if (hasCalledApiRef.current) return;

    // Read and immediately strip token from address bar
    const token = extractAndStripTokenFromHash();

    // If no valid 64-hex token in fragment, immediately show invalid state without calling API
    if (!token) {
      setState('invalid');
      return;
    }

    hasCalledApiRef.current = true;

    submitVerifyEmail(token)
      .then(async () => {
        setState('success');
        if (user && refreshUser) {
          await refreshUser().catch(() => null);
        }
      })
      .catch(() => {
        // Uniform failure state for all rejections (expired, invalid, already used)
        setState('invalid');
      });
  }, [user, refreshUser]);

  const sendNewLinkTarget = user ? '/app/account' : '/login';

  return (
    <div
      data-testid="verify-email-screen"
      className="min-h-screen bg-theme-bg text-theme-text flex flex-col justify-center items-center p-4 sm:p-6 font-body"
    >
      <div className="w-full max-w-md space-y-6">
        {/* Wordmark Header */}
        <div className="text-center space-y-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-heading font-bold text-2xl text-forest dark:text-lime tracking-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-0.5"
            aria-label="Ripple AI Home"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-forest dark:bg-lime" aria-hidden="true" />
            <span>Ripple AI</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold font-heading text-theme-text tracking-tight">
            Email Verification
          </h1>
        </div>

        {/* State Card */}
        <Card
          data-testid="verify-email-card"
          className="p-6 sm:p-8 space-y-5 bg-theme-surface border border-theme-border shadow-sm rounded-2xl text-center"
        >
          {state === 'verifying' && (
            <div data-testid="verify-email-verifying" className="py-8 space-y-4">
              <Loader2 className="w-8 h-8 text-forest dark:text-lime animate-spin mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-theme-text">Verifying your email address...</p>
              <p className="text-xs text-theme-text-muted">This will only take a moment.</p>
            </div>
          )}

          {state === 'success' && (
            <div data-testid="verify-email-success" className="space-y-4">
              <div data-testid="verify-email-success-panel" className="space-y-4">
                <div className="w-12 h-12 rounded-full bg-forest/10 dark:bg-lime/10 text-forest dark:text-lime mx-auto flex items-center justify-center">
                  <CheckCircle className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-theme-text">Your email is verified</h2>
                  <p className="text-xs sm:text-sm text-theme-text-muted">
                    You now have full access to upload projects and use AI features.
                  </p>
                </div>
                <div className="pt-4 border-t border-theme-border/60">
                  <Button
                    variant="primary"
                    size="md"
                    data-testid="verify-email-login-button"
                    onClick={() => navigate(user ? '/app/overview' : '/login')}
                    className="w-full justify-center"
                  >
                    {user ? 'Continue to Ripple AI' : 'Log in to continue'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {state === 'invalid' && (
            <div data-testid="verify-email-invalid" className="space-y-4">
              <div className="w-12 h-12 rounded-full bg-theme-surface-active text-theme-text-muted mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-theme-text">Link Expired or Invalid</h2>
                <p className="text-xs sm:text-sm text-theme-text-muted">
                  This link is invalid or has expired.
                </p>
              </div>
              <div className="pt-4 border-t border-theme-border/60 space-y-2">
                <Link to={sendNewLinkTarget} data-testid="verify-email-new-link">
                  <Button variant="secondary" size="md" className="w-full justify-center">
                    Send a new link
                  </Button>
                </Link>
                <div className="pt-1">
                  <Link
                    to="/login"
                    className="text-xs text-forest dark:text-lime hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
                  >
                    Back to login
                  </Link>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Back to Home Link */}
        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-theme-text-muted hover:text-theme-text transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime rounded px-2 py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to home</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
export default VerifyEmailPage;
