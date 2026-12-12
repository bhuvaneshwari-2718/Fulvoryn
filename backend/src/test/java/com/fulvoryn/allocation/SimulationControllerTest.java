package com.fulvoryn.allocation;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import com.fulvoryn.commerce.SecurityConfiguration;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(SimulationController.class)
@Import(SecurityConfiguration.class)
class SimulationControllerTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @Test
    void runsSplitScenarioThroughHttpApi() throws Exception {
        var scenarios = mvc.perform(get("/api/lab/scenarios")).andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(6)).andReturn();
        var scenario = json.readTree(scenarios.getResponse().getContentAsString()).get(3).get("simulation");
        mvc.perform(post("/api/lab/simulate").contentType(MediaType.APPLICATION_JSON).content(scenario.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.decisions.length()").value(6))
            .andExpect(jsonPath("$.decisions[5].shipments.length()").value(2))
            .andExpect(jsonPath("$.decisions[5].unfulfilled").isEmpty());
    }

    @Test
    void rejectsMissingInputs() throws Exception {
        mvc.perform(post("/api/lab/simulate").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isBadRequest());
    }
}
