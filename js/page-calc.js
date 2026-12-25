/**
 * js/page-calc.js
 * ---------------------------------------------------------------------
 * Controller for dmg-blk.html:
 *   - 3-column layout: Left = Battle Box, Center = Attacker, Right = Defender
 *   - Mega Evolution checkboxes on both Attacker & Defender (auto-locks ability & Mega Stone)
 *   - Typeable Role-Filtered Item Pickers (Attacker excludes Leftovers/defensive items; Defender excludes offensive items)
 *   - Typeable Attacking-Only Learnset Move Picker (non-attacking status moves hidden here)
 *   - Attacker shows A & C only; Defender shows H, B, D only
 *   - Persistent fixed bottom Calculation Result dock
 */
(function () {
  "use strict";

  const D = window.CBBData;
  const E = window.CBBEngine;
  const S = window.CBBStorage;
  const I = window.CBBI18n;
  const C = window.CBBCommon;

  const SIDE_STAT_KEYS = {
    atk: ["atk", "spa"],
    def: ["hp", "def", "spd"]
  };

  const ATK_NATURE_OPTS = [
    { id: "neutral",  label: "—",  kind: "neutral" },
    { id: "atk_up",   label: "A↑", kind: "up" },
    { id: "atk_down", label: "A↓", kind: "down" },
    { id: "spa_up",   label: "C↑", kind: "up" },
    { id: "spa_down", label: "C↓", kind: "down" }
  ];

  const DEF_NATURE_OPTS = [
    { id: "neutral",  label: "—",  kind: "neutral" },
    { id: "def_up",   label: "B↑", kind: "up" },
    { id: "def_down", label: "B↓", kind: "down" },
    { id: "spd_up",   label: "D↑", kind: "up" },
    { id: "spd_down", label: "D↓", kind: "down" }
  ];

  const state = {
    atk: {
      species: "charizard",
      megaForm: "mega_charizard_x",
      nature: "atk_up",
      fullNature: "adamant",
      ability: "tough_claws",
      item: "mega_stone",
      lastNonMegaItem: "life_orb",
      stage: 0,
      burned: false,
      sp: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 }
    },
    def: {
      species: "incineroar",
      megaForm: null,
      nature: "spd_up",
      fullNature: "careful",
      ability: "intimidate",
      item: "assault_vest",
      lastNonMegaItem: "assault_vest",
      stage: 0,
      burned: false,
      sp: { hp: 32, atk: 2, def: 10, spa: 0, spd: 22, spe: 0 }
    },
    moveId: "thunder_punch",
    bpOverride: "",
    field: {
      format: "single",
      weather: "none",
      terrain: "none",
      reflect: false,
      lightScreen: false,
      helpingHand: false,
      crit: false
    },
    lastOptSpread: null,
    rollsExpanded: true,
    boxPage: 1
  };

  const speciesPickers = { atk: null, def: null };
  const itemPickers = { atk: null, def: null };
  let movePicker = null;

  function renderSideNaturePills(side) {
    const opts = side === "atk" ? ATK_NATURE_OPTS : DEF_NATURE_OPTS;
    C.renderNaturePills(`${side}-nature-pills`, opts, state[side].nature, (natModId) => {
      state[side].nature = natModId;
      state[side].fullNature = E.calcModToSavedNature(natModId);
      renderSideNaturePills(side);
      renderSideStats(side);
      renderDamage();
    });
  }

  function renderSideMegaCheckboxes(side) {
    C.renderMegaCheckboxes(`${side}-mega-row`, state[side].species, state[side].megaForm, (nextMega) => {
      if (!state[side].megaForm && nextMega && state[side].item !== "mega_stone") {
        state[side].lastNonMegaItem = state[side].item;
      }
      state[side].megaForm = nextMega;
      renderSideMegaCheckboxes(side);
      syncSideAbilityAndItem(side);
      renderSideStats(side);
      renderDamage();
    });
  }

  function syncSideAbilityAndItem(side) {
    const s = state[side];
    const el = document.getElementById(`${side}-ability`);
    s.ability = C.populateSpeciesAbilitySelect(el, s.species, s.ability, s.megaForm);

    const isMega = Boolean(s.megaForm);
    const lockEl = document.getElementById(`${side}-ability-lock`);
    if (lockEl) lockEl.textContent = isMega ? I.t("ability_locked_tag") : "";

    if (itemPickers[side]) {
      if (isMega) {
        s.item = itemPickers[side].setValue("mega_stone", true);
      } else {
        const restore = s.item === "mega_stone" ? (s.lastNonMegaItem || "none") : s.item;
        s.item = itemPickers[side].setValue(restore, false);
      }
    }
  }

  function syncAttackerMovePicker(preferredMoveId) {
    // Damage Calc shows ONLY attacking moves (status moves excluded)
    const learnset = C.getSpeciesLearnset(state.atk.species, { attackingOnly: true });
    const countEl = document.getElementById("calc-learnset-count");
    if (countEl) countEl.textContent = `(${learnset.length})`;

    if (movePicker) {
      const nextMove = movePicker.setAllowedMoves(learnset, preferredMoveId !== undefined ? preferredMoveId : state.moveId);
      if (nextMove !== state.moveId) {
        state.moveId = nextMove;
        state.bpOverride = "";
        document.getElementById("calc-bp-override").value = "";
      }
    } else if (!learnset.includes(state.moveId)) {
      state.moveId = learnset[0];
    }
  }

  function populateSideDropdowns(side) {
    const s = state[side];
    if (speciesPickers[side]) speciesPickers[side].setValue(s.species);
    renderSideMegaCheckboxes(side);
    renderSideNaturePills(side);
    syncSideAbilityAndItem(side);
    document.getElementById(`${side}-stage`).value = String(s.stage);
  }

  function buildCompactStatRows(side) {
    const container = document.getElementById(`${side}-stat-rows`);
    const visibleKeys = SIDE_STAT_KEYS[side];
    container.innerHTML = "";

    for (const key of visibleKeys) {
      const row = document.createElement("div");
      row.className = "stat-row-compact";
      row.innerHTML = `
        <span class="stat-name" id="${side}-lbl-${key}"></span>
        <input type="range" id="${side}-rng-${key}" min="0" max="32" step="1" value="0" />
        <input type="text" inputmode="numeric" autocomplete="off" class="stat-num-input" id="${side}-num-${key}" value="0" aria-label="${side} ${key} SP" />
        <span class="stat-val mono" id="${side}-val-${key}">0</span>
      `;
      container.appendChild(row);

      const rng = document.getElementById(`${side}-rng-${key}`);
      const num = document.getElementById(`${side}-num-${key}`);

      const applySp = (rawVal, meta) => {
        const clamped = E.clampVisibleStatPointChange(state[side].sp, key, rawVal, visibleKeys);
        rng.value = clamped;
        if (!(meta && meta.fromNumTyping)) {
          num.value = String(clamped);
          num.classList.remove("over-cap");
        }
        renderSideStats(side);
        renderDamage();
        return clamped;
      };

      rng.addEventListener("input", () => applySp(rng.value, { fromNumTyping: false }));
      C.bindNumericSpInput(num, {
        getCurrent: () => state[side].sp[key] || 0,
        onApply: applySp
      });
    }
  }

  function renderSideStats(side) {
    const s = state[side];
    const eff = E.getEffectiveSpecies(s.species, s.megaForm);
    const stats = E.calcAllStats(s.species, s.sp, s.nature, s.megaForm);
    const visibleKeys = SIDE_STAT_KEYS[side];
    const visibleUsed = visibleKeys.reduce((acc, k) => acc + (Number(s.sp[k]) || 0), 0);
    const remainEl = document.getElementById(`${side}-sp-remain`);

    document.getElementById(`${side}-types`).innerHTML = C.renderTypeIconsHTML(eff.types, "sm");
    const baseSpreadEl = document.getElementById(`${side}-base-spread`);
    if (baseSpreadEl) {
      baseSpreadEl.innerHTML = C.renderBaseStatsLineHTML(eff.base, visibleKeys);
    }
    if (remainEl) {
      remainEl.textContent = String(Math.max(0, E.MAX_SP_TOTAL - visibleUsed));
    }

    for (const key of visibleKeys) {
      const mod = E.getNatureModifier(s.nature, key);
      const lbl = document.getElementById(`${side}-lbl-${key}`);
      const rng = document.getElementById(`${side}-rng-${key}`);
      const num = document.getElementById(`${side}-num-${key}`);
      const val = document.getElementById(`${side}-val-${key}`);

      const shortName = I.nameOf(D.STAT_LABELS[key]);
      lbl.textContent = mod > 1 ? shortName + "↑" : mod < 1 ? shortName + "↓" : shortName;
      lbl.className = "stat-name" + (mod > 1 ? " stat-boosted" : mod < 1 ? " stat-hindered" : "");

      rng.value = s.sp[key];
      if (document.activeElement !== num) {
        num.value = String(s.sp[key]);
        num.classList.remove("over-cap");
      }
      val.textContent = String(stats[key]);
      val.className = "stat-val mono" + (mod > 1 ? " stat-boosted" : mod < 1 ? " stat-hindered" : "");
    }
  }

  function getEffectiveMoveDisplayType(moveObj) {
    if (!moveObj) return "normal";
    if (moveObj.type === "normal") {
      if (state.atk.ability === "aerilate") return "flying";
      if (state.atk.ability === "pixilate") return "fairy";
      if (state.atk.ability === "refrigerate") return "ice";
      if (state.atk.ability === "dragonize") return "dragon";
    }
    return moveObj.type;
  }

  function renderDamage() {
    const move = D.MOVES[state.moveId];
    const atkEff = E.getEffectiveSpecies(state.atk.species, state.atk.megaForm);
    const defEff = E.getEffectiveSpecies(state.def.species, state.def.megaForm);
    const bpInput = document.getElementById("calc-bp-override");
    bpInput.placeholder = move ? String(move.bp) : "";

    if (movePicker) movePicker.refresh();

    const res = E.calcDamage(
      state.atk,
      state.def,
      { moveId: state.moveId, bpOverride: state.bpOverride },
      state.field
    );

    const matchupEl = document.getElementById("dock-matchup");
    if (matchupEl && atkEff && defEff && move) {
      const moveIcon = C.renderTypeIconHTML(getEffectiveMoveDisplayType(move), "xs");
      matchupEl.innerHTML = `
        <span>${I.nameOf(atkEff)}</span>
        <span class="calc-dock-arrow">·</span>
        <span style="display:inline-flex;align-items:center;gap:4px;">${moveIcon}<span>${I.nameOf(move)}</span></span>
        <span class="calc-dock-arrow">→</span>
        <span>${I.nameOf(defEff)}</span>
      `;
    }

    const headline = document.getElementById("dmg-headline");
    const koBadge = document.getElementById("dmg-ko-badge");
    const minRemBar = document.getElementById("hp-bar-min-remain");
    const maxRemBar = document.getElementById("hp-bar-max-remain");
    const rollsEl = document.getElementById("dmg-rolls");
    const modsEl = document.getElementById("dmg-mods");

    if (res.effectiveness === 0) {
      headline.textContent = "0 ~ 0 (0.0%)";
      koBadge.textContent = I.t("calc_no_damage");
      koBadge.className = "ko-badge ko-safe";
      minRemBar.style.width = "100%";
      maxRemBar.style.width = "100%";
      rollsEl.innerHTML = "";
      modsEl.innerHTML = res.modifiers.map((m) => `<span class="mod-tag">${m}</span>`).join("");
      return;
    }

    headline.textContent = `${res.min} ~ ${res.max} (${res.minPct}% ~ ${res.maxPct}%)`;

    let koText = "";
    let koClass = "ko-safe";
    if (res.ohkoChance >= 100) {
      koText = I.t("calc_ko_guaranteed", { n: 1 });
      koClass = "ko-ohko";
    } else if (res.ohkoChance > 0) {
      koText = I.t("calc_ko_range", { n: 1, pct: res.ohkoChance });
      koClass = "ko-ohko";
    } else if (res.twoHkoChance >= 100) {
      koText = I.t("calc_ko_guaranteed", { n: 2 });
      koClass = "ko-2hko";
    } else if (res.twoHkoChance > 0) {
      koText = I.t("calc_ko_range", { n: 2, pct: res.twoHkoChance });
      koClass = "ko-2hko";
    } else if (res.hitsToKoMin === res.hitsToKoMax) {
      koText = I.t("calc_ko_guaranteed", { n: res.hitsToKoMin });
      koClass = "ko-safe";
    } else {
      koText = `${I.t("calc_ko_guaranteed", { n: res.hitsToKoMax })} (${res.hitsToKoMin}~${res.hitsToKoMax})`;
      koClass = "ko-safe";
    }

    koBadge.textContent = koText;
    koBadge.className = "ko-badge " + koClass;

    const minRemainPct = Math.max(0, 100 - res.maxPct);
    const maxRemainPct = Math.max(0, 100 - res.minPct);
    minRemBar.style.width = minRemainPct + "%";
    maxRemBar.style.width = maxRemainPct + "%";

    rollsEl.innerHTML = res.rolls
      .map((r) => `<div class="roll-chip${r >= res.defMaxHp ? " roll-ko" : ""}">${r}</div>`)
      .join("");

    modsEl.innerHTML = res.modifiers.map((m) => `<span class="mod-tag">${m}</span>`).join("");
  }

  function populateCalcBoxFolderFilter() {
    const sel = document.getElementById("calc-box-folder");
    if (!sel) return;
    const prev = sel.value || "all";
    const boxes = S.loadBoxes();
    sel.innerHTML = `<option value="all">${I.t("box_all_tab")}</option>`;
    for (const b of boxes) {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.name;
      sel.appendChild(opt);
    }
    sel.value = prev;
  }

  function renderBoxQuickList() {
    const listEl = document.getElementById("calc-box-list");
    const pagEl = document.getElementById("calc-box-pagination");
    const infoEl = document.getElementById("calc-box-page-info");
    const folderVal = (document.getElementById("calc-box-folder") || {}).value || "all";
    const q = C.normalizeSearchText(document.getElementById("calc-box-search").value);
    const sets = S.loadSets();

    const filtered = sets.filter((s) => {
      if (folderVal !== "all" && s.boxId !== folderVal) return false;
      if (!q) return true;
      const eff = E.getEffectiveSpecies(s.species, s.megaForm);
      const baseSpc = D.SPECIES[s.species];
      const hay = C.normalizeSearchText([
        s.label || "",
        eff ? eff.ja : "", eff ? eff.en : "",
        baseSpc ? baseSpc.ja : "", baseSpc ? baseSpc.en : ""
      ].join(" "));
      return hay.includes(q);
    });

    if (!filtered.length) {
      listEl.innerHTML = `<p class="muted-note">${I.t("empty_box")}</p>`;
      if (pagEl) pagEl.style.display = "none";
      return;
    }

    const perPage = 8;
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    if (state.boxPage > totalPages) state.boxPage = totalPages;
    if (state.boxPage < 1) state.boxPage = 1;
    const start = (state.boxPage - 1) * perPage;
    const pageSets = filtered.slice(start, start + perPage);

    if (pagEl && infoEl) {
      pagEl.style.display = totalPages > 1 ? "flex" : "none";
      infoEl.textContent = `${state.boxPage} / ${totalPages} (${filtered.length})`;
      document.getElementById("btn-calc-box-prev").disabled = state.boxPage <= 1;
      document.getElementById("btn-calc-box-next").disabled = state.boxPage >= totalPages;
    }

    listEl.innerHTML = "";
    for (const s of pageSets) {
      const eff = E.getEffectiveSpecies(s.species, s.megaForm);
      if (!eff) continue;
      const card = document.createElement("div");
      card.className = "box-row-compact";
      card.innerHTML = `
        <div class="box-row-main">
          <div class="box-row-title">
            ${C.renderTypeIconsHTML(eff.types, "xs")}
            ${eff.isMega ? '<span class="mega-pill">M</span>' : ""}
            <span>${I.nameOf(eff)}</span>
          </div>
          <div class="box-row-sub mono">${s.label ? C.escapeHTML(s.label) + " · " : ""}${C.formatSpSummary(s.sp)}</div>
        </div>
        <div class="box-row-right">
          <button type="button" class="btn btn-xs btn-primary" data-load-side="atk" data-id="${s.id}">${I.t("calc_load_atk")}</button>
          <button type="button" class="btn btn-xs btn-cyan" data-load-side="def" data-id="${s.id}">${I.t("calc_load_def")}</button>
        </div>
      `;
      listEl.appendChild(card);
    }
  }

  function loadBoxSetToSide(setId, side) {
    const raw = S.loadSets().find((s) => s.id === setId);
    if (!raw) return;
    const setObj = S.normalizeSet(raw);
    const allowedRoleItems = C.getItemsByRole(side);
    const mappedItem = setObj.megaForm
      ? "mega_stone"
      : (allowedRoleItems.includes(setObj.item) ? setObj.item : "none");

    state[side] = {
      species: setObj.species,
      megaForm: setObj.megaForm || null,
      nature: E.mapNatureToRole(setObj.nature, side),
      fullNature: setObj.nature,
      ability: setObj.ability,
      item: mappedItem,
      lastNonMegaItem: mappedItem === "mega_stone" ? "none" : mappedItem,
      stage: 0,
      burned: false,
      sp: Object.assign({}, setObj.sp)
    };

    if (side === "atk") {
      // Pick the first damaging move from the saved set (skipping status moves like Protect/Dragon Dance)
      const dmgMove = (setObj.moves || []).find((m) => D.MOVES[m] && D.MOVES[m].cat !== "status" && D.MOVES[m].bp > 0);
      state.bpOverride = "";
      document.getElementById("calc-bp-override").value = "";
      syncAttackerMovePicker(dmgMove);
    }
    populateSideDropdowns(side);
    document.getElementById("atk-burn").checked = state.atk.burned;
    renderSideStats(side);
    renderDamage();
  }

  function runSurviveOptimizer(targetHits) {
    const res = E.optimizeBulkSurvive(
      state.atk,
      state.def,
      { moveId: state.moveId, bpOverride: state.bpOverride },
      state.field,
      targetHits,
      { ignoreHiddenOffense: true }
    );
    const box = document.getElementById("bulk-opt-output");
    if (!res) {
      box.innerHTML = "";
      return;
    }
    const statLabel = I.nameOf(D.STAT_LABELS[res.defKey]);
    state.lastOptSpread = { hp: res.hpSp, [res.defKey]: res.defSp };

    if (res.survived) {
      box.innerHTML = `
        <div class="opt-result">
          <div class="opt-result-head">${I.t("calc_opt_found", { hp: res.hpSp, statLabel, def: res.defSp, used: res.used })}</div>
          <div class="mono">${I.t("calc_opt_survive_detail", { maxDmg: res.maxDmg, maxHp: res.defMaxHp, maxPct: res.maxPct })}</div>
          <div style="margin-top:8px;">
            <button type="button" class="btn btn-xs btn-primary" id="btn-apply-opt">${I.t("btn_apply")}</button>
          </div>
        </div>
      `;
    } else {
      box.innerHTML = `
        <div class="opt-result">
          <div class="opt-result-head" style="color:var(--danger);">${I.t("calc_opt_impossible", { hp: res.hpSp, statLabel, def: res.defSp, maxPct: res.maxPct })}</div>
          <div style="margin-top:8px;">
            <button type="button" class="btn btn-xs" id="btn-apply-opt">${I.t("btn_apply")}</button>
          </div>
        </div>
      `;
    }
  }

  function runMixedBulkOptimizer() {
    const res = E.optimizeMixedBulk(state.def, { ignoreHiddenOffense: true });
    const box = document.getElementById("bulk-opt-output");
    if (!res) return;
    state.lastOptSpread = { hp: res.hpSp, def: res.defSp, spd: res.spdSp };
    box.innerHTML = `
      <div class="opt-result">
        <div class="opt-result-head">${I.t("calc_opt_mixed_found", { budget: res.budget, hp: res.hpSp, def: res.defSp, spd: res.spdSp })}</div>
        <div class="mono">${I.t("calc_opt_mixed_detail", { hv: res.stats.hp, bv: res.stats.def, dv: res.stats.spd })}</div>
        <div style="margin-top:8px;">
          <button type="button" class="btn btn-xs btn-primary" id="btn-apply-opt">${I.t("btn_apply")}</button>
        </div>
      </div>
    `;
  }

  function bindEvents() {
    for (const side of ["atk", "def"]) {
      document.getElementById(`${side}-ability`).addEventListener("change", (e) => {
        state[side].ability = e.target.value;
        renderDamage();
      });

      document.getElementById(`${side}-stage`).addEventListener("change", (e) => {
        state[side].stage = Number(e.target.value);
        renderDamage();
      });

      document.getElementById(`btn-save-${side}`).addEventListener("click", () => {
        const s = state[side];
        const ls = C.getSpeciesLearnset(s.species, { attackingOnly: false });
        const primaryMove = (side === "atk" && ls.includes(state.moveId)) ? state.moveId : ls[0];
        const moveList = [primaryMove].concat(ls.filter((m) => m !== primaryMove)).slice(0, 4);
        S.upsertSet({
          id: null,
          label: side === "atk" ? "Calc ATK" : "Calc DEF",
          species: s.species,
          megaForm: s.megaForm || null,
          nature: s.fullNature || E.calcModToSavedNature(s.nature),
          ability: s.ability,
          item: s.megaForm ? "mega_stone" : s.item,
          sp: Object.assign({}, s.sp),
          moves: moveList
        });
        populateCalcBoxFolderFilter();
    renderBoxQuickList();
        C.showToast(I.t("set_saved_toast"));
      });
    }

    document.getElementById("atk-burn").addEventListener("change", (e) => {
      state.atk.burned = e.target.checked;
      renderDamage();
    });

    document.getElementById("calc-bp-override").addEventListener("input", (e) => {
      const clean = C.normalizeDigits(e.target.value);
      if (clean !== e.target.value) e.target.value = clean;
      state.bpOverride = clean;
      renderDamage();
    });

    document.getElementById("atk-def-switch").addEventListener("click", () => {
      const oldAtk = state.atk;
      const oldDef = state.def;
      const atkAllowedItems = C.getItemsByRole("atk");
      const defAllowedItems = C.getItemsByRole("def");

      state.atk = Object.assign({}, oldDef, {
        nature: E.mapNatureToRole(oldDef.fullNature || oldDef.nature, "atk"),
        item: oldDef.megaForm ? "mega_stone" : (atkAllowedItems.includes(oldDef.item) ? oldDef.item : "none")
      });
      state.def = Object.assign({}, oldAtk, {
        nature: E.mapNatureToRole(oldAtk.fullNature || oldAtk.nature, "def"),
        item: oldAtk.megaForm ? "mega_stone" : (defAllowedItems.includes(oldAtk.item) ? oldAtk.item : "none")
      });
      syncAttackerMovePicker();
      populateSideDropdowns("atk");
      populateSideDropdowns("def");
      document.getElementById("atk-burn").checked = state.atk.burned;
      renderSideStats("atk");
      renderSideStats("def");
      renderDamage();
    });

    document.getElementById("field-format").addEventListener("change", (e) => {
      state.field.format = e.target.value;
      renderDamage();
    });
    document.getElementById("field-weather").addEventListener("change", (e) => {
      state.field.weather = e.target.value;
      renderDamage();
    });
    document.getElementById("field-terrain").addEventListener("change", (e) => {
      state.field.terrain = e.target.value;
      renderDamage();
    });
    for (const [elId, prop] of [
      ["field-reflect", "reflect"],
      ["field-light-screen", "lightScreen"],
      ["field-helping-hand", "helpingHand"],
      ["field-crit", "crit"]
    ]) {
      document.getElementById(elId).addEventListener("change", (e) => {
        state.field[prop] = e.target.checked;
        renderDamage();
      });
    }

    document.getElementById("btn-calc-mobile-box").addEventListener("click", () => {
      document.getElementById("calc-box-aside").classList.toggle("is-collapsed");
    });
    document.getElementById("calc-box-folder").addEventListener("change", () => { state.boxPage = 1; renderBoxQuickList(); });
    document.getElementById("calc-box-search").addEventListener("input", () => { state.boxPage = 1; renderBoxQuickList(); });
    document.getElementById("btn-calc-box-prev").addEventListener("click", () => { if (state.boxPage > 1) { state.boxPage--; renderBoxQuickList(); } });
    document.getElementById("btn-calc-box-next").addEventListener("click", () => { state.boxPage++; renderBoxQuickList(); });
    document.getElementById("calc-box-list").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-load-side]");
      if (!btn) return;
      loadBoxSetToSide(btn.getAttribute("data-id"), btn.getAttribute("data-load-side"));
    });

    document.getElementById("btn-opt-survive-1").addEventListener("click", () => runSurviveOptimizer(1));
    document.getElementById("btn-opt-survive-2").addEventListener("click", () => runSurviveOptimizer(2));
    document.getElementById("btn-opt-mixed").addEventListener("click", runMixedBulkOptimizer);

    document.getElementById("bulk-opt-output").addEventListener("click", (e) => {
      if (e.target.id === "btn-apply-opt" && state.lastOptSpread) {
        for (const [k, v] of Object.entries(state.lastOptSpread)) {
          E.clampVisibleStatPointChange(state.def.sp, k, v, SIDE_STAT_KEYS.def);
        }
        renderSideStats("def");
        renderDamage();
        C.showToast(I.t("calc_applied_toast"));
      }
    });

    document.getElementById("btn-toggle-rolls").addEventListener("click", () => {
      state.rollsExpanded = !state.rollsExpanded;
      document.getElementById("dmg-rolls").classList.toggle("collapsed", !state.rollsExpanded);
    });
  }

  function init() {
    buildCompactStatRows("atk");
    buildCompactStatRows("def");

    for (const side of ["atk", "def"]) {
      speciesPickers[side] = C.createSpeciesPicker(`${side}-species-picker`, {
        inputId: `${side}-species-input`,
        value: state[side].species,
        onChange: (speciesId) => {
          state[side].species = speciesId;
          state[side].megaForm = null;
          renderSideMegaCheckboxes(side);
          syncSideAbilityAndItem(side);
          if (side === "atk") {
            syncAttackerMovePicker();
          }
          renderSideStats(side);
          renderDamage();
        }
      });

      itemPickers[side] = C.createItemPicker(`${side}-item-picker`, {
        inputId: `${side}-item-input`,
        role: side,
        value: state[side].item,
        lockedToMega: Boolean(state[side].megaForm),
        onChange: (itemId) => {
          state[side].item = itemId;
          if (itemId !== "mega_stone") state[side].lastNonMegaItem = itemId;
          renderDamage();
        }
      });
    }

    movePicker = C.createMovePicker("calc-move-picker", {
      inputId: "calc-move-input",
      iconSize: "sm",
      allowedMoves: C.getSpeciesLearnset(state.atk.species, { attackingOnly: true }),
      value: state.moveId,
      getDisplayType: (moveId, moveObj) => getEffectiveMoveDisplayType(moveObj),
      onChange: (moveId) => {
        state.moveId = moveId;
        state.bpOverride = "";
        document.getElementById("calc-bp-override").value = "";
        renderDamage();
      }
    });

    syncAttackerMovePicker(state.moveId);
    populateSideDropdowns("atk");
    populateSideDropdowns("def");
    renderSideStats("atk");
    renderSideStats("def");
    populateCalcBoxFolderFilter();
    renderBoxQuickList();
    renderDamage();
    bindEvents();
  }

  document.addEventListener("DOMContentLoaded", init);
  window.addEventListener("cbb:langchange", () => {
    if (speciesPickers.atk) speciesPickers.atk.refresh();
    if (speciesPickers.def) speciesPickers.def.refresh();
    if (itemPickers.atk) itemPickers.atk.refresh();
    if (itemPickers.def) itemPickers.def.refresh();
    if (movePicker) movePicker.refresh();
    populateSideDropdowns("atk");
    populateSideDropdowns("def");
    renderSideStats("atk");
    renderSideStats("def");
    populateCalcBoxFolderFilter();
    renderBoxQuickList();
    renderDamage();
  });
})();
