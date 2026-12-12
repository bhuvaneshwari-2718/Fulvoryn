package com.fulvoryn.commerce;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

class SigningKeysTest {
    @Test
    void rotationAcceptsTokensForRetainedKeysAndRejectsRetiredKeys() {
        String old = key("old", (byte) 1);
        String next = key("next", (byte) 2);
        String oldToken = issue(SigningKeys.parse("old", old));
        var rotated = SigningKeys.parse("next", old + "," + next);
        assertThat(rotated.selectVerifier().decode(oldToken).getHeaders()).containsEntry("kid", "old");
        assertThat(rotated.selectVerifier().decode(issue(rotated)).getHeaders()).containsEntry("kid", "next");
        assertThatThrownBy(() -> SigningKeys.parse("next", next).selectVerifier().decode(oldToken))
            .isInstanceOf(BadJwtException.class);
    }

    @Test
    void rejectsMissingActiveKeyAndInvalidMaterial() {
        assertThatThrownBy(() -> SigningKeys.parse("active", key("retired", (byte) 1)))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SigningKeys.parse("active", "active:c2hvcnQ="))
            .isInstanceOf(IllegalArgumentException.class);
    }

    private static String key(String id, byte marker) {
        byte[] bytes = new byte[32];
        Arrays.fill(bytes,marker);
        return id + ":" + Base64.getEncoder().encodeToString(bytes);
    }

    private static String issue(SigningKeys keys) {
        var encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(keys.active())));
        var header = JwsHeader.with(MacAlgorithm.HS256).keyId(keys.activeId()).build();
        var claims = JwtClaimsSet.builder().issuer(SecurityConfiguration.ISSUER).subject("1")
            .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60)).build();
        return encoder.encode(JwtEncoderParameters.from(header,claims)).getTokenValue();
    }
}
