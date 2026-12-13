package com.prismql.demo;

import java.util.List;

public record UserDirectoryRecord(
        String id,
        String name,
        String email,
        String phone,
        String role,
        String departmentId,
        String departmentName,
        String departmentCode,
        List<AddressRecord> addresses
) {
    public static UserDirectoryRecord from(DirectoryUser user) {
        Department department = user.getDepartment();
        return new UserDirectoryRecord(
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getPhone(),
                user.getRole(),
                department == null ? null : department.getId(),
                department == null ? null : department.getName(),
                department == null ? null : department.getCode(),
                user.getAddresses().stream().map(AddressRecord::from).toList()
        );
    }

    public record AddressRecord(
            String id,
            String line1,
            String city,
            String state,
            String postalCode,
            String country
    ) {
        public static AddressRecord from(Address address) {
            return new AddressRecord(
                    address.getId(),
                    address.getLine1(),
                    address.getCity(),
                    address.getState(),
                    address.getPostalCode(),
                    address.getCountry()
            );
        }
    }
}
