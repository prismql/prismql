# PrismQL Libraries and Demo Review

## Purpose

This document summarizes the PrismQL Angular editor library and the Java PrismQL parser library for architectural and implementation review. It identifies their public APIs, integrated demo coverage, recent changes, validation behavior, security behavior, and areas that deserve independent review.

## Repository Areas

| Area | Purpose |
|---|---|
| `projects/prismql/src/lib/prismql-editor.component.ts` | Angular standalone editor component, UI, popovers, presets, validation, and imperative API |
| `projects/prismql/src/lib/prismql.models.ts` | Angular public types and configuration contracts |
| `projects/prismql/src/lib/prismql-engine.ts` | Client-side parsing, mapping, validation, and suggestion support |
| `prismql_parser/src/main/java/com/prismql/parser/` | Java parser, criteria extraction, JPQL/HQL generation, and parameter binding metadata |
| `prismql-spring-demo/` | Spring Boot/Hibernate integration demo for trade and user-directory searches |

---

## 1. Angular Library: `@prismql/angular`

### Overview

`@prismql/angular` is a standalone Angular component library for JQL-like query editing. It provides live syntax highlighting, validation, autocomplete, field mapping, date expressions, preset management, Help popovers, custom themes, and an imperative API.

### Core Features

- Standalone Angular 17+ component: `PrismQlEditorComponent`
- Auto-wrapping and vertically expanding textarea
- Live PrismQL syntax highlighting and validation
- Context-aware field, operator, value, logical, and sort suggestions
- Static and async suggestion providers
- Mandatory-field enforcement
- Mixed Calendar and `TODAY ± N` date expressions
- `=` and `BETWEEN` date range support
- Field sorting with sortable metadata and duplicate-sort validation
- Configurable date picker
- Configurable Help popover in replace or append mode
- CSS custom-property theming
- Custom icons, labels, styles, classes, tooltips, ARIA labels, and button templates
- Preset save, edit, delete, default, private/shared, and validation workflows
- Document-level Escape-key and popup close-button support
- Confirmed save/update behavior that avoids optimistic preset updates on REST failure
- Preset success and failure events for host applications

### Component Inputs

| Input | Purpose |
|---|---|
| `fields` | Searchable field definitions |
| `presets` | Initial preset list |
| `defaultPresetId` | Default-preset override |
| `placeholder` | Empty-editor placeholder |
| `customHelp` | Declarative Help configuration |
| `datePickerConfig` | Date-picker behavior |
| `presetConfig` | Preset controls and validation hooks |
| `buttonsConfig` | Button labels, icons, styles, classes, and visibility |
| `helpButtonTemplate` | Custom Help button template |
| `resetButtonTemplate` | Custom Reset button template |
| `searchButtonTemplate` | Custom Search button template |

### Component Outputs

| Output | Purpose |
|---|---|
| `ready` | Emits the imperative `PrismQlEditorApi` |
| `queryChange` | Emits raw query changes |
| `search` | Emits the mapped query on successful submission |
| `presetApplied` | Emits the selected preset |
| `presetSaved` | Emits a confirmed server or service saved preset |
| `presetUpdated` | Emits a confirmed server or service updated preset |
| `presetDeleted` | Emits a confirmed deleted preset |
| `presetActionFailed` | Emits operation and error details for save, update, delete, or default failures |

### Preset Service Contract

The host application implements `PrismQlPresetService`:

```ts
interface PrismQlPresetService {
  getPresets(): PrismQlPresetConfig[] | Promise<PrismQlPresetConfig[]>;
  savePreset?(preset: PrismQlPresetConfig): void | PrismQlPresetConfig | Promise<void | PrismQlPresetConfig>;
  updatePreset?(preset: PrismQlPresetConfig): void | PrismQlPresetConfig | Promise<void | PrismQlPresetConfig>;
  deletePreset?(id: string): void | Promise<void>;
  setDefaultPreset?(id: string): void | Promise<void>;
}
```

Review focus:

- Save/update should remain confirmed by the service before replacing the local list.
- Rejected service operations must leave local state accurate and expose a visible error.
- Delete and default operations should refresh or reconcile state after failures.
- Popup close behavior should not alter query or preset state unexpectedly.
- Escape handling should close open popovers without interfering with textarea editing.
- Duplicate-name, ownership, and custom validation logic should stay host-configurable.

### Angular Validation Areas

- Unknown field names
- Invalid operators by field type
- Regex and number validation
- Mandatory field enforcement
- Duplicate sort fields
- Invalid sort direction
- Sortable-field restrictions
- Date range start/end consistency
- Mixed-case field and operator handling
- Stale asynchronous suggestion responses

### Public Imperative API

The `PrismQlEditorApi` supports field loading, query operations, validation/reset, button configuration, date-picker configuration, Help configuration, preset configuration, preset service installation, default-preset override, and preset retrieval.

Key usage:

```ts
api.loadFields(fields);
api.setQuery(query);
api.getQuery();
api.getMappedQuery();
api.validate();
api.reset();
api.setPresetService(presetService);
```

