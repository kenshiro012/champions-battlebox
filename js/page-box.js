/**
 * js/page-box.js
 * ---------------------------------------------------------------------
 * Controller for pk-mng.html (3-column Battle Box & Team Builder):
 *   Left:   Scalable Multi-Box Battle Box (Folder Tabs, Type Filter,
 *           Sort, Compact/Card Toggle, Pagination, JSON export/import)
 *   Center: Set editor with searchable base species picker, Mega checkboxes,
 *           full 25 Natures, per-species abilities, searchable item picker,
 *           box folder assignment, 0-32 SP sliders (66 cap), 4 unique move pickers
 *   Right:  Team builder (6 slots) + 18-type icon defensive coverage matrix
 */
(function () {
  "use strict";

  const D = window.CBBData;
  const E = window.CBBEngine;
  const S = window.CBBStorage;
  const I = window.CBBI18n;
  const C = window.CBBCommon;

  let currentSet = null;
  let activeTeamId = null;
  let activeBoxFilter = "all"; // "all" or a boxId
  let boxViewMode = "compact"; // "compact" or "detail"
  let boxPage = 1;
  let lastNonMegaItem = "life_orb";
  let speciesPicker = null;
  let itemPicker = null;
  const movePickers = [null, null, null, null];

  function blankSet() {
    const boxes = S.loadBoxes();
    const defaultBoxId = activeBoxFilter !== "all" ? activeBoxFilter : boxes[0].id;
    const ls = C.getSpeciesLearnset("garchomp", { attackingOnly: false });
    const abs = C.getSpeciesAbilityIds("garchomp", null);
    return {
      id: null,
      boxId: defaultBoxId,
      label: "",
      species: "garchomp",
      megaForm: null,
      nature: "jolly",
      ability: abs.includes("rough_skin") ? "rough_skin" : abs[0],
      item: "life_orb",
      sp: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      moves: [ls[0], ls[1], ls[2], ls[3]].filter(Boolean)
    };
  }

  function populateTypeFilter() {
    const sel = document.getElementById("box-type-filter");
    if (!sel) return;
    const prev = sel.value || "all";
    sel.innerHTML = `<option value="all">${I.t("box_filter_all_types")}</option>`;
    for (const [tid, tentry] of Object.entries(D.TYPES)) {
      const opt = document.createElement("option");
      opt.value = tid;
      opt.textContent = I.nameOf(tentry);
      sel.appendChild(opt);
    }
    sel.value = prev;
  }

  function populateBoxFolderSelect() {
    const sel = document.getElementById("ed-box-folder");
    if (!sel) return;
    const boxes = S.loadBoxes();
    sel.innerHTML = "";
    for (const b of boxes) {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.name;
      sel.appendChild(opt);
    }
    if (currentSet && boxes.some((b) => b.id === currentSet.boxId)) {
      sel.value = currentSet.boxId;
    } else if (boxes.length) {
      sel.value = boxes[0].id;
      if (currentSet) currentSet.boxId = boxes[0].id;
    }
  }

  function renderBoxTabs() {
    const host = document.getElementById("box-tabs");
    const tools = document.getElementById("box-folder-tools");
    const countEl = document.getElementById("box-folder-count");
    if (!host) return;

    const boxes = S.loadBoxes();
    const sets = S.loadSets();
    if (activeBoxFilter !== "all" && !boxes.some((b) => b.id === activeBoxFilter)) {
      activeBoxFilter = "all";
    }

    const counts = {};
    for (const s of sets) {
      counts[s.boxId] = (counts[s.boxId] || 0) + 1;
    }

    let html = `<button type="button" class="box-tab${activeBoxFilter === "all" ? " active" : ""}" data-box-tab="all">${I.t("box_all_tab")} (${sets.length})</button>`;
    for (const b of boxes) {
      const c = counts[b.id] || 0;
      html += `<button type="button" class="box-tab${activeBoxFilter === b.id ? " active" : ""}" data-box-tab="${C.escapeHTML(b.id)}">${C.escapeHTML(b.name)} (${c})</button>`;
    }
    html += `<button type="button" class="box-tab box-tab-add" data-box-tab="__new">+ Box</button>`;
    host.innerHTML = html;

    if (tools && countEl) {
      if (activeBoxFilter === "all") {
        tools.style.display = "none";
      } else {
        const activeBox = boxes.find((b) => b.id === activeBoxFilter);
        tools.style.display = "flex";
        countEl.textContent = `${activeBox ? activeBox.name : ""} · ${counts[activeBoxFilter] || 0} sets`;
      }
    }
  }

  function syncMovePickersForSpecies() {
    const learnset = C.getSpeciesLearnset(currentSet.species, { attackingOnly: false });
    const countEl = document.getElementById("ed-learnset-count");
    if (countEl) countEl.textContent = `(${learnset.length})`;

    const resolved = [];
    for (let i = 0; i < 4; i++) {
      const candidate = currentSet.moves[i];
      if (candidate && learnset.includes(candidate) && !resolved.includes(candidate)) {
        resolved.push(candidate);
      } else {
        const nextAvail = learnset.find((m) => !resolved.includes(m));
        if (nextAvail) resolved.push(nextAvail);
      }
    }
    currentSet.moves = resolved;

    for (let i = 0; i < 4; i++) {
      const usedByOthers = new Set(currentSet.moves.filter((_, idx) => idx !== i));
      const allowedForSlot = learnset.filter((m) => m === currentSet.moves[i] || !usedByOthers.has(m));
      if (movePickers[i]) {
        currentSet.moves[i] = movePickers[i].setAllowedMoves(allowedForSlot, currentSet.moves[i]);
      }
    }
  }

  function syncAbilityAndItemForForm() {
    const abilEl = document.getElementById("ed-ability");
    currentSet.ability = C.populateSpeciesAbilitySelect(
      abilEl,
      currentSet.species,
      currentSet.ability,
      currentSet.megaForm
    );

    const isMega = Boolean(currentSet.megaForm);
    const lockEl = document.getElementById("ed-ability-lock");
    if (lockEl) lockEl.textContent = isMega ? I.t("ability_locked_tag") : "";

    if (itemPicker) {
      if (isMega) {
        currentSet.item = itemPicker.setValue("mega_stone", true);
      } else {
        const restore = currentSet.item === "mega_stone" ? (lastNonMegaItem || "none") : currentSet.item;
        currentSet.item = itemPicker.setValue(restore, false);
      }
    }
  }

  function renderMegaControls() {
    C.renderMegaCheckboxes("ed-mega-row", currentSet.species, currentSet.megaForm, (nextMega) => {
      if (!currentSet.megaForm && nextMega && currentSet.item !== "mega_stone") {
        lastNonMegaItem = currentSet.item;
      }
      currentSet.megaForm = nextMega;
      renderMegaControls();
      syncAbilityAndItemForForm();
      renderEditorStats();
    });
  }

  function populateDropdowns() {
    if (speciesPicker) speciesPicker.setValue(currentSet.species);
    if (!D.NATURES[currentSet.nature]) {
      currentSet.nature = E.calcModToSavedNature(currentSet.nature);
    }
    C.populateSelect(document.getElementById("ed-nature"), D.NATURES, currentSet.nature, C.formatNatureFull);
    populateTypeFilter();
    populateBoxFolderSelect();
    renderMegaControls();
    syncAbilityAndItemForForm();
    syncMovePickersForSpecies();
  }

  function buildStatRows() {
    const container = document.getElementById("ed-stat-rows");
    container.innerHTML = "";

    for (const key of D.STAT_KEYS) {
      const row = document.createElement("div");
      row.className = "stat-row";
      row.innerHTML = `
        <span class="stat-name" id="ed-lbl-${key}"></span>
        <span class="stat-base mono" id="ed-base-${key}">0</span>
        <input type="range" id="ed-rng-${key}" min="0" max="32" step="1" value="0" />
        <input type="text" inputmode="numeric" autocomplete="off" class="stat-num-input" id="ed-num-${key}" value="0" aria-label="${key} SP" />
        <div class="stat-quick-btns">
          <button type="button" class="btn btn-xs" data-stat="${key}" data-val="0">0</button>
          <button type="button" class="btn btn-xs" data-stat="${key}" data-val="32">32</button>
        </div>
        <span class="stat-val mono" id="ed-val-${key}">0</span>
        <div class="stat-bar-wrap"><div class="stat-bar-fill" id="ed-bar-${key}" style="width:0%"></div></div>
      `;
      container.appendChild(row);

      const rng = document.getElementById("ed-rng-" + key);
      const num = document.getElementById("ed-num-" + key);

      const applySp = (rawVal, meta) => {
        const clamped = E.clampStatPointChange(currentSet.sp, key, rawVal);
        currentSet.sp[key] = clamped;
        rng.value = clamped;
        if (!(meta && meta.fromNumTyping)) {
          num.value = String(clamped);
          num.classList.remove("over-cap");
        }
        renderEditorStats();
        return clamped;
      };

      rng.addEventListener("input", () => applySp(rng.value, { fromNumTyping: false }));
      C.bindNumericSpInput(num, {
        getCurrent: () => currentSet.sp[key] || 0,
        onApply: applySp
      });
    }

    container.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-stat]");
      if (!btn) return;
      const key = btn.getAttribute("data-stat");
      const val = Number(btn.getAttribute("data-val"));
      currentSet.sp[key] = E.clampStatPointChange(currentSet.sp, key, val);
      renderEditorStats();
    });
  }

  function renderEditorStats() {
    const eff = E.getEffectiveSpecies(currentSet.species, currentSet.megaForm);
    const stats = E.calcAllStats(currentSet.species, currentSet.sp, currentSet.nature, currentSet.megaForm);
    const used = E.sumSP(currentSet.sp);
    const remain = E.MAX_SP_TOTAL - used;

    document.getElementById("ed-types").innerHTML = C.renderTypeIconsHTML(eff.types, "md");
    const baseSpreadEl = document.getElementById("ed-base-spread");
    if (baseSpreadEl) {
      baseSpreadEl.innerHTML = C.renderBaseStatsLineHTML(eff.base);
    }
    document.getElementById("ed-sp-remain").textContent = String(remain);
    document.getElementById("ed-sp-used").textContent = String(used);
    document.getElementById("ed-sp-bar").style.width = `${(used / E.MAX_SP_TOTAL) * 100}%`;

    for (const key of D.STAT_KEYS) {
      const mod = E.getNatureModifier(currentSet.nature, key);
      const lbl = document.getElementById("ed-lbl-" + key);
      const valEl = document.getElementById("ed-val-" + key);
      const baseEl = document.getElementById("ed-base-" + key);
      const rng = document.getElementById("ed-rng-" + key);
      const num = document.getElementById("ed-num-" + key);
      const bar = document.getElementById("ed-bar-" + key);

      const statText = I.nameOf(D.STAT_LABELS[key]);
      lbl.textContent = mod > 1 ? statText + " ↑" : mod < 1 ? statText + " ↓" : statText;
      lbl.className = "stat-name" + (mod > 1 ? " stat-boosted" : mod < 1 ? " stat-hindered" : "");

      baseEl.textContent = String(eff.base[key]);
      rng.value = currentSet.sp[key];
      if (document.activeElement !== num) {
        num.value = String(currentSet.sp[key]);
        num.classList.remove("over-cap");
      }

      valEl.textContent = String(stats[key]);
      valEl.className = "stat-val mono" + (mod > 1 ? " stat-boosted" : mod < 1 ? " stat-hindered" : "");

      const barPct = Math.min(100, Math.round((stats[key] / 260) * 100));
      bar.style.width = barPct + "%";
      bar.style.backgroundColor = mod > 1 ? "var(--stat-up)" : mod < 1 ? "var(--stat-down)" : "var(--cyan)";
    }
  }

  function loadSetIntoEditor(setObj) {
    currentSet = S.normalizeSet(setObj);
    if (currentSet.item && currentSet.item !== "mega_stone") {
      lastNonMegaItem = currentSet.item;
    }
    document.getElementById("ed-label").value = currentSet.label || "";
    populateDropdowns();
    renderEditorStats();
    renderBoxTabs();
    renderBoxList();
  }

  function renderBoxList() {
    const listEl = document.getElementById("box-list");
    const pagEl = document.getElementById("box-pagination");
    const pageInfoEl = document.getElementById("box-page-info");
    const viewBtn = document.getElementById("btn-box-view-toggle");

    const q = C.normalizeSearchText(document.getElementById("box-search").value);
    const typeFilter = document.getElementById("box-type-filter").value || "all";
    const sortMode = document.getElementById("box-sort").value || "newest";
    const sets = S.loadSets();

    if (viewBtn) {
      viewBtn.textContent = boxViewMode === "compact" ? I.t("box_view_detail") : I.t("box_view_compact");
    }
    listEl.classList.toggle("compact-mode", boxViewMode === "compact");

    let filtered = sets.filter((s) => {
      if (activeBoxFilter !== "all" && s.boxId !== activeBoxFilter) return false;
      const eff = E.getEffectiveSpecies(s.species, s.megaForm);
      if (!eff) return false;
      if (typeFilter !== "all" && !eff.types.includes(typeFilter)) return false;
      if (q) {
        const baseSpc = D.SPECIES[s.species];
        const hay = C.normalizeSearchText([
          s.label || "",
          eff.ja, eff.en,
          baseSpc ? baseSpc.ja : "", baseSpc ? baseSpc.en : ""
        ].join(" "));
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortMode === "name") {
      filtered.sort((a, b) => {
        const ea = E.getEffectiveSpecies(a.species, a.megaForm);
        const eb = E.getEffectiveSpecies(b.species, b.megaForm);
        return I.nameOf(ea).localeCompare(I.nameOf(eb));
      });
    } else if (sortMode === "ndex") {
      filtered.sort((a, b) => (D.SPECIES[a.species].ndex || 0) - (D.SPECIES[b.species].ndex || 0));
    } else if (sortMode === "speed") {
      filtered.sort((a, b) => {
        const sa = E.calcAllStats(a.species, a.sp, a.nature, a.megaForm).spe;
        const sb = E.calcAllStats(b.species, b.sp, b.nature, b.megaForm).spe;
        return sb - sa;
      });
    }

    if (!filtered.length) {
      listEl.innerHTML = `<p class="muted-note">${I.t("empty_box")}</p>`;
      if (pagEl) pagEl.style.display = "none";
      return;
    }

    const perPage = boxViewMode === "compact" ? 12 : 7;
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    if (boxPage > totalPages) boxPage = totalPages;
    if (boxPage < 1) boxPage = 1;

    const start = (boxPage - 1) * perPage;
    const pageSets = filtered.slice(start, start + perPage);

    if (pagEl && pageInfoEl) {
      pagEl.style.display = totalPages > 1 ? "flex" : "none";
      pageInfoEl.textContent = `${boxPage} / ${totalPages} (${filtered.length})`;
      document.getElementById("btn-box-prev").disabled = boxPage <= 1;
      document.getElementById("btn-box-next").disabled = boxPage >= totalPages;
    }

    listEl.innerHTML = "";
    for (const s of pageSets) {
      const eff = E.getEffectiveSpecies(s.species, s.megaForm);
      if (!eff) continue;
      const isSelected = currentSet && currentSet.id === s.id;
      const item = document.createElement("div");

      if (boxViewMode === "compact") {
        item.className = "box-row-compact" + (isSelected ? " selected" : "");
        item.innerHTML = `
          <div class="box-row-main">
            <div class="box-row-title">
              ${C.renderTypeIconsHTML(eff.types, "xs")}
              ${eff.isMega ? '<span class="mega-pill">M</span>' : ""}
              <span>${I.nameOf(eff)}</span>
              ${s.label ? `<span style="color:var(--text-muted);font-weight:500;">· ${C.escapeHTML(s.label)}</span>` : ""}
            </div>
            <div class="box-row-sub mono">${C.formatNatureShort(s.nature)} · ${C.formatSpSummary(s.sp)}</div>
          </div>
          <div class="box-row-right">
            <button type="button" class="btn btn-xs btn-cyan" data-act="add-team" data-id="${s.id}" title="Add to Team">+</button>
            <button type="button" class="btn btn-xs btn-danger" data-act="delete" data-id="${s.id}" title="Delete">×</button>
          </div>
        `;
      } else {
        item.className = "box-item" + (isSelected ? " selected" : "");
        item.innerHTML = `
          <div class="box-item-top">
            <div>
              <div class="box-item-name">
                ${eff.isMega ? '<span class="mega-pill">MEGA</span> ' : ""}${C.escapeHTML(I.nameOf(eff))}${s.label ? " · " + C.escapeHTML(s.label) : ""}
              </div>
              <div class="box-item-meta">${C.formatNatureFull(s.nature)} · ${I.nameOf(D.ITEMS[s.item] || D.ITEMS.none)}</div>
            </div>
            <div class="type-list">${C.renderTypeIconsHTML(eff.types, "xs")}</div>
          </div>
          <div class="box-item-sp mono">${C.formatSpSummary(s.sp)}</div>
          <div class="box-item-actions">
            <button type="button" class="btn btn-xs btn-cyan" data-act="add-team" data-id="${s.id}">+ Team</button>
            <button type="button" class="btn btn-xs" data-act="clone" data-id="${s.id}">${I.t("btn_duplicate")}</button>
            <button type="button" class="btn btn-xs btn-danger" data-act="delete" data-id="${s.id}">${I.t("btn_delete")}</button>
          </div>
        `;
      }

      item.addEventListener("click", (e) => {
        const actBtn = e.target.closest("button[data-act]");
        if (actBtn) {
          e.stopPropagation();
          const act = actBtn.getAttribute("data-act");
          if (act === "delete") {
            S.deleteSet(s.id);
            if (currentSet && currentSet.id === s.id) {
              const rest = S.loadSets();
              loadSetIntoEditor(rest[0] || blankSet());
            } else {
              renderBoxTabs();
              renderBoxList();
            }
            renderTeamPanel();
            C.showToast(I.t("set_deleted_toast"));
          } else if (act === "clone") {
            const copy = JSON.parse(JSON.stringify(s));
            copy.id = null;
            copy.label = (copy.label ? copy.label + " (Copy)" : "Copy");
            const saved = S.upsertSet(copy);
            loadSetIntoEditor(saved);
            C.showToast(I.t("set_saved_toast"));
          } else if (act === "add-team") {
            addSetToActiveTeam(s.id);
          }
          return;
        }
        loadSetIntoEditor(s);
      });

      listEl.appendChild(item);
    }
  }

  function ensureActiveTeam() {
    let teams = S.loadTeams();
    if (!teams.length) {
      const created = S.createTeam("Team #1");
      teams = [created];
    }
    if (!activeTeamId || !teams.some((t) => t.id === activeTeamId)) {
      activeTeamId = teams[0].id;
    }
    return { teams, team: teams.find((t) => t.id === activeTeamId) };
  }

  function addSetToActiveTeam(setId) {
    if (!setId) return;
    const { teams, team } = ensureActiveTeam();
    if (team.setIds.length >= 6) {
      C.showToast(I.t("team_full_toast"));
      return;
    }
    team.setIds.push(setId);
    S.saveTeams(teams);
    renderTeamPanel();
    C.showToast(I.t("team_added_toast"));
  }

  function renderTeamPanel() {
    const { teams, team } = ensureActiveTeam();
    const setsMap = {};
    for (const s of S.loadSets()) setsMap[s.id] = s;

    const sel = document.getElementById("team-select");
    sel.innerHTML = "";
    for (const tm of teams) {
      const opt = document.createElement("option");
      opt.value = tm.id;
      opt.textContent = `${tm.name} (${tm.setIds.length}/6)`;
      sel.appendChild(opt);
    }
    sel.value = team.id;
    document.getElementById("team-name-input").value = team.name;

    const slotsEl = document.getElementById("team-slots");
    slotsEl.innerHTML = "";
    const activeMembers = [];

    for (let i = 0; i < 6; i++) {
      const sid = team.setIds[i];
      const setObj = sid ? setsMap[sid] : null;
      const eff = setObj ? E.getEffectiveSpecies(setObj.species, setObj.megaForm) : null;
      const slot = document.createElement("div");
      slot.className = "team-slot" + (eff ? " filled" : "");

      if (setObj && eff) {
        activeMembers.push({ setObj, eff });
        slot.innerHTML = `
          <div>
            <div class="box-item-name">${I.nameOf(eff)}</div>
            <div class="box-item-meta">${C.escapeHTML(setObj.label || I.nameOf(D.ITEMS[setObj.item] || D.ITEMS.none))}</div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div class="type-list">${C.renderTypeIconsHTML(eff.types, "xs")}</div>
            <button type="button" class="btn btn-xs btn-danger" data-slot-remove="${i}">×</button>
          </div>
        `;
      } else {
        slot.innerHTML = `<span class="muted-note">${i + 1}. ${I.t("team_slot_empty")}</span>`;
      }
      slotsEl.appendChild(slot);
    }

    const covEl = document.getElementById("team-coverage");
    covEl.innerHTML = "";
    for (const typeId of Object.keys(D.TYPES)) {
      let weakCount = 0;
      let resCount = 0;
      for (const { setObj, eff } of activeMembers) {
        let mult = E.getTypeEffectiveness(typeId, eff.types, setObj.ability);
        if (typeId === "ground" && setObj.item === "air_balloon") mult = 0;
        if (mult > 1) weakCount++;
        else if (mult < 1) resCount++;
      }
      const cell = document.createElement("div");
      cell.className = "coverage-cell";
      cell.innerHTML = `
        ${C.renderTypeIconHTML(typeId, "sm")}
        <span class="mono">
          <span class="${weakCount >= 2 ? "cov-weak" : ""}">-${weakCount}</span> /
          <span class="${resCount >= 1 ? "cov-res" : ""}">+${resCount}</span>
        </span>
      `;
      covEl.appendChild(cell);
    }
  }

  function bindEvents() {
    // Box folder tabs
    document.getElementById("box-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-box-tab]");
      if (!btn) return;
      const tab = btn.getAttribute("data-box-tab");
      if (tab === "__new") {
        const created = S.createBox();
        activeBoxFilter = created.id;
        boxPage = 1;
        populateBoxFolderSelect();
        renderBoxTabs();
        renderBoxList();
        return;
      }
      activeBoxFilter = tab;
      boxPage = 1;
      closeRenameBar();
      renderBoxTabs();
      renderBoxList();
    });

    const renameBar = document.getElementById("box-rename-bar");
    const renameInput = document.getElementById("box-rename-input");
    const closeRenameBar = () => {
      if (renameBar) renameBar.style.display = "none";
    };
    const commitRename = () => {
      if (activeBoxFilter === "all") return closeRenameBar();
      const val = (renameInput.value || "").trim();
      if (val) {
        S.renameBox(activeBoxFilter, val);
        populateBoxFolderSelect();
        renderBoxTabs();
      }
      closeRenameBar();
    };
    document.getElementById("btn-rename-box").addEventListener("click", () => {
      if (activeBoxFilter === "all") return;
      const activeBox = S.loadBoxes().find((b) => b.id === activeBoxFilter);
      renameInput.value = activeBox ? activeBox.name : "";
      renameBar.style.display = "flex";
      renameInput.focus();
      renameInput.select();
    });
    document.getElementById("btn-rename-save").addEventListener("click", commitRename);
    document.getElementById("btn-rename-cancel").addEventListener("click", closeRenameBar);
    renameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); commitRename(); }
      else if (e.key === "Escape") { e.preventDefault(); closeRenameBar(); }
    });

    document.getElementById("btn-delete-box").addEventListener("click", () => {
      if (activeBoxFilter === "all") return;
      const ok = S.deleteBox(activeBoxFilter);
      if (!ok) {
        C.showToast(I.t("box_min_one_toast"));
        return;
      }
      activeBoxFilter = "all";
      boxPage = 1;
      closeRenameBar();
      populateBoxFolderSelect();
      renderBoxTabs();
      renderBoxList();
      C.showToast(I.t("box_deleted_toast"));
    });

    document.getElementById("box-search").addEventListener("input", () => {
      boxPage = 1;
      renderBoxList();
    });
    document.getElementById("box-type-filter").addEventListener("change", () => {
      boxPage = 1;
      renderBoxList();
    });
    document.getElementById("box-sort").addEventListener("change", () => {
      boxPage = 1;
      renderBoxList();
    });
    document.getElementById("btn-box-view-toggle").addEventListener("click", () => {
      boxViewMode = boxViewMode === "compact" ? "detail" : "compact";
      boxPage = 1;
      renderBoxList();
    });
    document.getElementById("btn-box-prev").addEventListener("click", () => {
      if (boxPage > 1) { boxPage--; renderBoxList(); }
    });
    document.getElementById("btn-box-next").addEventListener("click", () => {
      boxPage++;
      renderBoxList();
    });

    // Editor fields
    document.getElementById("ed-label").addEventListener("input", (e) => {
      currentSet.label = e.target.value;
    });
    document.getElementById("ed-box-folder").addEventListener("change", (e) => {
      currentSet.boxId = e.target.value;
    });
    document.getElementById("ed-nature").addEventListener("change", (e) => {
      currentSet.nature = e.target.value;
      renderEditorStats();
    });
    document.getElementById("ed-ability").addEventListener("change", (e) => {
      currentSet.ability = e.target.value;
    });

    document.getElementById("btn-reset-sp").addEventListener("click", () => {
      currentSet.sp = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
      renderEditorStats();
    });

    document.getElementById("btn-new-set").addEventListener("click", () => {
      loadSetIntoEditor(blankSet());
    });

    document.getElementById("btn-save-set").addEventListener("click", () => {
      syncMovePickersForSpecies();
      const saved = S.upsertSet(currentSet);
      loadSetIntoEditor(saved);
      renderTeamPanel();
      C.showToast(I.t("set_saved_toast"));
    });

    document.getElementById("btn-save-as-new").addEventListener("click", () => {
      syncMovePickersForSpecies();
      const copy = JSON.parse(JSON.stringify(currentSet));
      copy.id = null;
      const saved = S.upsertSet(copy);
      loadSetIntoEditor(saved);
      renderTeamPanel();
      C.showToast(I.t("set_saved_toast"));
    });



    document.getElementById("team-select").addEventListener("change", (e) => {
      activeTeamId = e.target.value;
      renderTeamPanel();
    });

    document.getElementById("team-name-input").addEventListener("input", (e) => {
      const { teams, team } = ensureActiveTeam();
      team.name = e.target.value;
      S.saveTeams(teams);
      const opt = document.querySelector(`#team-select option[value="${team.id}"]`);
      if (opt) opt.textContent = `${team.name} (${team.setIds.length}/6)`;
    });

    document.getElementById("btn-new-team").addEventListener("click", () => {
      const tm = S.createTeam("Team #" + (S.loadTeams().length + 1));
      activeTeamId = tm.id;
      renderTeamPanel();
    });

    document.getElementById("btn-delete-team").addEventListener("click", () => {
      const teams = S.loadTeams().filter((t) => t.id !== activeTeamId);
      S.saveTeams(teams);
      activeTeamId = null;
      renderTeamPanel();
    });

    document.getElementById("btn-add-current-to-team").addEventListener("click", () => {
      if (!currentSet.id) {
        syncMovePickersForSpecies();
        const saved = S.upsertSet(currentSet);
        currentSet = saved;
        renderBoxTabs();
        renderBoxList();
      }
      addSetToActiveTeam(currentSet.id);
    });

    document.getElementById("team-slots").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-slot-remove]");
      if (!btn) return;
      const idx = Number(btn.getAttribute("data-slot-remove"));
      const { teams, team } = ensureActiveTeam();
      team.setIds.splice(idx, 1);
      S.saveTeams(teams);
      renderTeamPanel();
    });
  }

  function init() {
    buildStatRows();
    const sets = S.loadSets();
    const initial = sets[0] || blankSet();
    const initLearnset = C.getSpeciesLearnset(initial.species, { attackingOnly: false });

    speciesPicker = C.createSpeciesPicker("ed-species-picker", {
      inputId: "ed-species-input",
      value: initial.species,
      onChange: (speciesId) => {
        currentSet.species = speciesId;
        currentSet.megaForm = null;
        renderMegaControls();
        syncAbilityAndItemForForm();
        syncMovePickersForSpecies();
        renderEditorStats();
      }
    });

    itemPicker = C.createItemPicker("ed-item-picker", {
      inputId: "ed-item-input",
      role: "box",
      value: initial.item,
      lockedToMega: Boolean(initial.megaForm),
      onChange: (itemId) => {
        currentSet.item = itemId;
        if (itemId !== "mega_stone") lastNonMegaItem = itemId;
      }
    });

    for (let i = 0; i < 4; i++) {
      movePickers[i] = C.createMovePicker("ed-move-picker-" + i, {
        inputId: "ed-move-input-" + i,
        iconSize: "xs",
        allowedMoves: initLearnset,
        value: (initial.moves && initial.moves[i]) || initLearnset[i] || initLearnset[0],
        onChange: (moveId) => {
          currentSet.moves[i] = moveId;
          syncMovePickersForSpecies();
        }
      });
    }

    loadSetIntoEditor(initial);
    renderTeamPanel();
    bindEvents();
  }

  document.addEventListener("DOMContentLoaded", init);
  window.addEventListener("cbb:langchange", () => {
    if (speciesPicker) speciesPicker.refresh();
    if (itemPicker) itemPicker.refresh();
    for (let i = 0; i < 4; i++) {
      if (movePickers[i]) movePickers[i].refresh();
    }
    populateDropdowns();
    renderEditorStats();
    renderBoxTabs();
    renderBoxList();
    renderTeamPanel();
  });
})();
