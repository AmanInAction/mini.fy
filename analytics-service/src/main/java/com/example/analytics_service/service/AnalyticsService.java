package com.example.analytics_service.service;

import com.example.analytics_service.model.UrlAnalytics;
import com.example.analytics_service.repository.UrlAnalyticsRepository;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AnalyticsService {

    private final UrlAnalyticsRepository repo;

    public AnalyticsService(UrlAnalyticsRepository repo) {
        this.repo = repo;
    }

    @KafkaListener(topics = "url-clicked", groupId = "analytics-group")
    @Transactional
    public void handleClick(String code) {
        System.out.println("KAFKA RECEIVED CLICK for: " + code);
        UrlAnalytics analytics = repo.findById(code).orElseGet(() -> new UrlAnalytics(code));
        analytics.increment();
        repo.save(analytics);
        System.out.println("New count for " + code + " = " + analytics.getClickCount());
    }

    public long getClickCount(String code) {
        return repo.findById(code).map(UrlAnalytics::getClickCount).orElse(0L);
    }
}