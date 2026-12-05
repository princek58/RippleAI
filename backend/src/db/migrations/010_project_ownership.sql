-- Migration 010: Project Ownership and Per-User Scoping
-- Add owner_id and is_public to projects
ALTER TABLE projects ADD COLUMN owner_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_is_public ON projects(is_public);

-- Add user_id to project_chat_messages for per-user chat isolation on shared/public projects
ALTER TABLE project_chat_messages ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_project_chat_messages_user_id ON project_chat_messages(user_id);
