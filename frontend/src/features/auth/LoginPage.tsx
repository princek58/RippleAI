import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from './AuthContext.js';
import { safeNext } from './safeNext.js';
import { getAuthErrorMessage } from './errorMessages.js';
import { Button } from '../../components/ui/Button.js';
import { Card } from '../../components/ui/Card.js';

export const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // If already logged in, redirect to next path or default
  useEffect(() => {
    if (user) {
      const destination = safeNext(searchParams.get('next'));
      navigate(destination, { replace: true });
    }
  }, [user, navigate, searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername) {
      setErrorMessage('Please enter your username.');
      usernameInputRef.current?.focus();
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      passwordInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      await login(cleanUsername, password);
      const destination = safeNext(searchParams.get('next'));
      navigate(destination, { replace: true });
    } catch (err: any) {
      const friendly = getAuthErrorMessage(err, {
        retryAfterSeconds: err?.retryAfterSeconds,
        context: 'login',
      });
      setErrorMessage(friendly);
      // Focus on first invalid field
      if (err?.code === 'AUTH_INVALID_CREDENTIALS') {
        passwordInputRef.current?.focus();
      } else {
        usernameInputRef.current?.focus();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const nextParam = searchParams.get('next');
  const signupLink = nextParam ? `/signup?next=${encodeURIComponent(nextParam)}` : '/signup';

  return (
    <div
      data-testid="login-screen"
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
            Log in to your account
          </h1>
          <p className="text-xs sm:text-sm text-theme-text-muted">
            Enter your credentials to access your projects.
          </p>
        </div>

        {/* Card Form */}
        <Card
          data-testid="login-card"
          className="p-6 sm:p-8 space-y-5 bg-theme-surface border border-theme-border shadow-sm rounded-2xl"
        >
          {errorMessage && (
            <div
              role="alert"
              data-testid="login-error-alert"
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
                htmlFor="login-username"
                className="block text-xs font-medium text-theme-text"
              >
                Username
              </label>
              <input
                ref={usernameInputRef}
                id="login-username"
                data-testid="login-username-input"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-theme-border bg-theme-bg text-theme-text placeholder:text-theme-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
              />
            </div>

            {/* Password Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-theme-text"
                >
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  data-testid="login-forgot-password-link"
                  className="text-xs text-forest dark:text-lime hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  ref={passwordInputRef}
                  id="login-password"
                  data-testid="login-password-input"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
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

            {/* Submit Button */}
            <div className="pt-2">
              <Button
                type="submit"
                variant="primary"
                size="md"
                data-testid="login-submit-button"
                disabled={isSubmitting || !username.trim() || !password}
                className="w-full font-heading font-medium justify-center py-2.5"
              >
                {isSubmitting ? 'Logging in...' : 'Log in'}
              </Button>
            </div>

            {/* Password Reset Guidance (Decision 4) */}
            <p className="text-xs text-theme-text-muted text-center pt-1" data-testid="login-password-note">
              Forgot your password? Reset it by email. If your account has no email, ask the administrator.
            </p>
          </form>

          {/* Link to Signup */}
          <div className="border-t border-theme-border/60 pt-4 text-center text-xs text-theme-text-muted">
            <span>Don't have an account? </span>
            <Link
              to={signupLink}
              className="font-medium text-forest dark:text-lime hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
            >
              Sign up
            </Link>
          </div>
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
export default LoginPage;
