import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Mail, AlertCircle, CheckCircle2, X, Loader2 } from 'lucide-react';
import { useAuthSafe } from './AuthContext.js';
import { submitResendVerification } from './authApi.js';
import { getAuthErrorMessage } from './errorMessages.js';

const DISMISS_STORAGE_KEY = 'ripple_unverified_banner_dismissed';

export const UnverifiedBanner: React.FC = () => {
  const auth = useAuthSafe();
  const user = auth?.user ?? null;
  const enforced = auth?.enforced ?? false;
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return sessionStorage.getItem(DISMISS_STORAGE_KEY) === 'true';
  });

  const [isSending, setIsSending] = useState(false);
  const [resendStatus, setResendStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [cooldown, setCooldown] = useState<number>(0);

  // Countdown timer for resend cooldown
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  // When user or email status changes (e.g. verified or user changes), check visibility
  if (!enforced || !user) {
    return null;
  }

  // Never show for legacy users (email is null/empty or emailVerified is null)
  if (!user.email || user.emailVerified === null) {
    return null;
  }

  // Never show if already verified or if user is admin
  if (user.emailVerified === true || user.role === 'admin') {
    return null;
  }

  // Never show if dismissed in this session
  if (dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(DISMISS_STORAGE_KEY, 'true');
    }
  };

  const handleResend = async () => {
    if (isSending || cooldown > 0) return;
    setIsSending(true);
    setResendStatus('idle');
    setStatusMessage('');

    try {
      const res = await submitResendVerification();
      if (res.sent) {
        setResendStatus('success');
        setStatusMessage('Verification email sent! Check your inbox.');
        setCooldown(res.retryAfterSeconds || 60);
      } else {
        setResendStatus('success');
        setStatusMessage('Your email is already verified.');
      }
    } catch (err: any) {
      setResendStatus('error');
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
      });
      setStatusMessage(friendly);
      if (err?.retryAfterSeconds) {
        setCooldown(err.retryAfterSeconds);
      } else if (err?.code === 'EMAIL_RATE_LIMITED' || String(err?.message).includes('EMAIL_RATE_LIMITED')) {
        setCooldown(60);
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      role="alert"
      data-testid="unverified-banner"
      className="bg-amber-500/10 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs transition-colors duration-150"
    >
      <div className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 xl:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Mail className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <span className="font-medium truncate">
            Please verify your email address ({user.email}) to unlock all features.
          </span>
          <Link
            to="/app/account"
            data-testid="unverified-banner-account-link"
            className="font-semibold underline hover:opacity-80 shrink-0 ml-1 text-forest dark:text-lime"
          >
            Go to Account
          </Link>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
          {statusMessage && (
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${
                resendStatus === 'success'
                  ? 'text-forest dark:text-lime'
                  : 'text-severity-critical'
              }`}
            >
              {resendStatus === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              {statusMessage}
            </span>
          )}

          <button
            type="button"
            data-testid="unverified-banner-resend-button"
            onClick={handleResend}
            disabled={isSending || cooldown > 0}
            className="font-semibold px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 text-amber-900 dark:text-amber-100 transition-colors inline-flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            {isSending ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <span>Sending...</span>
              </>
            ) : cooldown > 0 ? (
              <span>Resend in {cooldown}s</span>
            ) : (
              <span>Resend email</span>
            )}
          </button>

          <button
            type="button"
            data-testid="unverified-banner-dismiss-button"
            onClick={handleDismiss}
            aria-label="Dismiss email verification banner"
            className="p-1 rounded-md text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
export default UnverifiedBanner;
