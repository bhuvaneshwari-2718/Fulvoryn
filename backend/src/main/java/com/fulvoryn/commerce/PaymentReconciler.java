package com.fulvoryn.commerce;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class PaymentReconciler {
    private static final Logger LOG = LoggerFactory.getLogger(PaymentReconciler.class);
    private final Orders orders;

    PaymentReconciler(Orders orders) { this.orders = orders; }

    @Scheduled(fixedDelayString = "${fulvoryn.payment.poll-ms:1000}")
    void settleDuePayments() {
        for (String id : orders.duePayments()) {
            try {
                orders.reconcile(id);
            } catch (RuntimeException error) {
                LOG.error("Payment reconciliation failed for order {}",id,error);
            }
        }
    }
}
