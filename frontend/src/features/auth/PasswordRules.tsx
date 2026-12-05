import React from 'react';
import { Check, Circle } from 'lucide-react';

export interface PasswordRulesProps {
  password: string;
  usernameClean?: string;
  confirmPassword?: string;
  showUsernameRule?: boolean;
  showConfirmRule?: boolean;
  testId?: string;
}

export const PasswordRules: React.FC<PasswordRulesProps> = ({
  password,
  usernameClean,
  confirmPassword,
  showUsernameRule = true,
  showConfirmRule = false,
  testId,
}) => {
  const hasMinLength = password.length >= 10 && password.length <= 128;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const isDifferentFromUsername = !usernameClean || password.toLowerCase() !== usernameClean.toLowerCase();
  const passwordsMatch = confirmPassword !== undefined && confirmPassword.length > 0 && password === confirmPassword;

  return (
    <div
      data-testid={testId || "password-rules-checklist"}
      className="p-3 rounded-xl bg-theme-bg border border-theme-border space-y-1.5 text-xs"
    >
      <div data-testid="password-rules-checklist" className="sr-only" aria-hidden="true" />
      <div className="font-medium text-theme-text text-xs uppercase tracking-wider mb-1">
        Password requirements
      </div>
      <div data-testid="rule-length" className={`flex items-center gap-2 ${hasMinLength ? 'text-forest dark:text-lime' : 'text-theme-text-muted'}`}>
        {hasMinLength ? (
          <Check className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
        ) : (
          <Circle className="w-3 h-3 text-theme-text-muted shrink-0" aria-hidden="true" />
        )}
        <span className={hasMinLength ? 'text-theme-text font-medium' : ''}>
          10 to 128 characters
        </span>
      </div>
      <div data-testid="rule-letter" className={`flex items-center gap-2 ${hasLetter ? 'text-forest dark:text-lime' : 'text-theme-text-muted'}`}>
        {hasLetter ? (
          <Check className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
        ) : (
          <Circle className="w-3 h-3 text-theme-text-muted shrink-0" aria-hidden="true" />
        )}
        <span className={hasLetter ? 'text-theme-text font-medium' : ''}>
          At least one letter
        </span>
      </div>
      <div data-testid="rule-digit" className={`flex items-center gap-2 ${hasDigit ? 'text-forest dark:text-lime' : 'text-theme-text-muted'}`}>
        {hasDigit ? (
          <Check className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
        ) : (
          <Circle className="w-3 h-3 text-theme-text-muted shrink-0" aria-hidden="true" />
        )}
        <span className={hasDigit ? 'text-theme-text font-medium' : ''}>
          At least one digit
        </span>
      </div>
      {showUsernameRule && usernameClean && (
        <div data-testid="rule-username" className={`flex items-center gap-2 ${isDifferentFromUsername ? 'text-forest dark:text-lime' : 'text-theme-text-muted'}`}>
          {isDifferentFromUsername ? (
            <Check className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
          ) : (
            <Circle className="w-3 h-3 text-theme-text-muted shrink-0" aria-hidden="true" />
          )}
          <span className={isDifferentFromUsername ? 'text-theme-text font-medium' : ''}>
            Cannot equal username
          </span>
        </div>
      )}
      {showConfirmRule && confirmPassword !== undefined && (
        <div data-testid="rule-match" className={`flex items-center gap-2 ${passwordsMatch ? 'text-forest dark:text-lime' : 'text-theme-text-muted'}`}>
          {passwordsMatch ? (
            <Check className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
          ) : (
            <Circle className="w-3 h-3 text-theme-text-muted shrink-0" aria-hidden="true" />
          )}
          <span className={passwordsMatch ? 'text-theme-text font-medium' : ''}>
            Passwords match
          </span>
        </div>
      )}
    </div>
  );
};
