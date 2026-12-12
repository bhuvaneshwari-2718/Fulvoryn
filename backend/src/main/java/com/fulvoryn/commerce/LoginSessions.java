package com.fulvoryn.commerce;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class LoginSessions {
    record Grant(String sessionId, long accountId, String email, String role, Instant expiresAt, String refreshToken) {}
    private record Session(String id, long accountId, String email, String role, Instant expiresAt) {}

    private final JdbcClient db;
    private final SecureRandom random = new SecureRandom();

    LoginSessions(JdbcClient db) {
        this.db = db;
    }

    @Transactional
    Grant open(long account) {
        var session = db.sql("select email,role from account where id=? and enabled=true for update")
            .param(account).query((rs,row) -> new Session(UUID.randomUUID().toString(),account,rs.getString(1),
                rs.getString(2),Instant.now().plus(7,ChronoUnit.DAYS))).optional()
            .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.UNAUTHORIZED,"Account is unavailable."));

        db.sql("insert into login_session (id,account_id,expires_at) values (?,?,?)")
            .params(session.id(),account,Timestamp.from(session.expiresAt())).update();
        return grant(session);
    }

    @Transactional
    Optional<Grant> rotate(String refreshToken) {
        String digest = digest(refreshToken);
        var sessionId = db.sql("select session_id from refresh_credential where digest=?")
            .param(digest).query(String.class).optional();
        if (sessionId.isEmpty()) return Optional.empty();
        var session = db.sql("""
            select s.id,a.id,a.email,a.role,s.expires_at from login_session s
            join account a on a.id=s.account_id and a.enabled=true where s.id=? and s.revoked_at is null
            and s.expires_at>current_timestamp(6) for update of s
            """).param(sessionId.get()).query((rs,row) ->
                new Session(rs.getString(1),rs.getLong(2),rs.getString(3),rs.getString(4),rs.getTimestamp(5).toInstant()))
            .optional();
        if (session.isEmpty()) return Optional.empty();
        int consumed = db.sql("update refresh_credential set used_at=current_timestamp(6) where digest=? and used_at is null")
            .param(digest).update();
        if (consumed == 0) {
            revoke(session.get().id(),session.get().accountId());
            return Optional.empty();
        }
        return Optional.of(grant(session.get()));
    }

    void revoke(String sessionId, long account) {
        db.sql("update login_session set revoked_at=current_timestamp(6) where id=? and account_id=? and revoked_at is null")
            .params(sessionId,account).update();
    }

    boolean active(String sessionId, String subject) {
        return db.sql("""
            select count(*) from login_session s join account a on a.id=s.account_id and a.enabled=true
            where s.id=? and s.account_id=? and s.revoked_at is null and s.expires_at>current_timestamp(6)
            """).params(sessionId,Long.parseLong(subject)).query(Integer.class).single() == 1;
    }

    @Scheduled(fixedDelay = 3600000)
    void removeExpiredSessions() {
        db.sql("delete from login_session where expires_at<=current_timestamp(6)").update();
    }

    private Grant grant(Session session) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        db.sql("insert into refresh_credential (digest,session_id) values (?,?)").params(digest(token),session.id()).update();
        return new Grant(session.id(),session.accountId(),session.email(),session.role(),session.expiresAt(),token);
    }

    private static String digest(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable",error);
        }
    }
}
