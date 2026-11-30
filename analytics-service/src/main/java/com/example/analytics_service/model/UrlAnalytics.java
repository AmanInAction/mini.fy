package com.example.analytics_service.model;

import jakarta.persistence.*;

@Entity
@Table(name = "url_analytics")
public class UrlAnalytics {

    @Id
    private String code;

    private long clickCount;

    // Constructors, getters, and setters
    public UrlAnalytics() {
    }

    public UrlAnalytics(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public long getClickCount() {
        return clickCount;
    }

    public void setClickCount(long clickCount) {
        this.clickCount = clickCount;
    }

    public void increment() {
        this.clickCount++;
    }

}