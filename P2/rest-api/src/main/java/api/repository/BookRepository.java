package api.repository;

import api.model.Book;
import org.springframework.stereotype.Repository;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Repositorio en memoria para libros.
 * No requiere base de datos — ideal para pruebas del Zonal Cache.
 * ConcurrentHashMap garantiza seguridad en accesos concurrentes.
 */
@Repository
public class BookRepository {

    private final Map<Long, Book> store = new ConcurrentHashMap<>();
    private final AtomicLong idCounter = new AtomicLong(1);

    // Precarga datos de ejemplo al iniciar
    public BookRepository() {
        save(new Book(null, "Clean Code", "Robert C. Martin", 2008, "Tecnología"));
        save(new Book(null, "The Pragmatic Programmer", "David Thomas", 1999, "Tecnología"));
        save(new Book(null, "Designing Data-Intensive Applications", "Martin Kleppmann", 2017, "Tecnología"));
        save(new Book(null, "Cien años de soledad", "Gabriel García Márquez", 1967, "Ficción"));
        save(new Book(null, "El nombre de la rosa", "Umberto Eco", 1980, "Misterio"));
    }

    /** Retorna todos los libros */
    public List<Book> findAll() {
        return new ArrayList<>(store.values());
    }

    /** Busca un libro por ID, retorna Optional vacío si no existe */
    public Optional<Book> findById(Long id) {
        return Optional.ofNullable(store.get(id));
    }

    /** Crea o actualiza un libro. Si no tiene ID, genera uno nuevo */
    public Book save(Book book) {
        if (book.getId() == null) {
            book.setId(idCounter.getAndIncrement());
        }
        store.put(book.getId(), book);
        return book;
    }

    /** Elimina un libro por ID. Retorna true si existía */
    public boolean deleteById(Long id) {
        return store.remove(id) != null;
    }

    /** Verifica si existe un libro con ese ID */
    public boolean existsById(Long id) {
        return store.containsKey(id);
    }
}