### Angular Review Recommendations

1. Review each public output for backward compatibility and clear payload semantics.
2. Verify preset local-state reconciliation for asynchronous success/failure races.
3. Verify close/Escape behavior across help, date, suggestion, save, edit, and preset popovers.
4. Review accessibility: focus management, labels, keyboard navigation, contrast, and popup announcements.
5. Verify package builds for all Angular peer versions declared by the library.
6. Verify the no-CSS-framework guarantee remains intact after style additions.

---

## 2. Java Parser Library: `prismql-parser`

### Overview

The Java parser validates PrismQL text, resolves field metadata, maps display names to entity fields, extracts criteria and sort definitions, emits JPQL/HQL fragments, and exposes named parameter values for safe binding.

### Core Features

- Field definitions for entity, column, display name, type, validation, suggestions, and sorting
- String, number, and date field types
- Field, operator, regex, mandatory, and number validation
- Static and dynamic field sources
- Context-aware criterion and sort extraction
- `=` and date `BETWEEN` parsing
- Relative date expressions such as `TODAY`, `TODAY - 7`, and `TODAY + 30`
- `IN`, `NOT IN`, `~`, `!~`, `AND`, `OR`, parentheses, and `ORDER BY`
- Mixed-case field names, operators, keywords, and sort directions
- Duplicate sort detection
- Sortable-field enforcement
- Parameterized JPQL/HQL generation
- Case-insensitive string predicates
- Fluent parser builder
- Entity aliases
- Base HQL/SQL query composition
- Jakarta validation integration

### Builder API

```java
PrismQlParser parser = PrismQlParser.builder()
    .fields(fields)
    .fieldSource(fieldSource)
    .entityAlias("u", "usr")
    .entityAlias("d", "dept")
    .entityAliases(Map.of("a", "addr"))
    .baseQuery(
        "SELECT DISTINCT usr FROM DirectoryUser usr "
            + "LEFT JOIN usr.department dept "
            + "LEFT JOIN usr.addresses addr")
    .build();

PrismQlParseResult result =
    parser.parse("Department = \"Trading\" AND City = \"New York\"");
```

### Parse Result

`PrismQlParseResult` exposes:

| Member | Purpose |
|---|---|
| `originalQuery()` | Original input |
| `mappedQuery()` | Display names mapped to `entity.column` |
| `jpqlWhere()` | Parameterized WHERE fragment |
| `jpqlOrderBy()` | Parameterized or mapped sort fragment |
| `criteria()` | Extracted criterion objects |
| `sortCriteria()` | Extracted sort objects |
| `filterExpression()` | AND/OR/criterion expression tree |
| `parameters()` | Named values such as `p0 -> "Trading"` |
| `baseQuery()` | Configured base query |
| `entityAliases()` | Configured entity alias map |
| `toJpaQuery()` | Applies WHERE/ORDER BY to the configured base query |
| `toJpaQuery(entityName)` | Generates a base query for a supplied entity |

### Parameterized Query Example

```java
PrismQlParseResult result =
    parser.parse("Department = \"Trading\" AND City = \"New York\"");

TypedQuery<DirectoryUser> query =
    entityManager.createQuery(result.toJpaQuery(), DirectoryUser.class);
result.parameters().forEach(query::setParameter);
List<DirectoryUser> matches = query.getResultList();
```

For this example, the parser emits placeholders rather than literals:

```hql
LOWER(dept.name) = :p0 AND LOWER(addr.city) = :p1
```

### String Case-Insensitivity

String operators are case-insensitive for:

- `=`
- `!=`
- `IN`
- `NOT IN`
- `~`
- `!~`

The parser emits `LOWER(column)` expressions and stores lowercase bound parameter values.

### Named Parameter Security

All filter values should be bound rather than embedded as literals.

The parser currently emits placeholders for:

- Strings
- Numbers
- Dates
- `IN` and `NOT IN` lists
- `BETWEEN` endpoints
- `~` and `!~` LIKE patterns

Review focus:

- Ensure no newly added parser path reintroduces literal interpolation.
- Verify parameter naming remains unique and stable within a parse.
- Verify all number and date conversions fail safely after validation.
- Verify LIKE escaping for `%`, `_`, and `\`.
- Verify named `IN` list binding works with Hibernate/JPA.
- Verify `BETWEEN` values are typed as `LocalDate` where required.
- Verify field aliases cannot escape configured entity aliases.
- Verify base-query composition does not append duplicate `WHERE` or `ORDER BY` clauses.

### Base Query Composition

`PrismQlParseResult.toJpaQuery()`:

1. Uses the builder-configured base query, if present.
2. Removes a terminal semicolon.
3. Removes an existing trailing `ORDER BY`.
4. Adds `WHERE <jpqlWhere>` or `AND (<jpqlWhere>)` if the base query already has a WHERE clause.
5. Adds `ORDER BY <jpqlOrderBy>` if sorting is present.

Review focus:

- SQL detection for existing WHERE may need more robust parsing.
- Existing ORDER BY removal should not accidentally alter subqueries or quoted text.
- Semicolons, grouping, CTEs, unions, and subqueries may require explicit policy.
- Base query should be treated as trusted application configuration, not end-user input.

### Spring Demo Integration

The Spring demo includes:

- JPA/Hibernate entities for users, addresses, and departments
- One-to-many user/address mapping
- Many-to-one user/department mapping
- H2 database seeding
- Trading-desk search
- User-directory search
- A dedicated user-details screen
- Trade and user PrismQL field metadata
- Preset service endpoints
- Parser-emitted mapped query, JPQL WHERE, JPQL ORDER BY, and executable HQL display
- Named parameter display

### Demo HQL Join Pattern

```hql
SELECT DISTINCT usr FROM DirectoryUser usr
LEFT JOIN usr.department dept
LEFT JOIN usr.addresses addr
WHERE LOWER(dept.name) = :p0
  AND LOWER(addr.city) = :p1
