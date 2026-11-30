package com.example.analytics_service.controller;

import com.example.analytics_service.service.AnalyticsService;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {

    private final AnalyticsService service;

    public AnalyticsController(AnalyticsService service) {
        this.service = service;
    }

    @GetMapping("/{code}")
    public Map<String, Object> getStats(@PathVariable String code) {
        return Map.of("code", code, "clickCount", service.getClickCount(code));
    }
}