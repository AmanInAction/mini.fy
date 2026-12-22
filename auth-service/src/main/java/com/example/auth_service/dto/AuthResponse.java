package com.example.auth_service.dto;
import java.util.UUID;

public record AuthResponse(
    UUID userId,
    String email,
    String accessToken,
    String tokenType
) {
}
