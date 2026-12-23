export const SCHEMA_VERSION = 1;

// Idempotent schema. Every statement can be re-run safely so a missing table
// in an old/partial IndexedDB database gets repaired without wiping users.
export const MG1 = `
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id BLOB NOT NULL,
    display_id BLOB NOT NULL,
    hmac_display_id BLOB NOT NULL,
    name BLOB NOT NULL,
    email BLOB NOT NULL,
    auth_method TEXT NOT NULL,
    encrypted_master_key BLOB NOT NULL,
    master_salt BLOB NOT NULL,
    hmac_salt BLOB NOT NULL,
    server_url BLOB NOT NULL,
    user_settings BLOB NOT NULL,
    profile_avatar BLOB
);

CREATE TABLE IF NOT EXISTS pgp_profile (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    private_key BLOB NOT NULL,
    public_key BLOB NOT NULL,
    revocation_certificate BLOB NOT NULL
);

CREATE TABLE IF NOT EXISTS audience (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id BLOB NOT NULL,
    display_id BLOB NOT NULL,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name BLOB NOT NULL,
    public_key BLOB NOT NULL,
    profile_avatar BLOB
);

CREATE TABLE IF NOT EXISTS session (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seq INTEGER NOT NULL,
    session_id BLOB NOT NULL,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    audience_id INTEGER NOT NULL UNIQUE REFERENCES audience(id) ON DELETE CASCADE,
    message_sequence INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS message (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seq INTEGER NOT NULL,
    session_id INTEGER NOT NULL REFERENCES session(id) ON DELETE CASCADE,
    content BLOB NOT NULL,
    profile BLOB NOT NULL,
    sender_id BLOB NOT NULL,
    timestamp BLOB NOT NULL,
    status BLOB NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
    token BLOB NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expiry BLOB NOT NULL,
    scope TEXT NOT NULL,
    type TEXT NOT NULL,
    UNIQUE(user_id, scope, type)
);

INSERT OR IGNORE INTO app_settings (key, value) VALUES ('active_user_id', -1);
`;
