import React, { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Mail,
  Key,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  Check,
} from 'lucide-react';
import { useAuth } from './AuthContext.js';
import {
  submitResendVerification,
  submitChangeEmail,
  submitChangePassword,
} from './authApi.js';
import { getAuthErrorMessage } from './errorMessages.js';
import { PasswordRules } from './PasswordRules.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card.js';

export const AccountPage: React.FC = () => {
  const { user, enforced, refreshUser } = useAuth();

  // --- Resend Verification State ---
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleResend = async () => {
    if (resendCooldown > 0 || isResending) return;
    setIsResending(true);
    setResendMessage(null);
    setResendError(null);

    try {
      const res = await submitResendVerification();
      if (res.sent) {
        setResendMessage('Verification email sent. Please check your inbox.');
        setResendCooldown(res.retryAfterSeconds || 60);
      } else {
        setResendMessage('Your email is already verified.');
        await refreshUser().catch(() => null);
      }
    } catch (err: any) {
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
      });
      setResendError(friendly);
      if (err?.retryAfterSeconds) {
        setResendCooldown(err.retryAfterSeconds);
      }
    } finally {
      setIsResending(false);
    }
  };

  // --- Change Email State ---
  const [newEmail, setNewEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [isSubmittingEmail, setIsSubmittingEmail] = useState(false);
  const [emailSuccessMessage, setEmailSuccessMessage] = useState<string | null>(null);
  const [emailErrorMessage, setEmailErrorMessage] = useState<string | null>(null);

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailSuccessMessage(null);
    setEmailErrorMessage(null);

    const cleanNewEmail = newEmail.trim().toLowerCase();
    if (!cleanNewEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanNewEmail)) {
      setEmailErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!emailCurrentPassword) {
      setEmailErrorMessage('Please enter your current password.');
      return;
    }

    setIsSubmittingEmail(true);
    try {
      const res = await submitChangeEmail(cleanNewEmail, emailCurrentPassword);
      if (res.status === 'no_change') {
        setEmailSuccessMessage('This is already your email address.');
      } else {
        setEmailSuccessMessage(
          'Email updated. A verification link has been sent to your new address. Please verify it to keep full access.'
        );
        setNewEmail('');
        setEmailCurrentPassword('');
        await refreshUser().catch(() => null);
      }
    } catch (err: any) {
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
        context: 'email_change',
      });
      setEmailErrorMessage(friendly);
    } finally {
      setIsSubmittingEmail(false);
    }
  };

  // --- Change Password State ---
  const [passwordCurrentPassword, setPasswordCurrentPassword] = useState('');
  const [passwordNewPassword, setPasswordNewPassword] = useState('');
  const [passwordConfirmPassword, setPasswordConfirmPassword] = useState('');
  const [showPassCurrent, setShowPassCurrent] = useState(false);
  const [showPassNew, setShowPassNew] = useState(false);
  const [showPassConfirm, setShowPassConfirm] = useState(false);
  const [isSubmittingPass, setIsSubmittingPass] = useState(false);
  const [passSuccessMessage, setPassSuccessMessage] = useState<string | null>(null);
  const [passErrorMessage, setPassErrorMessage] = useState<string | null>(null);

  const hasMinLength = passwordNewPassword.length >= 10 && passwordNewPassword.length <= 128;
  const hasLetter = /[a-zA-Z]/.test(passwordNewPassword);
  const hasDigit = /[0-9]/.test(passwordNewPassword);
  const usernameClean = user?.username ? user.username.toLowerCase() : '';
  const isDifferentFromUsername = !usernameClean || passwordNewPassword.toLowerCase() !== usernameClean;
  const passwordsMatch = passwordNewPassword.length > 0 && passwordNewPassword === passwordConfirmPassword;

  const isPasswordFormValid =
    passwordCurrentPassword.length > 0 &&
    hasMinLength &&
    hasLetter &&
    hasDigit &&
    isDifferentFromUsername &&
    passwordsMatch;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassSuccessMessage(null);
    setPassErrorMessage(null);

    if (!passwordCurrentPassword) {
      setPassErrorMessage('Please enter your current password.');
      return;
    }

    if (!hasMinLength || !hasLetter || !hasDigit) {
      setPassErrorMessage('Password does not meet the security requirements.');
      return;
    }

    if (!passwordsMatch) {
      setPassErrorMessage('New passwords do not match.');
      return;
    }

    setIsSubmittingPass(true);
    try {
      await submitChangePassword(passwordCurrentPassword, passwordNewPassword);
      setPassSuccessMessage('Password changed successfully. All other devices have been logged out.');
      setPasswordCurrentPassword('');
      setPasswordNewPassword('');
      setPasswordConfirmPassword('');
    } catch (err: any) {
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
        context: 'password_change',
      });
      setPassErrorMessage(friendly);
    } finally {
      setIsSubmittingPass(false);
    }
  };

  // Status chip derivation
  // If accounts are NOT enforced or user not logged in, redirect to /app/overview
  if (!enforced || !user) {
    return <Navigate to="/app/overview" replace />;
  }

  let statusChipText = 'No email on this account';
  let statusChipStyle = 'bg-theme-surface-active text-theme-text-muted border-theme-border';

  if (user?.email) {
    if (user.emailVerified === true) {
      statusChipText = 'Verified';
      statusChipStyle = 'bg-forest/10 dark:bg-lime/10 text-forest dark:text-lime border-forest/30 dark:border-lime/30';
    } else {
      statusChipText = 'Not verified';
      statusChipStyle = 'bg-severity-medium/10 text-severity-medium border-severity-medium/30';
    }
  }

  return (
    <div data-testid="account-page" className="w-full space-y-6 max-w-5xl">
      {/* Page Title & Profile Summary */}
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold font-heading text-theme-text tracking-tight">
          Account Settings
        </h1>
        <p className="text-xs sm:text-sm text-theme-text-muted">
          Manage your credentials, email address, and account security.
        </p>
      </div>

      {/* Profile Overview Card */}
      <Card data-testid="account-overview-card">
        <CardHeader className="flex-row items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-forest text-cream dark:bg-lime dark:text-forest flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
            {user.username.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-heading font-semibold text-base text-theme-text" data-testid="account-username" id="account-username">
                <span data-testid="account-username-value">{user.username}</span>
              </span>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full border border-theme-border bg-theme-surface text-theme-text-muted">
                {user.role}
              </span>
            </div>
            <p className="text-xs text-theme-text-muted truncate mt-0.5" data-testid="account-email-display">
              <span data-testid="account-email-value">{user.email || 'No email associated with this account'}</span>
            </p>
          </div>
          <div
            data-testid="account-status-chip"
            id="account-status-chip"
            className={`px-2.5 py-1 text-xs font-medium rounded-full border ${statusChipStyle} shrink-0`}
          >
            <span data-testid="account-email-status-chip">{statusChipText}</span>
          </div>
        </CardHeader>
      </Card>

      {/* Section 1: Verify Email (only if unverified and email exists) */}
      {user.email && user.emailVerified === false && (
        <Card data-testid="account-verify-section">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-severity-medium shrink-0" aria-hidden="true" />
              <CardTitle className="text-sm font-semibold">Verify your email</CardTitle>
            </div>
          </CardHeader>
          <div className="space-y-4">
            <p className="text-xs text-theme-text-muted">
              Your email <span className="font-mono text-theme-text">{user.email}</span> is not yet verified. Please verify your address to unlock project uploads and AI insights.
            </p>

            {resendMessage && (
              <div
                role="status"
                data-testid="account-resend-success"
                className="p-3 rounded-xl border border-forest/30 dark:border-lime/30 bg-forest/10 dark:bg-lime/10 text-xs text-theme-text flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-forest dark:text-lime shrink-0" aria-hidden="true" />
                <span>{resendMessage}</span>
              </div>
            )}

            {resendError && (
              <div
                role="alert"
                data-testid="account-resend-error"
                className="p-3 rounded-xl border border-severity-critical/30 bg-severity-critical/10 text-xs text-theme-text flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-severity-critical shrink-0" aria-hidden="true" />
                <span>{resendError}</span>
              </div>
            )}

            <div>
              <Button
                variant="secondary"
                size="sm"
                data-testid="account-resend-button"
                onClick={handleResend}
                disabled={resendCooldown > 0 || isResending}
                className="gap-2"
              >
                {isResending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Sending...</span>
                  </>
                ) : resendCooldown > 0 ? (
                  <span>Resend email in {resendCooldown}s</span>
                ) : (
                  <>
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resend verification email</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Section 2: Change Email */}
      <Card data-testid="account-change-email-section">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />
            <CardTitle className="text-sm font-semibold">Change email address</CardTitle>
          </div>
        </CardHeader>
        <div className="space-y-4">
          {emailSuccessMessage && (
            <div
              role="status"
              data-testid="account-email-success"
              className="p-3 rounded-xl border border-forest/30 dark:border-lime/30 bg-forest/10 dark:bg-lime/10 text-xs text-theme-text flex items-center gap-2"
            >
              <Check className="w-4 h-4 text-forest dark:text-lime shrink-0" aria-hidden="true" />
              <span>{emailSuccessMessage}</span>
            </div>
          )}

          {emailErrorMessage && (
            <div
              role="alert"
              data-testid="account-email-error"
              className="p-3 rounded-xl border border-severity-critical/30 bg-severity-critical/10 text-xs text-theme-text flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-severity-critical shrink-0" aria-hidden="true" />
              <span>{emailErrorMessage}</span>
            </div>
          )}

          <form onSubmit={handleChangeEmail} noValidate className="space-y-4 max-w-md">
            <div className="space-y-1.5">
              <label htmlFor="account-new-email" className="block text-xs font-medium text-theme-text">
                New Email Address
              </label>
              <input
                id="account-new-email"
                data-testid="account-new-email-input"
                name="newEmail"
                type="email"
                autoComplete="email"
                spellCheck="false"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="newname@example.com"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="account-email-password" className="block text-xs font-medium text-theme-text">
                Current Password
              </label>
              <div className="relative">
                <input
                  id="account-email-password"
                  data-testid="account-email-password-input"
                  name="currentPassword"
                  type={showEmailPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={emailCurrentPassword}
                  onChange={(e) => setEmailCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full pl-3.5 pr-10 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
                />
                <button
                  type="button"
                  aria-label={showEmailPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowEmailPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-theme-text-muted hover:text-theme-text"
                >
                  {showEmailPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                data-testid="account-email-submit-button"
                disabled={isSubmittingEmail || !newEmail.trim() || !emailCurrentPassword}
              >
                {isSubmittingEmail ? 'Updating email...' : 'Update email'}
              </Button>
            </div>
          </form>
        </div>
      </Card>

      {/* Section 3: Change Password */}
      <Card data-testid="account-change-password-section">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />
            <CardTitle className="text-sm font-semibold">Change password</CardTitle>
          </div>
        </CardHeader>
        <div className="space-y-4">
          {passSuccessMessage && (
            <div
              role="status"
              data-testid="account-pass-success"
              className="p-3 rounded-xl border border-forest/30 dark:border-lime/30 bg-forest/10 dark:bg-lime/10 text-xs text-theme-text flex items-center gap-2"
            >
              <Check className="w-4 h-4 text-forest dark:text-lime shrink-0" aria-hidden="true" />
              <span>{passSuccessMessage}</span>
            </div>
          )}

          {passErrorMessage && (
            <div
              role="alert"
              data-testid="account-pass-error"
              className="p-3 rounded-xl border border-severity-critical/30 bg-severity-critical/10 text-xs text-theme-text flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-severity-critical shrink-0" aria-hidden="true" />
              <span>{passErrorMessage}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} noValidate className="space-y-4 max-w-md">
            {/* Current Password */}
            <div className="space-y-1.5">
              <label htmlFor="account-pass-current" className="block text-xs font-medium text-theme-text">
                Current Password
              </label>
              <div className="relative">
                <input
                  id="account-pass-current"
                  data-testid="account-pass-current-input"
                  name="currentPassword"
                  type={showPassCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={passwordCurrentPassword}
                  onChange={(e) => setPasswordCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full pl-3.5 pr-10 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
                />
                <button
                  type="button"
                  aria-label={showPassCurrent ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassCurrent((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-theme-text-muted hover:text-theme-text"
                >
                  {showPassCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div className="space-y-1.5">
              <label htmlFor="account-pass-new" className="block text-xs font-medium text-theme-text">
                New Password
              </label>
              <div className="relative">
                <input
                  id="account-pass-new"
                  data-testid="account-pass-new-input"
                  name="newPassword"
                  type={showPassNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={passwordNewPassword}
                  onChange={(e) => setPasswordNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full pl-3.5 pr-10 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
                />
                <button
                  type="button"
                  aria-label={showPassNew ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassNew((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-theme-text-muted hover:text-theme-text"
                >
                  {showPassNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm New Password */}
            <div className="space-y-1.5">
              <label htmlFor="account-pass-confirm" className="block text-xs font-medium text-theme-text">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="account-pass-confirm"
                  data-testid="account-pass-confirm-input"
                  name="confirmPassword"
                  type={showPassConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={passwordConfirmPassword}
                  onChange={(e) => setPasswordConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full pl-3.5 pr-10 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
                />
                <button
                  type="button"
                  aria-label={showPassConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setShowPassConfirm((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-theme-text-muted hover:text-theme-text"
                >
                  {showPassConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Rules Checklist */}
            <PasswordRules
              password={passwordNewPassword}
              usernameClean={user.username}
              confirmPassword={passwordConfirmPassword}
              showUsernameRule={true}
              showConfirmRule={true}
            />

            <div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                data-testid="account-pass-submit-button"
                disabled={isSubmittingPass || !isPasswordFormValid}
              >
                {isSubmittingPass ? 'Updating password...' : 'Update password'}
              </Button>
            </div>
          </form>
        </div>
      </Card>
    </div>
  );
};
export default AccountPage;