```

The `TypedQuery` is then bound with the parser-provided parameter map.

---

## 3. Security Review

### Previously Identified Risk

A high-severity HQL injection risk was found in literal interpolation:

- Filter values were inserted directly into JPQL/HQL.
- Apostrophes could alter the generated predicate structure.
- LIKE values required escaping before HQL execution.

### Mitigations Implemented

- Named placeholders replace string and number literals.
- `PrismQlParseResult.parameters()` exposes values for external binding.
- Spring uses `TypedQuery#setParameter`.
- `~`/`!~` values are escaped and wildcarded as bound parameters.
- Field names, entity names, aliases, operators, and sort directions are parser configuration/allowlist constructs rather than free-text SQL.
- Apostrophe payloads are covered by a parser regression test.

### Remaining Security Review Items

1. Confirm every parser execution path emits placeholders.
2. Confirm a custom `PrismQlParseResult` implementation cannot bypass the parameter contract.
3. Review Spring preset endpoints for ownership and authorization.
4. Review the parser field metadata for aliases that can expose unintended entity fields.
5. Review base-query composition as a potential unrestricted query API.
6. Add integration tests that execute apostrophe and HQL injection payloads through Hibernate.
7. Add tests for `IN`, `NOT IN`, `BETWEEN`, and mixed-case LIKE values.
8. Add tests for sort injection and unknown/unmapped field names.
9. Consider treating base SQL as trusted-only and exposing explicit SQL-building limitations.

---

## 4. Test Coverage

### Java Parser

The parser test suite covers:

- Criteria mapping
- Mandatory fields
- Unknown fields
- Number validation
- Regex validation
- Filter grouping
- Mixed-case operators and keywords
- Mixed-case sort directions
- Duplicate sort fields
- Sortable fields
- Date ranges
- Parameter binding
- Apostrophe-like injection payloads
- Entity aliases
- Base-query WHERE composition
- Base-query existing-WHERE composition
- Case-insensitive equality
- Case-insensitive IN
- Case-insensitive LIKE

### Angular Library

The Angular library should be reviewed for:

- Existing component API unit tests
- Interactive browser API tests
- Preset success and failure events
- Popup close/Escape behavior
- Async suggestion stale-response handling
- Date mixed expression behavior
- Sort validation
- Custom button behavior
- Theme behavior

### Spring Demo

The demo validates:

- Trade searches
- User-directory joined searches
- Preset save/edit/delete/default/share workflows
- User switching
- Parser-emitted mapped JPQL
- Executed HQL
- Bound parameter map visibility
- JPA/H2 initialization

---

## 5. Known Compatibility Considerations

1. `PrismQlParseResult` gained `parameters`, `baseQuery`, and `entityAliases`; additive overload compatibility should be reviewed for Java consumers.
2. Existing callers expecting literal `jpqlWhere()` values must migrate to placeholders and parameter binding.
3. String results now use `LOWER(...)`, which can interact with database collation and indexes.
4. Lowercasing Unicode values can depend on Java and database locale/collation behavior.
5. `IN` and `NOT IN` should bind collections with the correct Hibernate type.
6. Base query support is intended for HQL/SQL application composition, not execution of untrusted SQL.
7. Angular preset lifecycle event additions are additive and should remain optional for existing hosts.

---

## 6. Review Questions

Please evaluate:

- Is the builder API complete and ergonomic?
- Are alias names and base queries consistently applied across WHERE, mapped query, and sorting?
- Are parameter maps complete for every supported operator?
- Does case-insensitive string filtering preserve desired locale behavior?
- Are tests sufficient for injection, grouping, aliases, and base-query composition?
- Are existing public API compatibility expectations preserved?
- Are preset state transitions and error events reliable?
- Is the demo a clear generic library test harness rather than hard-coded implementation logic?
- Is there any remaining literal SQL/HQL string construction in executable paths?
- Are HQL/SQL field allowlists sufficient against unauthorized field exposure?

## Requested Review Verdict

Please provide:

1. Critical defects
2. High-risk API or security issues
3. Compatibility concerns
4. Test gaps
5. Recommended implementation changes
6. Suggested changelog entries
