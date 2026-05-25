package api.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import api.model.Book;
import api.repository.BookRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class BookControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private BookRepository repository;

    private Long existingId;

    @BeforeEach
    void setUp() {
        existingId = repository.findAll().get(0).getId();
    }

    //  GET /api/books 

    @Test
    @DisplayName("GET /api/books → 200 con lista no vacía")
    void getAllBooks_returns200WithList() throws Exception {
        mockMvc.perform(get("/api/books"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$", hasSize(greaterThan(0))));
    }

    //  GET /api/books/{id} 

    @Test
    @DisplayName("GET /api/books/{id} con ID válido → 200 con libro")
    void getBookById_existingId_returns200() throws Exception {
        mockMvc.perform(get("/api/books/{id}", existingId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(existingId))
                .andExpect(jsonPath("$.title").isString())
                .andExpect(jsonPath("$.author").isString());
    }

    @Test
    @DisplayName("GET /api/books/{id} con ID inexistente → 404")
    void getBookById_nonExistingId_returns404() throws Exception {
        mockMvc.perform(get("/api/books/{id}", 99999L))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").isString());
    }

    //  POST /api/books 

    @Test
    @DisplayName("POST /api/books con body válido → 201 con libro creado")
    void createBook_validBody_returns201() throws Exception {
        Book newBook = new Book(null, "Nuevo libro", "Autor Prueba", 2024, "Tecnología");

        mockMvc.perform(post("/api/books")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(newBook)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.title").value("Nuevo libro"))
                .andExpect(jsonPath("$.author").value("Autor Prueba"));
    }

    @Test
    @DisplayName("POST /api/books sin título → 400 con errores de validación")
    void createBook_missingTitle_returns400() throws Exception {
        Book invalid = new Book(null, "", "Autor", 2024, "Tecnología");

        mockMvc.perform(post("/api/books")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalid)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors").isArray());
    }

    @Test
    @DisplayName("POST /api/books sin author → 400")
    void createBook_missingAuthor_returns400() throws Exception {
        Book invalid = new Book(null, "Título", "", 2024, "Tecnología");

        mockMvc.perform(post("/api/books")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalid)))
                .andExpect(status().isBadRequest());
    }

    //  PUT /api/books/{id} 

    @Test
    @DisplayName("PUT /api/books/{id} con ID válido → 200 con libro actualizado")
    void updateBook_existingId_returns200() throws Exception {
        Book updated = new Book(null, "Título actualizado", "Autor actualizado", 2025, "Ficción");

        mockMvc.perform(put("/api/books/{id}", existingId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updated)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(existingId))
                .andExpect(jsonPath("$.title").value("Título actualizado"));
    }

    @Test
    @DisplayName("PUT /api/books/{id} con ID inexistente → 404")
    void updateBook_nonExistingId_returns404() throws Exception {
        Book updated = new Book(null, "Título", "Autor", 2025, "Ficción");

        mockMvc.perform(put("/api/books/{id}", 99999L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updated)))
                .andExpect(status().isNotFound());
    }

    //  DELETE /api/books/{id} 

    @Test
    @DisplayName("DELETE /api/books/{id} con ID válido → 200 con mensaje deleted")
    void deleteBook_existingId_returns200() throws Exception {
        Book temp = repository.save(new Book(null, "Para eliminar", "Autor", 2020, "Test"));

        mockMvc.perform(delete("/api/books/{id}", temp.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("deleted"))
                .andExpect(jsonPath("$.id").value(temp.getId()));
    }

    @Test
    @DisplayName("DELETE /api/books/{id} con ID inexistente → 404")
    void deleteBook_nonExistingId_returns404() throws Exception {
        mockMvc.perform(delete("/api/books/{id}", 99999L))
                .andExpect(status().isNotFound());
    }
}
