-- Migration: Add Multi-User Support Tables
-- Purpose: Foundational schema for multi-user deployments and account lifecycle management
-- Version: 2026.4.1
-- Date: 2025-01-23

-- ──────────────────────────────────────────────────────────────────────────────
-- Users — Account identity and authentication
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  global_role TEXT NOT NULL DEFAULT 'member', -- admin|owner|member|guest
  telemetry_enabled INTEGER NOT NULL DEFAULT 0,
  data_exported_at TEXT,
  deleted_at TEXT, -- soft delete marker
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- ──────────────────────────────────────────────────────────────────────────────
-- Organizations — Teams and households
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL DEFAULT 'free', -- free|pro|enterprise
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_organizations_owner_id ON organizations(owner_id);
CREATE INDEX idx_organizations_slug ON organizations(slug);

-- ──────────────────────────────────────────────────────────────────────────────
-- Organization Memberships
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS org_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'member', -- owner|admin|member
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  invited_by INTEGER,
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(org_id, user_id)
);

CREATE INDEX idx_org_users_org_id ON org_users(org_id);
CREATE INDEX idx_org_users_user_id ON org_users(user_id);

-- ──────────────────────────────────────────────────────────────────────────────
-- Entitlement Plans — Feature flags and subscription tiers
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS entitlement_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER,
  user_id INTEGER,
  tier TEXT NOT NULL DEFAULT 'free', -- free|pro|enterprise
  features_json TEXT NOT NULL DEFAULT '["core.gardens","core.tasks"]',
  expires_at TEXT,
  renewal_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_entitlement_plans_org_id ON entitlement_plans(org_id);
CREATE INDEX idx_entitlement_plans_user_id ON entitlement_plans(user_id);
CREATE INDEX idx_entitlement_plans_tier ON entitlement_plans(tier);

-- ──────────────────────────────────────────────────────────────────────────────
-- Backward Compatibility: Create default user for existing single-user deployments
-- ──────────────────────────────────────────────────────────────────────────────
INSERT OR IGNORE INTO users (id, email, display_name, global_role)
VALUES (1, 'admin@local', 'Administrator', 'admin');

INSERT OR IGNORE INTO entitlement_plans (user_id, tier)
VALUES (1, 'pro');
