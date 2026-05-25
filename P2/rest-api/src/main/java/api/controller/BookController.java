package api.controller;

import api.exception.BookNotFoundException;
import api.model.Book;
import api.repository.BookRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/*
 GET    /api/books      lista todos los libros
 GET    /api/books/id   libro por ID
 POST   /api/books      nuevo libro
 PUT    /api/books/id   modifica libro
 DELETE /api/books/id   elimina libro
 */
@RestController
@RequestMapping("/api/books")
public class BookController {

    private final BookRepository repository;

    public BookController(BookRepository repository) {
        this.repository = repository;
    }

    /*
     GET /api/books
     */
    @GetMapping
    public ResponseEntity<List<Book>> getAll() {
        return ResponseEntity.ok(repository.findAll());
    }

    /*
      GET /api/books/id
      Salida:200 { id, title, author, year, genre } 
     */
    @GetMapping("/{id}")
    public ResponseEntity<Book> getById(@PathVariable Long id) {
        Book book = repository.findById(id)
                .orElseThrow(() -> new BookNotFoundException(id));
        return ResponseEntity.ok(book);
    }

    /**
     * POST /api/books
     * Entrada:body { title, author, year, genre }
     */
    @PostMapping
    public ResponseEntity<Book> create(@Valid @RequestBody Book book) {
        Book created = repository.save(book);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    /**
     * PUT /api/books/{id}
     * Entrada:path param id, body { title, author, year, genre }
     */
    @PutMapping("/{id}")
    public ResponseEntity<Book> update(@PathVariable Long id, @Valid @RequestBody Book book) {
        if (!repository.existsById(id)) {
            throw new BookNotFoundException(id);
        }
        book.setId(id);
        Book updated = repository.save(book);
        return ResponseEntity.ok(updated);
    }

    /**
     * DELETE /api/books/{id}
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> delete(@PathVariable Long id) {
        if (!repository.deleteById(id)) {
            throw new BookNotFoundException(id);
        }
        return ResponseEntity.ok(Map.of("message", "deleted", "id", id));
    }
}
