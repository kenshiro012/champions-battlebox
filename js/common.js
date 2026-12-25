/**
 * js/common.js
 * ---------------------------------------------------------------------
 * Shared UI utilities:
 *   - Type Icon renderer (`assets/types/<type>.svg`)
 *   - Searchable Bilingual Pokémon Species Picker (base forms only; Mega-capable
 *     species show a MEGA pill and still match "メガ..." / "mega..." queries)
 *   - Mega Evolution Checkbox renderer (`renderMegaCheckboxes`)
 *   - Searchable Per-Pokémon Learnset Move Picker (supports Status moves in Box
 *     and attacking-only filtering in Damage Calc)
 *   - Searchable Role-Filtered Item Picker (`createItemPicker`) with Mega Stone lock
 *   - Per-Pokémon Ability dropdown helper (`populateSpeciesAbilitySelect`)
 */
(function (global) {
  "use strict";

  const TYPE_ICON_CONFIG = {
    basePath: "assets/types/",
    extension: ".svg"
  };

  const TYPE_ABBR = {
    normal: "NO", fire: "FI", water: "WA", electric: "EL", grass: "GR",
    ice: "IC", fighting: "FT", poison: "PO", ground: "GD", flying: "FL",
    psychic: "PS", bug: "BG", rock: "RK", ghost: "GH", dragon: "DR",
    dark: "DK", steel: "ST", fairy: "FA"
  };

  let toastTimer = null;

  function escapeHTML(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\x22/g, "&quot;")
      .replace(/\x27/g, "&#39;");
  }

  function showToast(message) {
    let el = document.getElementById("cbb-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "cbb-toast";
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("show");
    }, 2200);
  }

  /**
   * Renders all 6 base stats in `H-A-B-C-D-S` format (with optional accent
   * highlight on relevant stat keys + total BST).
   */
  function renderBaseStatsLineHTML(baseObj, highlightKeys) {
    if (!baseObj) return "";
    const hi = new Set(highlightKeys || []);
    const keys = global.CBBData.STAT_KEYS;
    let total = 0;
    const parts = keys.map((k) => {
      const val = Number(baseObj[k]) || 0;
      total += val;
      return hi.has(k)
        ? `<span class="base-stat-hi">${val}</span>`
        : `<span>${val}</span>`;
    });
    return parts.join('<span class="base-stat-sep">-</span>') + `<span class="base-stat-bst">(${total})</span>`;
  }

  function formatSpSummary(spObj) {
    const parts = [];
    for (const key of global.CBBData.STAT_KEYS) {
      const val = Number(spObj[key]) || 0;
      if (val > 0) {
        parts.push(global.CBBData.STAT_LABELS[key].short + val);
      }
    }
    return parts.length ? parts.join(" · ") : "0 SP";
  }

  function renderTypeIconHTML(typeId, size) {
    const sz = size || "sm";
    const entry = global.CBBData.TYPES[typeId];
    const label = entry ? global.CBBI18n.nameOf(entry) : typeId;
    const abbr = (entry && entry.abbr) || TYPE_ABBR[typeId] || typeId.slice(0, 2).toUpperCase();
    const src = `${TYPE_ICON_CONFIG.basePath}${typeId}${TYPE_ICON_CONFIG.extension}`;

    return `
      <span class="type-icon-wrap" title="${escapeHTML(label)}">
        <img
          class="type-icon type-icon-${sz}"
          src="${src}"
          alt="${escapeHTML(label)}"
          loading="lazy"
          onerror="this.parentElement.classList.add('is-fallback')"
        />
        <span class="type-icon-fallback type-icon-${sz} type-${typeId}" aria-hidden="true">${abbr}</span>
      </span>
    `;
  }

  function renderTypeIconsHTML(typeIds, size) {
    return (typeIds || []).map((tid) => renderTypeIconHTML(tid, size)).join("");
  }

  function normalizeSearchText(str) {
    return String(str || "")
      .trim()
      .replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
      .toLowerCase();
  }

  function formatNatureShort(natureId) {
    const D = global.CBBData;
    if (D.STAT_MOD_NATURES && D.STAT_MOD_NATURES[natureId]) {
      return D.STAT_MOD_NATURES[natureId].label;
    }
    const nat = D.NATURES[natureId];
    if (!nat || (!nat.up && !nat.down)) return "—";
    const parts = [];
    if (nat.up) parts.push(D.STAT_LABELS[nat.up].short + "↑");
    if (nat.down) parts.push(D.STAT_LABELS[nat.down].short + "↓");
    return parts.join(" ");
  }

  function formatNatureFull(natureId) {
    const D = global.CBBData;
    const nat = D.NATURES[natureId];
    if (!nat) return formatNatureShort(natureId);
    const name = global.CBBI18n.nameOf(nat);
    const arrows = formatNatureShort(natureId);
    return `${name} (${arrows})`;
  }

  function formatNatureLabel(natureId) {
    return formatNatureFull(natureId);
  }

  function populateSelect(selectEl, entriesObj, selectedVal, labelFn) {
    if (!selectEl) return;
    const prev = selectedVal !== undefined ? selectedVal : selectEl.value;
    selectEl.innerHTML = "";
    for (const [id, entry] of Object.entries(entriesObj)) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = labelFn ? labelFn(id, entry) : global.CBBI18n.nameOf(entry);
      selectEl.appendChild(opt);
    }
    if (prev && entriesObj[prev]) {
      selectEl.value = prev;
    }
  }

  /**
   * Returns a species' learnset, optionally restricted to damaging moves only.
   */
  function getSpeciesLearnset(speciesId, opts) {
    const D = global.CBBData;
    const attackingOnly = Boolean(opts && opts.attackingOnly);
    const spc = D.SPECIES[speciesId];
    let list = (spc && Array.isArray(spc.learnset) && spc.learnset.length)
      ? spc.learnset.filter((mid) => Boolean(D.MOVES[mid]))
      : Object.keys(D.MOVES);

    if (attackingOnly) {
      const dmgOnly = list.filter((mid) => {
        const m = D.MOVES[mid];
        return m && m.cat !== "status" && m.bp > 0;
      });
      if (dmgOnly.length) list = dmgOnly;
    }
    return list;
  }

  function getSpeciesAbilityIds(speciesId, megaFormId) {
    const D = global.CBBData;
    const eff = global.CBBEngine.getEffectiveSpecies(speciesId, megaFormId);
    if (eff && Array.isArray(eff.abilities) && eff.abilities.length) {
      const valid = eff.abilities.filter((aid) => Boolean(D.ABILITIES[aid]));
      if (valid.length) return valid;
    }
    return ["none"];
  }

  function populateSpeciesAbilitySelect(selectEl, speciesId, preferredAbilityId, megaFormId) {
    const D = global.CBBData;
    const allowedIds = getSpeciesAbilityIds(speciesId, megaFormId);
    const eff = global.CBBEngine.getEffectiveSpecies(speciesId, megaFormId);
    let chosen = allowedIds.includes(preferredAbilityId)
      ? preferredAbilityId
      : (eff && allowedIds.includes(eff.defaultAbility) ? eff.defaultAbility : allowedIds[0]);

    if (selectEl) {
      selectEl.innerHTML = "";
      for (const aid of allowedIds) {
        const opt = document.createElement("option");
        opt.value = aid;
        opt.textContent = global.CBBI18n.nameOf(D.ABILITIES[aid]);
        selectEl.appendChild(opt);
      }
      selectEl.value = chosen;
      selectEl.disabled = Boolean(eff && eff.isMega && allowedIds.length === 1);
    }
    return chosen;
  }

  /**
   * Renders checkbox(es) for Mega Evolution when the selected Pokémon has
   * one or more Mega forms (hidden automatically if none exist).
   */
  function renderMegaCheckboxes(containerId, speciesId, activeMegaId, onChange) {
    const host = document.getElementById(containerId);
    if (!host) return;
    const D = global.CBBData;
    const I = global.CBBI18n;
    const spc = D.SPECIES[speciesId];
    const megaIds = (spc && Array.isArray(spc.megas)) ? spc.megas.filter((m) => Boolean(D.MEGAS[m])) : [];

    host.className = "mega-toggle-row";
    if (!megaIds.length) {
      host.innerHTML = "";
      host._onChange = null;
      return;
    }

    const lang = I.getLang();
    host.innerHTML = megaIds.map((mid) => {
      const m = D.MEGAS[mid];
      const label = lang === "ja" ? m.shortJa : m.shortEn;
      const isChecked = activeMegaId === mid;
      return `
        <label class="mega-check-pill${isChecked ? " checked" : ""}">
          <input type="checkbox" data-mega-id="${mid}" ${isChecked ? "checked" : ""} />
          <span>${label}</span>
        </label>
      `;
    }).join("");

    if (!host.dataset.bound) {
      host.dataset.bound = "1";
      host.addEventListener("change", (e) => {
        const cb = e.target.closest("input[data-mega-id]");
        if (!cb) return;
        const clickedId = cb.getAttribute("data-mega-id");
        const nextMega = cb.checked ? clickedId : null;
        if (typeof host._onChange === "function") host._onChange(nextMega);
      });
    }
    host._onChange = onChange;
  }

  function getItemsByRole(role) {
    const D = global.CBBData;
    const r = role || "box";
    return Object.keys(D.ITEMS).filter((id) => {
      const item = D.ITEMS[id];
      if (!item || id === "mega_stone") return false;
      if (r === "box") return true;
      return Array.isArray(item.roles) && item.roles.includes(r);
    });
  }

  /**
   * Searchable Pokémon Species Combobox (Base species only; no duplicate Mega entries).
   * Still matches when users type "メガ..." or "mega..." to find Mega-capable Pokémon.
   */
  function createSpeciesPicker(containerId, opts) {
    const host = document.getElementById(containerId);
    if (!host) return null;

    const D = global.CBBData;
    const I = global.CBBI18n;
    const allIds = Object.keys(D.SPECIES);

    let selectedId = D.SPECIES[opts.value] ? opts.value : allIds[0];
    let filteredIds = [];
    let activeIdx = 0;
    let isOpen = false;

    host.className = "species-picker";
    host.innerHTML = `
      <div class="species-picker-input-wrap">
        <input
          type="text"
          id="${opts.inputId || containerId + "-input"}"
          class="species-picker-input"
          autocomplete="off"
          spellcheck="false"
        />
        <span class="species-picker-caret" aria-hidden="true">▼</span>
      </div>
      <div class="species-picker-dropdown" role="listbox"></div>
    `;

    const input = host.querySelector(".species-picker-input");
    const dropdown = host.querySelector(".species-picker-dropdown");

    function updateInputDisplay() {
      const spc = D.SPECIES[selectedId];
      input.value = spc ? I.nameOf(spc) : "";
      input.placeholder = I.getLang() === "ja"
        ? "ポケモン名を入力 (例: リザードン / ガブリアス)..."
        : "Type Pokémon name (e.g. Charizard / Garchomp)...";
    }

    function filterSpecies(rawQuery) {
      const q = normalizeSearchText(rawQuery);
      if (!q) return allIds.slice(0, 50);

      const prefixMatches = [];
      const containsMatches = [];

      for (const id of allIds) {
        const spc = D.SPECIES[id];
        const jaNorm = normalizeSearchText(spc.ja);
        const enNorm = normalizeSearchText(spc.en);
        const idNorm = id.replace(/_/g, " ");

        // Also match Mega names so typing "メガリザ" or "mega zard" finds Charizard
        const megaHay = (spc.megas || [])
          .map((mid) => {
            const m = D.MEGAS[mid];
            return m ? normalizeSearchText(m.ja + " " + m.en) : "";
          })
          .join(" ");

        if (jaNorm.startsWith(q) || enNorm.startsWith(q)) {
          prefixMatches.push(id);
        } else if (
          jaNorm.includes(q) ||
          enNorm.includes(q) ||
          idNorm.includes(q) ||
          (megaHay && megaHay.includes(q))
        ) {
          containsMatches.push(id);
        }
      }
      return prefixMatches.concat(containsMatches).slice(0, 50);
    }

    function renderDropdown(rawQuery) {
      filteredIds = filterSpecies(rawQuery);
      if (activeIdx >= filteredIds.length) activeIdx = 0;

      if (!filteredIds.length) {
        const msg = I.getLang() === "ja"
          ? "該当するレギュM-D対象ポケモンがありません"
          : "No Regulation M-D Pokémon matched";
        dropdown.innerHTML = `<div class="species-picker-empty">${msg}</div>`;
        return;
      }

      const lang = I.getLang();
      dropdown.innerHTML = filteredIds.map((id, idx) => {
        const spc = D.SPECIES[id];
        const primary = lang === "ja" ? spc.ja : spc.en;
        const secondary = lang === "ja" ? spc.en : spc.ja;
        const bst = D.STAT_KEYS.reduce((acc, k) => acc + spc.base[k], 0);
        const hasMega = Array.isArray(spc.megas) && spc.megas.length > 0;
        const cls = [
          "species-picker-option",
          idx === activeIdx ? "active" : "",
          id === selectedId ? "selected" : ""
        ].filter(Boolean).join(" ");

        return `
          <div class="${cls}" data-species-id="${id}" data-idx="${idx}" role="option">
            <div class="species-picker-left">
              <div class="species-picker-name">
                <span>${primary}</span>
                ${hasMega ? '<span class="mega-pill">MEGA</span>' : ""}
              </div>
              <div class="species-picker-sub">${secondary}</div>
            </div>
            <div class="species-picker-right">
              <div class="type-list">${renderTypeIconsHTML(spc.types, "xs")}</div>
              <span class="species-picker-bst mono">${bst}</span>
            </div>
          </div>
        `;
      }).join("");
    }

    function open(showAll) {
      isOpen = true;
      activeIdx = 0;
      renderDropdown(showAll ? "" : input.value);
      dropdown.classList.add("open");
    }

    function close(restoreText) {
      isOpen = false;
      dropdown.classList.remove("open");
      if (restoreText) updateInputDisplay();
    }

    function choose(id) {
      if (!D.SPECIES[id]) return;
      selectedId = id;
      updateInputDisplay();
      close(false);
      if (typeof opts.onChange === "function") opts.onChange(id);
    }

    input.addEventListener("focus", () => {
      input.select();
      open(true);
    });

    input.addEventListener("input", () => {
      activeIdx = 0;
      open(false);
    });

    input.addEventListener("keydown", (e) => {
      if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        open(false);
        e.preventDefault();
        return;
      }
      if (!isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredIds.length) {
          activeIdx = (activeIdx + 1) % filteredIds.length;
          renderDropdown(input.value);
          const el = dropdown.querySelector(`.species-picker-option[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredIds.length) {
          activeIdx = (activeIdx - 1 + filteredIds.length) % filteredIds.length;
          renderDropdown(input.value);
          const el = dropdown.querySelector(`.species-picker-option[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (filteredIds[activeIdx]) choose(filteredIds[activeIdx]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        input.blur();
      }
    });

    dropdown.addEventListener("mousedown", (e) => {
      const row = e.target.closest(".species-picker-option");
      if (!row) return;
      e.preventDefault();
      choose(row.getAttribute("data-species-id"));
    });

    input.addEventListener("blur", () => {
      setTimeout(() => close(true), 120);
    });

    updateInputDisplay();

    return {
      getValue: () => selectedId,
      setValue: (id) => {
        if (D.SPECIES[id]) selectedId = id;
        updateInputDisplay();
      },
      refresh: () => {
        updateInputDisplay();
        if (isOpen) renderDropdown(input.value);
      }
    };
  }

  /**
   * Searchable Per-Pokémon Learnset Move Picker (Physical, Special, & Status)
   */
  function createMovePicker(containerId, opts) {
    const host = document.getElementById(containerId);
    if (!host) return null;

    const D = global.CBBData;
    const I = global.CBBI18n;

    let allowedIds = (opts.allowedMoves || Object.keys(D.MOVES)).filter((mid) => Boolean(D.MOVES[mid]));
    if (!allowedIds.length) allowedIds = Object.keys(D.MOVES);

    let selectedId = allowedIds.includes(opts.value) ? opts.value : allowedIds[0];
    let filteredIds = [];
    let activeIdx = 0;
    let isOpen = false;
    const iconSize = opts.iconSize || "sm";

    host.className = "move-picker";
    host.innerHTML = `
      <div class="move-picker-input-wrap">
        <span class="move-picker-icon-slot"></span>
        <div class="move-picker-input-box">
          <input
            type="text"
            id="${opts.inputId || containerId + "-input"}"
            class="move-picker-input"
            autocomplete="off"
            spellcheck="false"
          />
          <span class="species-picker-caret" aria-hidden="true">▼</span>
        </div>
      </div>
      <div class="move-picker-dropdown" role="listbox"></div>
    `;

    const iconSlot = host.querySelector(".move-picker-icon-slot");
    const input = host.querySelector(".move-picker-input");
    const dropdown = host.querySelector(".move-picker-dropdown");

    function getMoveDisplayType(moveId) {
      const m = D.MOVES[moveId];
      if (!m) return "normal";
      if (typeof opts.getDisplayType === "function") {
        return opts.getDisplayType(moveId, m) || m.type;
      }
      return m.type;
    }

    function updateInputDisplay() {
      const m = D.MOVES[selectedId];
      input.value = m ? I.nameOf(m) : "";
      input.placeholder = I.getLang() === "ja"
        ? `技を検索 (${allowedIds.length}件)...`
        : `Search moves (${allowedIds.length})...`;
      iconSlot.innerHTML = m ? renderTypeIconHTML(getMoveDisplayType(selectedId), iconSize) : "";
    }

    function filterMoves(rawQuery) {
      const q = normalizeSearchText(rawQuery);
      if (!q) return allowedIds.slice();

      const prefixMatches = [];
      const containsMatches = [];

      for (const id of allowedIds) {
        const m = D.MOVES[id];
        const jaNorm = normalizeSearchText(m.ja);
        const enNorm = normalizeSearchText(m.en);
        const idNorm = id.replace(/_/g, " ");

        if (jaNorm.startsWith(q) || enNorm.startsWith(q)) {
          prefixMatches.push(id);
        } else if (jaNorm.includes(q) || enNorm.includes(q) || idNorm.includes(q)) {
          containsMatches.push(id);
        }
      }
      return prefixMatches.concat(containsMatches);
    }

    function renderDropdown(rawQuery) {
      filteredIds = filterMoves(rawQuery);
      if (activeIdx >= filteredIds.length) activeIdx = 0;

      if (!filteredIds.length) {
        const msg = I.getLang() === "ja"
          ? "このポケモンが覚える該当技がありません"
          : "No learnable move matched";
        dropdown.innerHTML = `<div class="species-picker-empty">${msg}</div>`;
        return;
      }

      const lang = I.getLang();
      dropdown.innerHTML = filteredIds.map((id, idx) => {
        const m = D.MOVES[id];
        const primary = lang === "ja" ? m.ja : m.en;
        const secondary = lang === "ja" ? m.en : m.ja;
        let catText = I.t("cat_physical");
        let catCls = "cat-physical";
        if (m.cat === "special") {
          catText = I.t("cat_special");
          catCls = "cat-special";
        } else if (m.cat === "status") {
          catText = I.t("cat_status");
          catCls = "cat-status";
        }
        const bpText = m.cat === "status" ? "—" : String(m.bp);
        const cls = [
          "move-picker-option",
          idx === activeIdx ? "active" : "",
          id === selectedId ? "selected" : ""
        ].filter(Boolean).join(" ");

        return `
          <div class="${cls}" data-move-id="${id}" data-idx="${idx}" role="option">
            <div class="move-picker-left">
              ${renderTypeIconHTML(getMoveDisplayType(id), "xs")}
              <div class="species-picker-left">
                <div class="species-picker-name">${primary}</div>
                <div class="species-picker-sub">${secondary}</div>
              </div>
            </div>
            <div class="move-picker-meta">
              <span class="cat-badge ${catCls}">${catText}</span>
              <span class="move-bp-pill">${bpText}</span>
            </div>
          </div>
        `;
      }).join("");
    }

    function open(showAll) {
      isOpen = true;
      activeIdx = 0;
      renderDropdown(showAll ? "" : input.value);
      dropdown.classList.add("open");
    }

    function close(restoreText) {
      isOpen = false;
      dropdown.classList.remove("open");
      if (restoreText) updateInputDisplay();
    }

    function choose(id) {
      if (!allowedIds.includes(id)) return;
      selectedId = id;
      updateInputDisplay();
      close(false);
      if (typeof opts.onChange === "function") opts.onChange(id);
    }

    input.addEventListener("focus", () => {
      input.select();
      open(true);
    });

    input.addEventListener("input", () => {
      activeIdx = 0;
      open(false);
    });

    input.addEventListener("keydown", (e) => {
      if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        open(false);
        e.preventDefault();
        return;
      }
      if (!isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredIds.length) {
          activeIdx = (activeIdx + 1) % filteredIds.length;
          renderDropdown(input.value);
          const el = dropdown.querySelector(`.move-picker-option[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredIds.length) {
          activeIdx = (activeIdx - 1 + filteredIds.length) % filteredIds.length;
          renderDropdown(input.value);
          const el = dropdown.querySelector(`.move-picker-option[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (filteredIds[activeIdx]) choose(filteredIds[activeIdx]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        input.blur();
      }
    });

    dropdown.addEventListener("mousedown", (e) => {
      const row = e.target.closest(".move-picker-option");
      if (!row) return;
      e.preventDefault();
      choose(row.getAttribute("data-move-id"));
    });

    input.addEventListener("blur", () => {
      setTimeout(() => close(true), 120);
    });

    updateInputDisplay();

    return {
      getValue: () => selectedId,
      setValue: (id) => {
        if (allowedIds.includes(id)) selectedId = id;
        else if (allowedIds.length) selectedId = allowedIds[0];
        updateInputDisplay();
        return selectedId;
      },
      setAllowedMoves: (moveIds, preferredMoveId) => {
        const clean = (moveIds || []).filter((mid) => Boolean(D.MOVES[mid]));
        allowedIds = clean.length ? clean : Object.keys(D.MOVES);
        const target = preferredMoveId !== undefined ? preferredMoveId : selectedId;
        selectedId = allowedIds.includes(target) ? target : allowedIds[0];
        updateInputDisplay();
        if (isOpen) renderDropdown(input.value);
        return selectedId;
      },
      refresh: () => {
        updateInputDisplay();
        if (isOpen) renderDropdown(input.value);
      }
    };
  }

  /**
   * Searchable Role-Filtered Item Picker (with automatic Mega Stone locking)
   */
  function createItemPicker(containerId, opts) {
    const host = document.getElementById(containerId);
    if (!host) return null;

    const D = global.CBBData;
    const I = global.CBBI18n;
    const role = opts.role || "box";
    const allowedIds = getItemsByRole(role);

    let selectedId = (opts.value === "mega_stone" || allowedIds.includes(opts.value)) ? opts.value : "none";
    let lockedToMega = Boolean(opts.lockedToMega);
    let filteredIds = [];
    let activeIdx = 0;
    let isOpen = false;

    host.className = "item-picker";
    host.innerHTML = `
      <div class="item-picker-input-wrap">
        <input
          type="text"
          id="${opts.inputId || containerId + "-input"}"
          class="item-picker-input"
          autocomplete="off"
          spellcheck="false"
        />
        <span class="species-picker-caret" aria-hidden="true">▼</span>
      </div>
      <div class="item-picker-dropdown" role="listbox"></div>
    `;

    const input = host.querySelector(".item-picker-input");
    const dropdown = host.querySelector(".item-picker-dropdown");

    function updateInputDisplay() {
      if (lockedToMega) {
        input.value = I.nameOf(D.ITEMS.mega_stone);
        input.disabled = true;
        dropdown.classList.remove("open");
        isOpen = false;
        return;
      }
      input.disabled = false;
      const item = D.ITEMS[selectedId] || D.ITEMS.none;
      input.value = I.nameOf(item);
      input.placeholder = I.getLang() === "ja"
        ? "持ち物を入力して検索..."
        : "Type item name...";
    }

    function filterItems(rawQuery) {
      const q = normalizeSearchText(rawQuery);
      if (!q) return allowedIds.slice();

      const prefixMatches = [];
      const containsMatches = [];

      for (const id of allowedIds) {
        const it = D.ITEMS[id];
        const jaNorm = normalizeSearchText(it.ja);
        const enNorm = normalizeSearchText(it.en);
        const idNorm = id.replace(/_/g, " ");

        if (jaNorm.startsWith(q) || enNorm.startsWith(q)) {
          prefixMatches.push(id);
        } else if (jaNorm.includes(q) || enNorm.includes(q) || idNorm.includes(q)) {
          containsMatches.push(id);
        }
      }
      return prefixMatches.concat(containsMatches);
    }

    function renderDropdown(rawQuery) {
      filteredIds = filterItems(rawQuery);
      if (activeIdx >= filteredIds.length) activeIdx = 0;

      if (!filteredIds.length) {
        const msg = I.getLang() === "ja" ? "該当する持ち物がありません" : "No item matched";
        dropdown.innerHTML = `<div class="species-picker-empty">${msg}</div>`;
        return;
      }

      const lang = I.getLang();
      dropdown.innerHTML = filteredIds.map((id, idx) => {
        const it = D.ITEMS[id];
        const primary = lang === "ja" ? it.ja : it.en;
        const secondary = lang === "ja" ? it.en : it.ja;
        const cls = [
          "item-picker-option",
          idx === activeIdx ? "active" : "",
          id === selectedId ? "selected" : ""
        ].filter(Boolean).join(" ");

        return `
          <div class="${cls}" data-item-id="${id}" data-idx="${idx}" role="option">
            <div class="species-picker-name">${primary}</div>
            <div class="species-picker-sub">${secondary}</div>
          </div>
        `;
      }).join("");
    }

    function open(showAll) {
      if (lockedToMega) return;
      isOpen = true;
      activeIdx = 0;
      renderDropdown(showAll ? "" : input.value);
      dropdown.classList.add("open");
    }

    function close(restoreText) {
      isOpen = false;
      dropdown.classList.remove("open");
      if (restoreText) updateInputDisplay();
    }

    function choose(id) {
      if (!allowedIds.includes(id)) return;
      selectedId = id;
      updateInputDisplay();
      close(false);
      if (typeof opts.onChange === "function") opts.onChange(id);
    }

    input.addEventListener("focus", () => {
      if (lockedToMega) return;
      input.select();
      open(true);
    });

    input.addEventListener("input", () => {
      activeIdx = 0;
      open(false);
    });

    input.addEventListener("keydown", (e) => {
      if (lockedToMega) return;
      if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        open(false);
        e.preventDefault();
        return;
      }
      if (!isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredIds.length) {
          activeIdx = (activeIdx + 1) % filteredIds.length;
          renderDropdown(input.value);
          const el = dropdown.querySelector(`.item-picker-option[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredIds.length) {
          activeIdx = (activeIdx - 1 + filteredIds.length) % filteredIds.length;
          renderDropdown(input.value);
          const el = dropdown.querySelector(`.item-picker-option[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (filteredIds[activeIdx]) choose(filteredIds[activeIdx]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        input.blur();
      }
    });

    dropdown.addEventListener("mousedown", (e) => {
      const row = e.target.closest(".item-picker-option");
      if (!row) return;
      e.preventDefault();
      choose(row.getAttribute("data-item-id"));
    });

    input.addEventListener("blur", () => {
      setTimeout(() => close(true), 120);
    });

    updateInputDisplay();

    return {
      getValue: () => (lockedToMega ? "mega_stone" : selectedId),
      setValue: (id, isMegaLocked) => {
        if (isMegaLocked !== undefined) lockedToMega = Boolean(isMegaLocked);
        if (lockedToMega) {
          selectedId = "mega_stone";
        } else {
          selectedId = allowedIds.includes(id) ? id : "none";
        }
        updateInputDisplay();
        return selectedId;
      },
      refresh: () => {
        updateInputDisplay();
        if (isOpen) renderDropdown(input.value);
      }
    };
  }

  function renderNaturePills(containerId, options, activeId, onSelect) {
    const host = document.getElementById(containerId);
    if (!host) return;
    host.className = "nature-pills";
    host.innerHTML = options.map((opt) => {
      let activeCls = "";
      if (opt.id === activeId) {
        if (opt.kind === "up") activeCls = " active-up";
        else if (opt.kind === "down") activeCls = " active-down";
        else activeCls = " active-neutral";
      }
      return `<button type="button" class="nature-pill${activeCls}" data-nat-opt="${opt.id}">${opt.label}</button>`;
    }).join("");

    if (!host.dataset.bound) {
      host.dataset.bound = "1";
      host.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-nat-opt]");
        if (!btn) return;
        const val = btn.getAttribute("data-nat-opt");
        if (typeof host._onSelect === "function") host._onSelect(val);
      });
    }
    host._onSelect = onSelect;
  }

  /**
   * Converts full-width Japanese digits (０-９) to ASCII (0-9) and strips non-digits.
   */
  function normalizeDigits(str) {
    return String(str || "")
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/[^0-9]/g, "");
  }

  /**
   * Binds a fluid, IME-friendly numeric SP input box:
   *  - Auto-selects value on focus so typing immediately replaces the number
   *  - Accepts both half-width (0-9) and Japanese full-width (０-９) digits
   *  - Allows clearing the box (Backspace) without clobbering `input.value` back to "0"
   *  - Supports ArrowUp / ArrowDown stepping and Enter to commit
   *  - Highlights `.over-cap` if typed value exceeds remaining budget, snapping on blur/Enter
   */
  function bindNumericSpInput(numEl, opts) {
    if (!numEl) return;

    numEl.addEventListener("focus", () => {
      // Defer select slightly so click-focus in Safari/Chrome selects reliably
      setTimeout(() => {
        if (document.activeElement === numEl) numEl.select();
      }, 0);
    });

    numEl.addEventListener("input", () => {
      const raw = numEl.value;
      const digits = normalizeDigits(raw);
      if (digits !== raw) {
        numEl.value = digits;
      }

      if (digits === "") {
        numEl.classList.remove("over-cap");
        opts.onApply(0, { fromNumTyping: true });
        return;
      }

      const desired = parseInt(digits, 10);
      const clamped = opts.onApply(desired, { fromNumTyping: true });
      if (desired > clamped) {
        numEl.classList.add("over-cap");
      } else {
        numEl.classList.remove("over-cap");
      }
    });

    numEl.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const cur = opts.getCurrent();
        const next = cur + (e.key === "ArrowUp" ? 1 : -1);
        const clamped = opts.onApply(next, { fromNumTyping: false });
        numEl.value = String(clamped);
        numEl.classList.remove("over-cap");
        numEl.select();
      } else if (e.key === "Enter") {
        e.preventDefault();
        numEl.blur();
      }
    });

    numEl.addEventListener("blur", () => {
      numEl.classList.remove("over-cap");
      const digits = normalizeDigits(numEl.value);
      const desired = digits === "" ? 0 : parseInt(digits, 10);
      const clamped = opts.onApply(desired, { fromNumTyping: false });
      numEl.value = String(clamped);
    });
  }

  function initCommon() {
    global.CBBI18n.applyTranslations();
    const langBtn = document.getElementById("lang-switch");
    if (langBtn) {
      langBtn.addEventListener("click", () => {
        global.CBBI18n.toggleLang();
      });
    }
  }

  document.addEventListener("DOMContentLoaded", initCommon);

  global.CBBCommon = {
    TYPE_ICON_CONFIG,
    escapeHTML,
    showToast,
    renderBaseStatsLineHTML,
    formatSpSummary,
    renderTypeIconHTML,
    renderTypeIconsHTML,
    renderTypeBadgesHTML: renderTypeIconsHTML,
    normalizeSearchText,
    normalizeDigits,
    bindNumericSpInput,
    formatNatureShort,
    formatNatureFull,
    formatNatureLabel,
    populateSelect,
    getSpeciesLearnset,
    getSpeciesAbilityIds,
    populateSpeciesAbilitySelect,
    renderMegaCheckboxes,
    getItemsByRole,
    createSpeciesPicker,
    createMovePicker,
    createItemPicker,
    renderNaturePills
  };
})(window);
