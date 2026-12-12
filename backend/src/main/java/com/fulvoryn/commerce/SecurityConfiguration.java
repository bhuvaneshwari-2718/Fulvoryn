package com.fulvoryn.commerce;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfiguration {
    static final String ISSUER = "fulvoryn";

    @Bean
    SigningKeys signingKeys(@Value("${FULVORYN_JWT_ACTIVE_KEY:dev}") String active,
                            @Value("${FULVORYN_JWT_KEYS:}") String keys) {
        return SigningKeys.parse(active,keys);
    }

    @Bean
    JwtEncoder jwtEncoder(SigningKeys keys) {
        return new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(keys.active())));
    }

    @Bean
    JwtDecoder jwtDecoder(SigningKeys keys, ObjectProvider<LoginSessions> sessions) {
        JwtDecoder signature = keys.selectVerifier();
        return token -> {
            var claims = signature.decode(token);
            LoginSessions login = sessions.getIfAvailable();
            String sessionId = claims.getClaimAsString("sid");
            if (login == null || sessionId == null || claims.getSubject() == null
                    || !claims.getSubject().matches("[1-9][0-9]{0,17}") || !login.active(sessionId,claims.getSubject())) {
                throw new BadJwtException("Login session is inactive.");
            }
            return claims;
        };
    }

    @Bean
    PasswordEncoder passwords() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        var authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName("role");
        authorities.setAuthorityPrefix("ROLE_");
        var authentication = new JwtAuthenticationConverter();
        authentication.setJwtGrantedAuthoritiesConverter(authorities);
        // Requests carry bearer tokens in the Authorization header. The API uses no session cookies.
        return http.csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(rules -> rules
                .requestMatchers("/api/lab/**", "/api/health").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/catalog/**", "/api/openapi").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/register", "/api/auth/refresh").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/logout").authenticated()
                .requestMatchers("/api/shop/**").hasRole("CUSTOMER")
                .requestMatchers("/api/warehouse/**").hasRole("WAREHOUSE_MANAGER")
                .requestMatchers("/api/operations/**").hasRole("OPERATIONS_MANAGER")
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .anyRequest().denyAll())
            .oauth2ResourceServer(server -> server.jwt(jwt -> jwt.jwtAuthenticationConverter(authentication)))
            .build();
    }
}
