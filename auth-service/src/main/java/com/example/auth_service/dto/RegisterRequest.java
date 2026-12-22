package com.example.auth_service.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterRequest(

        @NotBlank(message = "Email is required") @Email(message = "Email should be valid") @Size(max = 254, message = "Email should not exceed 254 characters") String email,

        @NotBlank(message = "Password is required") @Size(min = 8, message = "Password should be at least 8 characters long") String password

) {
}