/**
 * js/storage.js
 * ---------------------------------------------------------------------
 * Client-side persistence via localStorage (shared across all pages).
 * Supports organized Multi-Box folders (`Box 1`, `Box 2`, custom boxes),
 * Teams, automatic legacy migration, deduplicated moves, and JSON backup.
 */
(function (global) {
  "use strict";

  const SETS_KEY = "cbb_battlebox_sets_v2";
  const TEAMS_KEY = "cbb_teams_v2";
  const BOXES_KEY = "cbb_boxes_v1";

  function uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function createStarterBoxes() {
    return [
      { id: "box_1", name: "Box 1" },
      { id: "box_2", name: "Box 2" }
    ];
  }

  function loadBoxes() {
    try {
      const raw = localStorage.getItem(BOXES_KEY);
      if (!raw) {
        const starters = createStarterBoxes();
        saveBoxes(starters);
        return starters;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.length) {
        const starters = createStarterBoxes();
        saveBoxes(starters);
        return starters;
      }
      return parsed;
    } catch (e) {
      return createStarterBoxes();
    }
  }

  function saveBoxes(boxes) {
    localStorage.setItem(BOXES_KEY, JSON.stringify(boxes));
  }

  function createBox(name) {
    const boxes = loadBoxes();
    const box = { id: uid("box"), name: (name || "").trim() || ("Box " + (boxes.length + 1)) };
    boxes.push(box);
    saveBoxes(boxes);
    return box;
  }

  function renameBox(boxId, newName) {
    const clean = (newName || "").trim();
    if (!clean) return;
    const boxes = loadBoxes().map((b) => (b.id === boxId ? { id: b.id, name: clean } : b));
    saveBoxes(boxes);
  }

  function deleteBox(boxId) {
    const boxes = loadBoxes();
    if (boxes.length <= 1) return false;
    const remaining = boxes.filter((b) => b.id !== boxId);
    const fallbackId = remaining[0].id;
    saveBoxes(remaining);
    // Reassign any sets in the deleted box to the first remaining box
    const sets = loadSets().map((s) => (s.boxId === boxId ? Object.assign({}, s, { boxId: fallbackId }) : s));
    saveSets(sets);
    return true;
  }

  function createStarterSets() {
    return [
      {
        id: "starter_garchomp",
        boxId: "box_1",
        label: "ASアタッカー / AS Sweeper",
        species: "garchomp",
        megaForm: null,
        nature: "jolly",
        ability: "rough_skin",
        item: "life_orb",
        sp: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
        moves: ["earthquake", "outrage", "swords_dance", "protect"]
      },
      {
        id: "starter_mega_charizard_x",
        boxId: "box_1",
        label: "竜舞メガX / DD Mega X",
        species: "charizard",
        megaForm: "mega_charizard_x",
        nature: "jolly",
        ability: "tough_claws",
        item: "mega_stone",
        sp: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
        moves: ["flare_blitz", "dragon_claw", "thunder_punch", "dragon_dance"]
      },
      {
        id: "starter_incineroar",
        boxId: "box_1",
        label: "HDチョッキ / Bulky Pivot",
        species: "incineroar",
        megaForm: null,
        nature: "careful",
        ability: "intimidate",
        item: "assault_vest",
        sp: { hp: 32, atk: 2, def: 10, spa: 0, spd: 22, spe: 0 },
        moves: ["fake_out", "flare_blitz", "knock_off", "u_turn"]
      },
      {
        id: "starter_mega_heatran",
        boxId: "box_1",
        label: "HC特殊エース / Reg M-D Ace",
        species: "heatran",
        megaForm: "mega_heatran",
        nature: "modest",
        ability: "water_compaction",
        item: "mega_stone",
        sp: { hp: 32, atk: 0, def: 2, spa: 32, spd: 0, spe: 0 },
        moves: ["heat_wave", "earth_power", "flash_cannon", "protect"]
      }
    ];
  }

  function createStarterTeams() {
    return [
      {
        id: "starter_team_1",
        name: "Reg M-D Core #1",
        setIds: ["starter_garchomp", "starter_mega_charizard_x", "starter_incineroar", "starter_mega_heatran"]
      }
    ];
  }

  function deduplicateMoves(speciesId, movesArr) {
    const D = global.CBBData;
    const spc = D && D.SPECIES[speciesId];
    const learnset = (spc && Array.isArray(spc.learnset) && spc.learnset.length)
      ? spc.learnset.filter((m) => Boolean(D.MOVES[m]))
      : Object.keys(D ? D.MOVES : {});

    const unique = [];
    for (const m of (movesArr || [])) {
      if (learnset.includes(m) && !unique.includes(m)) {
        unique.push(m);
      }
      if (unique.length === 4) break;
    }
    for (const m of learnset) {
      if (unique.length >= 4) break;
      if (!unique.includes(m)) unique.push(m);
    }
    return unique;
  }

  function normalizeSet(setObj) {
    const D = global.CBBData;
    const boxes = loadBoxes();
    const validBoxIds = new Set(boxes.map((b) => b.id));
    const copy = JSON.parse(JSON.stringify(setObj || {}));

    if (!copy.boxId || !validBoxIds.has(copy.boxId)) {
      copy.boxId = boxes[0].id;
    }

    if (D && D.MEGAS && copy.species && D.MEGAS[copy.species]) {
      const m = D.MEGAS[copy.species];
      copy.megaForm = copy.species;
      copy.species = m.baseSpecies;
      copy.ability = m.ability;
      copy.item = "mega_stone";
    }
    if (D && !D.SPECIES[copy.species]) {
      copy.species = "garchomp";
      copy.megaForm = null;
    }
    if (copy.megaForm && D && D.MEGAS) {
      const m = D.MEGAS[copy.megaForm];
      if (!m || m.baseSpecies !== copy.species) {
        copy.megaForm = null;
      } else {
        copy.ability = m.ability;
        copy.item = "mega_stone";
      }
    } else {
      copy.megaForm = null;
    }

    copy.moves = deduplicateMoves(copy.species, copy.moves);
    return copy;
  }

  function loadSets() {
    try {
      const raw = localStorage.getItem(SETS_KEY);
      if (!raw) {
        const starters = createStarterSets();
        saveSets(starters);
        return starters;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(normalizeSet) : [];
    } catch (e) {
      return createStarterSets();
    }
  }

  function saveSets(sets) {
    localStorage.setItem(SETS_KEY, JSON.stringify(sets));
  }

  function upsertSet(setObj) {
    const sets = loadSets();
    const copy = normalizeSet(setObj);
    if (!copy.id) {
      copy.id = uid("set");
      sets.unshift(copy);
    } else {
      const idx = sets.findIndex((s) => s.id === copy.id);
      if (idx >= 0) sets[idx] = copy;
      else sets.unshift(copy);
    }
    saveSets(sets);
    return copy;
  }

  function deleteSet(setId) {
    const sets = loadSets().filter((s) => s.id !== setId);
    saveSets(sets);
    const teams = loadTeams().map((tm) => ({
      id: tm.id,
      name: tm.name,
      setIds: tm.setIds.filter((id) => id !== setId)
    }));
    saveTeams(teams);
  }

  function loadTeams() {
    try {
      const raw = localStorage.getItem(TEAMS_KEY);
      if (!raw) {
        const starters = createStarterTeams();
        saveTeams(starters);
        return starters;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return createStarterTeams();
    }
  }

  function saveTeams(teams) {
    localStorage.setItem(TEAMS_KEY, JSON.stringify(teams));
  }

  function createTeam(name) {
    const teams = loadTeams();
    const team = { id: uid("team"), name: name || "New Team", setIds: [] };
    teams.push(team);
    saveTeams(teams);
    return team;
  }


  global.CBBStorage = {
    uid,
    loadBoxes,
    saveBoxes,
    createBox,
    renameBox,
    deleteBox,
    normalizeSet,
    loadSets,
    saveSets,
    upsertSet,
    deleteSet,
    loadTeams,
    saveTeams,
    createTeam
  };
})(window);
