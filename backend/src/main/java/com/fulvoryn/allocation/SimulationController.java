package com.fulvoryn.allocation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/lab")
public class SimulationController {
    private final AllocationEngine engine = new AllocationEngine();
    private static final List<String> PRODUCTS = List.of("Field backpack", "Travel organizer", "Insulated flask");
    private static final List<Hub> HUBS = List.of(
        new Hub("Chennai", 13.08, 80.27, 45, 12),
        new Hub("Bengaluru", 12.97, 77.59, 55, 12),
        new Hub("Hyderabad", 17.39, 78.49, 70, 9),
        new Hub("Mumbai", 19.08, 72.88, 90, 16),
        new Hub("Delhi", 28.61, 77.21, 65, 10)
    );
    private record Hub(String name, double latitude, double longitude, int baseCost, int capacity) {}
    public record Node(@NotBlank String name, boolean open, @Min(0) @Max(999) int capacity,
                       @Min(0) @Max(5000) int baseCost,
                       @NotNull @Size(min = 3, max = 3) Map<String, @NotNull @Min(0) @Max(999) Integer> stock) {}
    public record Simulation(@NotBlank String destination,
                             @NotEmpty @Size(max = 3) Map<String, @NotNull @Min(1) @Max(999) Integer> demand,
                             @NotNull @Size(min = 5, max = 5) List<@NotNull @Valid Node> nodes,
                             @Min(0) @Max(100) int costWeight, @Min(0) @Max(100) int speedWeight,
                             @Min(0) @Max(100) int splitWeight, @Min(1) @Max(30) Integer maximumDays) {}
    public record Scenario(String name, String description, Simulation simulation) {}

    @GetMapping("/scenarios")
    public List<Scenario> scenarios() {
        return List.of(
            scenario("Single warehouse", "One hub has enough stock for the full basket.", "Chennai", 2, 1, 1, -1, false),
            scenario("Nearest hub is short", "Chennai runs out of backpacks and another hub takes over.", "Chennai", 4, 2, 0, 0, false),
            scenario("Cost versus speed", "Compare higher local rates against lower rates farther away.", "Delhi", 3, 1, 2, -1, false),
            scenario("Split shipment", "No hub can fulfil this basket alone.", "Hyderabad", 13, 5, 3, -1, false),
            scenario("Warehouse outage", "Mumbai is offline, so the engine evaluates fallback hubs.", "Mumbai", 4, 1, 2, 3, true),
            scenario("Inventory shortfall", "The basket exceeds the available stock in the network.", "Bengaluru", 55, 25, 20, -1, false)
        );
    }

    @PostMapping("/simulate")
    public AllocationEngine.Comparison simulate(@Valid @RequestBody Simulation request) {
        Hub destination = hub(request.destination());
        if (!PRODUCTS.containsAll(request.demand().keySet())
                || request.nodes().stream().map(Node::name).distinct().count() != HUBS.size()
                || request.costWeight() + request.speedWeight() + request.splitWeight() != 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use valid products, unique hubs and weights totaling 100.");
        }
        List<AllocationEngine.Warehouse> warehouses = request.nodes().stream().map(node -> {
            Hub origin = hub(node.name());
            if (!node.stock().keySet().containsAll(PRODUCTS)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Include all three stock quantities.");
            }
            double distance = distance(origin, destination);
            BigDecimal shipping = BigDecimal.valueOf(node.baseCost() + distance * 0.04)
                .setScale(2, RoundingMode.HALF_UP);
            return new AllocationEngine.Warehouse(node.name(), node.open(), node.capacity(),
                node.stock(), shipping, 1 + (int) Math.ceil(distance / 650));
        }).toList();
        return engine.compare(request.demand(), warehouses, request.costWeight(), request.speedWeight(), request.splitWeight(),
                              request.maximumDays() == null ? Integer.MAX_VALUE : request.maximumDays());
    }

    private Scenario scenario(String name, String description, String destination, int backpacks,
                              int organizers, int flasks, int affected, boolean outage) {
        var nodes = new java.util.ArrayList<Node>();
        for (int index = 0; index < HUBS.size(); index++) {
            Hub hub = HUBS.get(index);
            int stock = index == affected && !outage ? 0 : 3 + index;
            int rate = destination.equals("Delhi") && index == 4 ? 240 : hub.baseCost();
            nodes.add(new Node(hub.name(), !(index == affected && outage), hub.capacity(), rate,
                               Map.of(PRODUCTS.get(0), stock, PRODUCTS.get(1), 4, PRODUCTS.get(2), 5)));
        }
        Map<String, Integer> demand = new LinkedHashMap<>();
        demand.put(PRODUCTS.get(0), backpacks);
        demand.put(PRODUCTS.get(1), organizers);
        if (flasks > 0) demand.put(PRODUCTS.get(2), flasks);
        return new Scenario(name, description, new Simulation(destination, demand, nodes, 35, 40, 25, null));
    }

    private Hub hub(String name) {
        return HUBS.stream().filter(hub -> hub.name().equals(name)).findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown warehouse or destination."));
    }

    private double distance(Hub from, Hub to) {
        double latitude = Math.toRadians(to.latitude() - from.latitude());
        double longitude = Math.toRadians(to.longitude() - from.longitude());
        double a = Math.pow(Math.sin(latitude / 2), 2)
            + Math.cos(Math.toRadians(from.latitude())) * Math.cos(Math.toRadians(to.latitude()))
            * Math.pow(Math.sin(longitude / 2), 2);
        return 6371 * 2 * Math.asin(Math.sqrt(a));
    }
}
