CREATE UNIQUE INDEX IF NOT EXISTS usage_logs_unique ON usage_logs (user_id, domain, date);
ALTER TABLE usage_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE tracked_sites DISABLE ROW LEVEL SECURITY;
