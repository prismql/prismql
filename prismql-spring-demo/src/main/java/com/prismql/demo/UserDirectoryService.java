package com.prismql.demo;

import com.prismql.parser.PrismQlParseResult;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.TypedQuery;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
public class UserDirectoryService {
    @PersistenceContext
    private EntityManager entityManager;

    private final DirectoryUserRepository users;

    public UserDirectoryService(DirectoryUserRepository users) {
        this.users = users;
    }

    @Transactional(readOnly = true)
    public List<UserDirectoryRecord> search(String term) {
        String needle = term == null ? "" : term.trim();
        if (needle.isEmpty()) return allUsers();

        return users.findAll().stream()
                .filter(user -> matchesAcrossTables(user, needle))
                .map(UserDirectoryRecord::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public SearchResult search(PrismQlParseResult parsed) {
        String hql = parsed.toJpaQuery();
        TypedQuery<DirectoryUser> query = entityManager.createQuery(hql, DirectoryUser.class);
        parsed.parameters().forEach(query::setParameter);
        List<DirectoryUser> matches = query.getResultList();
        return new SearchResult(
                matches.stream().map(UserDirectoryRecord::from).toList(),
                hql
        );
    }

    @Transactional(readOnly = true)
    public List<UserDirectoryRecord> allUsers() {
        return users.findAll().stream().map(UserDirectoryRecord::from).toList();
    }

    private boolean matchesAcrossTables(DirectoryUser user, String needle) {
        String expected = needle.toLowerCase(Locale.ROOT);
        if (contains(user.getId(), expected)
                || contains(user.getName(), expected)
                || contains(user.getEmail(), expected)
                || contains(user.getPhone(), expected)
                || contains(user.getRole(), expected)
                || contains(user.getDepartment() == null ? null : user.getDepartment().getName(), expected)
                || contains(user.getDepartment() == null ? null : user.getDepartment().getCode(), expected)) {
            return true;
        }
        return user.getAddresses().stream().anyMatch(address ->
                contains(address.getLine1(), expected)
                        || contains(address.getCity(), expected)
                        || contains(address.getState(), expected)
                        || contains(address.getPostalCode(), expected)
                        || contains(address.getCountry(), expected));
    }

    private boolean contains(String value, String needle) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(needle);
    }

    public record SearchResult(List<UserDirectoryRecord> users, String hql) {}
}
