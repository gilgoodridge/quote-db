package org.gilgood.controller;

import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.gilgood.dto.*;
import org.gilgood.entity.CandidateStatus;
import org.gilgood.service.CandidateService;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PagedModel;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/candidate-authors")
@RequiredArgsConstructor
public class CandidateAuthorController {
    private final CandidateService candidates;

    @GetMapping
    @Operation(summary = "List candidate authors", description =
            "Optional status and case-insensitive fullName substring query, combined with AND. " +
                    "ID ascending; zero-based page, size 1-100.")
    public PagedModel<CandidateAuthorResponse> list(
            @RequestParam(required = false) CandidateStatus status,
            @RequestParam(required = false) String query,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return candidates.listAuthors(status, query, Pagination.request(page, size).withSort(Sort.by("id")));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get a candidate author")
    public CandidateAuthorResponse get(@PathVariable Long id) {
        return candidates.getAuthor(id);
    }

    @PostMapping
    @Operation(summary = "Import a candidate author", description =
            "New importKey creates a PENDING candidate. Repeated key returns the existing candidate " +
                    "without overwriting review changes or provenance; conflicting source identity returns 409.")
    public CandidateAuthorResponse importAuthor(@Valid @RequestBody ImportCandidateAuthorRequest request) {
        return candidates.importAuthor(request);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace candidate author review fields", description =
            "Requires fullName and status. Omitted/null publishedAuthorId clears the link. " +
                    "Import identity and provenance stay unchanged. Does not publish an author.")
    public CandidateAuthorResponse update(@PathVariable Long id,
                                           @Valid @RequestBody UpdateCandidateAuthorRequest request) {
        return candidates.updateAuthor(id, request);
    }

    @PostMapping("/{id}/snooze-quotes")
    @Operation(summary = "Snooze all quotes linked to a candidate author",
            description = "Sets all linked candidate quote statuses to SNOOZED without changing the author.")
    public CandidateAuthorResponse snoozeQuotes(@PathVariable Long id) {
        return candidates.snoozeAuthorQuotes(id);
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject a candidate author and all linked quotes",
            description = "Sets the author and all linked candidate quote statuses to REJECTED without deleting data.")
    public CandidateAuthorResponse reject(@PathVariable Long id) {
        return candidates.rejectAuthorAndQuotes(id);
    }

    @PostMapping("/{id}/promote")
    @Operation(summary = "Create and link a published author atomically",
            description = "Creates the author and approves the candidate in one transaction. Repeated calls return the existing promotion.")
    public CandidateAuthorPromotionResponse promote(@PathVariable Long id,
                                                    @Valid @RequestBody CreateAuthorRequest request) {
        return candidates.promoteNewAuthor(id, request);
    }

    @PostMapping("/{id}/link")
    @Operation(summary = "Link an existing published author atomically",
            description = "Links and approves the candidate in one transaction. Repeated calls return the existing promotion.")
    public CandidateAuthorPromotionResponse link(@PathVariable Long id,
                                                 @Valid @RequestBody LinkCandidateAuthorRequest request) {
        return candidates.promoteExistingAuthor(id, request);
    }
}
