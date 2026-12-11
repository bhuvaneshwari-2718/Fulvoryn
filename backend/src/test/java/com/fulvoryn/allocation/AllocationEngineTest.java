package com.fulvoryn.allocation;

import static org.assertj.core.api.Assertions.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AllocationEngineTest {
    private final AllocationEngine engine = new AllocationEngine();

    @Test
    void reroutesCapacityToFulfilCompetingProducts() {
        var result = compare(Map.of("A", 1, "B", 1), List.of(
            hub("Alpha", true, 1, Map.of("A", 1, "B", 1), 30, 1),
            hub("Beta", true, 1, Map.of("A", 1), 25, 2)));
        assertThat(result.decisions()).allSatisfy(decision -> {
            assertThat(decision.unfulfilled()).isEmpty();
            assertThat(decision.shipments()).extracting(AllocationEngine.Shipment::items)
                .containsExactly(Map.of("B", 1), Map.of("A", 1));
            assertThat(decision.shipping()).isEqualByComparingTo("55");
        });
    }

    @Test
    void findsDistinctFastestAndCheapestRoutesWithDeterministicTies() {
        var hubs = List.of(hub("Gamma", true, 2, Map.of("A", 4), 10, 3),
            hub("Beta", true, 2, Map.of("A", 4), 10, 3),
            hub("Alpha", true, 2, Map.of("A", 2), 50, 1));
        var result = compare(Map.of("A", 2), hubs);
        assertThat(decision(result, AllocationEngine.Strategy.FASTEST).shipments().getFirst().warehouse())
            .isEqualTo("Alpha");
        assertThat(decision(result, AllocationEngine.Strategy.LOWEST_COST).shipments().getFirst().warehouse())
            .isEqualTo("Beta");
        assertThat(result.decisions()).isEqualTo(compare(Map.of("A", 2), hubs.reversed()).decisions());
    }

    @Test
    void normalizesBalancedScoreAndRespectsPolicyWeights() {
        var warehouses = List.of(hub("Alpha", true, 2, Map.of("A", 2), 50, 1),
                                 hub("Beta", true, 2, Map.of("A", 2), 10, 4));
        var costOnly = decision(engine.compare(Map.of("A", 1), warehouses, 100, 0, 0),
                                AllocationEngine.Strategy.BALANCED);
        var speedOnly = decision(engine.compare(Map.of("A", 1), warehouses, 0, 100, 0),
                                 AllocationEngine.Strategy.BALANCED);
        assertThat(costOnly.shipments().getFirst().warehouse()).isEqualTo("Beta");
        assertThat(costOnly.score()).isCloseTo(20, within(0.001));
        assertThat(speedOnly.shipments().getFirst().warehouse()).isEqualTo("Alpha");
        assertThat(speedOnly.score()).isCloseTo(25, within(0.001));
    }

    @Test
    void reportsUnfulfilledDemandAndOfflineWarehouses() {
        var result = compare(Map.of("A", 5), List.of(
            hub("Alpha", false, 10, Map.of("A", 10), 1, 1),
            hub("Beta", true, 2, Map.of("A", 10), 35, 2)));
        assertThat(result.candidates().getFirst().status()).isEqualTo("Warehouse offline");
        assertThat(result.decisions()).allSatisfy(decision -> {
            assertThat(decision.unfulfilled()).containsExactlyEntriesOf(Map.of("A", 3));
            assertThat(decision.shipments()).extracting(AllocationEngine.Shipment::warehouse).containsExactly("Beta");
        });
    }

    @Test
    void validatesWeightsAndHandlesNoEligibleWarehouses() {
        assertThatThrownBy(() -> engine.compare(Map.of("A", 4), List.of(), 10, 20, 30))
            .isInstanceOf(IllegalArgumentException.class);
        assertThat(compare(Map.of("A", 4), List.of()).decisions()).allSatisfy(decision -> {
            assertThat(decision.shipping()).isEqualByComparingTo("0");
            assertThat(decision.score()).isZero();
            assertThat(decision.unfulfilled()).containsEntry("A", 4);
        });
    }

    @Test
    void deliveryLimitExcludesSlowWarehousesAndShowsIndividualScoreContributions() {
        var hubs = List.of(hub("Nearby", true, 2, Map.of("A", 10), 50, 1),
                           hub("Distant", true, 4, Map.of("A", 10), 10, 3));
        var result = engine.compare(Map.of("A", 4), hubs, 35, 40, 25, 1);
        assertThat(result.candidates().get(1).status()).isEqualTo("Exceeds delivery limit");
        assertThat(result.candidates().get(1).scoreBreakdown()).isNull();
        assertThat(result.candidates().getFirst().allocatableUnits()).isEqualTo(2);
        var selected = decision(result, AllocationEngine.Strategy.BALANCED);
        assertThat(selected.unfulfilled()).containsEntry("A", 2);
        assertThat(selected.scoreBreakdown()).isEqualTo(new AllocationEngine.ScoreBreakdown(35, 40, 25));
        assertThat(selected.shipments()).extracting(AllocationEngine.Shipment::warehouse).containsExactly("Nearby");
    }

    private AllocationEngine.Decision decision(AllocationEngine.Comparison result, AllocationEngine.Strategy strategy) {
        return result.decisions().stream().filter(value -> value.strategy() == strategy).findFirst().orElseThrow();
    }

    private AllocationEngine.Comparison compare(Map<String, Integer> demand, List<AllocationEngine.Warehouse> hubs) {
        return engine.compare(demand, hubs, 35, 40, 25);
    }

    private AllocationEngine.Warehouse hub(String name, boolean open, int capacity, Map<String, Integer> stock,
                                           int cost, int days) {
        return new AllocationEngine.Warehouse(name, open, capacity, stock, BigDecimal.valueOf(cost), days);
    }
}
