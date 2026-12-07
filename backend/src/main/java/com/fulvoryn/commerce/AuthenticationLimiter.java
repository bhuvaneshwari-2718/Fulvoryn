package com.fulvoryn.commerce;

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
        Long count;
        try {
            count = redis.execute(INCREMENT, List.of("fulvoryn:auth:" + action + ":" + peer));
        } catch (DataAccessException error) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Sign-in is temporarily unavailable.");
        }
        if (count == null || count > (action.equals("register") ? 12 : 30)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Wait a minute before trying again.");
        }
    }
}
