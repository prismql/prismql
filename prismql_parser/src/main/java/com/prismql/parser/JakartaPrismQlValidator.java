package com.prismql.parser;

import java.util.List;

public final class JakartaPrismQlValidator {
    private final PrismQlParserApi parser;

    public JakartaPrismQlValidator(List<FieldDefinition> fields) {
        this.parser = new PrismQlParser(fields);
    }

    /**
     * Creates a validator using a custom parser implementation.
     *
     * @param parser custom parser implementation; must not be {@code null}
     */
    public JakartaPrismQlValidator(PrismQlParserApi parser) {
        if (parser == null) {
            throw new IllegalArgumentException("Parser must not be null");
        }
        this.parser = parser;
    }

    public PrismQlParseResult validateAndParse(String query) {
        return parser.parse(query);
    }

    public boolean isValid(String query) {
        return validateAndParse(query).isValid();
    }
}
