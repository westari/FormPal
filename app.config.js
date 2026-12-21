// Expo reads app.json first and hands it to this file. All it adds is the short git commit id the code was started from, so Profile can show
// "which code is my phone running" (round 16). If git is not there (an EAS cloud build), the id is "build".
const { execSync } = require('child_process');
module.exports = ({ config }) => {
  let sha = 'build';
  try { sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'build'; } catch (e) { /* not a git folder */ }
  let dirty = false;
  try { dirty = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().length > 0; } catch (e) { /* ignore */ }
  return { ...config, extra: { ...(config.extra || {}), gitSha: sha, gitDirty: dirty } };
};
