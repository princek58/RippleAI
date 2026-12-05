export interface RenderedTemplate {
  subject: string;
  text: string;
  html: string;
}

export const EMAIL_SUBJECTS = {
  VERIFY_EMAIL: 'Verify your Ripple AI email',
  RESET_PASSWORD: 'Reset your Ripple AI password',
  ACCOUNT_EXISTS: 'Ripple AI account registration attempt',
  EMAIL_CHANGED: 'Your Ripple AI account email was changed',
} as const;

/**
 * Verification email template:
 * - 24 hour expiry text
 * - Honest wording ("If you did not request this, ignore this email")
 * - Product name "Ripple AI" only, no tracking, no images
 */
export function renderVerifyEmailTemplate(options: {
  link: string;
  expiresText?: string;
}): RenderedTemplate {
  const expiresText = options.expiresText || '24 hours';
  const subject = EMAIL_SUBJECTS.VERIFY_EMAIL;

  const text = [
    'Welcome to Ripple AI.',
    '',
    'Please verify your email address by visiting the following link:',
    options.link,
    '',
    `This verification link will expire in ${expiresText}.`,
    '',
    'If you did not request this, please ignore this email.'
  ].join('\n');

  const html = [
    '<!DOCTYPE html>',
    '<html>',
    '<head><meta charset="utf-8"><title>' + subject + '</title></head>',
    '<body style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; line-height: 1.5; color: #111; max-width: 580px; margin: 0 auto; padding: 20px;">',
    '<h2 style="font-size: 20px; font-weight: 600; margin-bottom: 16px;">Welcome to Ripple AI</h2>',
    '<p>Please verify your email address by clicking the link below:</p>',
    '<p style="margin: 24px 0;"><a href="' + options.link + '" style="background: #2563eb; color: #fff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block;">Verify Email</a></p>',
    '<p style="font-size: 13px; color: #555;">Or copy and paste this URL into your browser:<br><span style="word-break: break-all;">' + options.link + '</span></p>',
    '<p style="font-size: 13px; color: #666; margin-top: 24px;">This link will expire in ' + expiresText + '. If you did not request this, please ignore this email.</p>',
    '</body>',
    '</html>'
  ].join('\n');

  return { subject, text, html };
}

/**
 * Password reset email template:
 * - 30 minute expiry text
 * - Honest wording ("If you did not request this, ignore this email")
 * - Product name "Ripple AI" only, no tracking, no images
 */
export function renderResetPasswordTemplate(options: {
  link: string;
  expiresText?: string;
}): RenderedTemplate {
  const expiresText = options.expiresText || '30 minutes';
  const subject = EMAIL_SUBJECTS.RESET_PASSWORD;

  const text = [
    'Ripple AI Password Reset',
    '',
    'A request has been made to reset your Ripple AI account password.',
    'You can set a new password by visiting the following link:',
    options.link,
    '',
    `This password reset link will expire in ${expiresText}.`,
    '',
    'If you did not request a password reset, please ignore this email. Your existing password will remain unchanged.'
  ].join('\n');

  const html = [
    '<!DOCTYPE html>',
    '<html>',
    '<head><meta charset="utf-8"><title>' + subject + '</title></head>',
    '<body style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; line-height: 1.5; color: #111; max-width: 580px; margin: 0 auto; padding: 20px;">',
    '<h2 style="font-size: 20px; font-weight: 600; margin-bottom: 16px;">Ripple AI Password Reset</h2>',
    '<p>A request was made to reset your Ripple AI account password. Click the link below to set a new password:</p>',
    '<p style="margin: 24px 0;"><a href="' + options.link + '" style="background: #2563eb; color: #fff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block;">Reset Password</a></p>',
    '<p style="font-size: 13px; color: #555;">Or copy and paste this URL into your browser:<br><span style="word-break: break-all;">' + options.link + '</span></p>',
    '<p style="font-size: 13px; color: #666; margin-top: 24px;">This link will expire in ' + expiresText + '. If you did not request a password reset, please ignore this email. Your existing password will remain unchanged.</p>',
    '</body>',
    '</html>'
  ].join('\n');

  return { subject, text, html };
}

/**
 * Account already exists email template:
 * - Sent when an unauthenticated user submits signup with an already registered email.
 * - Prevents account enumeration while notifying the actual owner.
 */
export function renderAccountAlreadyExistsTemplate(options?: {
  loginUrl?: string;
}): RenderedTemplate {
  const subject = EMAIL_SUBJECTS.ACCOUNT_EXISTS;

  const text = [
    'Ripple AI Account Notice',
    '',
    'Someone attempted to register a new Ripple AI account using this email address.',
    'An account with this email address already exists.',
    '',
    'If this was you, you can log in to your existing account or use the password reset form if you forgot your credentials.',
    '',
    'If you did not request this, please ignore this email. Your account is secure.'
  ].join('\n');

  const html = [
    '<!DOCTYPE html>',
    '<html>',
    '<head><meta charset="utf-8"><title>' + subject + '</title></head>',
    '<body style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; line-height: 1.5; color: #111; max-width: 580px; margin: 0 auto; padding: 20px;">',
    '<h2 style="font-size: 20px; font-weight: 600; margin-bottom: 16px;">Ripple AI Account Notice</h2>',
    '<p>Someone attempted to register a new Ripple AI account using this email address. An account with this email address already exists.</p>',
    '<p>If this was you, you can log in to your existing account or reset your password if needed.</p>',
    '<p style="font-size: 13px; color: #666; margin-top: 24px;">If you did not request this, please ignore this email. Your account remains secure.</p>',
    '</body>',
    '</html>'
  ].join('\n');

  return { subject, text, html };
}

/**
 * Email changed notice template:
 * - Sent to the OLD address when a user changes their email address (if old email was verified).
 * - Plain text + minimal HTML, no links, no person names, honest wording.
 * - Product name "Ripple AI" only.
 */
export function renderEmailChangedTemplate(options?: {
  supportEmail?: string;
}): RenderedTemplate {
  const subject = EMAIL_SUBJECTS.EMAIL_CHANGED;

  const text = [
    'Your Ripple AI account email was recently changed.',
    '',
    'If this was not you, contact the administrator.'
  ].join('\n');

  const html = [
    '<!DOCTYPE html>',
    '<html>',
    '<head><meta charset="utf-8"><title>' + subject + '</title></head>',
    '<body style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; line-height: 1.5; color: #111; max-width: 580px; margin: 0 auto; padding: 20px;">',
    '<h2 style="font-size: 20px; font-weight: 600; margin-bottom: 16px;">Ripple AI Account Notification</h2>',
    '<p>Your Ripple AI account email was recently changed.</p>',
    '<p style="font-size: 13px; color: #666; margin-top: 24px;">If this was not you, contact the administrator.</p>',
    '</body>',
    '</html>'
  ].join('\n');

  return { subject, text, html };
}
