# PrismQL Parser

A Maven library for parsing PrismQL/JQL-style queries, validating field names and values, extracting criteria,
and generating JPA/JPQL text.

## Build

```bash
cd prismql_parser
mvn test
```

## Installation

Build and install the library locally:

```bash
cd prismql_parser
mvn install
```

Add the installed artifact to a Maven project:

```xml
<dependency>
    <groupId>io.github.mannan15</groupId>
    <artifactId>prismql-parser</artifactId>
    <version>1.0.0-SNAPSHOT</version>
</dependency>
```

Java 17 or newer is required.

## Field definitions

`FieldDefinition` mirrors `PrismQlFieldConfig` from the Angular library:

```java
new FieldDefinition(
    "ticket", "tenant_id", "Project", FieldType.STRING,
    null, null, List.of("CORE", "BILLING"),
    true, true, "=", "CORE");
```

The field source can be a static list or any database/API-backed implementation:

```java
FieldSource source = () -> fields;
PrismQlParser parser = new PrismQlParser(source.getFields());
PrismQlParseResult result = parser.parse(
    "Project = \"CORE\" AND Status IN (\"Open\", \"Closed\") ORDER BY Amount DESC");
```

The result includes:

- `criteria()` - one extracted criterion for every filter field
- `sortCriteria()` - extracted sorting fields and directions
- `jpqlWhere()` - JPA/JPQL expression
- `jpqlOrderBy()` - JPQL sorting expression
- `parameters()` - named values to bind to the generated JPQL/HQL placeholders
- `toJpaQuery("Ticket")` - complete `SELECT` query
- `mappedQuery()` - display field names replaced with `entity.columnId`
- `issues()` - syntax, unknown-field, type, regex, and mandatory-field validation errors

## Public API

### `PrismQlParserApi`

Library integrations can depend on the parser interface rather than the default implementation. This
allows applications to provide custom parsing or validation behavior:

```java
PrismQlParserApi parser = new PrismQlParser(fields);
PrismQlParseResult result = parser.parse(query);
```

The interface also supports an application-defined implementation:

```java
PrismQlParserApi customParser = query -> {
    // Return a PrismQlParseResult for the application-specific parser behavior.
    return new PrismQlParser(fields).parse(query);
};

PrismQlParseResult result =
    new JakartaPrismQlValidator(customParser).validateAndParse(query);
```

The default `PrismQlParser` implements this interface and remains available for direct construction.

### `PrismQlParser`

The parser is thread-safe only for separate parser instances. A `PrismQlParser` instance maintains no external
configuration after construction and should be reused after field definitions have been loaded.

```java
PrismQlParser parser = new PrismQlParser(fields);
PrismQlParseResult result = parser.parse(
    "Project = \"CORE\" AND Amount >= 250 "
        + "ORDER BY Amount DESC");
```

| Method | Description |
| --- | --- |
| `PrismQlParser(List<FieldDefinition>)` | Creates a parser from a list of field definitions. |
| `PrismQlParser.builder()` | Creates a parser using fluent field, alias, field-source, and base-query configuration. |
| `PrismQlParseResult parse(String)` | Parses and validates a query. A `null` or blank query is valid unless a mandatory field is configured. |

#### Builder example

```java
PrismQlParser parser = PrismQlParser.builder()
    .fields(fields)
    .entityAlias("DirectoryUser", "usr")
    .entityAlias("Department", "dept")
    .entityAlias("Address", "addr")
    .baseQuery(
        "SELECT DISTINCT usr FROM DirectoryUser usr "
            + "LEFT JOIN usr.department dept "
            + "LEFT JOIN usr.addresses addr")
    .build();

PrismQlParseResult result =
    parser.parse("Department = \"Trading\" AND City = \"New York\"");

String hql = result.toJpaQuery();
// SELECT DISTINCT usr ... WHERE dept.name = :p0 AND addr.city = :p1
```

`baseQuery()` can contain an existing JOIN, FROM, or WHERE clause. When filters are parsed, the resulting
WHERE clause is appended; an existing base WHERE clause is combined with `AND`. A parsed ORDER BY replaces
or appends to the final query as the parser output requires.

### `FieldDefinition`

Create one definition for each searchable or sortable field:

