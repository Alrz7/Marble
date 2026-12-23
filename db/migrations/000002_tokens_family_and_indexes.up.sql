-- Legacy rows predate family tracking and carry family_id 0 or NULL.
-- A family_id of 0 would make RevokeFamily(0) revoke every user's legacy tokens.
UPDATE tokens
SET family_id = id
WHERE scope = 'AuthenticationToken' AND (family_id IS NULL OR family_id = 0);

ALTER TABLE tokens
    ADD CONSTRAINT tokens_family_id_positive CHECK (family_id IS NULL OR family_id > 0);

CREATE UNIQUE INDEX IF NOT EXISTS tokens_hash_key ON tokens (hash);
CREATE INDEX IF NOT EXISTS tokens_family_id_idx ON tokens (family_id);
CREATE INDEX IF NOT EXISTS tokens_user_id_idx ON tokens (user_id);
CREATE INDEX IF NOT EXISTS tokens_expiry_idx ON tokens (expiry);
