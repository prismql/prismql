package com.prismql.demo;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "presets")
public class Preset {
    @Id
    private String id;
    private String ownerId;
    private String label;
    private String description;
    private String query;
    private boolean shared;
    private boolean defaultPreset;

    public Preset() {}

    public Preset(String id, String ownerId, String label, String description,
                  String query, boolean shared, boolean defaultPreset) {
        this.id = id;
        this.ownerId = ownerId;
        this.label = label;
        this.description = description;
        this.query = query;
        this.shared = shared;
        this.defaultPreset = defaultPreset;
    }

    public String getId() { return id; }
    public String getOwnerId() { return ownerId; }
    public String getLabel() { return label; }
    public String getDescription() { return description; }
    public String getQuery() { return query; }
    public boolean isShared() { return shared; }
    public boolean isDefaultPreset() { return defaultPreset; }

    public void setLabel(String label) { this.label = label; }
    public void setDescription(String description) { this.description = description; }
    public void setQuery(String query) { this.query = query; }
    public void setShared(boolean shared) { this.shared = shared; }
    public void setDefaultPreset(boolean defaultPreset) { this.defaultPreset = defaultPreset; }
}
