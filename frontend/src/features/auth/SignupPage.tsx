import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, ArrowLeft, Mail } from 'lucide-react';
import { useAuth } from './AuthContext.js';
import { safeNext } from './safeNext.js';
import { getAuthErrorMessage } from './errorMessages.js';
import { PasswordRules } from './PasswordRules.js';
import { Button } from '../../components/ui/Button.js';
import { Card } from '../../components/ui/Card.js';

export const SignupPage: React.FC = () => {
  const { user, signup, signupEnabled, emailRequired } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCheckInbox, setIsCheckInbox] = useState(false);

  const usernameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // If already logged in, redirect
  useEffect(() => {
    if (user && !isCheckInbox) {
      const destination = safeNext(searchParams.get('next'));
      navigate(destination, { replace: true });
    }
  }, [user, navigate, searchParams, isCheckInbox]);

  // Username validation: 3-32 chars, lowercase letters, numbers, _, ., -
  const usernameClean = username.trim().toLowerCase();
  const isUsernameValid = useMemo(() => {
    if (usernameClean.length < 3 || usernameClean.length > 32) return false;
    return /^[a-z0-9_.-]+$/.test(usernameClean);
  }, [usernameClean]);

  // Email validation: basic email regex format check if typed
  const emailClean = email.trim().toLowerCase();
  const isEmailValid = useMemo(() => {
    if (!emailClean) {
      return !emailRequired; // valid only if not required
    }
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean);
  }, [emailClean, emailRequired]);

  // Password rules
  const hasMinLength = password.length >= 10 && password.length <= 128;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const isDifferentFromUsername = !usernameClean || password.toLowerCase() !== usernameClean;

  const isFormValid =
    isUsernameValid &&
    isEmailValid &&
    hasMinLength &&
    hasLetter &&
    hasDigit &&
    isDifferentFromUsername;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isUsernameValid) {
      setErrorMessage(
        'Username must be 3-32 characters using only letters, numbers, hyphens, dots, or underscores.'
      );
      usernameInputRef.current?.focus();
      return;
    }

    if (emailRequired && !emailClean) {
      setErrorMessage('Please enter a valid email address.');
      emailInputRef.current?.focus();
      return;
    }

    if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      setErrorMessage('Please enter a valid email address.');
      emailInputRef.current?.focus();
      return;
    }

    if (!hasMinLength) {
      setErrorMessage('Password must be at least 10 characters.');
      passwordInputRef.current?.focus();
      return;
    }

    if (!hasLetter) {
      setErrorMessage('Password must contain at least one letter.');
      passwordInputRef.current?.focus();
      return;
    }

    if (!hasDigit) {
      setErrorMessage('Password must contain at least one digit.');
      passwordInputRef.current?.focus();
      return;
    }

    if (!isDifferentFromUsername) {
      setErrorMessage('Password cannot be identical to your username.');
      passwordInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await signup(
        usernameClean,
        password,
        emailClean.length > 0 ? emailClean : undefined
      );

      // Branch: 202 Check inbox (email provided)
      if (res && res.status === 'check_inbox') {
        setIsCheckInbox(true);
        return;
      }

      // Branch: 201 Created (no email, legacy login)
      const destination = safeNext(searchParams.get('next'));
      navigate(destination, { replace: true });
    } catch (err: any) {
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
      });
      setErrorMessage(friendly);
      if (err?.code === 'USERNAME_TAKEN') {
        usernameInputRef.current?.focus();
      } else if (err?.code === 'EMAIL_INVALID') {
        emailInputRef.current?.focus();
      } else {
        passwordInputRef.current?.focus();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const nextParam = searchParams.get('next');
  const loginLink = nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : '/login';

  return (
    <div
      data-testid="signup-screen"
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
            {isCheckInbox ? 'Check your inbox' : 'Create an account'}
          </h1>
          <p className="text-xs sm:text-sm text-theme-text-muted">
            {isCheckInbox
              ? "We've sent a verification link to your email."
              : 'Sign up to upload and inspect your own codebases.'}
          </p>
        </div>

        {/* Disabled Registration Card */}
        {!signupEnabled ? (
          <Card
            data-testid="signup-disabled-card"
            className="p-6 sm:p-8 space-y-4 bg-theme-surface border border-theme-border shadow-sm rounded-2xl text-center"
          >
            <div className="w-12 h-12 rounded-full bg-theme-surface-active text-theme-text-muted mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-theme-text">Registration Closed</h2>
            <p className="text-xs sm:text-sm text-theme-text-muted">
              Account registration is currently disabled.
            </p>
            <div className="pt-2">
              <Link to="/login">
                <Button variant="secondary" size="md" className="w-full justify-center">
                  Back to login
                </Button>
              </Link>
            </div>
          </Card>
        ) : isCheckInbox ? (
          /* Check Your Inbox Confirmation Panel (Decision 2) */
          <Card
            data-testid="signup-check-inbox-panel"
            className="p-6 sm:p-8 space-y-5 bg-theme-surface border border-theme-border shadow-sm rounded-2xl text-center"
          >
            <div className="w-12 h-12 rounded-full bg-forest/10 dark:bg-lime/10 text-forest dark:text-lime mx-auto flex items-center justify-center">
              <Mail className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h2 className="text-base font-semibold text-theme-text">Verification link sent</h2>
              <p className="text-xs sm:text-sm text-theme-text-muted">
                We sent a link if the address can be used. It expires in 24 hours.
              </p>
            </div>
            <div className="pt-4 border-t border-theme-border/60">
              <Link to={loginLink}>
                <Button variant="primary" size="md" className="w-full justify-center">
                  Go to login
                </Button>
              </Link>
            </div>
          </Card>
        ) : (
          /* Normal Signup Form */
          <Card
            data-testid="signup-card"
            className="p-6 sm:p-8 space-y-5 bg-theme-surface border border-theme-border shadow-sm rounded-2xl"
          >
            {errorMessage && (
              <div
                role="alert"
                data-testid="signup-error-alert"
                className="p-3.5 rounded-xl border border-theme-border bg-theme-surface-active text-xs sm:text-sm text-theme-text flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-theme-text shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Username Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="signup-username"
                  className="block text-xs font-medium text-theme-text"
                >
                  Username
                </label>
                <input
                  ref={usernameInputRef}
                  id="signup-username"
                  data-testid="signup-username-input"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. alex_dev"
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
                />
                <p className="text-xs text-theme-text-muted">
                  3-32 characters: lowercase letters, numbers, hyphens, dots, underscores.
                </p>
              </div>

              {/* Email Input (Decision 1) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="signup-email"
                    className="block text-xs font-medium text-theme-text"
                  >
                    Email {emailRequired ? '' : <span className="text-theme-text-muted font-normal">(optional)</span>}
                  </label>
                </div>
                <input
                  ref={emailInputRef}
                  id="signup-email"
                  data-testid="signup-email-input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  required={emailRequired}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
                />
                {!emailRequired && (
                  <p className="text-xs text-theme-text-muted">
                    optional (needed to reset your password)
                  </p>
                )}
              </div>

              {/* Password Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="signup-password"
                  className="block text-xs font-medium text-theme-text"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    id="signup-password"
                    data-testid="signup-password-input"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a password"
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

              {/* Live Password Rules Checklist (reusing shared component) */}
              <PasswordRules
                password={password}
                usernameClean={usernameClean}
                showUsernameRule={true}
                testId="signup-rules-checklist"
              />

              {/* Submit Button */}
              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  data-testid="signup-submit-button"
                  disabled={isSubmitting || !isFormValid}
                  className="w-full font-heading font-medium justify-center py-2.5"
                >
                  {isSubmitting ? 'Creating account...' : 'Create account'}
                </Button>
              </div>
            </form>

            {/* Link to Login */}
            <div className="border-t border-theme-border/60 pt-4 text-center text-xs text-theme-text-muted">
              <span>Already have an account? </span>
              <Link
                to={loginLink}
                className="font-medium text-forest dark:text-lime hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
              >
                Log in
              </Link>
            </div>
          </Card>
        )}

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
export default SignupPage;
