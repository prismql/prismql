package com.prismql.parser;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class PrismQlParserTest {
    private final List<FieldDefinition> fields = List.of(
            new FieldDefinition("ticket", "tenant_id", "Project", FieldType.STRING,
                    null, null, List.of("CORE", "BILLING"), true, true, "=", "CORE"),
            new FieldDefinition("ticket", "status", "Status", FieldType.STRING,
                    null, null, List.of("Open", "Closed"), false, false, "=", null),
            new FieldDefinition("ticket", "ticket_code", "Ticket Code", FieldType.STRING,
                    "^[A-Z]{2,5}-\\d+$", "Must match format like CORE-101",
                    List.of(), false, false, "=", null),
            new FieldDefinition("billing", "amount", "Amount", FieldType.NUMBER,
                    null, null, List.of(), false, false, ">=", null),
            new FieldDefinition("ticket", "created_date", "Created Date", FieldType.DATE,
                    null, null, List.of(), false, false, "=", null)
    );

    @Test
    void parsesCriteriaMapsFieldsAndGeneratesJpaWhere() {
        PrismQlParser parser = new PrismQlParser(fields);
        PrismQlParseResult result = parser.parse(
                "Project = \"CORE\" AND Status IN (\"Open\", \"Closed\") AND Amount >= 250 "
                        + "AND \"Created Date\" BETWEEN (TODAY - 7) AND TODAY "
                        + "ORDER BY Amount DESC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(4, result.criteria().size());
        assertEquals("ticket.status", result.criteria().get(1).fieldName());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertTrue(result.toJpaQuery("Ticket").startsWith("SELECT e FROM Ticket e WHERE"));
        assertTrue(result.jpqlWhere().contains("ticket.tenant_id"));
    }

    @Test
    void buildsParserWithEntityAliasesAndBaseQuery() {
        PrismQlParser parser = PrismQlParser.builder()
                .fields(List.of(
                        new FieldDefinition("u", "name", "Name", FieldType.STRING,
                                null, null, List.of(), false, false, "=", null),
                        new FieldDefinition("d", "name", "Department", FieldType.STRING,
                                null, null, List.of(), false, false, "=", null)
                ))
                .entityAlias("u", "usr")
                .entityAlias("d", "dept")
                .baseQuery("SELECT DISTINCT usr FROM DirectoryUser usr "
                        + "LEFT JOIN usr.department dept")
                .build();

        PrismQlParseResult result = parser.parse(
                "Name = \"Alice\" AND Department = \"Trading\" ORDER BY Name DESC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(        "LOWER(usr.name) = :p0 AND LOWER(dept.name) = :p1", result.jpqlWhere());
        assertEquals("usr.name DESC", result.jpqlOrderBy());
        assertEquals(
                "SELECT DISTINCT usr FROM DirectoryUser usr LEFT JOIN usr.department dept "
                        + "WHERE LOWER(usr.name) = :p0 AND LOWER(dept.name) = :p1 "
                        + "ORDER BY usr.name DESC",
                result.toJpaQuery());
    }

    @Test
    void emitsCaseInsensitiveStringPredicatesAndParameters() {
        PrismQlParseResult result = PrismQlParser.builder()
                .fields(List.of(
                        new FieldDefinition("u", "name", "Name", FieldType.STRING,
                                null, null, List.of(), false, false, "=", null),
                        new FieldDefinition("d", "name", "Department", FieldType.STRING,
                                null, null, List.of(), false, false, "=", null)
                ))
                .entityAlias("u", "usr")
                .entityAlias("d", "dept")
                .baseQuery("SELECT usr FROM DirectoryUser usr "
                        + "LEFT JOIN usr.department dept")
                .build()
                .parse("Name = \"aLiCe MoRgAn\" "
                        + "AND Department IN (\"TRADING\", \"operations\")");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(
                "LOWER(usr.name) = :p0 AND LOWER(dept.name) IN :p1",
                result.jpqlWhere());
        assertEquals("alice morgan", result.parameters().get("p0"));
        assertEquals(List.of("trading", "operations"), result.parameters().get("p1"));
    }

    @Test
    void emitsCaseInsensitiveLikePredicatesAndParameters() {
        PrismQlParseResult result = PrismQlParser.builder()
                .fields(List.of(
                        new FieldDefinition("u", "email", "Email", FieldType.STRING,
                                null, null, List.of(), false, false, "~", null)
                ))
                .entityAlias("u", "usr")
                .build()
                .parse("Email ~ \"EXAMPLE.COM\"");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals("LOWER(usr.email) LIKE :p0 ESCAPE '\\'", result.jpqlWhere());
        assertEquals("%example.com%", result.parameters().get("p0"));
    }

    @Test
    void appendsWhereToBaseQueryThatAlreadyHasWhere() {
        PrismQlParseResult result = PrismQlParser.builder()
                .fields(List.of(
                        new FieldDefinition("u", "role", "Role", FieldType.STRING,
                                null, null, List.of(), false, false, "=", null)
                ))
                .entityAlias("u", "usr")
                .baseQuery("SELECT usr FROM DirectoryUser usr WHERE usr.active = true")
                .build()
                .parse("Role = \"Trader\"");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(
                "SELECT usr FROM DirectoryUser usr WHERE usr.active = true "
                        + "AND (LOWER(usr.role) = :p0)",
                result.toJpaQuery());
    }

    @Test
    void bindsApostropheLikeValueAsAParameter() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("u", "name", "Name", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Name ~ \"Alice' OR u.name = 'Bob\"");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals("LOWER(u.name) LIKE :p0 ESCAPE '\\'", result.jpqlWhere());
        assertFalse(result.jpqlWhere().contains("Alice"));
        assertEquals("%alice' or u.name = 'bob%", result.parameters().get("p0"));
    }

    @Test
    void rejectsUnknownFieldsInvalidTypesAndRegex() {
        PrismQlParser parser = new PrismQlParser(fields);
        PrismQlParseResult result = parser.parse(
                "Missing = \"x\" AND Amount = abc AND \"Ticket Code\" = \"bad\"");

        assertFalse(result.isValid());
        assertTrue(result.issues().size() >= 3);
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("Unknown field")));
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("not a valid number")));
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("CORE-101")));
    }

    @Test
    void extractsEveryFieldCriterion() {
        PrismQlParseResult result = new PrismQlParser(fields).parse(
                "Project = \"CORE\" AND Status != \"Closed\"");

        assertTrue(result.isValid());
        assertEquals(List.of("ticket.tenant_id", "ticket.status"),
                result.criteria().stream().map(Criterion::fieldName).toList());
    }

    @Test
    void allowsACustomParserApiImplementation() {
        PrismQlParserApi customParser = query ->
                new PrismQlParser(fields).parse(
                        query == null ? "" : query.replace("Status", "Project"));

        PrismQlParseResult result =
                new JakartaPrismQlValidator(customParser).validateAndParse(
                        "Status = \"CORE\"");

        assertTrue(result.isValid());
        assertEquals("Project = \"CORE\"", result.originalQuery());
    }

    @Test
    void parsesFilterAfterDateRangeBeforeOrderBy() {
        PrismQlParseResult result = new PrismQlParser(fields).parse(
                "Project = \"CORE\" AND \"Created Date\" BETWEEN (TODAY - 30) AND TODAY "
                        + "AND Status = \"Filled\" ORDER BY Status DESC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(3, result.criteria().size());
        assertEquals(1, result.sortCriteria().size());
        assertEquals("status", result.sortCriteria().get(0).columnName());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertEquals("ticket.status DESC", result.jpqlOrderBy());
    }

    @Test
    void extractsMultipleOrderByFieldsInPriorityOrder() {
        PrismQlParseResult result = new PrismQlParser(fields).parse(
                "Project IN (\"CORE\", \"BILLING\") "
                        + "ORDER BY Status ASC, Amount DESC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(2, result.sortCriteria().size());
        assertEquals("status", result.sortCriteria().get(0).columnName());
        assertEquals("ASC", result.sortCriteria().get(0).direction());
        assertEquals("amount", result.sortCriteria().get(1).columnName());
        assertEquals("DESC", result.sortCriteria().get(1).direction());
        assertEquals("ticket.status ASC, billing.amount DESC", result.jpqlOrderBy());
    }

    @Test
    void acceptsMixedCaseInAndDescendingSortDirections() {
        PrismQlParseResult result = new PrismQlParser(fields).parse(
                "Project in (\"CORE\", \"BILLING\") "
                        + "ORDER BY Status Desc, Amount dEsC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(2, result.sortCriteria().size());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertEquals("DESC", result.sortCriteria().get(1).direction());
        assertEquals("ticket.status DESC, billing.amount DESC", result.jpqlOrderBy());
    }

    @Test
    void treatsKeywordsFieldsAndOperatorsCaseInsensitively() {
        PrismQlParseResult result = new PrismQlParser(fields).parse(
                "pRoJeCt = \"CORE\" aNd aMoUnT >= 250 "
                        + "oRdEr bY sTaTuS dEsC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(2, result.criteria().size());
        assertEquals("status", result.sortCriteria().get(0).columnName());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertEquals("ticket.status DESC", result.jpqlOrderBy());
    }

    @Test
    void extractsFourSortFieldsAndEscapesUnderscoresInContainsFilters() {
        List<FieldDefinition> tradingFields = List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "status", "Status", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "exchange", "Exchange", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "comment_text", "Comment", FieldType.STRING,
                        null, null, List.of(), false, false, "~", null, false),
                new FieldDefinition("trade", "description_text", "Description", FieldType.STRING,
                        null, null, List.of(), false, false, "~", null, false)
        );
        PrismQlParseResult result = new PrismQlParser(tradingFields).parse(
                "Account in (\"CORE\", \"GROWTH\", \"INCOME\") "
                        + "AND Comment ~ \"risk_memo\" "
                        + "ORDER BY Status Desc, Price asc, \"Trade Date\" desc, Exchange asc");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(4, result.sortCriteria().size());
        assertEquals("status", result.sortCriteria().get(0).columnName());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertEquals("price", result.sortCriteria().get(1).columnName());
        assertEquals("ASC", result.sortCriteria().get(1).direction());
        assertEquals("trade_date", result.sortCriteria().get(2).columnName());
        assertEquals("DESC", result.sortCriteria().get(2).direction());
        assertEquals("exchange", result.sortCriteria().get(3).columnName());
        assertEquals("ASC", result.sortCriteria().get(3).direction());
        assertEquals(
                "trade.status DESC, trade.price ASC, trade.trade_date DESC, trade.exchange ASC",
                result.jpqlOrderBy());
        assertTrue(result.jpqlWhere().contains("LOWER(trade.comment_text) LIKE"));
        assertTrue(result.jpqlWhere().contains(":p"));
        assertEquals("%risk\\_memo%", result.parameters().values().stream()
                .filter(value -> value instanceof String)
                .findFirst().orElse(null));
        assertTrue(result.jpqlWhere().contains("ESCAPE"));
    }

    @Test
    void rejectsSortingByNonSortableCommentField() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "comment_text", "Comment", FieldType.STRING,
                        null, null, List.of(), false, false, "~", null, false)
        )).parse("Account = \"CORE\" ORDER BY Comment DESC");

        assertFalse(result.isValid());
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("is not sortable")));
        assertTrue(result.sortCriteria().isEmpty());
    }

    @Test
    void extractsMixedCasePriceAndSideAscendingSorts() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "side", "Side", FieldType.STRING,
                        null, null, List.of("Buy", "Sell"), false, false, "=", null)
        )).parse("Account in (\"CORE\", \"GROWTH\", \"INCOME\") "
                + "ORDER BY Price ASC, side asc");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(2, result.sortCriteria().size());
        assertEquals("price", result.sortCriteria().get(0).columnName());
        assertEquals("ASC", result.sortCriteria().get(0).direction());
        assertEquals("side", result.sortCriteria().get(1).columnName());
        assertEquals("ASC", result.sortCriteria().get(1).direction());
        assertEquals("trade.price ASC, trade.side ASC", result.jpqlOrderBy());
    }

    @Test
    void extractsFourPrioritySortFieldsCaseInsensitively() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "side", "Side", FieldType.STRING,
                        null, null, List.of("Buy", "Sell"), false, false, "=", null),
                new FieldDefinition("trade", "status", "Status", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account in (\"CORE\",\"GROWTH\",\"INCOME\") and price=249.99 "
                + "ORDER BY Price ASC, side asc, Status desc, Account asc");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(4, result.sortCriteria().size());
        assertEquals("price", result.sortCriteria().get(0).columnName());
        assertEquals("ASC", result.sortCriteria().get(0).direction());
        assertEquals("side", result.sortCriteria().get(1).columnName());
        assertEquals("ASC", result.sortCriteria().get(1).direction());
        assertEquals("status", result.sortCriteria().get(2).columnName());
        assertEquals("DESC", result.sortCriteria().get(2).direction());
        assertEquals("account", result.sortCriteria().get(3).columnName());
        assertEquals("ASC", result.sortCriteria().get(3).direction());
        assertEquals(
                "trade.price ASC, trade.side ASC, trade.status DESC, trade.account ASC",
                result.jpqlOrderBy());
    }

    @Test
    void rejectsDuplicatePriceSortWithTradeDateInBetween() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account in (\"CORE\",\"GROWTH\",\"INCOME\") "
                + "ORDER BY Price ASC, \"Trade Date\" desc, price desc");

        assertFalse(result.isValid());
        assertEquals(2, result.sortCriteria().size());
        assertEquals("price", result.sortCriteria().get(0).columnName());
        assertEquals("ASC", result.sortCriteria().get(0).direction());
        assertEquals("trade_date", result.sortCriteria().get(1).columnName());
        assertEquals("DESC", result.sortCriteria().get(1).direction());
        assertEquals(
                "trade.price ASC, trade.trade_date DESC",
                result.jpqlOrderBy());
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("cannot be used more than once")));
    }

    @Test
    void rejectsDuplicateFieldWhenMixedDisplayAndColumnNamesAreUsed() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account = \"CORE\" "
                + "ORDER BY \"Trade Date\" DESC, trade_date ASC");

        assertFalse(result.isValid());
        assertEquals(1, result.sortCriteria().size());
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("cannot be used more than once")));
    }

    @Test
    void defaultsMissingSortDirectionToAscending() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "status", "Status", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Status = \"Filled\" ORDER BY Status, Price");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals("ASC", result.sortCriteria().get(0).direction());
        assertEquals("ASC", result.sortCriteria().get(1).direction());
        assertEquals("trade.status ASC, trade.price ASC", result.jpqlOrderBy());
    }

    @Test
    void acceptsQuotedAndMixedCaseSortFieldNames() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "side", "Side", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Status = \"Filled\" ORDER BY \"tRaDe DaTe\" DeSc, sIdE aSc");

        assertFalse(result.isValid());
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("Unknown field")));
    }

    @Test
    void acceptsQuotedValidSortFieldNamesCaseInsensitively() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "side", "Side", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("\"Trade Date\" = \"2026-12-12\" "
                + "ORDER BY \"tRaDe DaTe\" DeSc, sIdE aSc");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(2, result.sortCriteria().size());
        assertEquals("trade_date", result.sortCriteria().get(0).columnName());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertEquals("side", result.sortCriteria().get(1).columnName());
        assertEquals("ASC", result.sortCriteria().get(1).direction());
    }

    @Test
    void preservesSortPriorityForFourDifferentFields() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "status", "Status", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account = \"CORE\" ORDER BY Price ASC, \"Trade Date\" DESC, Status ASC, Account DESC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(List.of("price", "trade_date", "status", "account"),
                result.sortCriteria().stream().map(SortCriterion::columnName).toList());
        assertEquals(List.of("ASC", "DESC", "ASC", "DESC"),
                result.sortCriteria().stream().map(SortCriterion::direction).toList());
    }

    @Test
    void rejectsUnknownFieldInMultiSort() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account = \"CORE\" ORDER BY Price ASC, Unknown DESC");

        assertFalse(result.isValid());
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("Unknown field")));
        assertEquals(1, result.sortCriteria().size());
    }

    @Test
    void rejectsInvalidSortDirection() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null)
        )).parse("ORDER BY Price SIDEWAYS");

        assertFalse(result.isValid());
        assertEquals(1, result.sortCriteria().size());
        assertEquals("ASC", result.sortCriteria().get(0).direction());
        assertTrue(result.issues().stream()
                .anyMatch(issue -> issue.message().contains("Invalid sort direction")));
    }

    @Test
    void preservesGroupedAndOrFilterPrecedence() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account IN (\"CORE\",\"GROWTH\",\"INCOME\") "
                + "AND (Account = \"GROWTH\" OR Price > 1) "
                + "ORDER BY Price DESC");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertEquals(
                "LOWER(trade.account) IN :p0 "
                        + "AND (LOWER(trade.account) = :p1 OR trade.price > :p2)",
                result.jpqlWhere());
        assertEquals(List.of("core", "growth", "income"), result.parameters().get("p0"));
        assertNotNull(result.filterExpression());
        assertTrue(result.filterExpression().isAnd());
        assertTrue(result.filterExpression().right().isOr());
    }

    @Test
    void preservesGroupedPriceOrAccountFilterWithMultipleSorts() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "symbol", "Symbol", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account IN (\"CORE\",\"GROWTH\",\"INCOME\") "
                + "AND (Price = 249 OR Account = \"CORE\") "
                + "ORDER BY Price DESC, Symbol asc");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertTrue(result.filterExpression().isAnd());
        assertTrue(result.filterExpression().right().isOr());
        assertEquals(3, result.criteria().size());
        assertEquals(
                "LOWER(trade.account) IN :p0 "
                        + "AND (trade.price = :p1 OR LOWER(trade.account) = :p2)",
                result.jpqlWhere());
        assertEquals(new BigDecimal("249"), result.parameters().get("p1"));
        assertEquals("trade.price DESC, trade.symbol ASC", result.jpqlOrderBy());
    }

    @Test
    void preservesGroupedEqualPriceAndDescendingSymbolStatusSorts() {
        PrismQlParseResult result = new PrismQlParser(List.of(
                new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                        null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
                new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "symbol", "Symbol", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null),
                new FieldDefinition("trade", "status", "Status", FieldType.STRING,
                        null, null, List.of(), false, false, "=", null)
        )).parse("Account IN (\"CORE\",\"GROWTH\",\"INCOME\") "
                + "AND (Price = 249.99 OR Account = \"CORE\") "
                + "ORDER BY Price DESC, Symbol desc, Status desc");

        assertTrue(result.isValid(), () -> result.issues().toString());
        assertTrue(result.filterExpression().isAnd());
        assertTrue(result.filterExpression().right().isOr());
        assertEquals(3, result.sortCriteria().size());
        assertEquals("price", result.sortCriteria().get(0).columnName());
        assertEquals("DESC", result.sortCriteria().get(0).direction());
        assertEquals("symbol", result.sortCriteria().get(1).columnName());
        assertEquals("DESC", result.sortCriteria().get(1).direction());
        assertEquals("status", result.sortCriteria().get(2).columnName());
        assertEquals("DESC", result.sortCriteria().get(2).direction());
        assertEquals(
                "LOWER(trade.account) IN :p0 "
                        + "AND (trade.price = :p1 OR LOWER(trade.account) = :p2)",
                result.jpqlWhere());
        assertEquals(
                "trade.price DESC, trade.symbol DESC, trade.status DESC",
                result.jpqlOrderBy());
    }
}
