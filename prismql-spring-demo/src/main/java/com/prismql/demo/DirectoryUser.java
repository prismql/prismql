package com.prismql.demo;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;

import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "users")
public class DirectoryUser {
    @Id
    private String id;
    private String name;
    private String email;
    private String phone;
    private String role;

    @ManyToOne
    @JoinColumn(name = "department_id")
    private Department department;

    @OneToMany(mappedBy = "user")
    private List<Address> addresses = new ArrayList<>();

    public DirectoryUser() {}

    public DirectoryUser(String id, String name, String email, String phone,
                         String role, Department department) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.phone = phone;
        this.role = role;
        this.department = department;
    }

    public String getId() { return id; }
    public String getName() { return name; }
    public String getEmail() { return email; }
    public String getPhone() { return phone; }
    public String getRole() { return role; }
    public Department getDepartment() { return department; }
    public List<Address> getAddresses() { return addresses; }
}
