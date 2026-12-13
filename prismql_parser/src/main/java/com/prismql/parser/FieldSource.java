package com.prismql.parser;

import java.util.List;

/**
 * Supplies field definitions used to parse and validate PrismQL queries.
 *
 * <p>Implementations may return static fields or load metadata from a database or remote API.
 * Field definitions should be stable for the lifetime of a parser or validator instance.</p>
 */
@FunctionalInterface
public interface FieldSource {
    /**
     * Returns the fields available to PrismQL.
     *
     * @return a list of field definitions; implementations should not return {@code null}
     */
    List<FieldDefinition> getFields();
}
