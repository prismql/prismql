package com.prismql.demo;

import java.util.List;

public class PresetDtos {
    public record Draft(String label, String description, String query, Boolean isShared,
                        Boolean isDefault) {}

    public record PresetResponse(String id, String label, String description, String query,
                                 boolean isErrorDemo, boolean removable, boolean isDefault,
                                 boolean isShared, String ownerId, String ownerName) {}

    public record ValidationResponse(boolean isValid, List<Issue> issues, String mappedQuery,
                                     String jpqlWhere, String jpqlOrderBy) {
        public record Issue(String message, int start, int end) {}
    }
}
