package com.prismql.parser;

import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

public final class JpaCriteriaQueryBuilder {
    public Predicate buildPredicate(CriteriaBuilder cb, Root<?> root, PrismQlParseResult parsed) {
        if (parsed.filterExpression() != null) {
            return buildExpression(cb, root, parsed.filterExpression());
        }
        List<Predicate> predicates = new ArrayList<>();
        for (Criterion criterion : parsed.criteria()) {
            predicates.add(buildCriterion(cb, root, criterion));
        }
        if (predicates.isEmpty()) {
            return cb.conjunction();
        }
        return cb.and(predicates.toArray(Predicate[]::new));
    }

    private Predicate buildExpression(CriteriaBuilder cb, Root<?> root, FilterExpression expression) {
        if (expression.isCriterion()) {
            return buildCriterion(cb, root, expression.criterion());
        }
        Predicate left = buildExpression(cb, root, expression.left());
        Predicate right = buildExpression(cb, root, expression.right());
        return expression.isOr() ? cb.or(left, right) : cb.and(left, right);
    }

    private Predicate buildCriterion(CriteriaBuilder cb, Root<?> root, Criterion criterion) {
        if (criterion.fieldType() == FieldType.NUMBER) {
            return numberPredicate(cb, root, criterion);
        }
        if (criterion.fieldType() == FieldType.DATE) {
            return datePredicate(cb, root, criterion);
        }
        return stringPredicate(cb, root, criterion);
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private Predicate stringPredicate(CriteriaBuilder cb, Root<?> root, Criterion criterion) {
        jakarta.persistence.criteria.Path path = root.get(criterion.columnName());
        List<String> values = criterion.values();
        return switch (criterion.operator()) {
            case "=" -> cb.equal(path, values.get(0));
            case "!=" -> cb.notEqual(path, values.get(0));
            case "~" -> cb.like(path.as(String.class), "%" + escapeLikeValue(values.get(0)) + "%", '\\');
            case "!~" -> cb.notLike(path.as(String.class), "%" + escapeLikeValue(values.get(0)) + "%", '\\');
            case "IN" -> path.in(values);
            case "NOT IN" -> cb.not(path.in(values));
            default -> cb.conjunction();
        };
    }

    private String escapeLikeValue(String value) {
        return value
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private Predicate numberPredicate(CriteriaBuilder cb, Root<?> root, Criterion criterion) {
        jakarta.persistence.criteria.Path path = root.get(criterion.columnName());
        double value = Double.parseDouble(criterion.values().get(0));
        return switch (criterion.operator()) {
            case "=" -> cb.equal(path, value);
            case "!=" -> cb.notEqual(path, value);
            case ">" -> cb.gt(path.as(Double.class), value);
            case ">=" -> cb.ge(path.as(Double.class), value);
            case "<" -> cb.lt(path.as(Double.class), value);
            case "<=" -> cb.le(path.as(Double.class), value);
            case "IN" -> path.in(criterion.values().stream().map(Double::parseDouble).toList());
            case "NOT IN" -> cb.not(path.in(criterion.values().stream().map(Double::parseDouble).toList()));
            default -> cb.conjunction();
        };
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private Predicate datePredicate(CriteriaBuilder cb, Root<?> root, Criterion criterion) {
        jakarta.persistence.criteria.Path path = root.get(criterion.columnName());
        if ("BETWEEN".equals(criterion.operator())) {
            return cb.between(path.as(LocalDate.class),
                    LocalDate.parse(criterion.values().get(0)),
                    LocalDate.parse(criterion.values().get(1)));
        }
        return cb.equal(path, LocalDate.parse(criterion.values().get(0)));
    }
}
