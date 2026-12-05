import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, CheckCircle, ArrowLeft } from 'lucide-react';
import { extractAndStripTokenFromHash } from './tokenFromHash.js';
import { submitResetPassword } from './authApi.js';
import { getAuthErrorMessage } from './errorMessages.js';
import { PasswordRules } from './PasswordRules.js';
import { Button } from '../../components/ui/Button.js';
import { Card } from '../../components/ui/Card.js';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();

  // Keep token stored in component state so a 400 validation error keeps it usable
  const [token, setToken] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isTokenInvalid, setIsTokenInvalid] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const newPasswordInputRef = useRef<HTMLInputElement>(null);
  const hasExtractedRef = useRef(false);

  useEffect(() => {
    if (hasExtractedRef.current || token) return;
    hasExtractedRef.current = true;

    // Extract and strip token once from fragment on mount
    const extracted = extractAndStripTokenFromHash();
    if (!extracted) {
      setIsTokenInvalid(true);
    } else {
      setToken(extracted);
    }
  }, [token]);

  // Password rules validation
  const hasMinLength = newPassword.length >= 10 && newPassword.length <= 128;
  const hasLetter = /[a-zA-Z]/.test(newPassword);
  const hasDigit = /[0-9]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const isFormValid = hasMinLength && hasLetter && hasDigit && passwordsMatch;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!token) {
      setIsTokenInvalid(true);
      return;
    }

    if (!hasMinLength) {
      setErrorMessage('Password must be at least 10 characters.');
      newPasswordInputRef.current?.focus();
      return;
    }

    if (!hasLetter) {
      setErrorMessage('Password must contain at least one letter.');
      newPasswordInputRef.current?.focus();
      return;
    }

    if (!hasDigit) {
      setErrorMessage('Password must contain at least one digit.');
      newPasswordInputRef.current?.focus();
      return;
    }

    if (!passwordsMatch) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await submitResetPassword(token, newPassword);
      setIsSuccess(true);
    } catch (err: any) {
      if (err?.code === 'EMAIL_TOKEN_INVALID') {
        setIsTokenInvalid(true);
        return;
      }
      // On 400 VALIDATION_ERROR, do NOT discard token; keep the form active
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
      });
      setErrorMessage(friendly);
      newPasswordInputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="reset-password-screen"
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
            Set new password
          </h1>
          <p className="text-xs sm:text-sm text-theme-text-muted">
            {isSuccess
              ? 'Your password has been updated.'
              : isTokenInvalid
              ? 'Reset link cannot be used.'
              : 'Choose a new password for your Ripple AI account.'}
          </p>
        </div>

        {/* Card Form */}
        <Card
          data-testid="reset-password-card"
          className="p-6 sm:p-8 space-y-5 bg-theme-surface border border-theme-border shadow-sm rounded-2xl"
        >
          {isTokenInvalid ? (
            <div data-testid="reset-password-invalid" className="space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-theme-surface-active text-theme-text-muted mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-theme-text">Invalid or Expired Link</h2>
                <p className="text-xs sm:text-sm text-theme-text-muted">
                  This reset link is invalid or has expired.
                </p>
              </div>
              <div className="pt-4 border-t border-theme-border/60 space-y-2">
                <Link to="/forgot-password" data-testid="reset-password-request-new-link">
                  <Button variant="primary" size="md" className="w-full justify-center">
                    Request new link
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
          ) : isSuccess ? (
            <div data-testid="reset-password-success-panel" className="space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-forest/10 dark:bg-lime/10 text-forest dark:text-lime mx-auto flex items-center justify-center">
                <CheckCircle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-theme-text">Password updated</h2>
                <p className="text-xs sm:text-sm text-theme-text-muted">
                  Password changed. Please log in again.
                </p>
              </div>
              <div className="pt-4 border-t border-theme-border/60">
                <Button
                  variant="primary"
                  size="md"
                  data-testid="reset-password-login-button"
                  onClick={() => navigate('/login')}
                  className="w-full justify-center"
                >
                  Log in
                </Button>
              </div>
            </div>
          ) : (
            <>
              {errorMessage && (
                <div
                  role="alert"
                  data-testid="reset-password-error-alert"
                  className="p-3.5 rounded-xl border border-theme-border bg-theme-surface-active text-xs sm:text-sm text-theme-text flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-theme-text shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* New Password */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-medium text-theme-text"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      ref={newPasswordInputRef}
                      id="reset-new-password"
                      data-testid="reset-password-input"
                      name="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full pl-3.5 pr-10 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-lg"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Confirm Password */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-medium text-theme-text"
                  >
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-confirm-password"
                      data-testid="reset-confirm-password-input"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full pl-3.5 pr-10 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
                    />
                    <button
                      type="button"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-lg"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Live Password Rules Checklist */}
                <PasswordRules
                  password={newPassword}
                  confirmPassword={confirmPassword}
                  showUsernameRule={false}
                  showConfirmRule={true}
                  testId="reset-password-rules-checklist"
                />

                {/* Submit Button */}
                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    data-testid="reset-password-submit-button"
                    disabled={isSubmitting || !isFormValid}
                    className="w-full font-heading font-medium justify-center py-2.5"
                  >
                    {isSubmitting ? 'Updating password...' : 'Update password'}
                  </Button>
                </div>
              </form>

              <div className="border-t border-theme-border/60 pt-4 text-center text-xs text-theme-text-muted">
                <Link
                  to="/login"
                  className="font-medium text-forest dark:text-lime hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
                >
                  Back to login
                </Link>
              </div>
            </>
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
export default ResetPasswordPage;
