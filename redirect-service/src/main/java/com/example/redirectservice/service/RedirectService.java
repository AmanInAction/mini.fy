package com.example.redirectservice.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import java.time.Duration;
import java.util.Map;

@Service
public class RedirectService {

    private final StringRedisTemplate redis;
    private final RestClient restClient;

    public RedirectService(StringRedisTemplate redis, @Value("${url-service.base-url}") String urlServiceBaseUrl) {
        this.redis = redis;
        this.restClient = RestClient.builder().baseUrl(urlServiceBaseUrl).build();
    }

    public String getLongUrl(String code) {
        // 1. Check Redis first - fast path
        String cached = redis.opsForValue().get("short:" + code);
        if (cached != null) {
            System.out.println("CACHE HIT for: " + code);
            return cached;
        }

        // 2. Cache miss - call url-service
        System.out.println("CACHE MISS for: " + code + " -> calling url-service");
        Map response = restClient.get().uri("/api/v1/urls/{code}", code).retrieve().body(Map.class);

        if (response == null || response.get("longUrl") == null) {
            throw new RuntimeException("URL not found for code: " + code);
        }

        String longUrl = (String) response.get("longUrl");

        // 3. Save to Redis for next time, expire in 1 hour
        redis.opsForValue().set("short:" + code, longUrl, Duration.ofHours(1));

        return longUrl;
    }
}
