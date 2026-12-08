'use strict';
const fs   = require('fs');
const vm   = require('vm');
const path = require('path');

function loadRules() {
  const ctx = vm.createContext({});
  const p   = path.join(__dirname, '../rules.js');
  vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: 'rules.js' });
  return ctx;
}

module.exports = { loadRules };
