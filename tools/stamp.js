#!/usr/bin/env node
// Puts the release number (sw.js: prodwise-vNNN) on every script and style the three pages load: js/core.js?v=469.
// A page can then only get files of its own release, even in the minutes while a new one is spreading to the web servers
// (2026-12-25: Routine showed plain buttons and "undefined"). Run it after changing the number in sw.js (tests/smoke.js
// fails until you do):  node tools/stamp.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PAGES = ['index.html', 'cluckwise/index.html', 'cluckwise/viewer.html'];
const RE = /((?:src|href)=")((?:\.\.\/)?(?:js\/)?[\w-]+\.(?:js|css))(?:\?v=\d+)?(")/g;
const version = () => fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/prodwise-v(\d+)/)[1];
const stamped = s => s.replace(RE, (m, a, f, z) => `${a}${f}?v=${version()}${z}`);
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const upToDate = () => PAGES.every(p => { const s = read(p); return s === stamped(s) && /\?v=\d+"/.test(s); });
module.exports = { upToDate, version };
if(require.main === module) PAGES.forEach(p => { const s = read(p), n = stamped(s); if(s !== n) fs.writeFileSync(path.join(ROOT, p), n); console.log(p, (n.match(/\?v=\d+"/g) || []).length, 'files at', version()); });
