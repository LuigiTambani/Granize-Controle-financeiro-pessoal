-- Existing records remain uncategorized; never infer labels from descriptions.
ALTER TABLE granize.transactions ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT '';
