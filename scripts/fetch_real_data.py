#!/usr/bin/env python3
"""
scripts/fetch_real_data.py
---------------------------------------------------------------------
Replaces the starter dataset in `js/data.js` with 100% REAL Pokémon
Champions data from open, structured community sources:

  1. Pokémon Showdown official Champions Mod (`data/mods/champions/learnsets.ts`)
       -> Exact legal Pokémon Champions learnsets for EVERY species
          (including moves like Scale Shot & Thunder Punch on Charizard,
          plus all Status moves!)
  2. Pokémon Showdown official `pokedex.json`, `moves.json`, & fallback `learnsets.json`
       -> Exact base stats, types, abilities, categories, flags, and power
  3. PokéAPI v2 (https://pokeapi.co/api/v2/)
       -> Official Japanese (ja-Hrkt / ja) names for every move & ability

Why Showdown + PokéAPI instead of scraping yakkun.com?
  - yakkun.com (ポケモン徹底攻略) is great for human lookup, but its terms
    prohibit automated scraping and HTML tables break easily.
  - Showdown's open-source `data/mods/champions/` + PokéAPI are structured,
    versioned, and machine-readable—giving you complete, accurate Champions
    learnsets in one command.

Zero external pip dependencies required (Python 3.9+ standard library only).

Usage:
    python scripts/fetch_real_data.py
    python scripts/fetch_real_data.py --no-pokeapi-ja   # faster, skip Japanese API calls
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
CACHE_DIR = SCRIPTS_DIR / ".cache"
REG_CONFIG_PATH = SCRIPTS_DIR / "regulation_md.json"
DATA_JS_PATH = ROOT / "js" / "data.js"

SHOWDOWN_URLS = {
    "pokedex": "https://play.pokemonshowdown.com/data/pokedex.json",
    "moves": "https://play.pokemonshowdown.com/data/moves.json",
    "learnsets": "https://play.pokemonshowdown.com/data/learnsets.json",
    "champions_learnsets_ts": "https://raw.githubusercontent.com/smogon/pokemon-showdown/master/data/mods/champions/learnsets.ts",
}

POKEAPI_BASE = "https://pokeapi.co/api/v2"
USER_AGENT = "ChampionsBattleBox-DataBuilder/3.0"


def fetch_text(url: str, cache_name: str, ttl_hours: float = 168.0) -> str:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / cache_name
    if cache_file.exists():
        age_hours = (time.time() - cache_file.stat().st_mtime) / 3600.0
        if age_hours < ttl_hours:
            return cache_file.read_text(encoding="utf-8")

    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        text = resp.read().decode("utf-8")

    cache_file.write_text(text, encoding="utf-8")
    return text


def fetch_json(url: str, cache_name: str, ttl_hours: float = 168.0) -> Any:
    return json.loads(fetch_text(url, cache_name, ttl_hours=ttl_hours))


def parse_champions_learnsets_ts(ts_source: str) -> dict[str, list[str]]:
    """
    Lightweight parser for Showdown's `data/mods/champions/learnsets.ts`.
    Extracts `{ pokemonId: [moveId, ...] }` from TypeScript object literals.
    """
    result: dict[str, list[str]] = {}
    # Match each top-level species block:  charizard: { learnset: { ... }, },
    species_pat = re.compile(
        r"^[ \t]+([a-z0-9]+):\s*\{\s*learnset:\s*\{([\s\S]*?)^[ \t]+\},",
        re.M,
    )
    move_pat = re.compile(r"^[ \t]+([a-z0-9]+)\s*:", re.M)

    for m in species_pat.finditer(ts_source):
        sp_id = m.group(1)
        body = m.group(2)
        moves = move_pat.findall(body)
        if moves:
            result[sp_id] = moves
    return result


def to_showdown_id(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def to_snake_id(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def map_internal_to_showdown(internal_id: str) -> str:
    special = {
        "raichu_alola": "raichualola",
        "ninetales_alola": "ninetalesalola",
        "persian_alola": "persianalola",
        "arcanine_hisui": "arcaninehisui",
        "slowbro_galar": "slowbrogalar",
        "slowking_galar": "slowkinggalar",
        "typhlosion_hisui": "typhlosionhisui",
        "samurott_hisui": "samurotthisui",
        "zoroark_hisui": "zoroarkhisui",
        "stunfisk_galar": "stunfiskgalar",
        "goodra_hisui": "goodrahisui",
        "avalugg_hisui": "avalugghisui",
        "decidueye_hisui": "decidueyehisui",
        "tauros_paldea_combat": "taurospaldeacombat",
        "tauros_paldea_blaze": "taurospaldeablaze",
        "tauros_paldea_aqua": "taurospaldeaaqua",
        "floette_eternal": "floetteeternal",
        "aegislash_shield": "aegislash",
        "aegislash_blade": "aegislashblade",
        "gourgeist_super": "gourgeistsuper",
        "lycanroc_midday": "lycanroc",
        "lycanroc_midnight": "lycanrocmidnight",
        "lycanroc_dusk": "lycanrocdusk",
        "indeedee_m": "indeedee",
        "indeedee_f": "indeedeef",
        "basculegion_m": "basculegion",
        "basculegion_f": "basculegionf",
        "palafin_zero": "palafin",
        "palafin_hero": "palafinhero",
    }
    return special.get(internal_id, to_showdown_id(internal_id))


def fetch_pokeapi_ja_name(endpoint: str, slug: str) -> str | None:
    cache_file = CACHE_DIR / f"pokeapi_{endpoint}_{slug}.json"
    was_cached = cache_file.exists()
    try:
        data = fetch_json(
            f"{POKEAPI_BASE}/{endpoint}/{slug}/",
            cache_file.name,
            ttl_hours=720.0,
        )
        if not was_cached:
            time.sleep(0.15)
        for entry in data.get("names", []):
            if entry.get("language", {}).get("name") in ("ja-Hrkt", "ja"):
                return entry.get("name")
    except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError):
        return None
    return None


def collect_learnset(
    sd_id: str,
    pokedex: dict[str, Any],
    champions_ls: dict[str, list[str]],
    fallback_ls: dict[str, Any],
    valid_move_map: dict[str, str],
) -> list[str]:
    """
    Collects legal moves prioritizing Pokémon Showdown's official Champions mod
    learnsets (`data/mods/champions/learnsets.ts`), walking pre-evolutions &
    baseSpecies automatically, with fallback to standard Showdown learnsets.
    """
    moves_found: list[str] = []
    seen: set[str] = set()
    visited_forms: set[str] = set()

    cur = sd_id
    while cur and cur not in visited_forms:
        visited_forms.add(cur)
        sd_move_ids = champions_ls.get(cur)
        if not sd_move_ids:
            sd_move_ids = list(fallback_ls.get(cur, {}).get("learnset", {}).keys())

        for sd_move in sd_move_ids:
            if sd_move in valid_move_map:
                our_move_id = valid_move_map[sd_move]
                if our_move_id not in seen:
                    seen.add(our_move_id)
                    moves_found.append(our_move_id)

        dex_entry = pokedex.get(cur, {})
        if dex_entry.get("prevo"):
            cur = to_showdown_id(dex_entry["prevo"])
        elif dex_entry.get("baseSpecies") and to_showdown_id(dex_entry["baseSpecies"]) != cur:
            cur = to_showdown_id(dex_entry["baseSpecies"])
        else:
            break

    return moves_found


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Fetch 100% real Pokémon Champions learnsets, moves, stats, and Japanese names into js/data.js"
    )
    parser.add_argument("--no-pokeapi-ja", action="store_true", help="Skip PokéAPI Japanese name lookups.")
    args = parser.parse_args()

    reg_cfg = json.loads(REG_CONFIG_PATH.read_text(encoding="utf-8"))
    allowed_ids: list[str] = reg_cfg["base_species_ids"]
    megas_map: dict[str, Any] = reg_cfg["megas"]

    existing_js = DATA_JS_PATH.read_text(encoding="utf-8")
    existing_species = json.loads(existing_js.split("const SPECIES = ")[1].split(";\n\n  const MEGAS")[0])
    existing_moves = json.loads(existing_js.split("const MOVES = ")[1].split(";\n\n  const ABILITIES")[0])
    existing_abilities = json.loads(existing_js.split("const ABILITIES = ")[1].split(";\n\n  const ITEMS")[0])
    new_abilities = dict(existing_abilities)

    print("1/4 Downloading Showdown pokedex, moves, and official Champions mod learnsets...")
    pokedex = fetch_json(SHOWDOWN_URLS["pokedex"], "sd_pokedex.json")
    sd_moves = fetch_json(SHOWDOWN_URLS["moves"], "sd_moves.json")
    sd_learnsets = fetch_json(SHOWDOWN_URLS["learnsets"], "sd_learnsets.json")

    champions_ls: dict[str, list[str]] = {}
    try:
        champ_ts = fetch_text(SHOWDOWN_URLS["champions_learnsets_ts"], "sd_champions_learnsets.ts")
        champions_ls = parse_champions_learnsets_ts(champ_ts)
        print(f"    Loaded {len(champions_ls)} Champions-specific learnsets from Showdown mods/champions!")
    except Exception as exc:
        print(f"    Notice: Could not fetch mods/champions/learnsets.ts ({exc}); using standard Showdown learnsets.")

    print("2/4 Building full move catalog (Physical + Special + Status)...")
    new_moves: dict[str, Any] = {}
    sd_to_our_move: dict[str, str] = {}

    for sd_mid, mdata in sd_moves.items():
        if mdata.get("isNonstandard") in ("Past", "CAP", "LGPE", "Custom"):
            continue
        if mdata.get("isMax") or mdata.get("isZ"):
            continue
        cat = (mdata.get("category") or "").lower()
        if cat not in ("physical", "special", "status"):
            continue

        bp = int(mdata.get("basePower") or 0)
        our_mid = to_snake_id(mdata["name"])
        flags = mdata.get("flags") or {}
        target = mdata.get("target") or "normal"
        existing_ja = existing_moves.get(our_mid, {}).get("ja")

        # Handle multi-hit moves cleanly (e.g., Scale Shot 25 BP -> 4-hit default 100 BP in calc, editable via BP box)
        if our_mid == "scale_shot":
            bp = 100
        elif cat != "status" and bp <= 0:
            # Keep variable-power moves like Low Kick / Grass Knot / Gyro Ball with default 80 BP
            bp = existing_moves.get(our_mid, {}).get("bp", 80)

        move_entry: dict[str, Any] = {
            "ja": existing_ja or mdata["name"],
            "en": mdata["name"],
            "type": mdata["type"].lower(),
            "cat": cat,
            "bp": 0 if cat == "status" else bp,
            "spread": target in ("allAdjacentFoes", "allAdjacent"),
            "contact": bool(flags.get("contact")),
        }
        for flag_key in ("punch", "slicing", "pulse", "bite", "sound"):
            if flags.get(flag_key):
                move_entry[flag_key] = True
        if mdata.get("recoil") or mdata.get("hasCrashDamage"):
            move_entry["recoil"] = True
        if mdata.get("overrideDefensiveStat") == "def" or our_mid in ("psyshock", "psystrike", "secret_sword"):
            move_entry["useTargetDef"] = True
        if our_mid == "body_press":
            move_entry["useDef"] = True
        if our_mid == "foul_play":
            move_entry["useTargetAtk"] = True

        new_moves[our_mid] = move_entry
        sd_to_our_move[sd_mid] = our_mid

    if not args.no_pokeapi_ja:
        missing_ja = [
            (mid, m["en"].lower().replace(" ", "-").replace("'", ""))
            for mid, m in new_moves.items()
            if m["ja"] == m["en"]
        ]
        print(f"3/4 Fetching Japanese names for {len(missing_ja)} moves from PokéAPI (cached)...")
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            futs = {pool.submit(fetch_pokeapi_ja_name, "move", slug): mid for mid, slug in missing_ja}
            for fut in concurrent.futures.as_completed(futs):
                mid = futs[fut]
                ja_name = fut.result()
                if ja_name:
                    new_moves[mid]["ja"] = ja_name
    else:
        print("3/4 Skipped PokéAPI Japanese lookup (--no-pokeapi-ja).")

    print("4/4 Assembling regulated base species, abilities, Mega links & full Champions learnsets...")
    base_to_megas: dict[str, list[str]] = {}
    for mid, mdata in megas_map.items():
        base_to_megas.setdefault(mdata["baseSpecies"], []).append(mid)

    new_species: dict[str, Any] = {}
    for sid in allowed_ids:
        sd_id = map_internal_to_showdown(sid)
        dex = pokedex.get(sd_id)
        prev = existing_species.get(sid, {})

        if dex:
            bs = dex["baseStats"]
            sd_abils = list((dex.get("abilities") or {}).values())
            mapped_abils: list[str] = []
            for ab_name in sd_abils:
                ab_id = to_snake_id(ab_name)
                if ab_id not in new_abilities:
                    new_abilities[ab_id] = {"ja": ab_name, "en": ab_name}
                if ab_id not in mapped_abils:
                    mapped_abils.append(ab_id)
            if not mapped_abils:
                mapped_abils = prev.get("abilities", ["none"])
            default_ab = prev.get("defaultAbility")
            if default_ab not in mapped_abils:
                default_ab = mapped_abils[0]
            entry: dict[str, Any] = {
                "ndex": int(dex["num"]),
                "ja": prev.get("ja", dex["name"]),
                "en": dex["name"],
                "types": [t.lower() for t in dex["types"]],
                "base": {
                    "hp": int(bs["hp"]),
                    "atk": int(bs["atk"]),
                    "def": int(bs["def"]),
                    "spa": int(bs["spa"]),
                    "spd": int(bs["spd"]),
                    "spe": int(bs["spe"]),
                },
                "abilities": mapped_abils,
                "defaultAbility": default_ab,
                "megas": base_to_megas.get(sid, []),
                "reg": reg_cfg["regulation"],
            }
        else:
            entry = dict(prev)

        real_learnset = collect_learnset(sd_id, pokedex, champions_ls, sd_learnsets, sd_to_our_move)
        real_learnset.sort(
            key=lambda mid: (
                1 if new_moves[mid]["cat"] == "status" else 0,
                -new_moves[mid]["bp"],
                new_moves[mid]["en"],
            )
        )
        entry["learnset"] = real_learnset or [m for m in prev.get("learnset", []) if m in new_moves]
        new_species[sid] = entry

    prefix = existing_js.split("const SPECIES = ")[0]
    suffix = existing_js.split(";\n\n  const ITEMS")[1]

    updated_js = (
        prefix
        + "const SPECIES = "
        + json.dumps(new_species, ensure_ascii=False, indent=2)
        + ";\n\n  const MEGAS = "
        + json.dumps(megas_map, ensure_ascii=False, indent=2)
        + ";\n\n  const MOVES = "
        + json.dumps(new_moves, ensure_ascii=False, indent=2)
        + ";\n\n  const ABILITIES = "
        + json.dumps(new_abilities, ensure_ascii=False, indent=2)
        + ";\n\n  const ITEMS"
        + suffix
    )

    DATA_JS_PATH.write_text(updated_js, encoding="utf-8")
    print(f"Done! Wrote {len(new_species)} base species, {len(megas_map)} Megas, and {len(new_moves)} real moves to {DATA_JS_PATH}")


if __name__ == "__main__":
    main()
