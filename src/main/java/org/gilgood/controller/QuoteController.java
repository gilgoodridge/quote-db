package org.gilgood.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import jakarta.validation.Valid;
import org.gilgood.dto.CreateQuoteRequest;
import org.gilgood.dto.QuoteResponse;
import org.gilgood.dto.UpdateQuoteRequest;
import org.gilgood.entity.Quote;
import org.gilgood.entity.CandidateStatus;
import org.gilgood.mapper.QuoteMapper;
import org.gilgood.repository.QuoteRepository;
import org.gilgood.search.QuoteSearchText;
import org.gilgood.service.QuoteDeletionService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PagedModel;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/quotes")
public class QuoteController {

    @Autowired
    private QuoteRepository quoteRepository;

    @Autowired
    private QuoteMapper quoteMapper;

    @Autowired
    private QuoteDeletionService quoteDeletionService;

    @GetMapping
    @Transactional(readOnly = true)
    @Operation(summary = "List quotes with optional filters",
            description = "Optionally filters by author, character and category IDs and searches quote text using MySQL natural-language " +
                    "FULLTEXT search with Snowball English (Porter2) stemming of quotes and queries. Search results are " +
                    "ordered by relevance, then ID. Double quotes preserve phrase matching over stemmed words. " +
                    "Category dimensions are combined with the author, character and text filters using AND; multiple IDs in " +
                    "one dimension match any selected ID. No connector syntax is parsed. Omitted or blank query " +
                    "preserves normal listing behavior. Optional misattributed and paraphrased boolean filters are mutually " +
                    "exclusive: omitted includes either value, true includes flagged quotes, and false excludes them. " +
                    "MySQL stopwords and minimum indexed word length apply; this " +
                    "is not substring or semantic search. Returns a page; page is zero-based (default 0), " +
                    "size defaults to 20 and must be between 1 and 100. Non-search results are ordered by ID ascending.")
    public PagedModel<QuoteResponse> listQuotes(
            @RequestParam(required = false) Long authorId,
            @RequestParam(required = false) Long characterId,
            @Parameter(description = "Plain-text search terms; any searchable word can match")
            @RequestParam(required = false) String query,
            @Parameter(description = "One or more tone IDs; matching any ID")
            @RequestParam(required = false) List<Long> toneIds,
            @Parameter(description = "One or more theme IDs; matching any ID")
            @RequestParam(required = false) List<Long> themeIds,
            @Parameter(description = "One or more form IDs; matching any ID")
            @RequestParam(required = false) List<Long> formIds,
            @Parameter(description = "One or more source IDs; matching any ID")
            @RequestParam(required = false) List<Long> sourceIds,
            @Parameter(description = "Filter misattributed quotes: true for only flagged, false to exclude flagged")
            @RequestParam(required = false) Boolean misattributed,
            @Parameter(description = "Filter paraphrased quotes: true for only flagged, false to exclude flagged")
            @RequestParam(required = false) Boolean paraphrased,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (misattributed != null && paraphrased != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "misattributed and paraphrased filters cannot be combined");
        }
        var pageable = Pagination.request(page, size);
        boolean filterTones = hasValues(toneIds);
        boolean filterThemes = hasValues(themeIds);
        boolean filterForms = hasValues(formIds);
        boolean filterSources = hasValues(sourceIds);
        boolean filterMisattributed = misattributed != null;
        boolean filterParaphrased = paraphrased != null;
        boolean filterCategories = filterTones || filterThemes || filterForms || filterSources;
        Page<Quote> quotes;
        if (query != null && !query.isBlank()) {
            quotes = quoteRepository.search(
                    QuoteSearchText.normalizeQuery(query), authorId, characterId,
                    filterMisattributed, Boolean.TRUE.equals(misattributed),
                    filterParaphrased, Boolean.TRUE.equals(paraphrased),
                    filterTones, idsOrSentinel(toneIds),
                    filterThemes, idsOrSentinel(themeIds),
                    filterForms, idsOrSentinel(formIds),
                    filterSources, idsOrSentinel(sourceIds), pageable);
        } else if (filterCategories || characterId != null || filterMisattributed || filterParaphrased) {
            quotes = quoteRepository.filterQuotes(
                    authorId, characterId,
                    filterMisattributed, Boolean.TRUE.equals(misattributed),
                    filterParaphrased, Boolean.TRUE.equals(paraphrased),
                    filterTones, idsOrSentinel(toneIds),
                    filterThemes, idsOrSentinel(themeIds),
                    filterForms, idsOrSentinel(formIds),
                    filterSources, idsOrSentinel(sourceIds), pageable);
        } else {
            quotes = authorId != null
                    ? quoteRepository.findByAuthorId(authorId, pageable.withSort(Sort.by("id")))
                    : quoteRepository.findAll(pageable.withSort(Sort.by("id")));
        }
        return new PagedModel<>(quotes.map(quoteMapper::toResponse));
    }

    private boolean hasValues(List<Long> ids) {
        return ids != null && !ids.isEmpty();
    }

    private List<Long> idsOrSentinel(List<Long> ids) {
        return hasValues(ids) ? ids : List.of(0L);
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    @Operation(summary = "Get a quote by ID")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Quote found"),
            @ApiResponse(responseCode = "404", description = "Quote not found")
    })
    public QuoteResponse getQuote(@PathVariable Long id) {
        Quote quote = quoteRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Quote not found with ID: " + id));
        return quoteMapper.toResponse(quote);
    }

    @PostMapping
    @Transactional
    @Operation(summary = "Create new quote",
            description = "authorId is required even when optional characterId identifies a fictional speaker. " +
                    "Omitted or null characterId leaves the quote without a character; unknown or nonpositive IDs return 400. " +
                    "Optional toneIds, themeIds, formIds and sourceIds allow multiple selections from " +
                    "GET /api/categories. Omitted, null or empty arrays leave a dimension unassigned. " +
                    "misattributed and paraphrased default to false. " +
                    "Unknown or invalid category IDs return 400.")
    public QuoteResponse addQuote(@Valid @RequestBody CreateQuoteRequest request) {
        Quote quote = quoteMapper.toEntity(request);
        Quote saved = quoteRepository.save(quote);
        return quoteMapper.toResponse(saved);
    }

    @PutMapping("/{id}")
    @Transactional
    @Operation(
            summary = "Replace quote (full update)",
            description = "Replaces the entire quote record. " +
                    "Any optional fields omitted or set to null will be deleted from the database. " +
                    "Omitted or null characterId clears the fictional speaker; authorId remains required. " +
                    "Unknown or nonpositive characterId returns 400 without changing the quote. " +
                    "This includes toneIds, themeIds, formIds and sourceIds; empty arrays also clear selections. " +
                    "Omitted misattributed and paraphrased values reset to false. " +
                    "Unknown or invalid category IDs return 400 without changing the quote. " +
                    "Required fields (text, authorId) must be provided; missing required fields will return 400 Bad Request."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Quote updated successfully"),
            @ApiResponse(responseCode = "400", description = "Missing required fields"),
            @ApiResponse(responseCode = "404", description = "Quote not found")
    })
    public QuoteResponse updateQuote(@PathVariable Long id, @Valid @RequestBody UpdateQuoteRequest request) {
        Quote quote = quoteRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Quote not found with ID: " + id));
        quoteMapper.updateEntity(request, quote);
        Quote updated = quoteRepository.save(quote);
        return quoteMapper.toResponse(updated);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete quote", description =
            "Linked candidate quotes return a QUOTE_LINKED_TO_CANDIDATES problem (409). " +
                    "Explicit candidateStatus=PENDING or REJECTED changes all linked candidates to that status, " +
                    "clears their published-quote links and deletes the quote in one transaction. " +
                    "Candidate text, provenance and candidate-author links are preserved.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Quote deleted"),
            @ApiResponse(responseCode = "400", description = "Invalid candidateStatus"),
            @ApiResponse(responseCode = "409", description = "Quote is linked to candidate review data")
    })
    public void deleteQuote(@PathVariable Long id,
                            @RequestParam(required = false) CandidateStatus candidateStatus) {
        quoteDeletionService.delete(id, candidateStatus);
    }
}
