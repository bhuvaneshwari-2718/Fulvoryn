CREATE TABLE login_session (
    id CHAR(36) PRIMARY KEY,
    account_id BIGINT NOT NULL,
    expires_at TIMESTAMP(6) NOT NULL,
    revoked_at TIMESTAMP(6),
    FOREIGN KEY (account_id) REFERENCES account(id),
    INDEX login_session_expiry (expires_at)
);

CREATE TABLE refresh_credential (
    digest CHAR(64) PRIMARY KEY,
    session_id CHAR(36) NOT NULL,
    used_at TIMESTAMP(6),
    FOREIGN KEY (session_id) REFERENCES login_session(id) ON DELETE CASCADE
);
