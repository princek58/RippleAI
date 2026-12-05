import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Mail, AlertCircle, ArrowLeft } from 'lucide-react';
import { submitForgotPassword } from './authApi.js';
import { getAuthErrorMessage } from './errorMessages.js';
import { Button } from '../../components/ui/Button.js';
import { Card } from '../../components/ui/Card.js';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address.');
      emailInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      await submitForgotPassword(cleanEmail);
      setIsSuccess(true);
    } catch (err: any) {
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
      });
      setErrorMessage(friendly);
      emailInputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="forgot-password-screen"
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
            Reset your password
          </h1>
          <p className="text-xs sm:text-sm text-theme-text-muted">
            {isSuccess
              ? 'Check your inbox for a reset link.'
              : 'Enter your account email to receive a recovery link.'}
          </p>
        </div>

        {/* Card Form or Confirmation */}
        <Card
          data-testid="forgot-password-card"
          className="p-6 sm:p-8 space-y-5 bg-theme-surface border border-theme-border shadow-sm rounded-2xl"
        >
          {isSuccess ? (
            <div data-testid="forgot-password-success-panel" className="space-y-5 text-center">
              <div className="w-12 h-12 rounded-full bg-forest/10 dark:bg-lime/10 text-forest dark:text-lime mx-auto flex items-center justify-center">
                <Mail className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-theme-text">Check your inbox</h2>
                <p className="text-xs sm:text-sm text-theme-text-muted leading-relaxed">
                  If this address belongs to an account, we sent a reset link. It expires in 30 minutes.
                </p>
              </div>
              <div className="pt-4 border-t border-theme-border/60">
                <Link to="/login">
                  <Button variant="primary" size="md" className="w-full justify-center">
                    Return to login
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {errorMessage && (
                <div
                  role="alert"
                  data-testid="forgot-password-error-alert"
                  className="p-3.5 rounded-xl border border-theme-border bg-theme-surface-active text-xs sm:text-sm text-theme-text flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-theme-text shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-medium text-theme-text"
                  >
                    Account Email
                  </label>
                  <input
                    ref={emailInputRef}
                    id="forgot-email"
                    data-testid="forgot-password-email-input"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
                  />
                  <p className="text-xs text-theme-text-muted">
                    Enter the email address registered with your Ripple AI account.
                  </p>
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    data-testid="forgot-password-submit-button"
                    disabled={isSubmitting || !email.trim()}
                    className="w-full font-heading font-medium justify-center py-2.5"
                  >
                    {isSubmitting ? 'Sending link...' : 'Send reset link'}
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
export default ForgotPasswordPage;
