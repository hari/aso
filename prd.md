# Refined Plan: AI-Powered App Store Keyword Miner

Here's my take on strengthening this, Hari — given your TypeScript/Node.js strength and Cloudflare infrastructure experience, I'd actually suggest some meaningful pivots from the original prompt.

---

## Key Refinements & Ideas

**1. Language choice: Go Node.js, not Python**

You're far more productive in TypeScript. The async concurrency model with `p-limit` + `undici` (faster than axios) is arguably better suited for this than Python's asyncio. Plus you can deploy the crawler as a Cloudflare Worker or Durable Object later for always-on mining.

**2. The suggest endpoint strategy is incomplete**

The original prompt only covers two endpoints. There are actually more signals you can layer:

- `https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?term=[query]` — returns Apple's internal "hints" (different from suggestions)
- Google Play's suggest endpoint as a cross-reference: `https://market.android.com/suggest/SuggReq?json=1&c=3&query=[term]` — if a keyword has high suggest volume on _both_ stores, it's likely genuinely high-traffic
- App Store RSS feeds (top free/paid per category per country) to extract _actual app names_ as seed keywords — way better than brute-force a-z

**3. The difficulty heuristic is too naive**

Instead of just word length + special chars, a better heuristic without paid APIs:

- **Result count signal**: Hit `itunes.apple.com/search?term=keyword&media=software&limit=200` — the actual number of results returned is a rough competition proxy
- **Top result quality**: If the #1 result has 50k+ ratings, it's entrenched. If it has <500 ratings, the keyword is vulnerable
- **Name match ratio**: What % of top 10 results have the exact keyword in their name? High % = saturated
- **Category concentration**: If all results are in one category, it's niche. If spread across categories, it's generic

**4. Claude's role should be smarter than just generating the script**

Use Claude API calls _during_ the mining process for:

- **Semantic expansion**: Feed Claude 50 discovered keywords → ask it to generate 200 related long-tail variations humans wouldn't think of
- **Intent classification**: Is this keyword navigational (searching for a specific app), informational, or transactional (ready to download)?
- **Gem scoring**: Instead of rule-based scoring, batch 100 keywords to Claude with competition data and let it rank them — it's surprisingly good at this
- **App idea generation**: Feed top gems into Claude to generate app concepts, names, and subtitle/keyword field combos

**5. Architecture for your stack specifically**

```
Cloudflare Worker (crawler)
  → KV Store (prefix queue + dedup)
  → R2 (JSONL output files)
  → D1 or Turso (structured keyword DB)

Local CLI (orchestrator)
  → Triggers workers
  → Pulls results
  → Feeds batches to Claude API for analysis
```

This gives you distributed crawling without proxy costs — each Worker invocation gets a different Cloudflare IP. You already know this infra.

**6. Missing from the original: Validation loop**

The original plan stops at "here are gems." But you need validation:

- Cross-reference gems against App Store search ads (Apple Search Ads has a free keyword popularity API if you have an ads account — even $0 spend gets you access)
- Check if any top-ranking app for that keyword has <1000 ratings AND <4.0 stars — that's a truly vulnerable keyword
- Track keyword suggest persistence over days — if Apple keeps suggesting it, it has real volume

---

## Refined Prompt

Here's the upgraded version:

```
You are an expert ASO engineer and TypeScript/Node.js developer who builds
large-scale keyword mining systems deployed on Cloudflare infrastructure.

Goal: Build a complete, production-ready async TypeScript keyword miner that
discovers thousands of high-potential, niche App Store keywords by recursively
crawling Apple's public suggest/search endpoints.

## Architecture

- Runtime: Node.js 22+ with TypeScript
- HTTP: undici with p-limit (max 6 concurrent)
- Storage: SQLite (via better-sqlite3) locally, with JSONL export
- CLI: commander + ora for progress display
- Resumable: track processed prefixes in SQLite, skip on restart

## Discovery Strategy (multi-layer)

Layer 1 — Seed generation:
- Single letters a-z, digits 0-9
- Top 200 app names from RSS feeds:
  https://rss.marketresearcher.info/api/apps/{country}/new-apps-we-love
  https://itunes.apple.com/us/rss/topfreeapplications/limit=200/json
- Split app names into individual words as seeds

Layer 2 — Recursive expansion:
- Hit Apple suggest: https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?term=[query]
- Hit Apple search: https://itunes.apple.com/search?media=software&term=[query]&country=[cc]&limit=25
- Extract every suggestion + result trackName → split into words → add new prefixes to queue
- Chain: discovered word → append common ASO suffixes ("app", "free", "pro", "2025", "ai", "tracker", "maker") → re-query

Layer 3 — Claude semantic expansion (batch, every 500 new keywords):
- Send 50-keyword batches to Claude API
- Ask for 200 related long-tail variations per batch
- Add to queue

## Competition Scoring (no paid APIs)

For each unique keyword, collect:
- result_count: number of search results returned (cap query at limit=200)
- top_app_ratings: rating count of #1 result
- name_match_ratio: % of top 10 results with exact keyword in trackName
- avg_rating: average star rating of top 5 results
- category_spread: number of unique primaryGenreName in top 10

Compute difficulty score (0-100):
  difficulty = (
    0.3 * normalize(result_count, 0, 200) +
    0.25 * normalize(top_app_ratings, 0, 100000) +
    0.2 * name_match_ratio +
    0.15 * normalize(avg_rating, 1, 5) +
    0.1 * (1 - normalize(category_spread, 1, 10))
  ) * 100

Compute potential score (0-100):
  potential = (
    0.3 * (1 - difficulty/100) +
    0.2 * normalize(word_count, 2, 5) +
    0.15 * has_modifier_bonus +  // year, number, "best", "free"
    0.15 * normalize(keyword_length, 8, 30) +
    0.2 * cross_store_presence  // appears in both iOS + Android suggest
  ) * 100

## Gem Criteria
- difficulty <= 30 AND potential >= 40
- OR difficulty <= 20 (ultra-low competition regardless of potential)

## CLI Interface
Commands:
  mine --countries us,gb,ca --max-hours 8 --resume
  analyze --input gems.jsonl --claude-expand
  export --format csv|jsonl --filter "difficulty<20"

## Output Files
- data/all_keywords_{country}.jsonl — every keyword + full metadata
- data/gems_{country}.jsonl — filtered gems
- data/processed_prefixes.json — for resumability
- data/mining_stats.json — hourly stats

## Safety
- Max 6 concurrent requests
- 1-3s random delay between requests
- User-Agent rotation (5+ realistic iOS/Safari/iTunes agents)
- Exponential backoff on 429/403 (start 30s, max 5min)
- Auto-pause 10 minutes if 3 consecutive 429s
- --max-hours flag for auto-stop

## Code Quality
- Full TypeScript with strict mode
- Zod schemas for all data structures
- Proper error handling with retry logic
- Structured logging with pino

Write the COMPLETE implementation. After the code, explain:
1. Setup and first run instructions
2. Expected yield per 8-hour session
3. How to feed gems into Claude for app idea generation
4. Risk assessment and mitigation
```
