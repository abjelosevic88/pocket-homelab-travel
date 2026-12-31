-- Existing entries must keep their literal punctuation and line breaks.
ALTER TABLE journal ADD COLUMN markdown INTEGER NOT NULL DEFAULT 0;
