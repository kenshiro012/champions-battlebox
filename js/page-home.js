/**
 * js/page-home.js
 * ---------------------------------------------------------------------
 * Controller for index.html (Home Dashboard).
 */
(function () {
  "use strict";

  function renderMetrics() {
    const setsCount = window.CBBStorage.loadSets().length;
    const teamsCount = window.CBBStorage.loadTeams().length;
    const speciesCount = Object.keys(window.CBBData.SPECIES).length;
    const megaCount = Object.keys(window.CBBData.MEGAS || {}).length;

    const elSets = document.getElementById("metric-sets");
    const elTeams = document.getElementById("metric-teams");
    const elSpecies = document.getElementById("metric-species");

    if (elSets) elSets.textContent = String(setsCount);
    if (elTeams) elTeams.textContent = String(teamsCount);
    if (elSpecies) elSpecies.textContent = `${speciesCount} + ${megaCount} Mega`;
  }

  document.addEventListener("DOMContentLoaded", renderMetrics);
  window.addEventListener("cbb:langchange", renderMetrics);
})();
