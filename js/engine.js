/**
 * js/engine.js
 * ---------------------------------------------------------------------
 * Pure calculation engine for Pokémon Champions (Level 50, no IVs):
 *   - HP    = Base + 75 + SP
 *   - Other = floor((Base + 20 + SP) * NatureMod)
 *   - SP constraints: 0 <= SP <= 32 per stat, sum(SP) <= 66
 * Supports Regulation Set M-D Mega abilities & modifiers.
 */
(function (global) {
  "use strict";

  const LEVEL = 50;
  const MAX_SP_STAT = 32;
  const MAX_SP_TOTAL = 66;

  function resolveNature(natureRef) {
    if (!natureRef) return { up: null, down: null };
    if (typeof natureRef === "object") {
      return { up: natureRef.up || null, down: natureRef.down || null };
    }
    const statMod = global.CBBData.STAT_MOD_NATURES && global.CBBData.STAT_MOD_NATURES[natureRef];
    if (statMod) return { up: statMod.up, down: statMod.down };
    const nat = global.CBBData.NATURES[natureRef];
    if (nat) return { up: nat.up, down: nat.down };
    return { up: null, down: null };
  }

  function findNatureIdByPair(upStat, downStat) {
    if (!upStat || !downStat || upStat === downStat) {
      if (upStat) return upStat + "_up";
      if (downStat) return downStat + "_down";
      return "serious";
    }
    for (const [id, entry] of Object.entries(global.CBBData.NATURES)) {
      if (entry.up === upStat && entry.down === downStat) return id;
    }
    return "serious";
  }

  /**
   * Maps any full Nature or stat-arrow ID to the damage-calc or speed-tier preset
   * for a given role: "atk" (A/C), "def" (B/D), or "spe" (S).
   */
  function mapNatureToRole(natureRef, role) {
    const { up, down } = resolveNature(natureRef);
    if (role === "atk") {
      if (up === "atk") return "atk_up";
      if (up === "spa") return "spa_up";
      if (down === "atk") return "atk_down";
      if (down === "spa") return "spa_down";
      return "neutral";
    }
    if (role === "def") {
      if (up === "def") return "def_up";
      if (up === "spd") return "spd_up";
      if (down === "def") return "def_down";
      if (down === "spd") return "spd_down";
      return "neutral";
    }
    if (role === "spe") {
      if (up === "spe") return "spe_up";
      if (down === "spe") return "spe_down";
      return "neutral";
    }
    return "neutral";
  }

  function calcModToSavedNature(modId) {
    const map = {
      neutral: "serious",
      atk_up: "adamant",
      atk_down: "timid",
      def_up: "bold",
      def_down: "lonely",
      spa_up: "modest",
      spa_down: "jolly",
      spd_up: "calm",
      spd_down: "naive",
      spe_up: "jolly",
      spe_down: "brave"
    };
    return map[modId] || (global.CBBData.NATURES[modId] ? modId : "serious");
  }

  function getNatureModifier(natureId, statKey) {
    if (statKey === "hp") return 1.0;
    const { up, down } = resolveNature(natureId);
    if (up === statKey) return 1.1;
    if (down === statKey) return 0.9;
    return 1.0;
  }

  function calcStat(base, sp, statKey, natureId) {
    const cleanSp = Math.max(0, Math.min(MAX_SP_STAT, Math.floor(Number(sp) || 0)));
    if (statKey === "hp") {
      if (base === 1) return 1;
      return base + 75 + cleanSp;
    }
    const raw = base + 20 + cleanSp;
    const mod = getNatureModifier(natureId, statKey);
    return Math.floor(raw * mod);
  }

  /**
   * Resolves a base species + optional megaForm ID into the effective
   * species data (types, base stats, abilities, display names, isMega).
   */
  function getEffectiveSpecies(speciesId, megaFormId) {
    const D = global.CBBData;
    const baseSpc = D.SPECIES[speciesId];
    if (!baseSpc) return null;
    if (megaFormId && D.MEGAS && D.MEGAS[megaFormId] && D.MEGAS[megaFormId].baseSpecies === speciesId) {
      const m = D.MEGAS[megaFormId];
      return {
        id: speciesId,
        megaForm: megaFormId,
        isMega: true,
        ja: m.ja,
        en: m.en,
        types: m.types,
        base: m.base,
        abilities: [m.ability],
        defaultAbility: m.ability,
        learnset: baseSpc.learnset || []
      };
    }
    return {
      id: speciesId,
      megaForm: null,
      isMega: false,
      ja: baseSpc.ja,
      en: baseSpc.en,
      types: baseSpc.types,
      base: baseSpc.base,
      abilities: baseSpc.abilities || [baseSpc.defaultAbility || "none"],
      defaultAbility: baseSpc.defaultAbility || "none",
      learnset: baseSpc.learnset || []
    };
  }

  function calcAllStats(speciesId, spObj, natureId, megaFormId) {
    const spc = getEffectiveSpecies(speciesId, megaFormId);
    if (!spc) {
      return { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 };
    }
    const out = {};
    for (const key of global.CBBData.STAT_KEYS) {
      out[key] = calcStat(spc.base[key], spObj[key] || 0, key, natureId);
    }
    return out;
  }

  function sumSP(spObj) {
    let total = 0;
    for (const key of global.CBBData.STAT_KEYS) {
      total += Math.max(0, Math.floor(Number(spObj[key]) || 0));
    }
    return total;
  }

  function clampStatPointChange(spObj, changedKey, desiredVal) {
    let others = 0;
    for (const key of global.CBBData.STAT_KEYS) {
      if (key !== changedKey) {
        others += Math.max(0, Math.floor(Number(spObj[key]) || 0));
      }
    }
    const maxAllowed = Math.min(MAX_SP_STAT, Math.max(0, MAX_SP_TOTAL - others));
    const parsed = Math.floor(Number(desiredVal) || 0);
    return Math.max(0, Math.min(maxAllowed, parsed));
  }

  function clampVisibleStatPointChange(spObj, changedKey, desiredVal, visibleKeys) {
    let visibleOthers = 0;
    for (const key of visibleKeys) {
      if (key !== changedKey) {
        visibleOthers += Math.max(0, Math.floor(Number(spObj[key]) || 0));
      }
    }
    const maxAllowed = Math.min(MAX_SP_STAT, Math.max(0, MAX_SP_TOTAL - visibleOthers));
    const clamped = Math.max(0, Math.min(maxAllowed, Math.floor(Number(desiredVal) || 0)));
    spObj[changedKey] = clamped;

    // Trim hidden stats only if the grand total across all 6 stats exceeds 66
    let excess = sumSP(spObj) - MAX_SP_TOTAL;
    if (excess > 0) {
      for (const key of global.CBBData.STAT_KEYS) {
        if (visibleKeys.includes(key)) continue;
        const take = Math.min(spObj[key] || 0, excess);
        spObj[key] = (spObj[key] || 0) - take;
        excess -= take;
        if (excess <= 0) break;
      }
    }
    return clamped;
  }

  function getStageMultiplier(stage) {
    const s = Math.max(-6, Math.min(6, Math.floor(Number(stage) || 0)));
    if (s >= 0) return (2 + s) / 2;
    return 2 / (2 - s);
  }

  function isGroundImmuneAbility(ability) {
    return ability === "levitate" || ability === "eelevate" || ability === "earth_eater";
  }

  function getTypeEffectiveness(moveType, defTypes, defAbility, moveId) {
    if (moveType === "ground" && isGroundImmuneAbility(defAbility)) return 0;
    if (moveType === "fire" && (defAbility === "flash_fire" || defAbility === "well_baked_body")) return 0;
    if (moveType === "water" && (defAbility === "water_absorb" || defAbility === "storm_drain" || defAbility === "dry_skin")) return 0;
    if (moveType === "electric" && (defAbility === "volt_absorb" || defAbility === "lightning_rod" || defAbility === "motor_drive")) return 0;
    if (moveType === "grass" && defAbility === "sap_sipper") return 0;

    const row = global.CBBData.TYPE_CHART[moveType] || {};
    let mult = 1;
    for (const dt of defTypes) {
      if (moveId === "freeze_dry" && dt === "water") {
        mult *= 2;
      } else if (row[dt] !== undefined) {
        mult *= row[dt];
      }
    }
    return mult;
  }

  function pokeRound(val) {
    const frac = val - Math.floor(val);
    return frac > 0.5 ? Math.ceil(val) : Math.floor(val);
  }

  function calcDamage(attacker, defender, moveCfg, field) {
    const D = global.CBBData;
    const atkSpc = getEffectiveSpecies(attacker.species, attacker.megaForm);
    const defSpc = getEffectiveSpecies(defender.species, defender.megaForm);
    const move = D.MOVES[moveCfg.moveId];

    const atkStats = calcAllStats(attacker.species, attacker.sp, attacker.nature, attacker.megaForm);
    const defStats = calcAllStats(defender.species, defender.sp, defender.nature, defender.megaForm);

    if (!atkSpc || !defSpc || !move || move.cat === "status" || !move.bp) {
      return {
        rolls: Array(16).fill(0),
        min: 0, max: 0, minPct: 0, maxPct: 0,
        defMaxHp: defStats.hp,
        effectiveness: 1, ohkoChance: 0, twoHkoChance: 0,
        hitsToKoMin: Infinity, hitsToKoMax: Infinity,
        modifiers: []
      };
    }

    const modifiers = [];

    // 1. Move type & Base Power (including -ate & Dragonize abilities)
    let moveType = move.type;
    let power = Number(moveCfg.bpOverride) > 0 ? Number(moveCfg.bpOverride) : move.bp;

    if (move.type === "normal" && attacker.ability === "aerilate") {
      moveType = "flying";
      power = pokeRound(power * 1.2);
      modifiers.push("Aerilate 1.2x");
    } else if (move.type === "normal" && attacker.ability === "pixilate") {
      moveType = "fairy";
      power = pokeRound(power * 1.2);
      modifiers.push("Pixilate 1.2x");
    } else if (move.type === "normal" && attacker.ability === "refrigerate") {
      moveType = "ice";
      power = pokeRound(power * 1.2);
      modifiers.push("Refrigerate 1.2x");
    } else if (move.type === "normal" && attacker.ability === "dragonize") {
      moveType = "dragon";
      power = pokeRound(power * 1.2);
      modifiers.push("Dragonize 1.2x");
    }

    // Type effectiveness check (Mold Breaker ignores defensive immunity abilities)
    const defAbilEffective = attacker.ability === "mold_breaker" ? "none" : defender.ability;
    let effectiveness = getTypeEffectiveness(moveType, defSpc.types, defAbilEffective, moveCfg.moveId);
    if (moveType === "ground" && defender.item === "air_balloon") effectiveness = 0;
    if (effectiveness === 0) {
      return {
        rolls: Array(16).fill(0),
        min: 0, max: 0, minPct: 0, maxPct: 0,
        defMaxHp: defStats.hp,
        effectiveness: 0, ohkoChance: 0, twoHkoChance: 0,
        hitsToKoMin: Infinity, hitsToKoMax: Infinity,
        modifiers: ["Immune (0x)"]
      };
    }

    // Power modifiers
    if (attacker.ability === "technician" && power <= 60) {
      power = pokeRound(power * 1.5);
      modifiers.push("Technician 1.5x");
    }
    const isContactMove = Boolean(move.contact) && !(attacker.item === "punching_glove" && move.punch);
    if (attacker.ability === "tough_claws" && isContactMove) {
      power = pokeRound(power * 1.3);
      modifiers.push("Tough Claws 1.3x");
    }
    if (attacker.ability === "reckless" && move.recoil) {
      power = pokeRound(power * 1.2);
      modifiers.push("Reckless 1.2x");
    }
    if (attacker.ability === "analytic") {
      power = pokeRound(power * 1.3);
      modifiers.push("Analytic 1.3x");
    }
    if (attacker.ability === "sheer_force") {
      power = pokeRound(power * 1.3);
      modifiers.push("Sheer Force 1.3x");
    }
    if (attacker.ability === "sharpness" && move.slicing) {
      power = pokeRound(power * 1.5);
      modifiers.push("Sharpness 1.5x");
    }
    if (attacker.ability === "iron_fist" && move.punch) {
      power = pokeRound(power * 1.2);
      modifiers.push("Iron Fist 1.2x");
    }
    if (attacker.ability === "mega_launcher" && move.pulse) {
      power = pokeRound(power * 1.5);
      modifiers.push("Mega Launcher 1.5x");
    }
    if (attacker.ability === "strong_jaw" && move.bite) {
      power = pokeRound(power * 1.5);
      modifiers.push("Strong Jaw 1.5x");
    }
    if (attacker.ability === "punk_rock" && move.sound) {
      power = pokeRound(power * 1.3);
      modifiers.push("Punk Rock 1.3x");
    }
    if (attacker.ability === "fairy_aura" && moveType === "fairy") {
      power = pokeRound(power * 1.33);
      modifiers.push("Fairy Aura 1.33x");
    }
    if (attacker.ability === "fire_mane" && moveType === "fire") {
      power = pokeRound(power * 1.5);
      modifiers.push("Fire Mane 1.5x");
    }
    if (attacker.ability === "sand_force" && field.weather === "sand" && (moveType === "rock" || moveType === "ground" || moveType === "steel")) {
      power = pokeRound(power * 1.3);
      modifiers.push("Sand Force 1.3x");
    }
    if (field.helpingHand) {
      power = pokeRound(power * 1.5);
      modifiers.push("Helping Hand 1.5x");
    }
    if (attacker.item === "muscle_band" && move.cat === "physical") {
      power = pokeRound(power * 1.1);
      modifiers.push("Muscle Band 1.1x");
    }
    if (attacker.item === "wise_glasses" && move.cat === "special") {
      power = pokeRound(power * 1.1);
      modifiers.push("Wise Glasses 1.1x");
    }
    if (attacker.item === "type_boost") {
      power = pokeRound(power * 1.2);
      modifiers.push("Type Item 1.2x");
    }
    if (attacker.item === "punching_glove" && move.punch) {
      power = pokeRound(power * 1.1);
      modifiers.push("Punching Glove 1.1x");
    }
    if (attacker.item === "normal_gem" && moveType === "normal") {
      power = pokeRound(power * 1.3);
      modifiers.push("Normal Gem 1.3x");
    }

    // Terrain power boosts
    const atkGrounded = !atkSpc.types.includes("flying") && !isGroundImmuneAbility(attacker.ability);
    const defGrounded = !defSpc.types.includes("flying") && !isGroundImmuneAbility(defender.ability);
    if (field.terrain === "electric" && moveType === "electric" && atkGrounded) {
      power = pokeRound(power * 1.3);
      modifiers.push("Electric Terrain 1.3x");
    } else if (field.terrain === "grassy" && moveType === "grass" && atkGrounded) {
      power = pokeRound(power * 1.3);
      modifiers.push("Grassy Terrain 1.3x");
    } else if (field.terrain === "psychic" && moveType === "psychic" && atkGrounded) {
      power = pokeRound(power * 1.3);
      modifiers.push("Psychic Terrain 1.3x");
    } else if (field.terrain === "misty" && moveType === "dragon" && defGrounded) {
      power = pokeRound(power * 0.5);
      modifiers.push("Misty Terrain 0.5x");
    }

    // 2. Effective Attack & Defense stats
    const isPhys = move.cat === "physical";
    let atkBaseStat;
    if (move.useDef) {
      atkBaseStat = atkStats.def;
    } else if (move.useTargetAtk) {
      atkBaseStat = defStats.atk;
    } else {
      atkBaseStat = isPhys ? atkStats.atk : atkStats.spa;
    }
    const hitsPhysicalDef = isPhys || Boolean(move.useTargetDef);
    let defBaseStat = hitsPhysicalDef ? defStats.def : defStats.spd;

    let atkStage = Number(attacker.stage) || 0;
    let defStage = Number(defender.stage) || 0;
    if (defAbilEffective === "unaware") atkStage = 0;
    if (attacker.ability === "unaware") defStage = 0;
    if (field.crit) {
      if (atkStage < 0) atkStage = 0;
      if (defStage > 0) defStage = 0;
    }

    let effAtk = Math.floor(atkBaseStat * getStageMultiplier(atkStage));
    let effDef = Math.floor(defBaseStat * getStageMultiplier(defStage));

    // Attacking stat modifiers
    if (isPhys && (attacker.ability === "huge_power" || attacker.ability === "pure_power")) {
      effAtk = Math.floor(effAtk * 2);
      modifiers.push(attacker.ability === "pure_power" ? "Pure Power 2x" : "Huge Power 2x");
    }
    if (isPhys && attacker.ability === "hustle") {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Hustle 1.5x");
    }
    if (isPhys && attacker.ability === "guts" && attacker.burned) {
      effAtk = Math.floor(effAtk * 1.5);
      modifiers.push("Guts 1.5x");
    }
    if (isPhys && attacker.ability === "toxic_boost") {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Toxic Boost 1.5x");
    }
    if (!isPhys && attacker.ability === "solar_power" && (field.weather === "sun" || attacker.ability === "mega_sol")) {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Solar Power 1.5x");
    }
    if (attacker.ability === "water_bubble" && moveType === "water") {
      effAtk = Math.floor(effAtk * 2);
      modifiers.push("Water Bubble 2x");
    }
    if (attacker.ability === "transistor" && moveType === "electric") {
      effAtk = pokeRound(effAtk * 1.3);
      modifiers.push("Transistor 1.3x");
    }
    if (attacker.ability === "dragons_maw" && moveType === "dragon") {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Dragon's Maw 1.5x");
    }
    if (attacker.ability === "steely_spirit" && moveType === "steel") {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Steely Spirit 1.5x");
    }
    if (isPhys && attacker.item === "choice_band") {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Choice Band 1.5x");
    }
    if (!isPhys && attacker.item === "choice_specs") {
      effAtk = pokeRound(effAtk * 1.5);
      modifiers.push("Choice Specs 1.5x");
    }
    if (attacker.item === "light_ball" && attacker.species === "pikachu") {
      effAtk = Math.floor(effAtk * 2);
      modifiers.push("Light Ball 2x");
    }
    if (defAbilEffective === "thick_fat" && (moveType === "fire" || moveType === "ice")) {
      effAtk = pokeRound(effAtk * 0.5);
      modifiers.push("Thick Fat 0.5x");
    }
    if (defAbilEffective === "water_bubble" && moveType === "fire") {
      effAtk = pokeRound(effAtk * 0.5);
      modifiers.push("Water Bubble 0.5x");
    }
    if (defAbilEffective === "purifying_salt" && moveType === "ghost") {
      effAtk = pokeRound(effAtk * 0.5);
      modifiers.push("Purifying Salt 0.5x");
    }

    // Defending stat modifiers (uses hitsPhysicalDef so Psyshock targets Def properly)
    if (hitsPhysicalDef && defAbilEffective === "fur_coat") {
      effDef = Math.floor(effDef * 2);
      modifiers.push("Fur Coat 2x Def");
    }
    if (hitsPhysicalDef && defAbilEffective === "marvel_scale") {
      effDef = pokeRound(effDef * 1.5);
      modifiers.push("Marvel Scale 1.5x Def");
    }
    if (!hitsPhysicalDef && defender.item === "assault_vest") {
      effDef = pokeRound(effDef * 1.5);
      modifiers.push("Assault Vest 1.5x");
    }
    if (defender.item === "eviolite") {
      effDef = pokeRound(effDef * 1.5);
      modifiers.push("Eviolite 1.5x");
    }
    if (!hitsPhysicalDef && field.weather === "sand" && defSpc.types.includes("rock")) {
      effDef = pokeRound(effDef * 1.5);
      modifiers.push("Sand Rock SpD 1.5x");
    }
    if (hitsPhysicalDef && field.weather === "snow" && defSpc.types.includes("ice")) {
      effDef = pokeRound(effDef * 1.5);
      modifiers.push("Snow Ice Def 1.5x");
    }

    effAtk = Math.max(1, effAtk);
    effDef = Math.max(1, effDef);

    // 3. Base Damage
    let baseDmg = Math.floor(Math.floor(Math.floor((2 * LEVEL) / 5 + 2) * power * effAtk / effDef) / 50) + 2;

    if (field.format === "double" && move.spread) {
      baseDmg = pokeRound(baseDmg * 0.75);
      modifiers.push("Spread 0.75x");
    }

    // Weather offensive modifiers (Mega Sol treats attacker as under harsh sunlight)
    const effectiveWeather = attacker.ability === "mega_sol" ? "sun" : field.weather;
    if (effectiveWeather === "sun") {
      if (moveType === "fire") {
        baseDmg = pokeRound(baseDmg * 1.5);
        modifiers.push(attacker.ability === "mega_sol" ? "Mega Sol 1.5x" : "Sun 1.5x");
      }
      if (moveType === "water") {
        baseDmg = pokeRound(baseDmg * 0.5);
        modifiers.push("Sun 0.5x");
      }
    } else if (effectiveWeather === "rain") {
      if (moveType === "water") { baseDmg = pokeRound(baseDmg * 1.5); modifiers.push("Rain 1.5x"); }
      if (moveType === "fire") { baseDmg = pokeRound(baseDmg * 0.5); modifiers.push("Rain 0.5x"); }
    }

    if (field.crit) {
      baseDmg = pokeRound(baseDmg * 1.5);
      modifiers.push("Crit 1.5x");
    }

    // STAB check (Protean/Libero grants STAB on any move)
    const isStab = atkSpc.types.includes(moveType) || attacker.ability === "protean";
    const stabMult = isStab ? (attacker.ability === "adaptability" ? 2.0 : 1.5) : 1.0;
    if (isStab) {
      modifiers.push(attacker.ability === "adaptability" ? "Adaptability STAB 2x" : "STAB 1.5x");
    }
    if (effectiveness !== 1) {
      modifiers.push(`Type ${effectiveness}x`);
    }

    // Post-roll final multipliers
    let finalMult = 1.0;
    if (isPhys && attacker.burned && attacker.ability !== "guts" && moveCfg.moveId !== "facade") {
      finalMult *= 0.5;
      modifiers.push("Burn 0.5x");
    }
    if (!field.crit && isPhys && field.reflect && attacker.ability !== "infiltrator") {
      const sMult = field.format === "double" ? 2 / 3 : 0.5;
      finalMult *= sMult;
      modifiers.push(field.format === "double" ? "Reflect 0.67x" : "Reflect 0.5x");
    }
    if (!field.crit && !isPhys && field.lightScreen && attacker.ability !== "infiltrator") {
      const sMult = field.format === "double" ? 2 / 3 : 0.5;
      finalMult *= sMult;
      modifiers.push(field.format === "double" ? "Light Screen 0.67x" : "Light Screen 0.5x");
    }
    if (defAbilEffective === "multiscale") {
      finalMult *= 0.5;
      modifiers.push("Multiscale 0.5x");
    }
    if (defAbilEffective === "aura_guard" && isContactMove) {
      finalMult *= 0.5;
      modifiers.push("Aura Guard 0.5x");
    }
    if ((defAbilEffective === "filter" || defAbilEffective === "solid_rock") && effectiveness > 1) {
      finalMult *= 0.75;
      modifiers.push(defAbilEffective === "solid_rock" ? "Solid Rock 0.75x" : "Filter 0.75x");
    }
    if (defAbilEffective === "fluffy") {
      if (isContactMove) { finalMult *= 0.5; modifiers.push("Fluffy Contact 0.5x"); }
      if (moveType === "fire") { finalMult *= 2.0; modifiers.push("Fluffy Fire 2x"); }
    }
    if (defAbilEffective === "dry_skin" && moveType === "fire") {
      finalMult *= 1.25;
      modifiers.push("Dry Skin Fire 1.25x");
    }
    if (attacker.ability === "tinted_lens" && effectiveness < 1) {
      finalMult *= 2.0;
      modifiers.push("Tinted Lens 2x");
    }
    if (attacker.item === "life_orb") {
      finalMult *= 1.3;
      modifiers.push("Life Orb 1.3x");
    }
    if (attacker.item === "expert_belt" && effectiveness > 1) {
      finalMult *= 1.2;
      modifiers.push("Expert Belt 1.2x");
    }
    if (defender.item === "resist_berry" && effectiveness > 1) {
      finalMult *= 0.5;
      modifiers.push("Resist Berry 0.5x");
    }
    if (attacker.ability === "parental_bond") {
      finalMult *= 1.25;
      modifiers.push("Parental Bond ~1.25x");
    }

    // 4. Compute all 16 random rolls (85..100%)
    const rolls = [];
    for (let i = 0; i < 16; i++) {
      let dmg = Math.floor((baseDmg * (85 + i)) / 100);
      if (isStab) dmg = pokeRound(dmg * stabMult);
      dmg = Math.floor(dmg * effectiveness);
      dmg = pokeRound(dmg * finalMult);
      rolls.push(Math.max(1, dmg));
    }

    const min = rolls[0];
    const max = rolls[15];
    const defMaxHp = defStats.hp;
    const minPct = Number(((min / defMaxHp) * 100).toFixed(1));
    const maxPct = Number(((max / defMaxHp) * 100).toFixed(1));

    const ohkoHits = rolls.filter((r) => r >= defMaxHp).length;
    const ohkoChance = Number(((ohkoHits / 16) * 100).toFixed(1));

    let twoHkoPairs = 0;
    for (let a = 0; a < 16; a++) {
      for (let b = 0; b < 16; b++) {
        if (rolls[a] + rolls[b] >= defMaxHp) twoHkoPairs++;
      }
    }
    const twoHkoChance = Number(((twoHkoPairs / 256) * 100).toFixed(1));

    const hitsToKoMin = max > 0 ? Math.ceil(defMaxHp / max) : Infinity;
    const hitsToKoMax = min > 0 ? Math.ceil(defMaxHp / min) : Infinity;

    return {
      rolls,
      min,
      max,
      minPct,
      maxPct,
      defMaxHp,
      effectiveness,
      ohkoChance,
      twoHkoChance,
      hitsToKoMin,
      hitsToKoMax,
      modifiers
    };
  }

  function optimizeBulkSurvive(attacker, defender, moveCfg, field, targetHits, opts) {
    const move = global.CBBData.MOVES[moveCfg.moveId];
    if (!move || move.cat === "status") return null;

    const hitsPhysDef = move.cat === "physical" || Boolean(move.useTargetDef);
    const defKey = hitsPhysDef ? "def" : "spd";
    const otherDefKey = defKey === "def" ? "spd" : "def";
    const ignoreHiddenOffense = Boolean(opts && opts.ignoreHiddenOffense);

    const fixedUsed = ignoreHiddenOffense
      ? (defender.sp[otherDefKey] || 0)
      : (defender.sp.atk || 0) +
        (defender.sp.spa || 0) +
        (defender.sp.spe || 0) +
        (defender.sp[otherDefKey] || 0);
    const budget = Math.max(0, MAX_SP_TOTAL - fixedUsed);

    let bestGuaranteed = null;
    let bestFallback = null;

    for (let hpSp = 0; hpSp <= Math.min(MAX_SP_STAT, budget); hpSp++) {
      const maxDefForHp = Math.min(MAX_SP_STAT, budget - hpSp);
      for (let defSp = 0; defSp <= maxDefForHp; defSp++) {
        const testSp = Object.assign({}, defender.sp, { hp: hpSp, [defKey]: defSp });
        const testDef = Object.assign({}, defender, { sp: testSp });
        const res = calcDamage(attacker, testDef, moveCfg, field);
        const totalMaxDmg = res.max * targetHits;
        const survived = totalMaxDmg < res.defMaxHp;
        const used = hpSp + defSp;
        const ratio = res.max / res.defMaxHp;

        const candidate = {
          hpSp,
          defKey,
          defSp,
          used,
          survived,
          maxDmg: res.max,
          defMaxHp: res.defMaxHp,
          maxPct: res.maxPct,
          ratio
        };

        if (survived) {
          if (
            !bestGuaranteed ||
            candidate.used < bestGuaranteed.used ||
            (candidate.used === bestGuaranteed.used && candidate.ratio < bestGuaranteed.ratio)
          ) {
            bestGuaranteed = candidate;
          }
        }
        if (
          !bestFallback ||
          candidate.ratio < bestFallback.ratio ||
          (candidate.ratio === bestFallback.ratio && candidate.used < bestFallback.used)
        ) {
          bestFallback = candidate;
        }
      }
    }

    return bestGuaranteed || bestFallback;
  }

  function optimizeMixedBulk(defender, opts) {
    const ignoreHiddenOffense = Boolean(opts && opts.ignoreHiddenOffense);
    const fixedUsed = ignoreHiddenOffense
      ? 0
      : (defender.sp.atk || 0) + (defender.sp.spa || 0) + (defender.sp.spe || 0);
    const budget = Math.max(0, MAX_SP_TOTAL - fixedUsed);

    let best = null;
    for (let hpSp = 0; hpSp <= Math.min(MAX_SP_STAT, budget); hpSp++) {
      for (let defSp = 0; defSp <= Math.min(MAX_SP_STAT, budget - hpSp); defSp++) {
        const spdSp = Math.min(MAX_SP_STAT, budget - hpSp - defSp);
        const testSp = Object.assign({}, defender.sp, { hp: hpSp, def: defSp, spd: spdSp });
        const stats = calcAllStats(defender.species, testSp, defender.nature, defender.megaForm);
        const score = (stats.hp * stats.def * stats.spd) / (stats.def + stats.spd);
        if (!best || score > best.score) {
          best = { hpSp, defSp, spdSp, budget, stats, score };
        }
      }
    }
    return best;
  }

  function calcEffectiveSpeed(cfg) {
    const spc = getEffectiveSpecies(cfg.species, cfg.megaForm);
    if (!spc) return { raw: 0, effective: 0 };

    const raw = calcStat(spc.base.spe, cfg.sp || 0, "spe", cfg.nature);
    let spd = Math.floor(raw * getStageMultiplier(cfg.stage || 0));

    if (cfg.item === "choice_scarf") spd = Math.floor(spd * 1.5);
    if (cfg.item === "iron_ball") spd = Math.floor(spd * 0.5);
    if (cfg.item === "room_service") spd = Math.floor(spd * (2 / 3));
    if (cfg.item === "adrenaline_orb") spd = Math.floor(spd * 1.5);

    if (
      cfg.ability === "swift_swim" ||
      cfg.ability === "chlorophyll" ||
      cfg.ability === "sand_rush" ||
      cfg.ability === "slush_rush" ||
      cfg.ability === "surge_surfer" ||
      cfg.ability === "unburden"
    ) {
      spd = Math.floor(spd * 2);
    }

    if (cfg.ability === "quick_feet") spd = Math.floor(spd * 1.5);
    if (cfg.tailwind) spd = Math.floor(spd * 2);
    if (cfg.paralyzed) spd = Math.floor(spd * 0.5);

    return { raw, effective: Math.max(1, spd) };
  }

  function solveTargetSpeed(cfg, targetSpeed, trickRoom) {
    const currentRoleMod = mapNatureToRole(cfg.nature, "spe");
    const naturesToTry = [currentRoleMod];
    if (!trickRoom) {
      if (currentRoleMod !== "spe_up") naturesToTry.push("spe_up");
    } else {
      if (currentRoleMod !== "spe_down") naturesToTry.push("spe_down");
    }

    for (const natId of naturesToTry) {
      if (!trickRoom) {
        for (let sp = 0; sp <= MAX_SP_STAT; sp++) {
          const eff = calcEffectiveSpeed(Object.assign({}, cfg, { nature: natId, sp })).effective;
          if (eff > targetSpeed) {
            return { possible: true, nature: natId, sp, effective: eff };
          }
        }
      } else {
        const eff0 = calcEffectiveSpeed(Object.assign({}, cfg, { nature: natId, sp: 0 })).effective;
        if (eff0 < targetSpeed) {
          return { possible: true, nature: natId, sp: 0, effective: eff0 };
        }
      }
    }

    const maxSpd = calcEffectiveSpeed(Object.assign({}, cfg, { nature: "spe_up", sp: MAX_SP_STAT })).effective;
    const minSpd = calcEffectiveSpeed(Object.assign({}, cfg, { nature: "spe_down", sp: 0 })).effective;
    return { possible: false, maxSpd, minSpd };
  }

  global.CBBEngine = {
    LEVEL,
    MAX_SP_STAT,
    MAX_SP_TOTAL,
    resolveNature,
    findNatureIdByPair,
    mapNatureToRole,
    calcModToSavedNature,
    getNatureModifier,
    getEffectiveSpecies,
    calcStat,
    calcAllStats,
    sumSP,
    clampStatPointChange,
    clampVisibleStatPointChange,
    getStageMultiplier,
    getTypeEffectiveness,
    calcDamage,
    optimizeBulkSurvive,
    optimizeMixedBulk,
    calcEffectiveSpeed,
    solveTargetSpeed
  };
})(window);
