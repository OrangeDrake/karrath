// Načte simulační skripty do jednoho kontextu (bez DOM) a zpřístupní je testům.
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function load(names = ['util', 'data', 'mapgen', 'path', 'world', 'units', 'combat', 'abilities', 'ai']) {
  const src = names.map(n => fs.readFileSync(path.join(__dirname, '..', 'js', n + '.js'), 'utf8').replace(/^'use strict';/, '')).join('\n');
  const exp = ['World', 'generateMap', 'UNITS', 'BUILDINGS', 'FACTIONS', 'FACTION_IDS', 'ABILITIES', 'PRESET_MAPS', 'MAP_TYPES', 'WEAPONS', 'STEP', 'hypot', 'dist', 'T_MOUNT', 'T_ROCK', 'T_SAND', 'T_DUNE', 'HARV_CAP', 'NEUTRAL', 'PathFinder'];
  return vm.runInThisContext('(function(){"use strict";' + src + '\nreturn {' + exp.join(',') + '};})()', { filename: 'sim-bundle.js' });
};
