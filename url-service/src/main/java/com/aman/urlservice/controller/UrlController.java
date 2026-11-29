package com.aman.urlservice.controller;

import com.aman.urlservice.model.ShortUrl;
import com.aman.urlservice.service.UrlService;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/urls")
public class UrlController {
    private final UrlService service;

    public UrlController(UrlService service) {
        this.service = service;
    }

    @PostMapping
    public Map<String, String> create(@RequestBody Map<String, String> body) {
        ShortUrl saved = service.create(body.get("longUrl"));
        return Map.of(
                "code", saved.getCode(),
                "shortUrl", "http://localhost:8080/" + saved.getCode(),
                "longUrl", saved.getLongUrl());
    }

    @GetMapping("/{code}")
    public ShortUrl get(@PathVariable String code) {
        return service.get(code);
    }
}
