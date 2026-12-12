package com.fulvoryn.commerce;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface ProductRepository extends JpaRepository<Product, String> {
    @Query("""
        select p from Product p
        where p.enabled=true and p.familySku is null and (:category = '' or p.category = :category)
          and (locate(lower(:search), lower(p.name)) > 0
            or locate(lower(:search), lower(p.description)) > 0 or :search = '')
        """)
    Page<Product> search(String category, String search, Pageable pageable);
}
