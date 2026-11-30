package com.example.analytics_service.repository;

import com.example.analytics_service.model.UrlAnalytics;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UrlAnalyticsRepository extends JpaRepository<UrlAnalytics, String> {

}
