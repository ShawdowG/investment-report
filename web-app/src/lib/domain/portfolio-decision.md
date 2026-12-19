# Preliminary portfolio decision rules

The browser combines local positions and the existing `Thesis` record with public market data. Briefs containing ticker assessments are local records. Public event artifacts use `NormalizedEvent` and must pass `parsePublicMarketEvents` with a fixed public symbol universe before use. Events require a public source reference and a stable first-observed timestamp. They must not contain holdings, weights, risk profiles, or personalized signals. The `investment-brief-v1` parser rejects unknown fields and schema versions before storing an imported or generated brief.

## Assumptions and precedence

1. A risk profile is per ticker. `employee-stock` requires its own employer exposure profile; if absent, concentration is uncertain and needs review. Ordinary equity limits never substitute. Profiles must satisfy `0 <= target <= soft <= hard <= 100`.
2. Weight below target is `small`; target through below soft is `normal`; reaching soft is `elevated`; reaching hard is `oversized`. A missing or invalid weight is `uncertain`, not zero.
3. A profit review level crosses only when the previous gain is below it and the current gain reaches it. Add trade levels cross downward; trim and sell levels cross upward. Missing previous or current prices create no crossing. Prices must be positive.
4. Signal precedence is broken thesis, sell level, hard concentration, trim level, weakening thesis, soft concentration, extreme valuation, profit review, add level, expensive valuation, ordinary price move, incomplete evidence, high opportunity cost, supported add, then hold. The first applicable rule wins. Expensive valuation triggers review for active, employee, and speculative policies; core and yolo wait for extreme valuation or another trigger.
5. `core-long` and `yolo` ignore ordinary price volatility. The other three policies review a price move only when a positive `priceMoveReviewPct` is configured. All policies still review their configured concentration and profit levels. There is no built-in profit level.
6. Thresholds and trade levels trigger review. The preliminary engine never emits `trim` or `sell`. A supported `add` requires an intact or strong thesis, attractive valuation, a small position, low opportunity cost, and a current quote. These states are supplied by upstream assessment; the engine does not infer them from missing market data.
7. A missing current quote, risk profile/weight, thesis state, valuation state, or opportunity cost produces `review` with an uncertainty driver after any explicit higher-priority risk or thesis trigger. A missing previous quote or gain prevents crossing detection and does not fabricate a crossing.

The engine accepts already-computed percentages. Portfolio arithmetic and currency conversion are outside this workstream; callers must calculate a weight only from a valid, same-currency denominator or leave it unknown.
