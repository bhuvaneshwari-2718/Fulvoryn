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

    record Variant(String sku, String label, java.math.BigDecimal price, int available) {}
    record ProductDetail(String sku, String name, String category, String description, java.math.BigDecimal price,
                         String family, List<Variant> variants) {}

    @GetMapping("/api/catalog/{sku}")
    ProductDetail product(@PathVariable String sku) {
        String family = db.sql("""
            select coalesce(p.family_sku,p.sku) from product p join product root on root.sku=coalesce(p.family_sku,p.sku)
            where p.sku=? and p.enabled=true and root.enabled=true
            """).param(sku).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Product not found."));
        var product = products.findById(sku).map(Product::view).orElseThrow();
        var variants = db.sql("""
            select p.sku,coalesce(p.variant_name,'Original'),p.price,coalesce(sum(i.on_hand-i.reserved),0)
            from product p left join inventory i on p.sku=i.sku
            where p.enabled=true and (p.sku=? or p.family_sku=?)
            group by p.sku,p.variant_name,p.price order by p.sku
            """).params(family,family).query((rs, row) ->
                new Variant(rs.getString(1),rs.getString(2),rs.getBigDecimal(3),rs.getInt(4))).list();
        return new ProductDetail(product.sku(),product.name(),product.category(),product.description(),
                                 product.price(),family,variants);
    }

    @GetMapping("/api/catalog/categories")
    List<String> categories() {
        return db.sql("select distinct category from product where enabled=true and family_sku is null order by category")
            .query(String.class).list();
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
