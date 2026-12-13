# Changelog

All notable changes to the PrismQL Java parser library will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased] - 2026-12-13

### Added

* **Case-Insensitive String Filters:** String `=`, `!=`, `IN`, `NOT IN`, `~`, and `!~` expressions now emit `LOWER(column)` and lowercase bound parameter values.
* **Fluent Parser Builder:** Added `PrismQlParser.builder()` with `fields()`, `fieldSource()`, `entityAlias()`, `entityAliases()`, `baseQuery()`, and `build()` options.
* **Entity Alias Support:** Field and sort JPQL/HQL output can use configured aliases (for example `u.name`, `dept.name`, `addr.city`) instead of entity class names.
* **Base Query Composition:** Added `baseQuery()` and `PrismQlParseResult.toJpaQuery()` support for applying parsed WHERE and ORDER BY clauses to an existing HQL/SQL base query.
* **Named Query Parameters:** Added `PrismQlParseResult.parameters()` containing named values for every filter parameter.
* **Parameterized JPQL/HQL Generation:** Single-value, `IN`, `BETWEEN`, date, number, string, and `~`/`!~` expressions now emit named placeholders such as `:p0` instead of embedding literals.
* **Typed Parameter Values:** Parameters are exposed as `String`, `BigDecimal`, `LocalDate`, or lists of typed values for direct Hibernate/JPA binding.
* **Parameter Bind Injection Regression Test:** Added coverage confirming apostrophe payloads are emitted as parameter values rather than executable HQL text.

### Fixed

* **HQL Injection Risk:** Removed raw string and number interpolation from generated JPQL/HQL expressions.
* **LIKE Escape Compatibility:** Normalized `~`/`!~` LIKE output to use a named pattern parameter and Hibernate-compatible `ESCAPE '\'` syntax.
* **Invalid Number Handling:** Invalid numeric values no longer throw conversion exceptions while parsing; validation still reports the invalid value through parser issues.
