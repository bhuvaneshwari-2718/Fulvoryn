package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/shop")
class CustomerAccount {
    record Profile(String email, String displayName) {}
    record ProfileChange(@NotBlank @Size(max = 80) String displayName) {}
    record Address(String id, String label, String city, String address) {}
    record AddressChange(@NotBlank @Size(max = 40) String label, @NotBlank @Size(max = 50) String city,
                         @NotBlank @Size(max = 255) String address) {}

    private final JdbcClient db;
    private final ProductRepository products;

    CustomerAccount(JdbcClient db, ProductRepository products) {
        this.db = db;
        this.products = products;
    }

    @GetMapping("/profile")
    Profile profile(@AuthenticationPrincipal Jwt principal) {
        return db.sql("""
            select a.email, coalesce(p.display_name,'') from account a
            left join customer_profile p on a.id=p.customer_id where a.id=?
            """).param(id(principal)).query((rs,row) -> new Profile(rs.getString(1),rs.getString(2))).single();
    }

    @PutMapping("/profile")
    Profile profile(@AuthenticationPrincipal Jwt principal, @Valid @RequestBody ProfileChange change) {
        db.sql("""
            insert into customer_profile (customer_id,display_name) values (?,?) as profile
            on duplicate key update display_name=profile.display_name
            """).params(id(principal),change.displayName().strip()).update();
        return profile(principal);
    }

    @GetMapping("/addresses")
    List<Address> addresses(@AuthenticationPrincipal Jwt principal) {
        return db.sql("select id,label,city,address from saved_address where customer_id=? order by label,id")
            .param(id(principal)).query((rs,row) ->
                new Address(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4))).list();
    }

    @PostMapping("/addresses")
    @ResponseStatus(HttpStatus.CREATED)
    Address address(@AuthenticationPrincipal Jwt principal, @Valid @RequestBody AddressChange change) {
        validateCity(change.city());
        String address = UUID.randomUUID().toString();
        db.sql("insert into saved_address (id,customer_id,label,city,address) values (?,?,?,?,?)")
            .params(address,id(principal),change.label().strip(),change.city(),change.address().strip()).update();
        return new Address(address,change.label().strip(),change.city(),change.address().strip());
    }

    @PutMapping("/addresses/{address}")
    Address address(@AuthenticationPrincipal Jwt principal, @PathVariable UUID address,
                    @Valid @RequestBody AddressChange change) {
        validateCity(change.city());
        int changed = db.sql("update saved_address set label=?,city=?,address=? where id=? and customer_id=?")
            .params(change.label().strip(),change.city(),change.address().strip(),address.toString(),id(principal)).update();
        if (changed == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Address not found.");
        return new Address(address.toString(),change.label().strip(),change.city(),change.address().strip());
    }

    @DeleteMapping("/addresses/{address}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteAddress(@AuthenticationPrincipal Jwt principal, @PathVariable UUID address) {
        if (db.sql("delete from saved_address where id=? and customer_id=?")
                .params(address.toString(),id(principal)).update() == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Address not found.");
        }
    }

    @GetMapping("/wishlist")
    List<Product.View> wishlist(@AuthenticationPrincipal Jwt principal) {
        return db.sql("""
            select p.sku,p.name,p.category,p.description,p.price from wishlist_item w join product p on p.sku=w.sku
            where w.customer_id=? order by p.name,p.sku
            """).param(id(principal)).query((rs,row) -> new Product.View(rs.getString(1),rs.getString(2),
                rs.getString(3),rs.getString(4),rs.getBigDecimal(5))).list();
    }

    @PutMapping("/wishlist/{sku}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void wish(@AuthenticationPrincipal Jwt principal, @PathVariable String sku) {
        if (!products.existsById(sku)) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Product not found.");
        db.sql("insert into wishlist_item values (?,?) on duplicate key update sku=wishlist_item.sku")
            .params(id(principal),sku).update();
    }

    @DeleteMapping("/wishlist/{sku}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unwish(@AuthenticationPrincipal Jwt principal, @PathVariable String sku) {
        db.sql("delete from wishlist_item where customer_id=? and sku=?").params(id(principal),sku).update();
    }

    private void validateCity(String city) {
        if (db.sql("select count(*) from warehouse where city=?").param(city).query(Integer.class).single() != 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unknown destination.");
        }
    }

    private long id(Jwt principal) {
        return Long.parseLong(principal.getSubject());
    }
}
