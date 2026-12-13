package com.prismql.demo;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "addresses")
public class Address {
    @Id
    private String id;
    private String line1;
    private String city;
    private String state;
    private String postalCode;
    private String country;

    @ManyToOne
    @JoinColumn(name = "user_id")
    private DirectoryUser user;

    public Address() {}

    public Address(String id, String line1, String city, String state,
                   String postalCode, String country) {
        this.id = id;
        this.line1 = line1;
        this.city = city;
        this.state = state;
        this.postalCode = postalCode;
        this.country = country;
    }

    public String getId() { return id; }
    public String getLine1() { return line1; }
    public String getCity() { return city; }
    public String getState() { return state; }
    public String getPostalCode() { return postalCode; }
    public String getCountry() { return country; }
    public DirectoryUser getUser() { return user; }
    public void setUser(DirectoryUser user) { this.user = user; }
}
