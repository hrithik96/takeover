'use strict';
// Finish independent suites so a decoder failure cannot hide a UI regression.
const { spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const suites = [
  'browser', 'privacy', 'decode', 'roundQA', 'ghost', 'served', 'bridge',
  'pointui', 'slowui', 'studio', 'reactionui', 'library', 'tetherui', 'experience', 'challenge', 'forecastui', 'probe'
];
const failures = [];
for (const name of suites) {
  console.log('Running', name);
  const result = spawnSync(process.execPath, [resolve(__dirname, '../tests', name + '.cjs')], {
    stdio: 'inherit', timeout: 300000
  });
  if (result.error) console.error(result.error);
  if (result.status !== 0 || result.error) failures.push(name);
}
if (failures.length) {
  console.error('Failed browser suites:', failures.join(', '));
  process.exitCode = 1;
} else {
  console.log('Passed all', suites.length, 'browser suites.');
}
