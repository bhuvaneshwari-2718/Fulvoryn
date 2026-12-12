package com.fulvoryn.commerce;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.OctetSequenceKey;
import com.nimbusds.jwt.SignedJWT;
import java.security.SecureRandom;
import java.text.ParseException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

record SigningKeys(String activeId, OctetSequenceKey active, Map<String, JwtDecoder> verifiers) {
    static SigningKeys parse(String active, String configured) {
        if (configured.isBlank()) {
            byte[] bytes = new byte[32];
            new SecureRandom().nextBytes(bytes);
            configured = active + ":" + Base64.getEncoder().encodeToString(bytes);
        }
        var signers = new LinkedHashMap<String,OctetSequenceKey>();
        var validators = new LinkedHashMap<String,JwtDecoder>();
        for (String item : configured.split(",", -1)) {
            String[] parts = item.split(":",2);
            if (parts.length != 2 || !parts[0].matches("[A-Za-z0-9_-]{1,32}")) {
                throw new IllegalArgumentException("Invalid signing-key entry format.");
            }
            byte[] bytes;
            try {
                bytes = Base64.getDecoder().decode(parts[1]);
            } catch (IllegalArgumentException error) {
                throw new IllegalArgumentException("Signing-key material must be Base64.");
            }
            String id = parts[0];
            if (bytes.length < 32 || signers.containsKey(id)) {
                throw new IllegalArgumentException("JWT signing keys must be unique and at least 32 bytes.");
            }
            signers.put(id,new OctetSequenceKey.Builder(bytes).keyID(id).keyUse(KeyUse.SIGNATURE)
                .algorithm(JWSAlgorithm.HS256).build());
            var verifier = NimbusJwtDecoder.withSecretKey(new SecretKeySpec(bytes,"HmacSHA256")).build();
            verifier.setJwtValidator(JwtValidators.createDefaultWithIssuer(SecurityConfiguration.ISSUER));
            validators.put(id,verifier);
        }
        if (!signers.containsKey(active)) throw new IllegalArgumentException("Active signing-key ID is missing.");
        return new SigningKeys(active,signers.get(active),Map.copyOf(validators));
    }

    JwtDecoder selectVerifier() {
        return token -> {
            try {
                String kid = SignedJWT.parse(token).getHeader().getKeyID();
                JwtDecoder verifier = kid == null ? null : verifiers.get(kid);
                if (verifier == null) throw new BadJwtException("Unknown signing-key ID.");
                return verifier.decode(token);
            } catch (ParseException error) {
                throw new BadJwtException("Invalid bearer token.");
            }
        };
    }
}
