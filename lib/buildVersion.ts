/**
 * lib/buildVersion.ts (round 16) The line at the very bottom of Profile that says which code the phone runs: "FormPal 1.0 · 251b599 · r16".
 * The commit id comes from app.config.js (read from git when the dev server / build starts). A "+" after it means files in the folder were changed and not committed.
 */
import Constants from 'expo-constants';

export const BUILD_ROUND = 'r16';

export function versionLine(): string {
  const extra: any = Constants.expoConfig?.extra ?? {};
  const sha = typeof extra.gitSha === 'string' && extra.gitSha ? extra.gitSha : 'build';
  const ver = Constants.expoConfig?.version ?? '';
  const num = Constants.expoConfig?.ios?.buildNumber ? ` (${Constants.expoConfig.ios.buildNumber})` : '';
  return `FormPal ${ver}${num} · ${sha}${extra.gitDirty ? '+' : ''} · ${BUILD_ROUND}`.replace(/\s+/g, ' ').trim();
}
