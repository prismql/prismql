package com.prismql.demo;

import com.prismql.parser.FieldDefinition;
import com.prismql.parser.FieldType;
import com.prismql.parser.PrismQlParser;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

@Configuration
public class PrismQlConfiguration {
    static final List<FieldDefinition> TRADING_FIELDS = List.of(
            new FieldDefinition("trade", "symbol", "Symbol", FieldType.STRING,
                    null, null, List.of("AAPL", "MSFT", "NVDA", "TSLA", "AMZN"), false, false, "=", null),
            new FieldDefinition("trade", "side", "Side", FieldType.STRING,
                    null, null, List.of("Buy", "Sell"), false, false, "=", null),
            new FieldDefinition("trade", "status", "Status", FieldType.STRING,
                    null, null, List.of("Pending", "Filled", "Cancelled"), false, false, "=", null),
            new FieldDefinition("trade", "quantity", "Quantity", FieldType.NUMBER,
                    null, null, List.of(), false, false, ">=", null),
            new FieldDefinition("trade", "price", "Price", FieldType.NUMBER,
                    null, null, List.of(), false, false, ">=", null),
            new FieldDefinition("trade", "exchange", "Exchange", FieldType.STRING,
                    null, null, List.of("NASDAQ", "NYSE", "CBOE"), false, false, "=", null),
            new FieldDefinition("trade", "strategy", "Strategy", FieldType.STRING,
                    null, null, List.of("Momentum", "Mean Reversion", "Breakout", "Scalp"), false, false, "=", null),
            new FieldDefinition("trade", "trade_date", "Trade Date", FieldType.DATE,
                    null, null, List.of(), false, false, "=", null),
            new FieldDefinition("trade", "account", "Account", FieldType.STRING,
                    null, null, List.of("CORE", "GROWTH", "INCOME"), false, false, "=", null),
            new FieldDefinition("trade", "comment_text", "Comment", FieldType.STRING,
                    null, null, List.of(), false, false, "~", null, false),
            new FieldDefinition("trade", "description_text", "Description", FieldType.STRING,
                    null, null, List.of(), false, false, "~", null, false)
    );

    static final List<FieldDefinition> USER_FIELDS = List.of(
            new FieldDefinition("u", "name", "Name", FieldType.STRING,
                    null, null, List.of("Alice Morgan", "Bob Chen", "Charlie Davis"), false, false, "=", null),
            new FieldDefinition("u", "email", "Email", FieldType.STRING,
                    null, null, List.of(), false, false, "~", null),
            new FieldDefinition("u", "phone", "Phone", FieldType.STRING,
                    null, null, List.of(), false, false, "~", null),
            new FieldDefinition("u", "role", "Role", FieldType.STRING,
                    null, null, List.of("Portfolio Manager", "Quant Analyst", "Risk Trader"), false, false, "=", null),
            new FieldDefinition("d", "name", "Department", FieldType.STRING,
                    null, null, List.of("Trading", "Operations", "Risk"), false, false, "=", null),
            new FieldDefinition("d", "code", "Department Code", FieldType.STRING,
                    null, null, List.of("TRD", "OPS", "RSK"), false, false, "=", null),
            new FieldDefinition("a", "line1", "Address Line", FieldType.STRING,
                    null, null, List.of(), false, false, "~", null),
            new FieldDefinition("a", "city", "City", FieldType.STRING,
                    null, null, List.of("New York", "San Francisco", "Boston"), false, false, "=", null),
            new FieldDefinition("a", "state", "State", FieldType.STRING,
                    null, null, List.of("NY", "CA", "MA"), false, false, "=", null),
            new FieldDefinition("a", "postal_code", "Postal Code", FieldType.STRING,
                    null, null, List.of("10005", "94107", "02110"), false, false, "=", null),
            new FieldDefinition("a", "country", "Country", FieldType.STRING,
                    null, null, List.of("USA"), false, false, "=", null)
    );

    @Bean
    PrismQlParser prismQlParser() {
        return new PrismQlParser(TRADING_FIELDS);
    }

    @Bean
    PrismQlParser userDirectoryParser() {
        return PrismQlParser.builder()
                .fields(USER_FIELDS)
                .entityAlias("u", "usr")
                .entityAlias("d", "dept")
                .entityAlias("a", "addr")
                .baseQuery("SELECT DISTINCT usr FROM DirectoryUser usr "
                        + "LEFT JOIN usr.department dept "
                        + "LEFT JOIN usr.addresses addr")
                .build();
    }

