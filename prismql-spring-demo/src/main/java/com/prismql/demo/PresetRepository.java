package com.prismql.demo;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PresetRepository extends JpaRepository<Preset, String> {
    List<Preset> findByOwnerIdOrShared(String ownerId, boolean shared);
}
