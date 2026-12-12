package com.example.redirectservice.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import java.time.Duration;
import java.util.Map;

@Service
public class RedirectService {

    private final StringRedisTemplate redis;
    private final RestClient restClient;
    private final KafkaTemplate<String, String> kafkaTemplate;
    private final boolean cacheEnabled;

    @Autowired
    public RedirectService(
            StringRedisTemplate redis,
            @Value("${url-service.base-url}") String urlServiceBaseUrl,
            KafkaTemplate<String, String> kafkaTemplate,
            @Value("${redirect-service.cache.enabled:true}") boolean cacheEnabled) {
        this(redis, RestClient.builder().baseUrl(urlServiceBaseUrl).build(), kafkaTemplate, cacheEnabled);
    }

    RedirectService(
            StringRedisTemplate redis,
            RestClient restClient,
            KafkaTemplate<String, String> kafkaTemplate,
            boolean cacheEnabled) {
        this.redis = redis;
        this.restClient = restClient;
        this.kafkaTemplate = kafkaTemplate;
        this.cacheEnabled = cacheEnabled;
    }

    public String getLongUrl(String code) {
        String longUrl = cacheEnabled ? redis.opsForValue().get("short:" + code) : null;
        if (longUrl != null) {
            System.out.println("CACHE HIT for: " + code);
        } else {
            System.out.println((cacheEnabled ? "CACHE MISS for: " : "CACHE DISABLED for: ")
                    + code + " -> calling url-service");
            Map response = restClient.get().uri("/api/v1/urls/{code}", code).retrieve().body(Map.class);

            if (response == null || response.get("longUrl") == null) {
                throw new RuntimeException("URL not found for code: " + code);
            }

            longUrl = (String) response.get("longUrl");

            if (cacheEnabled) {
                redis.opsForValue().set("short:" + code, longUrl, Duration.ofHours(1));
            }
        }

        kafkaTemplate.send("url-clicked", code);
        System.out.println("Sent click event to Kafka for: " + code);
        return longUrl;
    }
}
