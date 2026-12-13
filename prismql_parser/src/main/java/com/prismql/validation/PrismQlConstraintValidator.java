package com.prismql.validation;

import com.prismql.parser.FieldDefinition;
import com.prismql.parser.FieldSource;
import com.prismql.parser.PrismQlParseResult;
import com.prismql.parser.PrismQlParser;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.lang.reflect.InvocationTargetException;
import java.util.List;

public final class PrismQlConstraintValidator
        implements ConstraintValidator<PrismQlValid, String> {
    private PrismQlParser parser;

    @Override
    public void initialize(PrismQlValid constraintAnnotation) {
        try {
            FieldSource source = constraintAnnotation.source().getDeclaredConstructor().newInstance();
            parser = new PrismQlParser(source.getFields());
        } catch (InstantiationException | IllegalAccessException | InvocationTargetException
                 | NoSuchMethodException ex) {
            throw new IllegalArgumentException(
                    "Field source must have a public no-argument constructor", ex);
        }
    }

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null || value.isBlank()) {
            return true;
        }
        PrismQlParseResult result = parser.parse(value);
        if (result.isValid()) {
            return true;
        }
        context.disableDefaultConstraintViolation();
        for (var issue : result.issues()) {
            context.buildConstraintViolationWithTemplate(issue.message()).addConstraintViolation();
        }
        return false;
    }
}
