/**
 * js/page-speed.js
 * ---------------------------------------------------------------------
 * Controller for spd-adj.html:
 *   - Left:   Compact Battle Box quick-load with Box Folder filter & pagination
 *   - Center: Speed Tuner (Species + Mega checkboxes, S↓/—/S↑ pills, 0-32 SP,
 *             Stage, Item, Ability, Tailwind, Paralysis, Trick Room, URL hash sync)
 *   - Right:  Tab 1: Full-Roster (all 367 Reg M-D forms) Grouped Speed Comparison Table
 *                    with preset spread toggles, range window (±20/±50/All), & live search
 *             Tab 2: 0–32 SP Breakpoint Table showing newly outsped threats at each SP
 */
(function () {
  "use strict";

  const D = window.CBBData;
  const E = window.CBBEngine;
  const S = window.CBBStorage;
  const I = window.CBBI18n;
  const C = window.CBBCommon;

  const SPE_NATURE_OPTS = [
    { id: "spe_down", label: "S↓", kind: "down" },
    { id: "neutral",  label: "—",  kind: "neutral" },
    { id: "spe_up",   label: "S↑", kind: "up" }
  ];

  const DOUBLE_SPEED_ABILITIES = new Set([
    "swift_swim", "chlorophyll", "sand_rush", "slush_rush", "surge_surfer", "unburden"
  ]);

  const state = {
    species: "garchomp",
    megaForm: null,
    nature: "spe_up",
    sp: 32,
    stage: 0,
    item: "none",
    lastNonMegaItem: "none",
    ability: "rough_skin",
    tailwind: false,
    paralyzed: false,
    trickRoom: false,

    // Right panel controls
    activeTab: "compare", // "compare" | "steps"
    windowRange: "20",    // "20" | "50" | "all"
    tableFilter: "",
    presets: {
      maxPlus: true,
      maxNeu: true,
      zero: true,
      min: false,
      scarfPlus: true,
      scarfNeu: false,
      boost2: false
    },
    includeMegas: true,
    includeBox: true,

    // Target solver & box pagination
    selectedTarget: null,
    lastSolution: null,
    boxPage: 1
  };

  let speedPicker = null;
  let itemPicker = null;
  let rosterCache = null; // Built lazily from D.SPECIES + D.MEGAS

  function buildFullRosterList() {
    if (rosterCache) return rosterCache;
    const list = [];
    for (const [sid, spc] of Object.entries(D.SPECIES)) {
      const hasDoubleAb = (spc.abilities || []).some((a) => DOUBLE_SPEED_ABILITIES.has(a));
      list.push({
        species: sid,
        megaForm: null,
        isMega: false,
        ja: spc.ja,
        en: spc.en,
        types: spc.types,
        baseSpe: spc.base.spe,
        bst: D.STAT_KEYS.reduce((acc, k) => acc + spc.base[k], 0),
        hasDoubleAb
      });
    }
    for (const [mid, m] of Object.entries(D.MEGAS || {})) {
      const hasDoubleAb = DOUBLE_SPEED_ABILITIES.has(m.ability);
      list.push({
        species: m.baseSpecies,
        megaForm: mid,
        isMega: true,
        ja: m.ja,
        en: m.en,
        types: m.types,
        baseSpe: m.base.spe,
        bst: D.STAT_KEYS.reduce((acc, k) => acc + m.base[k], 0),
        hasDoubleAb
      });
    }
    rosterCache = list;
    return list;
  }

  function loadStateFromHash() {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const spc = params.get("species");
    if (spc && D.SPECIES[spc]) state.species = spc;
    const mega = params.get("mega");
    if (mega && D.MEGAS[mega] && D.MEGAS[mega].baseSpecies === state.species) {
      state.megaForm = mega;
      state.item = "mega_stone";
    }
    const nat = params.get("nature");
    if (nat && ["spe_up", "neutral", "spe_down"].includes(nat)) state.nature = nat;
    const sp = params.get("sp");
    if (sp !== null && !isNaN(Number(sp))) {
      state.sp = Math.max(0, Math.min(32, Math.floor(Number(sp))));
    }
    const stg = params.get("stage");
    if (stg !== null && !isNaN(Number(stg))) {
      state.stage = Math.max(-6, Math.min(6, Math.floor(Number(stg))));
    }
    const it = params.get("item");
    if (!state.megaForm && it && D.ITEMS[it]) {
      state.item = it;
      state.lastNonMegaItem = it;
    }
    const ab = params.get("ability");
    if (ab && D.ABILITIES[ab]) state.ability = ab;
    state.tailwind = params.get("tw") === "1";
    state.paralyzed = params.get("para") === "1";
    state.trickRoom = params.get("tr") === "1";
  }

  function syncHashFromState() {
    const p = new URLSearchParams();
    p.set("species", state.species);
    if (state.megaForm) p.set("mega", state.megaForm);
    p.set("nature", state.nature);
    p.set("sp", String(state.sp));
    if (state.stage !== 0) p.set("stage", String(state.stage));
    if (!state.megaForm && state.item !== "none") p.set("item", state.item);
    if (state.tailwind) p.set("tw", "1");
    if (state.paralyzed) p.set("para", "1");
    if (state.trickRoom) p.set("tr", "1");
    const nextHash = "#" + p.toString();
    if (window.location.hash !== nextHash) {
      history.replaceState(null, "", nextHash);
    }
  }

  function renderNaturePills() {
    C.renderNaturePills("spd-nature-pills", SPE_NATURE_OPTS, state.nature, (natModId) => {
      state.nature = natModId;
      renderNaturePills();
      renderSpeedView();
    });
  }

  function renderMegaControls() {
    C.renderMegaCheckboxes("spd-mega-row", state.species, state.megaForm, (nextMega) => {
      if (!state.megaForm && nextMega && state.item !== "mega_stone") {
        state.lastNonMegaItem = state.item;
      }
      state.megaForm = nextMega;
      renderMegaControls();
      syncAbilityAndItem();
      renderSpeedView();
    });
  }

  function syncAbilityAndItem() {
    state.ability = C.populateSpeciesAbilitySelect(
      document.getElementById("spd-ability"),
      state.species,
      state.ability,
      state.megaForm
    );
    const isMega = Boolean(state.megaForm);
    const lockEl = document.getElementById("spd-ability-lock");
    if (lockEl) lockEl.textContent = isMega ? I.t("ability_locked_tag") : "";

    if (itemPicker) {
      if (isMega) {
        state.item = itemPicker.setValue("mega_stone", true);
      } else {
        const restore = state.item === "mega_stone" ? (state.lastNonMegaItem || "none") : state.item;
        state.item = itemPicker.setValue(restore, false);
      }
    }
  }

  function populateBoxFolderFilter() {
    const sel = document.getElementById("spd-box-folder");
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

  function populateDropdowns() {
    if (speedPicker) speedPicker.setValue(state.species);
    populateBoxFolderFilter();
    renderMegaControls();
    renderNaturePills();
    syncAbilityAndItem();
    document.getElementById("spd-stage").value = String(state.stage);
    document.getElementById("spd-tailwind").checked = state.tailwind;
    document.getElementById("spd-para").checked = state.paralyzed;
    document.getElementById("spd-tr").checked = state.trickRoom;
  }

  function renderBoxList() {
    const listEl = document.getElementById("spd-box-list");
    const pagEl = document.getElementById("spd-box-pagination");
    const infoEl = document.getElementById("spd-box-page-info");
    const folderVal = (document.getElementById("spd-box-folder") || {}).value || "all";
    const q = C.normalizeSearchText(document.getElementById("spd-box-search").value);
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

    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    if (state.boxPage > totalPages) state.boxPage = totalPages;
    if (state.boxPage < 1) state.boxPage = 1;
    const start = (state.boxPage - 1) * perPage;
    const pageSets = filtered.slice(start, start + perPage);

    if (pagEl && infoEl) {
      pagEl.style.display = totalPages > 1 ? "flex" : "none";
      infoEl.textContent = `${state.boxPage} / ${totalPages} (${filtered.length})`;
      document.getElementById("btn-spd-box-prev").disabled = state.boxPage <= 1;
      document.getElementById("btn-spd-box-next").disabled = state.boxPage >= totalPages;
    }

    listEl.innerHTML = "";
    for (const s of pageSets) {
      const eff = E.getEffectiveSpecies(s.species, s.megaForm);
      if (!eff) continue;
      const spdInfo = E.calcEffectiveSpeed({
        species: s.species, megaForm: s.megaForm, nature: s.nature, sp: s.sp.spe || 0,
        stage: 0, item: s.item, ability: s.ability, tailwind: false, paralyzed: false
      });
      const item = document.createElement("div");
      item.className = "box-row-compact";
      item.innerHTML = `
        <div class="box-row-main">
          <div class="box-row-title">
            ${C.renderTypeIconsHTML(eff.types, "xs")}
            ${eff.isMega ? '<span class="mega-pill">M</span>' : ""}
            <span>${I.nameOf(eff)}</span>
          </div>
          <div class="box-row-sub mono">${s.label ? C.escapeHTML(s.label) + " · " : ""}${C.formatNatureShort(s.nature)} S${s.sp.spe || 0}</div>
        </div>
        <div class="box-row-right">
          <span class="mono" style="color:var(--accent);font-weight:700;font-size:12px;">${spdInfo.effective}</span>
        </div>
      `;
      item.addEventListener("click", () => {
        const speAllowed = C.getItemsByRole("spe");
        state.species = s.species;
        state.megaForm = s.megaForm || null;
        state.nature = E.mapNatureToRole(s.nature, "spe");
        state.sp = s.sp.spe || 0;
        state.item = s.megaForm ? "mega_stone" : (speAllowed.includes(s.item) ? s.item : "none");
        state.lastNonMegaItem = state.item === "mega_stone" ? "none" : state.item;
        state.ability = s.ability;
        state.stage = 0;
        populateDropdowns();
        renderSpeedView();
      });
      listEl.appendChild(item);
    }
  }

  function renderSpeedView() {
    const eff = E.getEffectiveSpecies(state.species, state.megaForm);
    const mod = E.getNatureModifier(state.nature, "spe");
    const res = E.calcEffectiveSpeed(state);

    document.getElementById("spd-types").innerHTML = C.renderTypeIconsHTML(eff.types, "md");
    document.getElementById("spd-base-spread").innerHTML = C.renderBaseStatsLineHTML(eff.base, ["spe"]);
    const spdNumEl = document.getElementById("spd-num");
    document.getElementById("spd-rng").value = state.sp;
    if (document.activeElement !== spdNumEl) {
      spdNumEl.value = String(state.sp);
      spdNumEl.classList.remove("over-cap");
    }

    const effEl = document.getElementById("spd-effective");
    const rawEl = document.getElementById("spd-raw");
    effEl.textContent = String(res.effective);
    rawEl.textContent = String(res.raw);
    rawEl.className = "mono" + (mod > 1 ? " stat-boosted" : mod < 1 ? " stat-hindered" : "");

    syncHashFromState();

    if (state.activeTab === "compare") {
      renderGroupedSpeedTable(res.effective);
    } else {
      renderSpBreakpointTable(eff);
    }
    renderTargetSolver();
  }

  /**
   * Generates all comparison entries across all 367 Reg M-D forms based on
   * active preset checkboxes, grouped cleanly by exact Speed value.
   */
  function renderGroupedSpeedTable(mySpeed) {
    const tbody = document.getElementById("spd-table-body");
    const bannerEl = document.getElementById("spd-search-banner");
    const lang = I.getLang();
    const filterQ = C.normalizeSearchText(state.tableFilter);
    // When actively searching by name, search across ALL speed tiers so targets aren't hidden by ±20
    const isSearching = filterQ.length > 0;
    const winLimit = (isSearching || state.windowRange === "all") ? Infinity : Number(state.windowRange);
    if (bannerEl) {
      bannerEl.classList.toggle("show", isSearching && state.windowRange !== "all");
    }

    const groups = new Map(); // speed -> Array<chip>
    let nonSelfMatchCount = 0;
    function addChip(speed, chip) {
      if (Math.abs(speed - mySpeed) > winLimit && !chip.isSelf) return;
      if (!groups.has(speed)) groups.set(speed, []);
      groups.get(speed).push(chip);
      if (!chip.isSelf) nonSelfMatchCount++;
    }

    // 1. Add user's own current build
    const myEff = E.getEffectiveSpecies(state.species, state.megaForm);
    addChip(mySpeed, {
      isSelf: true,
      name: I.nameOf(myEff),
      types: myEff.types,
      tag: `${I.t("speed_self_tag")} ${C.formatNatureShort(state.nature)} S${state.sp}`,
      tagClass: ""
    });

    // 2. Add full Regulation M-D roster entries according to active presets
    const roster = buildFullRosterList();
    const pre = state.presets;

    for (const mon of roster) {
      if (mon.isMega && !state.includeMegas) continue;
      if (filterQ) {
        const hay = C.normalizeSearchText(mon.ja + " " + mon.en + " " + mon.species);
        if (!hay.includes(filterQ)) continue;
      }

      const name = lang === "ja" ? mon.ja : mon.en;
      const baseSpe = mon.baseSpe;

      // Exact Champions Lv.50 Speed values
      const maxPlus = Math.floor((baseSpe + 52) * 1.1);
      const maxNeu  = baseSpe + 52;
      const zeroSpd = baseSpe + 20;
      const minSpd  = Math.floor((baseSpe + 20) * 0.9);

      if (pre.maxPlus) {
        addChip(maxPlus, {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "最速" : "Max+",
          tagClass: "chip-tag-max"
        });
      }
      if (pre.maxNeu) {
        addChip(maxNeu, {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "準速" : "Max",
          tagClass: ""
        });
      }
      if (pre.zero) {
        addChip(zeroSpd, {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "無振" : "0",
          tagClass: ""
        });
      }
      if (pre.min) {
        addChip(minSpd, {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "最遅" : "Min-",
          tagClass: "chip-tag-min"
        });
      }
      if (pre.scarfPlus && !mon.isMega) {
        addChip(Math.floor(maxPlus * 1.5), {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "最速ｽｶｰﾌ" : "Scarf+",
          tagClass: "chip-tag-scarf"
        });
      }
      if (pre.scarfNeu && !mon.isMega) {
        addChip(Math.floor(maxNeu * 1.5), {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "準速ｽｶｰﾌ" : "Scarf",
          tagClass: "chip-tag-scarf"
        });
      }
      if (pre.boost2 && mon.hasDoubleAb) {
        addChip(maxPlus * 2, {
          name, types: mon.types, bst: mon.bst,
          tag: lang === "ja" ? "最速2倍" : "2x",
          tagClass: "chip-tag-boost"
        });
      }
    }

    // 3. Add User's Battle Box sets
    if (state.includeBox) {
      for (const s of S.loadSets()) {
        const eff = E.getEffectiveSpecies(s.species, s.megaForm);
        if (!eff) continue;
        if (filterQ) {
          const hay = C.normalizeSearchText(eff.ja + " " + eff.en + " " + (s.label || ""));
          if (!hay.includes(filterQ)) continue;
        }
        const spd = E.calcEffectiveSpeed({
          species: s.species, megaForm: s.megaForm, nature: s.nature, sp: s.sp.spe || 0,
          stage: 0, item: s.item, ability: s.ability, tailwind: false, paralyzed: false
        }).effective;
        addChip(spd, {
          isBox: true,
          name: `[Box] ${I.nameOf(eff)}`,
          types: eff.types,
          bst: 999,
          tag: `${s.label || C.formatNatureShort(s.nature)} S${s.sp.spe || 0}`,
          tagClass: "chip-tag-boost"
        });
      }
    }

    // Sort distinct speed values (descending normally, ascending under Trick Room)
    const sortedSpeeds = Array.from(groups.keys()).sort((a, b) =>
      state.trickRoom ? a - b : b - a
    );

    if (nonSelfMatchCount === 0 && filterQ) {
      tbody.innerHTML = `<tr><td colspan="3" class="muted-note" style="padding:14px;text-align:center;">${I.t("speed_no_matches")}</td></tr>`;
      return;
    }

    const rowsHTML = sortedSpeeds.map((spd) => {
      const chips = groups.get(spd);
      // Put self first, then Box sets, then highest BST competitive Pokémon first
      chips.sort((a, b) => {
        if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
        if (Boolean(a.isBox) !== Boolean(b.isBox)) return a.isBox ? -1 : 1;
        return (b.bst || 0) - (a.bst || 0);
      });

      const isSelfRow = spd === mySpeed;
      const iActFirst = state.trickRoom ? mySpeed < spd : mySpeed > spd;
      const diff = mySpeed - spd;
      const diffStr = diff === 0 ? "0" : (diff > 0 ? `+${diff}` : String(diff));
      const rowCls = [
        "speed-tier-row",
        isSelfRow ? "is-self-row" : (iActFirst ? "is-faster-zone" : "is-slower-zone")
      ].join(" ");

      const diffColor = isSelfRow ? "var(--accent)" : (iActFirst ? "var(--success)" : "var(--danger)");

      // Keep each speed row readable: show up to 14 top-BST Pokémon + "+N" badge if huge tier
      const visibleChips = chips.slice(0, 14);
      const hiddenCount = chips.length - visibleChips.length;

      const chipsHTML = visibleChips.map((ch) => {
        const cls = "speed-mon-chip" + (ch.isSelf ? " chip-self" : ch.isBox ? " chip-box" : "");
        return `
          <span class="${cls}" data-target-name="${C.escapeHTML(ch.name)}" data-target-spd="${spd}">
            ${C.renderTypeIconsHTML(ch.types, "xs")}
            <span>${C.escapeHTML(ch.name)}</span>
            <span class="chip-tag ${ch.tagClass}">${C.escapeHTML(ch.tag)}</span>
          </span>
        `;
      }).join("") + (hiddenCount > 0 ? `<span class="speed-mon-chip" style="color:var(--text-muted);">+${hiddenCount}</span>` : "");

      const primaryName = (chips.find((c) => !c.isSelf) || chips[0]).name;
      return `
        <tr class="${rowCls}" data-row-spd="${spd}" data-row-name="${C.escapeHTML(primaryName)}">
          <td class="speed-num-cell">${spd}</td>
          <td class="speed-diff-cell" style="color:${diffColor};">${diffStr}</td>
          <td><div class="speed-chips-wrap">${chipsHTML}</div></td>
        </tr>
      `;
    }).join("");

    tbody.innerHTML = rowsHTML;
  }

  /**
   * Tab 2: 0–32 SP Breakpoint Reference Table
   * Shows every SP investment (0..32) and the notable threats newly outsped at each step.
   */
  function renderSpBreakpointTable(eff) {
    const tbody = document.getElementById("spd-steps-body");
    const lang = I.getLang();
    const roster = buildFullRosterList();

    // Build notable metagame benchmark map (speed -> top threats) using high-BST/popular species (BST >= 520)
    const notableBySpeed = new Map();
    for (const mon of roster) {
      if (mon.bst < 520) continue;
      if (mon.species === state.species && mon.megaForm === state.megaForm) continue;
      const name = lang === "ja" ? mon.ja : mon.en;
      const maxPlus = Math.floor((mon.baseSpe + 52) * 1.1);
      const maxNeu  = mon.baseSpe + 52;

      const pairs = [
        { spd: maxPlus, label: `${name}(${lang === "ja" ? "最速" : "Max+"})`, bst: mon.bst },
        { spd: maxNeu,  label: `${name}(${lang === "ja" ? "準速" : "Max"})`,  bst: mon.bst - 5 }
      ];
      for (const p of pairs) {
        if (!notableBySpeed.has(p.spd)) notableBySpeed.set(p.spd, []);
        notableBySpeed.get(p.spd).push(p);
      }
    }

    let prevEff = -1;
    const rows = [];
    for (let sp = 0; sp <= 32; sp++) {
      const calc = E.calcEffectiveSpeed(Object.assign({}, state, { sp }));
      const newlyPassed = [];

      if (prevEff >= 0 && calc.effective > prevEff) {
        // Threats whose speed sits in [prevEff, calc.effective - 1] are newly outsped!
        for (let s = calc.effective - 1; s >= prevEff; s--) {
          const hits = notableBySpeed.get(s);
          if (hits) {
            hits.sort((a, b) => b.bst - a.bst);
            for (const h of hits.slice(0, 3)) {
              newlyPassed.push(`${h.label} [${s}]`);
            }
          }
        }
      } else if (sp === 0) {
        // For 0 SP, show notable threats sitting right below (within 3 points)
        for (let s = calc.effective - 1; s >= calc.effective - 3; s--) {
          const hits = notableBySpeed.get(s);
          if (hits) {
            hits.sort((a, b) => b.bst - a.bst);
            for (const h of hits.slice(0, 2)) {
              newlyPassed.push(`${h.label} [${s}]`);
            }
          }
        }
      }

      prevEff = calc.effective;
      const isCur = sp === state.sp;
      const passedHTML = newlyPassed.length
        ? newlyPassed.slice(0, 5).map((txt) => `<span class="mod-tag">${txt}</span>`).join(" ")
        : `<span class="muted-note">—</span>`;

      rows.push(`
        <tr class="speed-tier-row${isCur ? " step-row-current" : ""}" data-apply-sp="${sp}">
          <td class="mono" style="font-weight:700;width:48px;">${sp}</td>
          <td class="mono" style="width:54px;">${calc.raw}</td>
          <td class="speed-num-cell" style="color:${isCur ? "var(--accent)" : "var(--text-main)"};">${calc.effective}</td>
          <td><div class="speed-chips-wrap">${passedHTML}</div></td>
        </tr>
      `);
    }

    tbody.innerHTML = rows.join("");
  }

  function renderTargetSolver() {
    const box = document.getElementById("spd-target-output");
    if (!state.selectedTarget) {
      box.innerHTML = `<p class="muted-note">${I.t("speed_ladder_hint")}</p>`;
      return;
    }

    const { name, speed } = state.selectedTarget;
    const sol = E.solveTargetSpeed(state, speed, state.trickRoom);
    state.lastSolution = sol.possible ? sol : null;

    if (sol.possible) {
      const key = state.trickRoom ? "speed_target_tr_possible" : "speed_target_possible";
      box.innerHTML = `
        <div class="opt-result">
          <div class="opt-result-head">${I.t(key, {
            name: C.escapeHTML(name),
            spd: speed,
            nature: C.formatNatureShort(sol.nature),
            sp: sol.sp,
            mySpd: sol.effective
          })}</div>
          <div style="margin-top:8px;">
            <button type="button" class="btn btn-xs btn-primary" id="btn-apply-spd">${I.t("btn_apply")}</button>
          </div>
        </div>
      `;
    } else {
      const key = state.trickRoom ? "speed_target_tr_impossible" : "speed_target_impossible";
      box.innerHTML = `
        <div class="opt-result">
          <div class="opt-result-head" style="color:var(--danger);">${I.t(key, {
            name: C.escapeHTML(name),
            spd: speed,
            maxSpd: sol.maxSpd,
            minSpd: sol.minSpd
          })}</div>
        </div>
      `;
    }
  }

  function setActiveTab(tab) {
    state.activeTab = tab;
    document.getElementById("tab-spd-compare").classList.toggle("active", tab === "compare");
    document.getElementById("tab-spd-steps").classList.toggle("active", tab === "steps");
    document.getElementById("spd-view-compare").style.display = tab === "compare" ? "block" : "none";
    document.getElementById("spd-view-steps").style.display = tab === "steps" ? "block" : "none";
    renderSpeedView();
  }

  function bindEvents() {
    // Box sidebar filter & pagination
    document.getElementById("btn-spd-mobile-box").addEventListener("click", () => {
      document.getElementById("spd-box-aside").classList.toggle("is-collapsed");
    });
    document.getElementById("spd-box-folder").addEventListener("change", () => {
      state.boxPage = 1;
      renderBoxList();
    });
    document.getElementById("spd-box-search").addEventListener("input", () => {
      state.boxPage = 1;
      renderBoxList();
    });
    document.getElementById("btn-spd-box-prev").addEventListener("click", () => {
      if (state.boxPage > 1) { state.boxPage--; renderBoxList(); }
    });
    document.getElementById("btn-spd-box-next").addEventListener("click", () => {
      state.boxPage++;
      renderBoxList();
    });

    // Tuner controls
    document.getElementById("spd-ability").addEventListener("change", (e) => {
      state.ability = e.target.value;
      renderSpeedView();
    });
    document.getElementById("spd-stage").addEventListener("change", (e) => {
      state.stage = Number(e.target.value);
      renderSpeedView();
    });

    const spdNumEl = document.getElementById("spd-num");
    const applySp = (val, meta) => {
      const clamped = Math.max(0, Math.min(32, Math.floor(Number(val) || 0)));
      state.sp = clamped;
      if (!(meta && meta.fromNumTyping)) {
        spdNumEl.value = String(clamped);
        spdNumEl.classList.remove("over-cap");
      }
      renderSpeedView();
      return clamped;
    };
    document.getElementById("spd-rng").addEventListener("input", (e) => applySp(e.target.value, { fromNumTyping: false }));
    C.bindNumericSpInput(spdNumEl, {
      getCurrent: () => state.sp,
      onApply: applySp
    });

    document.getElementById("spd-quick-0").addEventListener("click", () => applySp(0, { fromNumTyping: false }));
    document.getElementById("spd-quick-16").addEventListener("click", () => applySp(16, { fromNumTyping: false }));
    document.getElementById("spd-quick-32").addEventListener("click", () => applySp(32, { fromNumTyping: false }));

    document.getElementById("spd-tailwind").addEventListener("change", (e) => {
      state.tailwind = e.target.checked;
      renderSpeedView();
    });
    document.getElementById("spd-para").addEventListener("change", (e) => {
      state.paralyzed = e.target.checked;
      renderSpeedView();
    });
    document.getElementById("spd-tr").addEventListener("change", (e) => {
      state.trickRoom = e.target.checked;
      renderSpeedView();
    });

    // Copy shareable URL button
    document.getElementById("btn-spd-copy-link").addEventListener("click", () => {
      syncHashFromState();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(window.location.href).then(() => {
          C.showToast(I.t("speed_link_copied"));
        }).catch(() => {
          C.showToast(I.t("speed_link_copied"));
        });
      } else {
        C.showToast(I.t("speed_link_copied"));
      }
    });

    // Right panel tabs
    document.getElementById("tab-spd-compare").addEventListener("click", () => setActiveTab("compare"));
    document.getElementById("tab-spd-steps").addEventListener("click", () => setActiveTab("steps"));

    // Right panel filters & preset toggles
    document.getElementById("spd-table-filter").addEventListener("input", (e) => {
      state.tableFilter = e.target.value;
      renderSpeedView();
    });
    document.getElementById("spd-window").addEventListener("change", (e) => {
      state.windowRange = e.target.value;
      renderSpeedView();
    });

    const presetMap = [
      ["pre-max-plus", "maxPlus"],
      ["pre-max-neu", "maxNeu"],
      ["pre-zero", "zero"],
      ["pre-min", "min"],
      ["pre-scarf-plus", "scarfPlus"],
      ["pre-scarf-neu", "scarfNeu"],
      ["pre-boost2", "boost2"]
    ];
    for (const [elId, key] of presetMap) {
      document.getElementById(elId).addEventListener("change", (e) => {
        state.presets[key] = e.target.checked;
        renderSpeedView();
      });
    }

    document.getElementById("spd-include-megas").addEventListener("change", (e) => {
      state.includeMegas = e.target.checked;
      renderSpeedView();
    });
    document.getElementById("spd-include-box").addEventListener("change", (e) => {
      state.includeBox = e.target.checked;
      renderSpeedView();
    });

    // Click row or chip in Comparison Table -> solve target speed
    document.getElementById("spd-table-body").addEventListener("click", (e) => {
      const chip = e.target.closest(".speed-mon-chip[data-target-spd]");
      if (chip) {
        if (chip.classList.contains("chip-self")) return;
        state.selectedTarget = {
          name: chip.getAttribute("data-target-name"),
          speed: Number(chip.getAttribute("data-target-spd"))
        };
        renderTargetSolver();
        return;
      }
      const row = e.target.closest("tr[data-row-spd]");
      if (row) {
        // Pick first non-self chip in the row if any; ignore row if only self is in it
        const opponentChip = row.querySelector(".speed-mon-chip:not(.chip-self)[data-target-spd]");
        if (!opponentChip) return;
        state.selectedTarget = {
          name: opponentChip.getAttribute("data-target-name"),
          speed: Number(opponentChip.getAttribute("data-target-spd"))
        };
        renderTargetSolver();
      }
    });

    // Click row in 0-32 SP Breakpoint Table -> apply SP directly
    document.getElementById("spd-steps-body").addEventListener("click", (e) => {
      const row = e.target.closest("tr[data-apply-sp]");
      if (!row) return;
      const sp = Number(row.getAttribute("data-apply-sp"));
      applySp(sp, { fromNumTyping: false });
      C.showToast(I.t("speed_applied_toast"));
    });

    // Apply button inside Target Solver
    document.getElementById("spd-target-output").addEventListener("click", (e) => {
      if (e.target.id === "btn-apply-spd" && state.lastSolution) {
        state.nature = state.lastSolution.nature;
        state.sp = state.lastSolution.sp;
        populateDropdowns();
        renderSpeedView();
        C.showToast(I.t("speed_applied_toast"));
      }
    });
  }

  function init() {
    loadStateFromHash();

    speedPicker = C.createSpeciesPicker("spd-species-picker", {
      inputId: "spd-species-input",
      value: state.species,
      onChange: (speciesId) => {
        state.species = speciesId;
        state.megaForm = null;
        renderMegaControls();
        syncAbilityAndItem();
        renderSpeedView();
      }
    });

    itemPicker = C.createItemPicker("spd-item-picker", {
      inputId: "spd-item-input",
      role: "spe",
      value: state.item,
      lockedToMega: Boolean(state.megaForm),
      onChange: (itemId) => {
        state.item = itemId;
        if (itemId !== "mega_stone") state.lastNonMegaItem = itemId;
        renderSpeedView();
      }
    });

    populateDropdowns();
    renderBoxList();
    renderSpeedView();
    bindEvents();
  }

  document.addEventListener("DOMContentLoaded", init);
  window.addEventListener("cbb:langchange", () => {
    if (speedPicker) speedPicker.refresh();
    if (itemPicker) itemPicker.refresh();
    populateDropdowns();
    renderBoxList();
    renderSpeedView();
  });
})();
