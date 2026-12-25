# Champions BattleBox (チャンピオンズ バトルボックス)

An ad-free, non-commercial, bilingual (Japanese / English) competitive toolkit for **Pokémon Champions (Regulation Set M-D, v1.3.0)** built with pure static HTML, CSS, and vanilla JavaScript.

## Highlights

- **Mega Evolution Checkboxes (No Duplicate Mega Entries):** Pick the base Pokémon (282 Regulation M-D forms) and toggle its Mega Evolution checkbox (`Mega` / `Mega X` / `Mega Y` / `Mega Z`) to switch base stats, types, locked Mega ability, and Mega Stone automatically.
- **Typeable Search Everywhere:** Type in Japanese (Hiragana / Katakana) or English to search Pokémon, per-Pokémon learnable Moves, and role-filtered Items.
- **Status Moves in Battle Box, Attacking Moves Only in Damage Calc:** 353 built-in moves (257 attacking + 96 status moves) with duplicate-move prevention in Battle Box, plus full support for `Psyshock`, `Body Press`, `Foul Play`, `Reckless`, `Marvel Scale`, and Champions Mega abilities (with official Japanese names).
- **Scalable Multi-Box Battle Box (`pk-mng.html`):** Folder tabs, inline Box rename, type filter, sorting, compact/card toggle, pagination, 6-slot team builder, and 18-type defensive coverage—all auto-saved locally in `localStorage`.
- **Damage Calc & Bulk Optimizer (`dmg-blk.html`):** 3-column `Box – Attacker (A/C) – Defender (H/B/D)` layout with persistent fixed bottom calculation dock and automatic Bulk Optimizer.
- **Speed Tier Explorer (`spd-adj.html`):** Left Battle Box sidebar + stacked top Speed Tuner & bottom Full-Roster Comparison / 0–32 SP Breakpoint table, with `H-A-B-C-D-S` base stat spreads across all tools.
- **Live Data Pipeline (`scripts/fetch_real_data.py`):** Pulls official Pokémon Showdown Champions learnsets & PokéAPI Japanese names with local disk caching and polite rate limiting.

## How to Run Locally

1. Unzip `champions-battlebox.zip`.
2. Open `champions-battlebox/` in **VS Code** and launch `index.html` with **Live Server**.
3. Optional: run `python scripts/fetch_real_data.py` to refresh `js/data.js` from live Showdown & PokéAPI feeds.

## Credits & Legal

See [`CREDITS.md`](CREDITS.md) for the unofficial fan-project disclaimer, Pokémon Showdown MIT License notice, and PokéAPI Fair Use attribution.
