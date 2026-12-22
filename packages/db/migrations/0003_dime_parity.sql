-- Dime parity: time frames, display preferences, budgets, categories, recurring intervals,
-- debts, quick add templates and reminder preferences.

-- Time frames and display preferences
ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS first_weekday SMALLINT NOT NULL DEFAULT 1 CHECK (first_weekday BETWEEN 0 AND 6),
    ADD COLUMN IF NOT EXISTS first_day_of_month SMALLINT NOT NULL DEFAULT 1 CHECK (first_day_of_month BETWEEN 1 AND 28 OR first_day_of_month = 31),
    ADD COLUMN IF NOT EXISTS show_cents BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS show_sign BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS privacy_mode BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS number_entry VARCHAR(20) NOT NULL DEFAULT 'standard' CHECK (number_entry IN ('standard', 'pre-dotted')),
    ADD COLUMN IF NOT EXISTS calculator_enabled BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS income_tracking BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS note_suggestions BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS daily_check_in BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS daily_check_in_hour SMALLINT NOT NULL DEFAULT 20 CHECK (daily_check_in_hour BETWEEN 0 AND 23),
    ADD COLUMN IF NOT EXISTS upcoming_charge_days SMALLINT NOT NULL DEFAULT 3 CHECK (upcoming_charge_days BETWEEN 0 AND 7),
    ADD COLUMN IF NOT EXISTS goal_reminder_day SMALLINT CHECK (goal_reminder_day BETWEEN 1 AND 28);

-- Category ordering
ALTER TABLE categories
    ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

-- Every N days, weeks or months
ALTER TABLE subscriptions
    ADD COLUMN IF NOT EXISTS interval_count INTEGER NOT NULL DEFAULT 1 CHECK (interval_count BETWEEN 1 AND 30);

-- Debts and goal pacing
ALTER TABLE goals
    ADD COLUMN IF NOT EXISTS kind VARCHAR(20) NOT NULL DEFAULT 'savings' CHECK (kind IN ('savings', 'debt')),
    ADD COLUMN IF NOT EXISTS interest_rate DECIMAL(8, 4),
    ADD COLUMN IF NOT EXISTS monthly_amount DECIMAL(20, 4),
    ADD COLUMN IF NOT EXISTS paused BOOLEAN NOT NULL DEFAULT false;

-- Budgets. A null category_id is the overall budget.
CREATE TYPE budget_period AS ENUM ('day', 'week', 'month', 'year');

CREATE TABLE IF NOT EXISTS budgets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
    amount DECIMAL(20, 4) NOT NULL CHECK (amount >= 0),
    currency VARCHAR(3) NOT NULL,
    period budget_period NOT NULL DEFAULT 'month',
    reset_anchor DATE NOT NULL DEFAULT CURRENT_DATE,
    account_ids UUID[],
    rollover_enabled BOOLEAN NOT NULL DEFAULT false,
    rollover_balance DECIMAL(20, 4) NOT NULL DEFAULT 0,
    rollover_anchor DATE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_budgets_user_id ON budgets(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_user_overall ON budgets(user_id) WHERE category_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_user_category ON budgets(user_id, category_id) WHERE category_id IS NOT NULL;

DROP TRIGGER IF EXISTS update_budgets_updated_at ON budgets;
CREATE TRIGGER update_budgets_updated_at BEFORE UPDATE ON budgets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Quick Add templates, at most four per user (enforced by the API)
CREATE TABLE IF NOT EXISTS quick_add_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    type transaction_type NOT NULL DEFAULT 'expense',
    amount DECIMAL(20, 4) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL,
    note TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quick_add_templates_user_id ON quick_add_templates(user_id);

DROP TRIGGER IF EXISTS update_quick_add_templates_updated_at ON quick_add_templates;
CREATE TRIGGER update_quick_add_templates_updated_at BEFORE UPDATE ON quick_add_templates
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Live sync for the new tables
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'electric_publication') THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'electric_publication' AND tablename = 'budgets'
        ) THEN
            ALTER PUBLICATION electric_publication ADD TABLE budgets;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'electric_publication' AND tablename = 'quick_add_templates'
        ) THEN
            ALTER PUBLICATION electric_publication ADD TABLE quick_add_templates;
        END IF;
    END IF;
END $$;
