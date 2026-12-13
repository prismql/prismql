package com.prismql.demo;

import com.prismql.parser.FieldDefinition;
import com.prismql.parser.FieldType;
import com.prismql.parser.PrismQlParseResult;
import com.prismql.parser.PrismQlParser;
import com.prismql.parser.ValidationIssue;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.annotation.CrossOrigin;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class DemoController {
    private static final Map<String, User> USERS = Map.of(
            "alice", new User("alice", "Alice Morgan", "AM", "Portfolio Manager"),
            "bob", new User("bob", "Bob Chen", "BC", "Quant Analyst"),
            "charlie", new User("charlie", "Charlie Davis", "CD", "Risk Trader")
    );

    private final PrismQlParser parser;
    private final TradeService tradeService;
    private final PresetRepository presetRepository;
    private final UserDirectoryService userDirectoryService;
    private final PrismQlParser userDirectoryParser;

    public DemoController(@Qualifier("prismQlParser") PrismQlParser parser,
                          TradeService tradeService,
                          PresetRepository presetRepository,
                          UserDirectoryService userDirectoryService,
                          @Qualifier("userDirectoryParser") PrismQlParser userDirectoryParser) {
        this.parser = parser;
        this.tradeService = tradeService;
        this.presetRepository = presetRepository;
        this.userDirectoryService = userDirectoryService;
        this.userDirectoryParser = userDirectoryParser;
    }

    @GetMapping("/users")
    public List<User> users() {
        return List.copyOf(USERS.values());
    }

    @GetMapping("/user-directory")
    public List<UserDirectoryRecord> userDirectory(
            @RequestParam(defaultValue = "") String q) {
        return userDirectoryService.search(q);
    }

    @GetMapping("/user-directory/fields")
    public List<Map<String, Object>> userDirectoryFields() {
        return PrismQlConfiguration.USER_FIELDS.stream().map(this::angularField).toList();
    }

    @PostMapping("/user-directory/search")
    public Map<String, Object> searchUserDirectory(@RequestBody Map<String, String> body) {
        String query = body.getOrDefault("query", "");
        PrismQlParseResult result = userDirectoryParser.parse(query);
        if (!result.isValid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Invalid PrismQL query: " + issueSummary(result));
        }
        UserDirectoryService.SearchResult searchResult = userDirectoryService.search(result);
        return Map.of(
                "query", query,
                "mappedQuery", result.mappedQuery(),
                "jpqlWhere", result.jpqlWhere(),
                "jpqlOrderBy", result.jpqlOrderBy(),
                "hql", searchResult.hql(),
                "parameters", result.parameters(),
                "users", searchResult.users()
        );
    }

    @GetMapping("/fields")
    public List<Map<String, Object>> fields() {
        return PrismQlConfiguration.TRADING_FIELDS.stream().map(this::angularField).toList();
    }

    @GetMapping("/suggestions/{fieldKey}")
    public List<String> suggestions(@PathVariable String fieldKey,
                                    @RequestParam(defaultValue = "") String q) {
        FieldDefinition field = PrismQlConfiguration.TRADING_FIELDS.stream()
                .filter(f -> f.columnId().equalsIgnoreCase(fieldKey)
                        || f.displayName().equalsIgnoreCase(fieldKey))
                .findFirst()
                .orElse(null);
        if (field == null) return List.of();
        String term = q.toLowerCase();
        return field.suggestList().stream()
                .filter(value -> value.toLowerCase().contains(term))
                .toList();
    }

    @PostMapping("/validate")
    public PresetDtos.ValidationResponse validate(@RequestBody Map<String, String> body) {
        PrismQlParseResult result = parser.parse(body.getOrDefault("query", ""));
        return new PresetDtos.ValidationResponse(
                result.isValid(),
                result.issues().stream()
                        .map(issue -> new PresetDtos.ValidationResponse.Issue(
                                issue.message(), issue.start(), issue.end()))
                        .toList(),
                result.mappedQuery(),
                result.jpqlWhere(),
                result.jpqlOrderBy()
        );
    }

    @PostMapping("/trades/search")
    public Map<String, Object> search(@RequestBody Map<String, String> body) {
        PrismQlParseResult result = parser.parse(body.getOrDefault("query", ""));
        if (!result.isValid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Invalid PrismQL query: " + issueSummary(result));
        }
        return Map.of(
                "query", body.getOrDefault("query", ""),
                "mappedQuery", result.mappedQuery(),
                "jpqlWhere", result.jpqlWhere(),
                "jpqlOrderBy", result.jpqlOrderBy(),
                "trades", tradeService.search(result)
        );
    }

    @GetMapping("/presets")
    public List<PresetDtos.PresetResponse> presets(
            @RequestHeader(value = "X-User-Id", defaultValue = "alice") String userId) {
        requireUser(userId);
        return presetRepository.findByOwnerIdOrShared(userId, true).stream()
                .map(preset -> response(preset, userId))
                .toList();
    }

    @PostMapping("/presets")
    public PresetDtos.PresetResponse savePreset(
            @RequestHeader(value = "X-User-Id", defaultValue = "alice") String userId,
            @RequestBody PresetDtos.Draft draft) {
        requireUser(userId);
        validateDraft(draft);
        PrismQlParseResult parsed = parser.parse(draft.query());
        if (!parsed.isValid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, issueSummary(parsed));
        }
        String id = "preset-" + UUID.randomUUID();
        Preset preset = new Preset(id, userId, draft.label().trim(),
                draft.description(), draft.query().trim(),
                Boolean.TRUE.equals(draft.isShared()),
                Boolean.TRUE.equals(draft.isDefault()));
        if (preset.isDefaultPreset()) clearDefaults();
        return response(presetRepository.save(preset), userId);
    }

    @PutMapping("/presets/{id}")
    public PresetDtos.PresetResponse updatePreset(
            @RequestHeader(value = "X-User-Id", defaultValue = "alice") String userId,
            @PathVariable String id,
            @RequestBody PresetDtos.Draft draft) {
        requireUser(userId);
        validateDraft(draft, id);
        Preset preset = ownedPreset(userId, id);
        PrismQlParseResult parsed = parser.parse(draft.query());
        if (!parsed.isValid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, issueSummary(parsed));
        }
        preset.setLabel(draft.label().trim());
        preset.setDescription(draft.description());
        preset.setQuery(draft.query().trim());
        preset.setShared(Boolean.TRUE.equals(draft.isShared()));
        if (Boolean.TRUE.equals(draft.isDefault())) {
            clearDefaults();
            preset.setDefaultPreset(true);
        } else {
            preset.setDefaultPreset(false);
        }
        return response(presetRepository.save(preset), userId);
    }

    @DeleteMapping("/presets/{id}")
    public Map<String, String> deletePreset(
            @RequestHeader(value = "X-User-Id", defaultValue = "alice") String userId,
            @PathVariable String id) {
        requireUser(userId);
        ownedPreset(userId, id);
        presetRepository.deleteById(id);
        return Map.of("id", id);
    }

    @PostMapping("/presets/{id}/default")
    public PresetDtos.PresetResponse setDefault(
            @RequestHeader(value = "X-User-Id", defaultValue = "alice") String userId,
            @PathVariable String id) {
        requireUser(userId);
        Preset preset = presetRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Preset not found"));
        boolean visible = preset.isShared() || preset.getOwnerId().equals(userId);
        if (!visible) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Preset not found");
        }
        clearDefaults();
        preset.setDefaultPreset(true);
        return response(presetRepository.save(preset), userId);
    }

    private Map<String, Object> angularField(FieldDefinition field) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("entityName", field.entityName());
        result.put("columnId", field.columnId());
        result.put("displayName", field.displayName());
        result.put("type", field.type() == FieldType.STRING ? "string"
                : field.type() == FieldType.NUMBER ? "number" : "date");
        result.put("suggestList", field.suggestList());
        result.put("mandatory", field.isMandatory());
        result.put("defaultOperator", field.defaultOperator());
        result.put("defaultValue", field.defaultValue());
        result.put("sortable", field.isSortable());
        result.put("regex", field.regex());
        result.put("regexErrorMessage", field.regexErrorMessage());
        return result;
    }

    private PresetDtos.PresetResponse response(Preset preset, String userId) {
        User owner = USERS.get(preset.getOwnerId());
        return new PresetDtos.PresetResponse(
                preset.getId(),
                preset.getLabel(),
                preset.getDescription(),
                preset.getQuery(),
                false,
                preset.getOwnerId().equals(userId),
                preset.isDefaultPreset(),
                preset.isShared(),
                preset.getOwnerId(),
                owner == null ? preset.getOwnerId() : owner.name()
        );
    }

    private Preset ownedPreset(String userId, String presetId) {
        Preset preset = presetRepository.findById(presetId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Preset not found"));
        if (!preset.getOwnerId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Only the creator can edit or delete this preset");
        }
        return preset;
    }

    private void validateDraft(PresetDtos.Draft draft) {
        validateDraft(draft, null);
    }

    private void validateDraft(PresetDtos.Draft draft, String excludedPresetId) {
        if (draft == null || draft.label() == null || draft.label().trim().length() < 2
                || draft.label().trim().length() > 60) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Preset name must contain 2 to 60 characters");
        }
        if (draft.query() == null || draft.query().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Preset query is required");
        }
        boolean duplicate = presetRepository.findAll().stream()
                .anyMatch(p -> !p.getId().equals(excludedPresetId)
                        && p.getLabel().equalsIgnoreCase(draft.label().trim()));
        if (duplicate) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Preset name already exists");
        }
    }

    private void clearDefaults() {
        presetRepository.findAll().forEach(preset -> {
            preset.setDefaultPreset(false);
            presetRepository.save(preset);
        });
    }

    private User requireUser(String userId) {
        User user = USERS.get(userId);
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unknown dummy user");
        }
        return user;
    }

    private String issueSummary(PrismQlParseResult result) {
        return result.issues().stream()
                .map(ValidationIssue::message)
                .reduce((a, b) -> a + "; " + b)
                .orElse("Unknown PrismQL validation issue");
    }
}
