package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
class AccountsController {
    private final JdbcClient db;
    private final PasswordEncoder passwords;
    private final JwtEncoder tokens;
    private final String unknownPasswordHash;
    private final AuthenticationLimiter limiter;

    AccountsController(JdbcClient db, PasswordEncoder passwords, JwtEncoder tokens, AuthenticationLimiter limiter) {
        this.db = db;
        this.passwords = passwords;
        this.tokens = tokens;
        this.limiter = limiter;
        this.unknownPasswordHash = passwords.encode(java.util.UUID.randomUUID().toString());
    }

    record Credentials(@NotBlank @Email @Size(max = 254) String email,
                       @NotBlank @Size(min = 12, max = 72) String password) {}
    record Account(long id, String email, String passwordHash, String role) {}
    record Session(String token, String email, String role) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    Session register(@Valid @RequestBody Credentials body, jakarta.servlet.http.HttpServletRequest request) {
        limiter.check(request.getRemoteAddr(), "register");
        validateBytes(body.password());
        String email = body.email().toLowerCase(Locale.ROOT);
        if (email.endsWith("@fulvoryn.example")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use an email outside the demo domain.");
        }
        try {
            db.sql("insert into account (email, password_hash, role) values (?, ?, 'CUSTOMER')")
                .params(email, passwords.encode(body.password())).update();
        } catch (DuplicateKeyException error) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account already uses this email.");
        }
        return issue(find(email));
    }

    @PostMapping("/login")
    Session login(@Valid @RequestBody Credentials body, jakarta.servlet.http.HttpServletRequest request) {
        limiter.check(request.getRemoteAddr(), "login");
        validateBytes(body.password());
        Account account = find(body.email().toLowerCase(Locale.ROOT));
        String hash = account == null ? unknownPasswordHash : account.passwordHash();
        if (!passwords.matches(body.password(), hash) || account == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Incorrect email or password.");
        }
        return issue(account);
    }

    private void validateBytes(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must fit in 72 UTF-8 bytes.");
        }
    }

    private Account find(String email) {
        return db.sql("select id, email, password_hash, role from account where email = ?").param(email)
            .query((rs, index) -> new Account(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4)))
            .optional().orElse(null);
    }

    private Session issue(Account account) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().issuer(SecurityConfiguration.ISSUER).subject(Long.toString(account.id()))
            .issuedAt(now).expiresAt(now.plusSeconds(1200)).claim("role", account.role()).build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        return new Session(tokens.encode(JwtEncoderParameters.from(header, claims)).getTokenValue(),
                           account.email(), account.role());
    }
}

@Configuration
class DemoAccounts {
    @Bean
    ApplicationRunner seedDemoAccounts(JdbcClient db, PasswordEncoder encoder,
                                       @Value("${FULVORYN_DEMO_PASSWORD:}") String password) {
        return args -> {
            if (password.isBlank()) return;
            if (password.length() < 12 || password.getBytes(StandardCharsets.UTF_8).length > 72) {
                throw new IllegalArgumentException("Demo password must be 12 to 72 UTF-8 bytes.");
            }
            String hash = encoder.encode(password);
            seed(db, "shopper@fulvoryn.example", "CUSTOMER", hash);
            seed(db, "warehouse@fulvoryn.example", "WAREHOUSE_MANAGER", hash);
            seed(db, "operations@fulvoryn.example", "OPERATIONS_MANAGER", hash);
            seed(db, "admin@fulvoryn.example", "ADMIN", hash);
            db.sql("""
                insert into warehouse_assignment (account_id, warehouse_id)
                select id, 4 from account where email = 'warehouse@fulvoryn.example' and role = 'WAREHOUSE_MANAGER'
                on duplicate key update warehouse_id = 4
                """).update();
        };
    }

    private void seed(JdbcClient db, String email, String role, String hash) {
        db.sql("""
            insert into account (email, password_hash, role) values (?, ?, ?)
            on duplicate key update id = id
            """).params(email, hash, role).update();
    }
}
