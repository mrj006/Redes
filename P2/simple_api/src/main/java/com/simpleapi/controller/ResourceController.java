package com.simpleapi.controller;

import java.time.Instant;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/resource")
public class ResourceController {

    @GetMapping
    public Map<String, Object> get() {
        return Map.of(
                "method", "GET",
                "message", "Resource retrieved successfully",
                "timestamp", Instant.now().toString()
        );
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> create() {
        return Map.of(
                "method", "POST",
                "message", "Resource created successfully",
                "timestamp", Instant.now().toString()
        );
    }

    @PutMapping
    public Map<String, Object> update() {
        return Map.of(
                "method", "PUT",
                "message", "Resource updated successfully",
                "timestamp", Instant.now().toString()
        );
    }

    @DeleteMapping
    public Map<String, Object> delete() {
        return Map.of(
                "method", "DELETE",
                "message", "Resource deleted successfully",
                "timestamp", Instant.now().toString()
        );
    }
}
