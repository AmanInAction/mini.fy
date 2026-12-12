package com.aman.urlservice.service;

import com.aman.urlservice.model.ShortUrl;
import com.aman.urlservice.repository.ShortUrlRepository;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class UrlService {
    private final ShortUrlRepository repository;

    // Base62 characters
    private static final String CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private final SecureRandom random = new SecureRandom();

    public UrlService(ShortUrlRepository repository) {
        this.repository = repository;
    }

    public ShortUrl create(String longUrl) {
        if (longUrl == null || longUrl.isBlank()) {
            throw new IllegalArgumentException("longUrl is required");
        }

        String code;
        do {
            code = generateCode();
        } while (repository.existsById(code));

        ShortUrl shortUrl = new ShortUrl();
        shortUrl.setCode(code); // <-- USE the code you just generated
        shortUrl.setLongUrl(longUrl);
        shortUrl.setCreatedAt(LocalDateTime.now());
        return repository.save(shortUrl);
    }

    public ShortUrl get(String code) {
        return repository.findById(code)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Short URL not found"));
    }

    private String generateCode() {
        StringBuilder sb = new StringBuilder(7);
        for (int i = 0; i < 7; i++) {
            sb.append(CHARS.charAt(random.nextInt(CHARS.length())));
        }
        return sb.toString();
    }
}