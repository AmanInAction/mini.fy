package com.aman.urlservice.controller;

import com.aman.urlservice.model.ShortUrl;
import com.aman.urlservice.service.UrlService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/urls")
public class UrlController {
    private final UrlService service;
    private final String shortUrlBaseUrl;

    public UrlController(UrlService service, @Value("${short-url.base-url}") String shortUrlBaseUrl) {
        this.service = service;
        this.shortUrlBaseUrl = shortUrlBaseUrl;
    }

    @PostMapping
    public Map<String, String> create(@RequestBody Map<String, String> body) {
        ShortUrl saved = service.create(body.get("longUrl"));
        return Map.of(
                "code", saved.getCode(),
                "shortUrl", shortUrlBaseUrl + "/" + saved.getCode(),
                "longUrl", saved.getLongUrl());
    }

    @GetMapping("/{code}")
    public ShortUrl get(@PathVariable String code) {
        return service.get(code);
    }
}
