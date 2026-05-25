package api.model;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public class Book {

    private Long id;

    @NotBlank(message = "El título es obligatorio")
    private String title;

    @NotBlank(message = "El autor es obligatorio")
    private String author;

    @NotNull(message = "El año es obligatorio")
    @Min(value = 1, message = "El año debe ser mayor a 0")
    private Integer year;

    @NotBlank(message = "El género es obligatorio")
    private String genre;

    public Book() {}

    public Book(Long id, String title, String author, Integer year, String genre) {
        this.id = id;
        this.title = title;
        this.author = author;
        this.year = year;
        this.genre = genre;
    }

    // Getters/Setters
    public Long getId()                   { return id; }
    public void setId(Long id)            { this.id = id; }

    public String getTitle()              { return title; }
    public void setTitle(String title)    { this.title = title; }

    public String getAuthor()             { return author; }
    public void setAuthor(String author)  { this.author = author; }

    public Integer getYear()              { return year; }
    public void setYear(Integer year)     { this.year = year; }

    public String getGenre()              { return genre; }
    public void setGenre(String genre)    { this.genre = genre; }
}
