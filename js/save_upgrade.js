// =============================================================================
// save_upgrade.js — brings saves from before the new cast up to date, so levels,
// unlocks, gear, currency, story progress, parties and a paused run all carry on.
// =============================================================================
export const SAVE_VERSION = 2;

/* Old id -> new id. Applied to keys and to whole string values, never to free text. */
const IDS = {
  rick: 'wren', morty: 'tumbler', summer: 'kestra', birdperson: 'ossian', squanchy: 'tarn', poopybutthole: 'barnaby',
  neutrino_bomb: 'starfall_bomb', particle_beam: 'prism_bracer', snake_holster: 'serpent_launcher', portal_katana: 'rift_katana', plumbus_launcher: 'gourd_launcher',
  meeseeks_box: 'spore_jar', portal_gun: 'rift_compass', time_crystal: 'sand_dial', plumbus: 'lucky_gourd',
  purge_suit: 'thorn', cyber_rick: 'clockwork', federation: 'tide', cromulon_mask: 'bell_mask',
  cronenberg: 'mire', gazorpazorp: 'saltglass', gear: 'kiln', froopy: 'chime', apocalypse: 'ashfall', citadel: 'nullspire',
  tammy: 'brine', zeep: 'grinder', devil: 'auctioneer', evilmorty: 'nullbot', cromulon: 'carillon', needful2: 'auctioneer2', federation2: 'brine2', megazeep: 'grinder2', encore: 'carillon2',
  schmeckles: 'glints', megaSeeds: 'starSeeds',
};
const PLACES = { mire: 'The Sunken Mire', saltglass: 'Saltglass Reach', kiln: 'Kiln Hollow', chime: 'The Chime Gardens', ashfall: 'Ashfall Flats', nullspire: 'The Null Spire' };
const has = (k) => Object.prototype.hasOwnProperty.call(IDS, k);
const walk = (v) => {
  if (typeof v === 'string') return has(v) ? IDS[v] : v;
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[has(k) ? IDS[k] : k] = walk(v[k]); return o; }
  return v;
};
/** Returns the save in the current format. Settings and friends (names people typed) are left exactly as they are. */
export function upgradeSave(s) {
  if (!s || typeof s !== 'object' || (s.version || 1) >= SAVE_VERSION) return s;
  const { settings, mp, ...rest } = s, out = walk(rest);
  if (settings !== undefined) out.settings = settings;
  if (mp !== undefined) out.mp = mp;
  if (out.suspendedRun?.spec) out.suspendedRun.dimName = PLACES[out.suspendedRun.spec.dimId] || out.suspendedRun.dimName;
  out.version = SAVE_VERSION;
  return out;
}
