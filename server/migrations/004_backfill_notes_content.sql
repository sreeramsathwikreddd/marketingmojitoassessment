-- Backfill notes.content for rows migrated by 003 (which copied only when content was NOT NULL).
UPDATE notes SET content = body WHERE content IS NULL;