    @Bean
    CommandLineRunner seedTradingData(
            TradeRepository trades,
            PresetRepository presets,
            DepartmentRepository departments,
            DirectoryUserRepository directoryUsers,
            AddressRepository addresses) {
        return args -> {
            Department trading = new Department("department-trading", "Trading", "TRD");
            Department operations = new Department("department-operations", "Operations", "OPS");
            Department risk = new Department("department-risk", "Risk", "RSK");
            Department finance = new Department("department-finance", "Finance", "FIN");
            departments.saveAll(List.of(trading, operations, risk, finance));

            DirectoryUser alice = new DirectoryUser(
                    "alice", "Alice Morgan", "alice.morgan@example.com",
                    "+1 555 0101", "Portfolio Manager", trading);
            DirectoryUser bob = new DirectoryUser(
                    "bob", "Bob Chen", "bob.chen@example.com",
                    "+1 555 0102", "Quant Analyst", operations);
            DirectoryUser charlie = new DirectoryUser(
                    "charlie", "Charlie Davis", "charlie.davis@example.com",
                    "+1 555 0103", "Risk Trader", risk);
            DirectoryUser diana = new DirectoryUser(
                    "diana", "Diana Prince", "diana.prince@example.com",
                    "+1 555 0104", "Financial Analyst", finance);
            DirectoryUser ethan = new DirectoryUser(
                    "ethan", "Ethan Hunt", "ethan.hunt@example.com",
                    "+1 555 0105", "Operations Lead", operations);
            directoryUsers.saveAll(List.of(alice, bob, charlie, diana, ethan));

            Address aliceAddress = new Address(
                    "address-alice", "100 Market Street", "New York", "NY", "10005", "USA");
            aliceAddress.setUser(alice);
            Address bobAddress = new Address(
                    "address-bob", "240 King Street", "San Francisco", "CA", "94107", "USA");
            bobAddress.setUser(bob);
            Address charlieAddress = new Address(
                    "address-charlie", "18 Harbor Road", "Boston", "MA", "02110", "USA");
            charlieAddress.setUser(charlie);
            Address dianaAddress = new Address(
                    "address-diana", "55 Finance Avenue", "Chicago", "IL", "60601", "USA");
            dianaAddress.setUser(diana);
            Address ethanAddress = new Address(
                    "address-ethan", "700 Commerce Way", "Seattle", "WA", "98101", "USA");
            ethanAddress.setUser(ethan);
            addresses.saveAll(List.of(aliceAddress, bobAddress, charlieAddress, dianaAddress, ethanAddress));

            List<Trade> seedTrades = new ArrayList<>(List.of(
                    new Trade("AAPL", "Buy", "Filled", 250, new BigDecimal("224.18"), "NASDAQ", "Momentum",
                            LocalDate.now().minusDays(1), "CORE", "risk_memo_approved", "Large core momentum entry"),
                    new Trade("MSFT", "Buy", "Filled", 100, new BigDecimal("412.44"), "NASDAQ", "Breakout",
                            LocalDate.now().minusDays(3), "GROWTH", "earnings_note", "Quarterly breakout setup"),
                    new Trade("NVDA", "Sell", "Pending", 75, new BigDecimal("181.22"), "NASDAQ", "Momentum",
                            LocalDate.now().minusDays(2), "CORE", "risk_memo_pending", "AI semiconductor position"),
                    new Trade("TSLA", "Sell", "Filled", 40, new BigDecimal("338.10"), "NYSE", "Mean Reversion",
                            LocalDate.now().minusDays(8), "INCOME", "macro_review", "EV mean-reversion exit"),
                    new Trade("AMZN", "Buy", "Cancelled", 300, new BigDecimal("231.05"), "NASDAQ", "Scalp",
                            LocalDate.now().minusDays(12), "CORE", "cancelled_order", "Cancelled intraday entry"),
                    new Trade("AAPL", "Sell", "Filled", 125, new BigDecimal("228.50"), "NASDAQ", "Breakout",
                            LocalDate.now(), "GROWTH", "client_rebalance", "Growth-account rebalance"),
                    new Trade("META", "Buy", "Pending", 180, new BigDecimal("612.75"), "NASDAQ", "Momentum",
                            LocalDate.now().minusDays(4), "GROWTH", "risk_memo_review", "Social platform momentum"),
                    new Trade("GOOG", "Sell", "Filled", 90, new BigDecimal("196.40"), "NASDAQ", "Mean Reversion",
                            LocalDate.now().minusDays(6), "CORE", "after_close", "Alphabet mean-reversion exit"),
                    new Trade("JPM", "Buy", "Filled", 220, new BigDecimal("305.35"), "NYSE", "Breakout",
                            LocalDate.now().minusDays(5), "INCOME", "bank_research", "Financial-sector breakout"),
                    new Trade("GS", "Sell", "Cancelled", 60, new BigDecimal("815.20"), "NYSE", "Scalp",
                            LocalDate.now().minusDays(9), "CORE", "cancelled_order", "Cancelled bank scalp"),
                    new Trade("NFLX", "Buy", "Pending", 45, new BigDecimal("121.80"), "NASDAQ", "Scalp",
                            LocalDate.now().minusDays(7), "GROWTH", "streaming_note", "Streaming scalp watch"),
                    new Trade("XOM", "Sell", "Filled", 350, new BigDecimal("108.65"), "NYSE", "Momentum",
                            LocalDate.now().minusDays(10), "INCOME", "energy_report", "Energy income exit")
            ));

            String[] symbols = {"AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "META", "GOOG", "JPM", "GS", "NFLX", "XOM", "AMD"};
            String[] sides = {"Buy", "Sell"};
            String[] statuses = {"Pending", "Filled", "Cancelled"};
            String[] exchanges = {"NASDAQ", "NYSE", "CBOE"};
            String[] strategies = {"Momentum", "Mean Reversion", "Breakout", "Scalp"};
            String[] accounts = {"CORE", "GROWTH", "INCOME"};
            String[] comments = {
                    "risk_memo_approved",
                    "desk_100%",
                    "analyst\\night_review",
                    "client's_note",
                    "order_[priority]",
                    "risk_memo_pending",
                    "cancelled#retry",
                    "volume+alert",
                    "after_close_",
                    "earnings?review"
            };
            String[] descriptions = {
                    "Randomized alpha setup",
                    "Desk P&L review",
                    "Cross-account exposure",
                    "100% allocation check",
                    "Overnight risk memo",
                    "Client's rebalancing note",
                    "Priority [desk]",
                    "High+volatility watch",
                    "Backslash\\test case",
                    "Quarterly strategy review"
            };
            Random random = new Random(20261212);

            for (int i = 0; i < 30; i++) {
                BigDecimal price = i < 10
                        ? new BigDecimal("249.99")
                        : new BigDecimal(String.format(java.util.Locale.ROOT, "%d.%02d",
                                75 + random.nextInt(750),
                                random.nextInt(100)));
                seedTrades.add(new Trade(
                        symbols[random.nextInt(symbols.length)],
                        sides[random.nextInt(sides.length)],
                        statuses[random.nextInt(statuses.length)],
                        25 + random.nextInt(476),
                        price,
                        exchanges[random.nextInt(exchanges.length)],
                        strategies[random.nextInt(strategies.length)],
                        LocalDate.now().minusDays(random.nextInt(31)),
                        accounts[random.nextInt(accounts.length)],
                        comments[random.nextInt(comments.length)],
                        descriptions[random.nextInt(descriptions.length)]
                ));
            }

            trades.saveAll(seedTrades);

            presets.saveAll(List.of(
                    new Preset("preset-core-momentum", "alice", "CORE Momentum",
                            "Buy-side momentum trades across core accounts",
                            "Account = \"CORE\" AND Strategy = \"Momentum\" ORDER BY Price DESC",
                            true, true),
                    new Preset("preset-last-7-days", "bob", "Last 7 Days",
                            "Rolling seven-day filled trade window",
                            "Trade Date BETWEEN (TODAY - 7) AND TODAY AND Status = \"Filled\"",
                            true, false),
                    new Preset("preset-alice-private", "alice", "My High-Quantity Buys",
                            "Private Alice view",
                            "Side = \"Buy\" AND Quantity >= 200",
                            false, false),
                    new Preset("preset-charlie-private", "charlie", "Charlie Income Screen",
                            "Private Charlie view",
                            "Account = \"INCOME\" AND Status = \"Filled\"",
                            false, false)
            ));
        };
    }
}
