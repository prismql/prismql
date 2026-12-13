package com.prismql.parser;

public record ValidationIssue(String message, int start, int end) {
}
