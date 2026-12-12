package com.example.redirectservice.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.web.client.RestClient;

class RedirectServiceTest {
    @Test
    void cacheHitDoesNotCallUrlService() {
        String code = "test123";
        String destination = "https://example.com/k6-multicode/test";
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(values.get("short:" + code)).thenReturn(destination);
        @SuppressWarnings("unchecked")
        KafkaTemplate<String, String> kafkaTemplate = mock(KafkaTemplate.class);
        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl("http://url-service");
        MockRestServiceServer server = MockRestServiceServer.bindTo(restClientBuilder).build();
        RedirectService service = new RedirectService(
                redis,
                restClientBuilder.build(),
                kafkaTemplate,
                true);

        assertEquals(destination, service.getLongUrl(code));
        server.verify();
        verify(values).get("short:" + code);
        verify(kafkaTemplate).send("url-clicked", code);
    }

    @Test
    void disabledCacheReadsFromUrlServiceWithoutAccessingRedis() {
        String code = "test123";
        String destination = "https://example.com/k6-multicode/test";
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        KafkaTemplate<String, String> kafkaTemplate = mock(KafkaTemplate.class);
        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl("http://url-service");
        MockRestServiceServer server = MockRestServiceServer.bindTo(restClientBuilder).build();
        server.expect(requestTo("http://url-service/api/v1/urls/" + code))
                .andRespond(withSuccess(
                        "{\"longUrl\":\"" + destination + "\"}",
                        MediaType.APPLICATION_JSON));

        RedirectService service = new RedirectService(
                redis,
                restClientBuilder.build(),
                kafkaTemplate,
                false);

        assertEquals(destination, service.getLongUrl(code));
        server.verify();
        verify(redis, never()).opsForValue();
        verify(kafkaTemplate).send("url-clicked", code);
    }
}
