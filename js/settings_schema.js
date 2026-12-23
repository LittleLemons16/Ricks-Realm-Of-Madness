// =============================================================================
// settings_schema.js — one declarative list that drives the whole Settings
// screen (tabs, labels, hints, sliders, toggles) and the defaults.
// type: 'range' | 'toggle' | 'button' | 'heading' | 'note'
// =============================================================================
const pct = (v) => Math.round(v * 100) + '%';
const deg = (v) => Math.round(v) + '°';
const mult = (v) => v.toFixed(2).replace(/0$/, '') + '×';

import { QUALITY_NAMES } from './gfx.js';

export const SETTING_TABS = [
  { id: 'video', label: '🖥 Video' },
  { id: 'interface', label: '🧭 Interface' },
  { id: 'audio', label: '🔊 Audio' },
  { id: 'controls', label: '🎮 Controls' },
  { id: 'gameplay', label: '⚔ Gameplay' },
  { id: 'data', label: '💾 Data' },
];

export const SETTING_DEFS = [
  // ---- video
  { tab: 'video', type: 'heading', label: 'Camera' },
  { tab: 'video', key: 'fov', type: 'range', label: 'Field of view', hint: 'Wider shows more of the world around you (60–120°).', min: 60, max: 120, step: 1, def: 72, fmt: deg },
  { tab: 'video', key: 'camDist', type: 'range', label: 'Camera distance', hint: 'How far the camera sits behind your character.', min: 0.6, max: 1.7, step: 0.05, def: 1, fmt: mult },
  { tab: 'video', key: 'shake', type: 'range', label: 'Screen shake', hint: 'Set to 0% if explosions make you dizzy.', min: 0, max: 1.5, step: 0.05, def: 1, fmt: pct },
  { tab: 'video', key: 'cinematics', type: 'toggle', label: 'Cinematics', hint: 'Fly-ins when you arrive and boss introductions. Any button skips them.', def: true },
  { tab: 'video', key: 'hitStop', type: 'toggle', label: 'Impact freeze', hint: 'A split-second pause on heavy hits (solo only).', def: true },
  { tab: 'video', type: 'heading', label: 'Quality' },
  { tab: 'video', key: 'quality', type: 'button', cmd: 'quality', label: 'Render quality', hint: 'Performance, Balanced, High or Ultra. Scenery detail changes on your next trip.', text: (s) => QUALITY_NAMES[s.quality] || 'High' },
  { tab: 'video', key: 'autoRes', type: 'toggle', label: 'Smooth frame rate', hint: 'Lowers sharpness for a moment when a fight gets heavy.', def: true },
  { tab: 'video', key: 'resolution', type: 'range', label: 'Resolution scale', hint: 'Lower = faster on slow phones. 100% is sharpest.', min: 0.5, max: 1, step: 0.05, def: 1, fmt: pct },
  { tab: 'video', key: 'shadows', type: 'toggle', label: 'Shadows', hint: 'Turn off for a big speed boost on weak devices.', def: true },
  { tab: 'video', key: 'fullscreen', type: 'toggle', label: 'Fullscreen on tap / click', hint: 'Enter fullscreen the first time you touch the game.', def: true },
  { tab: 'video', key: 'hurtFlash', type: 'toggle', label: 'Red flash when hit', hint: 'The red screen edge when you take damage.', def: true },
  { tab: 'video', key: 'damageNumbers', type: 'toggle', label: 'Floating damage numbers', def: true },

  // ---- interface
  { tab: 'interface', type: 'heading', label: 'HUD' },
  { tab: 'interface', key: 'hudScale', type: 'range', label: 'HUD size', hint: 'Scales health, abilities, quest tracker and more.', min: 0.5, max: 1.4, step: 0.05, def: 0.8, fmt: pct },
  { tab: 'interface', key: 'compass', type: 'toggle', label: 'Compass bar', def: true },
  { tab: 'interface', key: 'questTracker', type: 'toggle', label: 'Quest tracker', def: true },
  { tab: 'interface', key: 'hints', type: 'toggle', label: 'Control hints', hint: 'Key hints under the ability bar.', def: true },
  { tab: 'interface', key: 'showFps', type: 'toggle', label: 'Show FPS', def: false },
  { tab: 'interface', type: 'heading', label: 'Crosshair' },
  { tab: 'interface', key: 'crosshair', type: 'toggle', label: 'Show crosshair', def: true },
  { tab: 'interface', key: 'crosshairSize', type: 'range', label: 'Crosshair size', min: 0.6, max: 2, step: 0.05, def: 1, fmt: pct },

  // ---- audio
  { tab: 'audio', type: 'heading', label: 'Volume' },
  { tab: 'audio', key: 'master', type: 'range', label: 'Master volume', min: 0, max: 1, step: 0.05, def: 0.8, fmt: pct },
  { tab: 'audio', key: 'music', type: 'range', label: 'Music', min: 0, max: 1, step: 0.05, def: 0.35, fmt: pct },
  { tab: 'audio', key: 'sfx', type: 'range', label: 'Sound effects', min: 0, max: 1, step: 0.05, def: 0.9, fmt: pct },

  // ---- controls
  { tab: 'controls', type: 'heading', label: 'Look' },
  { tab: 'controls', key: 'sens', type: 'range', label: 'Mouse / stick sensitivity', min: 0.3, max: 2.5, step: 0.05, def: 1, fmt: mult },
  { tab: 'controls', key: 'invertY', type: 'toggle', label: 'Invert look Y', def: false },
  { tab: 'controls', type: 'heading', label: 'Touch' },
  { tab: 'controls', key: 'touchSens', type: 'range', label: 'Touch look sensitivity', hint: 'Dragging the right side of the screen.', min: 0.3, max: 2.5, step: 0.05, def: 1, fmt: mult },
  { tab: 'controls', key: 'stickSize', type: 'range', label: 'Joystick size', min: 0.7, max: 1.6, step: 0.05, def: 1, fmt: pct },
  { tab: 'controls', key: 'haptics', type: 'toggle', label: 'Vibration when hit', hint: 'Phones that support it.', def: true },
  { tab: 'controls', type: 'button', cmd: 'editLayout', label: 'On-screen buttons', hint: 'Move and resize every touch button.', text: () => '🎛 Customize' },

  // ---- gameplay
  { tab: 'gameplay', type: 'heading', label: 'Party' },
  { tab: 'gameplay', type: 'bots', label: 'AI teammates', hint: '0 = play solo. Up to 3 helpers; co-op rooms hold 4 players.' },
  { tab: 'gameplay', type: 'heading', label: 'Saving' },
  { tab: 'gameplay', key: 'autosave', type: 'toggle', label: 'Auto-save every 30 s', hint: 'Also saves when you leave the tab. Save & Quit always works.', def: true },
  { tab: 'gameplay', type: 'note', text: 'Progress (Schmeckles, Mega Seeds, unlocks, upgrades, stash, story) saves in this browser.' },

  // ---- data
  { tab: 'data', type: 'heading', label: 'Settings' },
  { tab: 'data', type: 'button', cmd: 'resetSettings', label: 'Reset all settings', hint: 'Back to defaults. Your progress is kept.', text: () => '↺ Reset settings' },
  { tab: 'data', type: 'heading', label: 'Save file' },
  { tab: 'data', type: 'button', cmd: 'exportSave', label: 'Export save', hint: 'Download a backup file of your progress.', text: () => '⬇ Export' },
  { tab: 'data', type: 'button', cmd: 'importSave', label: 'Import save', hint: 'Load a backup. This replaces your current save.', text: () => '⬆ Import' },
  { tab: 'data', type: 'button', cmd: 'resetSave', label: 'Erase save', hint: 'Deletes all progress. Cannot be undone.', text: () => 'Erase save', danger: true },
];

export function settingDefaults() {
  const out = {};
  for (const d of SETTING_DEFS) if (d.key && d.def !== undefined) out[d.key] = d.def;
  return out;
}
