CREATE SEQUENCE IF NOT EXISTS display_id_seq START WITH 1;

CREATE TABLE users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    display_id VARCHAR(60) UNIQUE NOT NULL DEFAULT ('u' || nextval('display_id_seq')::text),
    name VARCHAR(60) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    auth_hash CHAR(60),
    profile_avatar TEXT,
    session_last_seq INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN NOT NULL
);

CREATE TABLE pgp_profile (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL
);

CREATE TABLE session (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seq INTEGER NOT NULL,
    alpha_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    beta_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_last_seq INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CHECK(alpha_id < beta_id),
    UNIQUE(alpha_id, beta_id)
);

CREATE TABLE message (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seq INTEGER NOT NULL,
    session_id BIGINT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
    sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    profile VARCHAR(15) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tokens (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    family_id bigint,
    is_revoked BOOLEAN NOT NULL DEFAULT false,
    hash bytea NOT NULL,
    user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expiry timestamp(0) with time zone NOT NULL,
    scope text NOT NULL,
    type text NOT NULL
);