DROP INDEX IF EXISTS tokens_expiry_idx;
DROP INDEX IF EXISTS tokens_user_id_idx;
DROP INDEX IF EXISTS tokens_family_id_idx;
DROP INDEX IF EXISTS tokens_hash_key;

ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_family_id_positive;

-- family_id backfill is irreversible: the original rows had no family information.
