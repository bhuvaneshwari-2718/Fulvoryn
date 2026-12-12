package com.fulvoryn.documentation;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class ApiDocumentation {
    private static final String BEARER = "bearerJwt";

    @Bean
    OpenAPI fulvorynApi() {
        return new OpenAPI().info(new Info().title("Fulvoryn API").version("1")
            .description("Customer checkout, warehouse fulfilment, operations, administration and allocation simulation."))
            .components(new Components().addSecuritySchemes(BEARER,
                new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")));
    }

    @Bean
    OpenApiCustomizer securedOperations() {
        return api -> api.getPaths().forEach((path, item) -> {
            String role = requiredRole(path);
            if (role == null) return;
            item.readOperations().forEach(operation -> {
                operation.addSecurityItem(new SecurityRequirement().addList(BEARER));
                operation.getResponses().addApiResponse("401",
                    new ApiResponse().description("Missing, expired, or revoked bearer token."));
                if (!role.isEmpty()) {
                    operation.getResponses().addApiResponse("403",
                        new ApiResponse().description("Requires the " + role + " role."));
                }
            });
        });
    }

    private String requiredRole(String path) {
        if (path.startsWith("/api/shop/")) return "CUSTOMER";
        if (path.startsWith("/api/warehouse/")) return "WAREHOUSE_MANAGER";
        if (path.startsWith("/api/operations/")) return "OPERATIONS_MANAGER";
        if (path.startsWith("/api/admin/")) return "ADMIN";
        if (path.equals("/api/auth/logout")) return "";
        return null;
    }
}
