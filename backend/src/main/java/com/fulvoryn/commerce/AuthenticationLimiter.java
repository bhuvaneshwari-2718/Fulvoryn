package com.fulvoryn.commerce;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
class AuthenticationLimiter {
    private static final DefaultRedisScript<Long> INCREMENT = new DefaultRedisScript<>("""
        local count = redis.call('INCR', KEYS[1])
        if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
        return count
        """, Long.class);

    private final StringRedisTemplate redis;

    AuthenticationLimiter(StringRedisTemplate redis) {
        this.redis = redis;
    }

    void check(String peer, String action) {
        checkLimit(action + ":" + peer, action.equals("register") ? 12 : 30);
    }

    void checkLogin(String peer, String email) {
        checkLimit("login:" + peer, 60);
        try {
            String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(email.getBytes(StandardCharsets.UTF_8)));
            checkLimit("login-account:" + peer + ":" + digest, 15);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable.",error);
        }
    }

    private void checkLimit(String key, int limit) {
        Long count;
        try {
            count = redis.execute(INCREMENT, List.of("fulvoryn:auth:" + key));
        } catch (DataAccessException error) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Sign-in is temporarily unavailable.");
        }
        if (count == null || count > limit) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Wait a minute before trying again.");
        }
    }
}
