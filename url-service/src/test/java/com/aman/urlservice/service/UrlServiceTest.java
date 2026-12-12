package com.aman.urlservice.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.aman.urlservice.repository.ShortUrlRepository;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class UrlServiceTest {
    @Test
    void missingShortUrlReturnsNotFound() {
        ShortUrlRepository repository = mock(ShortUrlRepository.class);
        when(repository.findById("missing1")).thenReturn(Optional.empty());

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> new UrlService(repository).get("missing1"));

        assertEquals(HttpStatus.NOT_FOUND, exception.getStatusCode());
    }
}
