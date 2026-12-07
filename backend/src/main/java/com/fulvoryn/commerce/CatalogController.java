package com.fulvoryn.commerce;

import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class CatalogController {
    private final ProductRepository products;
    private final JdbcClient db;

    CatalogController(ProductRepository products, JdbcClient db) {
        this.products = products;
        this.db = db;
    }

    record CatalogPage(List<Product.View> products, long matchingProducts, int page, int pageCount) {}

    @GetMapping("/api/catalog")
    CatalogPage search(@RequestParam(defaultValue = "") String search, @RequestParam(defaultValue = "") String category,
                       @RequestParam(defaultValue = "0") int page) {
        if (page < 0 || page > 1000 || search.length() > 100 || category.length() > 50) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid catalog query.");
        }
        var result = products.search(category, search, PageRequest.of(page, 12, Sort.by("name", "sku")));
        return new CatalogPage(result.map(Product::view).getContent(), result.getTotalElements(), page,
                               result.getTotalPages());
    }

    @GetMapping("/api/catalog/{sku}")
    Product.View product(@PathVariable String sku) {
        return products.findById(sku).map(Product::view).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found."));
    }

    @GetMapping("/api/catalog/destinations")
    List<String> destinations() {
        return db.sql("select city from warehouse order by city").query(String.class).list();
    }

    @GetMapping("/api/health")
    void health() {
        db.sql("select 1").query(Integer.class).single();
    }
}
