package com.prismql.parser;

import java.util.List;
import java.util.Locale;

public enum FieldType {
    STRING,
    NUMBER,
    DATE;

    public static FieldType from(String value) {
        if (value == null) {
            throw new IllegalArgumentException("Field type is required");
        }
        return valueOf(value.trim().toUpperCase(Locale.ROOT));
    }

    public List<String> operators() {
        return switch (this) {
            case STRING -> List.of("=", "!=", "~", "!~", "IN", "NOT IN");
            case NUMBER -> List.of("=", "!=", ">", ">=", "<", "<=", "IN", "NOT IN");
            case DATE -> List.of("=", "BETWEEN");
        };
    }
}
