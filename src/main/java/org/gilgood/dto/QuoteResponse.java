package org.gilgood.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.util.List;

@Data
@NoArgsConstructor
public class QuoteResponse {
    private Long id;
    private String text;
    private LocalDate date;
    private String location;
    private String primaryReference;
    private String secondaryReference;
    private boolean misattributed;
    private boolean paraphrased;
    private AuthorResponse author;
    private CharacterResponse character;
    private List<CategoryResponse> tones;
    private List<CategoryResponse> themes;
    private List<CategoryResponse> forms;
    private List<CategoryResponse> sources;

    @Schema(description = "The author's age at the time this quote was written or spoken")
    private Integer authorAgeAtQuote;
}
