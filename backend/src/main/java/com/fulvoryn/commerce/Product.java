package com.fulvoryn.commerce;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import java.math.BigDecimal;

@Entity
public class Product {
    @Id
    private String sku;
    private String name;
    private String category;
    private String description;
    private BigDecimal price;
    private String familySku;
    private boolean enabled;

    protected Product() {}

    public record View(String sku, String name, String category, String description, BigDecimal price) {}

    public View view() {
        return new View(sku, name, category, description, price);
    }
}