```java
new FieldDefinition(
    "ticket",               // entityName (optional)
    "tenant_id",            // columnName
    "Project",              // displayName
    FieldType.STRING,       // field type
    null,                   // regex (optional)
    null,                   // regex error message (optional)
    List.of("CORE"),        // static value suggestions
    false,                  // required alias
    true,                   // mandatory
    "=",                    // default operator (metadata)
    "CORE"                  // default value (metadata)
);
```

`entityName` and `columnId` are combined as `entityName.columnId` in mapped and JPQL output. If `entityName` is
blank, `columnId` is used by itself. `required()` and `mandatory()` are equivalent: either one marks a field as
mandatory.

| FieldType | Operators | Value validation |
| --- | --- | --- |
| `STRING` | `=`, `!=`, `~`, `!~`, `IN`, `NOT IN` | Optional regex, suggestion list metadata |
| `NUMBER` | `=`, `!=`, `>`, `>=`, `<`, `<=`, `IN`, `NOT IN` | Must be a Java-parseable number |
| `DATE` | `=`, `BETWEEN` | ISO date or `TODAY`, `TODAY +/- N` expressions |

String filters are case-insensitive. The generated JPQL/HQL uses `LOWER(column)` expressions and lowercase named parameter values for
`=`, `!=`, `IN`, `NOT IN`, `~`, and `!~`.

Date values use ISO dates in mapped output. Relative expressions are resolved by the parser, for example:

```text
"Created Date" = TODAY
"Created Date" BETWEEN (TODAY - 7) AND TODAY
```

### `PrismQlParseResult`

The parse result exposes both the original text and normalized output:

| Method or component | Description |
| --- | --- |
| `originalQuery()` | Original query passed to `parse()`. |
| `mappedQuery()` | Display names replaced with `entityName.columnId`; dates resolved to ISO values. |
| `jpqlWhere()` | WHERE expression without the `WHERE` keyword. |
| `jpqlOrderBy()` | Sort expression without the `ORDER BY` keyword. |
| `parameters()` | Named parameter map such as `p0 -> "CORE"` for safe binding with Hibernate/JPA. |
| `baseQuery()` | Configured base HQL/SQL query, when built with `baseQuery()`. |
| `entityAliases()` | Entity-name-to-alias map configured by the builder. |
| `criteria()` | Extracted `Criterion` values for JPA criteria construction. |
| `sortCriteria()` | Extracted field and direction values. |
| `issues()` | Parse and validation issues. |
| `isValid()` | `true` when `issues()` is empty. |
| `toJpaQuery(entityName)` | Generates a complete JPQL `SELECT` query using alias `e`. |

Example:

```java
PrismQlParseResult result = parser.parse(query);

if (!result.isValid()) {
    result.issues().forEach(issue ->
        System.out.printf("%d-%d: %s%n",
            issue.start(), issue.end(), issue.message()));
} else {
    System.out.println(result.toJpaQuery("Ticket"));
}
```

Do not interpolate values from `parameters()` into an executable HQL string. Bind them by name:

```java
TypedQuery<Ticket> query =
    entityManager.createQuery(result.toJpaQuery("Ticket"), Ticket.class);
result.parameters().forEach(query::setParameter);
List<Ticket> matches = query.getResultList();
```

### `Criterion` and `SortCriterion`

`Criterion` describes a parsed filter clause:

```java
for (Criterion criterion : result.criteria()) {
    criterion.fieldName();   // "ticket.status"
    criterion.displayName(); // "Status"
    criterion.entityName();  // "ticket"
    criterion.columnName();  // "status"
    criterion.fieldType();   // STRING, NUMBER, or DATE
    criterion.operator();    // "=", "!=", "~", "IN", ...
    criterion.values();      // resolved values
}
```

`SortCriterion` contains `fieldName()`, `columnName()`, and `direction()`.

### `ValidationIssue`

Each issue contains `message()`, `start()`, and `end()`. The offsets refer to positions in the original query
text; positions are zero-based and `start == end == 0` is used for a missing mandatory field.

## Jakarta Bean Validation

Load fields from a `FieldSource` class:

```java
public final class TicketFields implements FieldSource {
    @Override
    public List<FieldDefinition> getFields() {
        return fields;
    }
}

public record SearchRequest(
    @PrismQlValid(source = TicketFields.class)
    String query
) {}
```

For direct validation without constructing a Jakarta `Validator`:

```java
new JakartaPrismQlValidator(fields).validateAndParse(query);
```

`JakartaPrismQlValidator` also provides `isValid(String query)` for boolean validation.
