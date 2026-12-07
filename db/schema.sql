CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS applications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company     text NOT NULL CHECK (length(company) BETWEEN 1 AND 120),
  role        text NOT NULL CHECK (length(role) BETWEEN 1 AND 160),
  status      text NOT NULL DEFAULT 'saved'
              CHECK (status IN ('saved','applied','screening','interview','offer','rejected')),
  applied_on  date,
  url         text CHECK (url IS NULL OR url ~* '^https?://'),
  notes       text NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS applications_status_created_idx ON applications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS applications_created_idx ON applications (created_at DESC);
