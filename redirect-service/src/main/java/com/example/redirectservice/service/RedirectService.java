package com.example.redirectservice.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.web.client.RestClient;
import java.time.Duration;
import java.util.Map;

@Service
public class RedirectService {

    private final StringRedisTemplate redis;
    private final RestClient restClient;
    private final KafkaTemplate<String, String> kafkaTemplate;

    public RedirectService(StringRedisTemplate redis, @Value("${url-service.base-url}") String urlServiceBaseUrl,
            KafkaTemplate<String, String> kafkaTemplate) {
        this.redis = redis;
        this.restClient = RestClient.builder().baseUrl(urlServiceBaseUrl).build();
        this.kafkaTemplate = kafkaTemplate;
    }

    public String getLongUrl(String code) {
        String longUrl = redis.opsForValue().get("short:" + code);
        if (longUrl != null) {
            System.out.println("CACHE HIT for: " + code);
        } else {
            System.out.println("CACHE MISS for: " + code + " -> calling url-service");
            Map response = restClient.get().uri("/api/v1/urls/{code}", code).retrieve().body(Map.class);

            if (response == null || response.get("longUrl") == null) {
                throw new RuntimeException("URL not found for code: " + code);
            }

            longUrl = (String) response.get("longUrl");

            redis.opsForValue().set("short:" + code, longUrl, Duration.ofHours(1));
        }

        kafkaTemplate.send("url-clicked", code);
        System.out.println("Sent click event to Kafka for: " + code);
        return longUrl;
    }
}
