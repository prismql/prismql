package com.prismql.demo;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "trades")
public class Trade {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String symbol;
    private String side;
    private String status;
    private Integer quantity;
    private BigDecimal price;
    private String exchange;
    private String strategy;
    private LocalDate tradeDate;
    private String account;
    private String commentText;
    private String descriptionText;

    public Trade() {}

    public Trade(String symbol, String side, String status, Integer quantity, BigDecimal price,
                 String exchange, String strategy, LocalDate tradeDate, String account,
                 String commentText, String descriptionText) {
        this.symbol = symbol;
        this.side = side;
        this.status = status;
        this.quantity = quantity;
        this.price = price;
        this.exchange = exchange;
        this.strategy = strategy;
        this.tradeDate = tradeDate;
        this.account = account;
        this.commentText = commentText;
        this.descriptionText = descriptionText;
    }

    public Long getId() { return id; }
    public String getSymbol() { return symbol; }
    public String getSide() { return side; }
    public String getStatus() { return status; }
    public Integer getQuantity() { return quantity; }
    public BigDecimal getPrice() { return price; }
    public String getExchange() { return exchange; }
    public String getStrategy() { return strategy; }
    public LocalDate getTradeDate() { return tradeDate; }
    public String getAccount() { return account; }
    public String getCommentText() { return commentText; }
    public String getDescriptionText() { return descriptionText; }
}
