-- 0002_subscription_frequency_once.sql
-- Adds a one-time frequency for purchases that do not renew.
-- Keep this statement alone in the file. Postgres cannot use a new enum value
-- in the same transaction that adds it.

ALTER TYPE subscription_frequency ADD VALUE IF NOT EXISTS 'once';
