package com.fulvoryn.allocation;

import java.math.BigDecimal;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class AllocationEngine {
    public enum Strategy { BASELINE, FASTEST, LOWEST_COST, HIGHEST_STOCK, BALANCED, MIN_SPLITS }

    public record Warehouse(String name, boolean open, int capacity, Map<String, Integer> stock,
                            BigDecimal shipping, int days) {}
    public record Shipment(String warehouse, Map<String, Integer> items, BigDecimal shipping, int days) {}
    public record ScoreBreakdown(double cost, double duration, double splits) {
        double total() { return cost + duration + splits; }
    }
    public record Candidate(String warehouse, String status, BigDecimal shipping, int days, long stock, int capacity,
                            Integer allocatableUnits, ScoreBreakdown scoreBreakdown) {}
    public record Decision(Strategy strategy, List<Shipment> shipments, BigDecimal shipping, int days,
                           Map<String, Integer> unfulfilled, double score, String explanation, ScoreBreakdown scoreBreakdown) {}
    public record Comparison(List<Candidate> candidates, List<Decision> decisions) {}
    private record Plan(List<Shipment> shipments, BigDecimal shipping, int days,
                        Map<String, Integer> unfulfilled, int missing, long stock, String route) {}

    public Comparison compare(Map<String, Integer> demand, List<Warehouse> warehouses,
                              int costWeight, int speedWeight, int splitWeight) {
        return compare(demand, warehouses, costWeight, speedWeight, splitWeight, Integer.MAX_VALUE);
    }

    public Comparison compare(Map<String, Integer> demand, List<Warehouse> warehouses,
                              int costWeight, int speedWeight, int splitWeight, int maximumDays) {
        if (maximumDays < 1) throw new IllegalArgumentException("Maximum delivery days must be positive.");
        if (warehouses.size() > 5 || costWeight < 0 || speedWeight < 0 || splitWeight < 0
                || (long) costWeight + speedWeight + splitWeight != 100) {
            throw new IllegalArgumentException("Use at most five warehouses and weights totaling 100.");
        }
        List<Warehouse> eligible = warehouses.stream()
            .filter(warehouse -> status(warehouse, demand, maximumDays).equals("Eligible"))
            .sorted(Comparator.comparing(Warehouse::name)).toList();
        List<Plan> plans = new ArrayList<>();
        enumerate(demand, eligible, new ArrayList<>(), plans);
        BigDecimal maxCost = plans.stream().map(Plan::shipping).max(BigDecimal::compareTo).orElseThrow();
        int maxDays = plans.stream().mapToInt(Plan::days).max().orElseThrow();

        java.util.function.Function<Plan,ScoreBreakdown> score = plan -> new ScoreBreakdown(
            costWeight * (maxCost.signum() == 0 ? 0 : plan.shipping().doubleValue() / maxCost.doubleValue()),
            speedWeight * (maxDays == 0 ? 0 : (double) plan.days() / maxDays),
            splitWeight * (double) plan.shipments().size() / Math.max(1, eligible.size()));
        EnumMap<Strategy, Comparator<Plan>> strategies = new EnumMap<>(Strategy.class);
        strategies.put(Strategy.BASELINE, Comparator.comparingInt((Plan plan) -> plan.shipments().size())
                       .thenComparing(Plan::route));
        strategies.put(Strategy.FASTEST, Comparator.comparingInt(Plan::days).thenComparing(Plan::shipping));
        strategies.put(Strategy.LOWEST_COST, Comparator.comparing(Plan::shipping).thenComparingInt(Plan::days));
        strategies.put(Strategy.HIGHEST_STOCK, Comparator.comparingLong(Plan::stock).reversed());
        strategies.put(Strategy.BALANCED, Comparator.comparingDouble(plan -> score.apply(plan).total()));
        strategies.put(Strategy.MIN_SPLITS, Comparator.comparingInt((Plan plan) -> plan.shipments().size())
                       .thenComparing(Plan::shipping));
        List<Decision> decisions = strategies.entrySet().stream().map(entry -> {
            Plan best = plans.stream().min(Comparator.comparingInt(Plan::missing)
                .thenComparing(entry.getValue()).thenComparing(Plan::route)).orElseThrow();
            String explanation = best.missing() == 0
                ? "All requested units fit. " + rationale(entry.getKey())
                : best.missing() + " units could not be allocated across the evaluated routes. "
                    + rationale(entry.getKey());
            ScoreBreakdown breakdown = score.apply(best);
            return new Decision(entry.getKey(), best.shipments(), best.shipping(), best.days(),
                                best.unfulfilled(), breakdown.total(), explanation, breakdown);
        }).toList();
        int totalDemand = demand.values().stream().mapToInt(Integer::intValue).sum();
        List<Candidate> candidates = warehouses.stream().map(warehouse -> {
            String status = status(warehouse,demand,maximumDays);
            Plan solo = status.equals("Eligible") ? allocate(demand,List.of(warehouse)) : null;
            return new Candidate(warehouse.name(),status,warehouse.shipping(),warehouse.days(),
                relevantStock(warehouse,demand),warehouse.capacity(),
                solo == null ? null : totalDemand - solo.missing(),solo == null ? null : score.apply(solo));
        }).toList();
        return new Comparison(candidates, decisions);
    }

    private String rationale(Strategy strategy) {
        return switch (strategy) {
            case BASELINE -> "Selected the first qualifying route by shipment count and warehouse name.";
            case FASTEST -> "Minimized the latest shipment arrival, then shipping cost.";
            case LOWEST_COST -> "Minimized total shipping cost, then the latest arrival.";
            case HIGHEST_STOCK -> "Prioritized routes with the most relevant stock.";
            case BALANCED -> "Minimized the weighted normalized cost, duration and shipment count.";
            case MIN_SPLITS -> "Minimized shipment count, then shipping cost.";
        };
    }

    private String status(Warehouse warehouse, Map<String, Integer> demand, int maximumDays) {
        if (!warehouse.open()) return "Warehouse offline";
        if (warehouse.days() > maximumDays) return "Exceeds delivery limit";
        if (warehouse.capacity() == 0) return "No processing capacity";
        if (relevantStock(warehouse, demand) == 0) return "No requested inventory";
        return "Eligible";
    }

    private long relevantStock(Warehouse warehouse, Map<String, Integer> demand) {
        return demand.keySet().stream().mapToLong(sku -> warehouse.stock().getOrDefault(sku, 0)).sum();
    }

    private void enumerate(Map<String, Integer> demand, List<Warehouse> remaining,
                           List<Warehouse> route, List<Plan> plans) {
        plans.add(allocate(demand, route));
        for (int index = 0; index < remaining.size(); index++) {
            route.add(remaining.get(index));
            enumerate(demand, remaining.subList(index + 1, remaining.size()), route, plans);
            route.remove(route.size() - 1);
        }
    }

    private Plan allocate(Map<String, Integer> demand, List<Warehouse> route) {
        List<String> products = demand.keySet().stream().sorted().toList();
        int warehouseStart = 1;
        int productStart = warehouseStart + route.size();
        int sink = productStart + products.size();
        int[][] residual = new int[sink + 1][sink + 1];
        for (int warehouse = 0; warehouse < route.size(); warehouse++) {
            Warehouse hub = route.get(warehouse);
            residual[0][warehouseStart + warehouse] = hub.capacity();
            for (int item = 0; item < products.size(); item++) {
                residual[warehouseStart + warehouse][productStart + item] = hub.stock().getOrDefault(products.get(item), 0);
            }
        }
        for (int item = 0; item < products.size(); item++) {
            residual[productStart + item][sink] = demand.get(products.get(item));
        }
        maximizeFlow(residual, sink);

        List<Shipment> shipments = new ArrayList<>();
        BigDecimal shipping = BigDecimal.ZERO;
        int days = 0;
        long stock = 0;
        for (int warehouse = 0; warehouse < route.size(); warehouse++) {
            Warehouse hub = route.get(warehouse);
            Map<String, Integer> items = new LinkedHashMap<>();
            for (int item = 0; item < products.size(); item++) {
                int quantity = residual[productStart + item][warehouseStart + warehouse];
                if (quantity > 0) items.put(products.get(item), quantity);
            }
            if (!items.isEmpty()) {
                shipments.add(new Shipment(hub.name(), items, hub.shipping(), hub.days()));
                shipping = shipping.add(hub.shipping());
                days = Math.max(days, hub.days());
                stock += relevantStock(hub, demand);
            }
        }
        Map<String, Integer> outstanding = new LinkedHashMap<>();
        for (int item = 0; item < products.size(); item++) {
            int missing = residual[productStart + item][sink];
            if (missing > 0) outstanding.put(products.get(item), missing);
        }
        return new Plan(List.copyOf(shipments), shipping, days, outstanding,
                        outstanding.values().stream().mapToInt(Integer::intValue).sum(), stock,
                        String.join("/", shipments.stream().map(Shipment::warehouse).toList()));
    }

    private void maximizeFlow(int[][] residual, int sink) {
        int[] parent = new int[residual.length];
        while (findPath(residual, sink, parent)) {
            int amount = Integer.MAX_VALUE;
            for (int node = sink; node != 0; node = parent[node]) {
                amount = Math.min(amount, residual[parent[node]][node]);
            }
            for (int node = sink; node != 0; node = parent[node]) {
                residual[parent[node]][node] -= amount;
                residual[node][parent[node]] += amount;
            }
        }
    }

    private boolean findPath(int[][] residual, int sink, int[] parent) {
        Arrays.fill(parent, -1);
        parent[0] = 0;
        var queue = new ArrayDeque<Integer>();
        queue.add(0);
        while (!queue.isEmpty()) {
            int from = queue.remove();
            for (int to = 1; to < residual.length; to++) {
                if (parent[to] == -1 && residual[from][to] > 0) {
                    parent[to] = from;
                    if (to == sink) return true;
                    queue.add(to);
                }
            }
        }
        return false;
    }
}
