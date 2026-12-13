package com.prismql.parser;

import java.util.Collections;
import java.util.List;

public record FieldDefinition(
        String entityName,
        String columnId,
        String displayName,
        FieldType type,
        String regex,
        String regexErrorMessage,
        List<String> suggestList,
        boolean required,
        boolean mandatory,
        String defaultOperator,
        String defaultValue,
        boolean sortable
) {
    public FieldDefinition {
        suggestList = suggestList == null ? Collections.emptyList() : List.copyOf(suggestList);
    }

    public FieldDefinition(
            String entityName,
            String columnId,
            String displayName,
            FieldType type,
            String regex,
            String regexErrorMessage,
            List<String> suggestList,
            boolean required,
            boolean mandatory,
            String defaultOperator,
            String defaultValue) {
        this(entityName, columnId, displayName, type, regex, regexErrorMessage,
                suggestList, required, mandatory, defaultOperator, defaultValue, true);
    }

    public String mappedName() {
        return entityName == null || entityName.isBlank()
                ? columnId
                : entityName + "." + columnId;
    }

    public boolean isMandatory() {
        return required || mandatory;
    }

    public boolean isSortable() {
        return sortable;
    }
}
