package org.gilgood.repository;

import jakarta.persistence.LockModeType;
import org.gilgood.entity.Quote;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface QuoteRepository extends JpaRepository<Quote, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select q from Quote q where q.id = :id")
    Optional<Quote> findForDeletion(Long id);

    List<Quote> findByAuthorId(Long authorId);
    Page<Quote> findByAuthorId(Long authorId, Pageable pageable);

    @Query("""
            SELECT DISTINCT q
            FROM Quote q
            WHERE (:authorId IS NULL OR q.author.id = :authorId)
              AND (:characterId IS NULL OR q.character.id = :characterId)
              AND (:filterMisattributed = false OR q.misattributed = :misattributed)
              AND (:filterParaphrased = false OR q.paraphrased = :paraphrased)
              AND (:filterTones = false OR EXISTS (
                  SELECT tone.id
                  FROM Quote categorizedQuote JOIN categorizedQuote.tones tone
                  WHERE categorizedQuote = q AND tone.id IN :toneIds
              ))
              AND (:filterThemes = false OR EXISTS (
                  SELECT theme.id
                  FROM Quote categorizedQuote JOIN categorizedQuote.themes theme
                  WHERE categorizedQuote = q AND theme.id IN :themeIds
              ))
              AND (:filterForms = false OR EXISTS (
                  SELECT form.id
                  FROM Quote categorizedQuote JOIN categorizedQuote.forms form
                  WHERE categorizedQuote = q AND form.id IN :formIds
              ))
              AND (:filterSources = false OR EXISTS (
                  SELECT source.id
                  FROM Quote categorizedQuote JOIN categorizedQuote.sources source
                  WHERE categorizedQuote = q AND source.id IN :sourceIds
              ))
            ORDER BY q.id ASC
            """)
    Page<Quote> filterQuotes(
            @Param("authorId") Long authorId,
            @Param("characterId") Long characterId,
            @Param("filterMisattributed") boolean filterMisattributed,
            @Param("misattributed") boolean misattributed,
            @Param("filterParaphrased") boolean filterParaphrased,
            @Param("paraphrased") boolean paraphrased,
            @Param("filterTones") boolean filterTones, @Param("toneIds") List<Long> toneIds,
            @Param("filterThemes") boolean filterThemes, @Param("themeIds") List<Long> themeIds,
            @Param("filterForms") boolean filterForms, @Param("formIds") List<Long> formIds,
            @Param("filterSources") boolean filterSources, @Param("sourceIds") List<Long> sourceIds,
            Pageable pageable);

    /** Use QuoteSearchText.normalizeQuery to stem query words while retaining phrase boundaries. */
    @Query(value = """
            SELECT q.*
            FROM quotes q
            WHERE MATCH(q.search_text) AGAINST (:query IN NATURAL LANGUAGE MODE) > 0
              AND (:authorId IS NULL OR q.author_id = :authorId)
              AND (:characterId IS NULL OR q.character_id = :characterId)
              AND (:filterMisattributed = false OR q.misattributed = :misattributed)
              AND (:filterParaphrased = false OR q.paraphrased = :paraphrased)
              AND (:filterTones = false OR EXISTS (
                  SELECT 1 FROM quote_tones qt WHERE qt.quote_id = q.id AND qt.tone_id IN (:toneIds)
              ))
              AND (:filterThemes = false OR EXISTS (
                  SELECT 1 FROM quote_themes qth WHERE qth.quote_id = q.id AND qth.theme_id IN (:themeIds)
              ))
              AND (:filterForms = false OR EXISTS (
                  SELECT 1 FROM quote_forms qf WHERE qf.quote_id = q.id AND qf.form_id IN (:formIds)
              ))
              AND (:filterSources = false OR EXISTS (
                  SELECT 1 FROM quote_sources qs WHERE qs.quote_id = q.id AND qs.source_id IN (:sourceIds)
              ))
            ORDER BY MATCH(q.search_text) AGAINST (:query IN NATURAL LANGUAGE MODE) DESC, q.id ASC
            """, countQuery = """
            SELECT COUNT(*)
            FROM quotes q
            WHERE MATCH(q.search_text) AGAINST (:query IN NATURAL LANGUAGE MODE) > 0
              AND (:authorId IS NULL OR q.author_id = :authorId)
              AND (:characterId IS NULL OR q.character_id = :characterId)
              AND (:filterMisattributed = false OR q.misattributed = :misattributed)
              AND (:filterParaphrased = false OR q.paraphrased = :paraphrased)
              AND (:filterTones = false OR EXISTS (
                  SELECT 1 FROM quote_tones qt WHERE qt.quote_id = q.id AND qt.tone_id IN (:toneIds)
              ))
              AND (:filterThemes = false OR EXISTS (
                  SELECT 1 FROM quote_themes qth WHERE qth.quote_id = q.id AND qth.theme_id IN (:themeIds)
              ))
              AND (:filterForms = false OR EXISTS (
                  SELECT 1 FROM quote_forms qf WHERE qf.quote_id = q.id AND qf.form_id IN (:formIds)
              ))
              AND (:filterSources = false OR EXISTS (
                  SELECT 1 FROM quote_sources qs WHERE qs.quote_id = q.id AND qs.source_id IN (:sourceIds)
              ))
            """, nativeQuery = true)
    Page<Quote> search(
            @Param("query") String query,
            @Param("authorId") Long authorId,
            @Param("characterId") Long characterId,
            @Param("filterMisattributed") boolean filterMisattributed,
            @Param("misattributed") boolean misattributed,
            @Param("filterParaphrased") boolean filterParaphrased,
            @Param("paraphrased") boolean paraphrased,
            @Param("filterTones") boolean filterTones, @Param("toneIds") List<Long> toneIds,
            @Param("filterThemes") boolean filterThemes, @Param("themeIds") List<Long> themeIds,
            @Param("filterForms") boolean filterForms, @Param("formIds") List<Long> formIds,
            @Param("filterSources") boolean filterSources, @Param("sourceIds") List<Long> sourceIds,
            Pageable pageable);

    default Page<Quote> filterByCategories(Long authorId, Long characterId,
                                           boolean filterTones, List<Long> toneIds,
                                           boolean filterThemes, List<Long> themeIds,
                                           boolean filterForms, List<Long> formIds,
                                           boolean filterSources, List<Long> sourceIds,
                                           Pageable pageable) {
        return filterQuotes(authorId, characterId, false, false, false, false,
                filterTones, toneIds, filterThemes, themeIds, filterForms, formIds,
                filterSources, sourceIds, pageable);
    }

    default Page<Quote> search(String query, Long authorId, Long characterId,
                               boolean filterTones, List<Long> toneIds,
                               boolean filterThemes, List<Long> themeIds,
                               boolean filterForms, List<Long> formIds,
                               boolean filterSources, List<Long> sourceIds,
                               Pageable pageable) {
        return search(query, authorId, characterId, false, false, false, false,
                filterTones, toneIds, filterThemes, themeIds, filterForms, formIds,
                filterSources, sourceIds, pageable);
    }

    default List<Quote> search(String query, Long authorId,
                               boolean filterTones, List<Long> toneIds,
                               boolean filterThemes, List<Long> themeIds,
                               boolean filterForms, List<Long> formIds,
                               boolean filterSources, List<Long> sourceIds) {
        return search(query, authorId, null, false, false, false, false,
                filterTones, toneIds, filterThemes, themeIds,
                filterForms, formIds, filterSources, sourceIds, Pageable.unpaged()).getContent();
    }

    default List<Quote> search(String query, Long authorId) {
        return search(query, authorId, false, List.of(0L), false, List.of(0L),
                false, List.of(0L), false, List.of(0L));
    }
}
