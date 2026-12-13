package com.prismql.parser;

/**
 * Public parsing API for PrismQL queries.
 *
 * <p>Implementations may customize parsing or validation behavior for an application, for example
 * to integrate repository-specific field metadata or to adapt parse results.</p>
 *
 * <p>The default implementation is {@link PrismQlParser}. Library integrations that accept this
 * interface can be supplied with either the default implementation or an application-defined
 * implementation.</p>
 */
@FunctionalInterface
public interface PrismQlParserApi {
    /**
     * Parses and validates a PrismQL query.
     *
     * @param query the raw query text, or {@code null} to represent an empty query
     * @return the parse, mapping, JPQL, criteria, sort, and validation result
     */
    PrismQlParseResult parse(String query);
}
