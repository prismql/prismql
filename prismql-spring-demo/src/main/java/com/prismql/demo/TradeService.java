package com.prismql.demo;

import com.prismql.parser.Criterion;
import com.prismql.parser.FilterExpression;
import com.prismql.parser.PrismQlParseResult;
import com.prismql.parser.SortCriterion;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

@Service
public class TradeService {
    private final TradeRepository repository;

    public TradeService(TradeRepository repository) {
        this.repository = repository;
    }

    public List<Trade> search(PrismQlParseResult parsed) {
        List<Trade> result = repository.findAll().stream()
                .filter(trade -> matches(trade, parsed.filterExpression()))
                .toList();

        if (!parsed.sortCriteria().isEmpty()) {
            return result.stream().sorted(tradeComparator(parsed.sortCriteria())).toList();
        }
        return result;
    }

    private boolean matches(Trade trade, FilterExpression expression) {
        if (expression == null) {
            return true;
        }
        if (expression.isCriterion()) {
            return matches(trade, expression.criterion());
        }
        if (expression.isAnd()) {
            return matches(trade, expression.left()) && matches(trade, expression.right());
        }
        if (expression.isOr()) {
            return matches(trade, expression.left()) || matches(trade, expression.right());
        }
        return true;
    }

    private boolean matches(Trade trade, Criterion criterion) {
        String operator = criterion.operator();
        List<String> values = criterion.values();
        return switch (criterion.columnName()) {
            case "symbol" -> stringMatches(trade.getSymbol(), operator, values);
            case "side" -> stringMatches(trade.getSide(), operator, values);
            case "status" -> stringMatches(trade.getStatus(), operator, values);
            case "exchange" -> stringMatches(trade.getExchange(), operator, values);
            case "strategy" -> stringMatches(trade.getStrategy(), operator, values);
            case "account" -> stringMatches(trade.getAccount(), operator, values);
            case "comment_text" -> stringMatches(trade.getCommentText(), operator, values);
            case "description_text" -> stringMatches(trade.getDescriptionText(), operator, values);
            case "quantity" -> numberMatches(BigDecimal.valueOf(trade.getQuantity()), operator, values);
            case "price" -> numberMatches(trade.getPrice(), operator, values);
            case "trade_date" -> dateMatches(trade.getTradeDate(), operator, values);
            default -> false;
        };
    }

    private boolean stringMatches(String actual, String operator, List<String> values) {
        if (actual == null || values.isEmpty()) return false;
        String a = actual.toLowerCase(Locale.ROOT);
        String v = values.get(0).toLowerCase(Locale.ROOT);
        return switch (operator) {
            case "=" -> a.equals(v);
            case "!=" -> !a.equals(v);
            case "~" -> a.contains(v);
            case "!~" -> !a.contains(v);
            case "IN" -> values.stream().map(x -> x.toLowerCase(Locale.ROOT)).anyMatch(a::equals);
            case "NOT IN" -> values.stream().map(x -> x.toLowerCase(Locale.ROOT)).noneMatch(a::equals);
            default -> false;
        };
    }

    private boolean numberMatches(BigDecimal actual, String operator, List<String> values) {
        if (values.isEmpty()) return false;
        BigDecimal value = new BigDecimal(values.get(0));
        return switch (operator) {
            case "=" -> actual.compareTo(value) == 0;
            case "!=" -> actual.compareTo(value) != 0;
            case ">" -> actual.compareTo(value) > 0;
            case ">=" -> actual.compareTo(value) >= 0;
            case "<" -> actual.compareTo(value) < 0;
            case "<=" -> actual.compareTo(value) <= 0;
            case "IN" -> values.stream().anyMatch(v -> actual.compareTo(new BigDecimal(v)) == 0);
            case "NOT IN" -> values.stream().noneMatch(v -> actual.compareTo(new BigDecimal(v)) == 0);
            default -> false;
        };
    }

    private boolean dateMatches(LocalDate actual, String operator, List<String> values) {
        if (values.isEmpty()) return false;
        LocalDate first = LocalDate.parse(values.get(0));
        if ("BETWEEN".equals(operator) && values.size() > 1) {
            LocalDate second = LocalDate.parse(values.get(1));
            return !actual.isBefore(first) && !actual.isAfter(second);
        }
        return actual.equals(first);
    }

    private Comparator<Trade> tradeComparator(List<SortCriterion> sorts) {
        Comparator<Trade> comparator = null;
        for (SortCriterion sort : sorts) {
            Comparator<Trade> fieldComparator = switch (sort.columnName()) {
                case "symbol" -> Comparator.comparing(Trade::getSymbol);
                case "side" -> Comparator.comparing(Trade::getSide);
                case "account" -> Comparator.comparing(Trade::getAccount);
                case "quantity" -> Comparator.comparing(Trade::getQuantity);
                case "price" -> Comparator.comparing(Trade::getPrice);
                case "trade_date" -> Comparator.comparing(Trade::getTradeDate);
                case "status" -> Comparator.comparing(Trade::getStatus);
                case "exchange" -> Comparator.comparing(Trade::getExchange);
                case "comment_text" -> Comparator.comparing(Trade::getCommentText);
                case "description_text" -> Comparator.comparing(Trade::getDescriptionText);
                default -> Comparator.comparing(Trade::getId);
            };
            if ("DESC".equalsIgnoreCase(sort.direction())) {
                fieldComparator = fieldComparator.reversed();
            }
            comparator = comparator == null ? fieldComparator : comparator.thenComparing(fieldComparator);
        }
        return comparator;
    }
}
