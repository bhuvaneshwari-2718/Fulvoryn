package com.fulvoryn.commerce;

import java.math.BigDecimal;
import org.springframework.stereotype.Component;

interface PaymentProvider {
    enum Outcome { SUCCEEDED, DECLINED, TIMED_OUT }
    record Result(String reference, Outcome outcome) {}

    Result charge(String orderId, BigDecimal amount, Orders.Payment scenario);
    Result refund(String orderId, BigDecimal amount);
}

@Component
class SandboxPaymentProvider implements PaymentProvider {
    @Override
    public Result charge(String orderId, BigDecimal amount, Orders.Payment scenario) {
        return new Result("sandbox-charge-" + orderId, switch (scenario) {
            case APPROVE -> Outcome.SUCCEEDED;
            case DECLINE -> Outcome.DECLINED;
            case TIMEOUT -> Outcome.TIMED_OUT;
            default -> throw new IllegalArgumentException("Deferred payment must be reconciled before charging.");
        });
    }

    @Override
    public Result refund(String orderId, BigDecimal amount) {
        return new Result("sandbox-refund-" + orderId, Outcome.SUCCEEDED);
    }
}
