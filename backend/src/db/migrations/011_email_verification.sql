-- Migration 011: Email Verification and Password Reset Tokens
-- Add email and email_verified_at to users table
ALTER TABLE users ADD COLUMN email TEXT NULL;
ALTER TABLE users ADD COLUMN email_verified_at TEXT NULL;

-- Case-insensitive unique partial index on users.email
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_nocase ON users (email COLLATE NOCASE) WHERE email IS NOT NULL;

-- Table for email verification and password reset tokens
CREATE TABLE IF NOT EXISTS email_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('verify', 'reset')),
  token_hash TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT NULL,
  requested_ip TEXT NULL,
  email_at_issue TEXT NULL
);

-- Query performance indexes on email_tokens
CREATE INDEX IF NOT EXISTS idx_email_tokens_user_kind ON email_tokens (user_id, kind);
CREATE INDEX IF NOT EXISTS idx_email_tokens_expires_at ON email_tokens (expires_at);
