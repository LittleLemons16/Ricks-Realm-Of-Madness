# Rick's Realm of Madness

An open-world 3D roguelike across seven broken realms that runs in the browser. It is built with plain HTML, CSS, JavaScript and **Three.js** (r170, loaded as an ES module from a CDN). There is no build step and nothing to install.

> The characters, enemies, worlds, items and story are original to this game.

## Quick start

The game is made of ES modules, so it must be **served over HTTP**. Opening `index.html` directly with `file://` won't work.

```bash
# Option A: the included zero-dependency server, which also runs the co-op WebSocket relay (Node 16+)
npm start                 # same as: node server/relay.js
# then open http://localhost:8787

# Option B: any static server (co-op limited to same-device tabs)
python3 -m http.server 8000      # → http://localhost:8000
npx serve .                      # → http://localhost:3000
```

The page needs internet access to `cdn.jsdelivr.net` once to fetch Three.js. After that the browser caches it.

**Change the port or bind address:** `PORT=9000 HOST=0.0.0.0 npm start`.
**LAN play:** run the server on one machine. Other devices then open `http://<that-machine's-ip>:8787`.

## GitHub Pages

1. Push this folder to GitHub. `index.html` must be at the repository root.
2. In the repository, go to **Settings → Pages → Build and deployment**, and set:
   - **Source:** Deploy from a branch
   - **Branch:** the branch holding these files (e.g. `main`)
   - **Folder:** `/ (root)`
3. Save. After about a minute the game is live at `https://<user>.github.io/<repo>/`.

All asset paths are relative, so the site works from a project sub-path. The `.nojekyll` file stops Jekyll from processing the folder.

On Pages, co-op works out of the box between tabs or windows of the same browser (**Same device** mode). Cross-device co-op over the internet needs the relay hosted somewhere that supports secure WebSockets: run `node server/relay.js` behind HTTPS on any Node host. Then, in the game's Co-op menu, choose **WebSocket relay** and enter `wss://your-relay-host/ws`.

## Install as an app

The game is an installable web app with its own icon (`icons/`, `manifest.webmanifest`, `sw.js`).

- **iPhone / iPad (Safari):** Share → **Add to Home Screen**.
- **Android (Chrome):** menu ⋮ → **Install app** / **Add to Home screen**.
- **PC (Chrome / Edge):** click the install icon in the address bar.

It then launches full screen from its icon. The service worker caches nothing, so the newest version always loads.

## How to play

The yard is yours to roam: a house you can walk into (living room, kitchen, bedroom, study), a pond with a fishing dock, a kitchen garden and orchard, a campfire, a treehouse, a trampoline, a barn and the street out front. Look for things to poke at.

You start in **the Lantern Yard** (the hub). Walk up to a station and press interact:

| Station | What it does |
|---|---|
| **Rift Console** | Choose a story chapter, a bounty or an Endless Run. The rift then opens; walk into it. |
| **Wake Lantern** | Select or unlock characters (unlock with Star Seeds, or by rescuing allies). |
| **Workbench** | Spend Glints and Parts on permanent upgrades (HP, damage, cooldowns, luck, per-weapon). |
| **Armory** | Inventory: equip weapons, gadgets and armor, or scrap items for parts. |
| **Signal Desk** | Co-op lobby. |

In each **realm**, clear the enemy camps and free any captives. Then enter the red boss arena (☠ on the compass) and beat the **Realm Boss**. That charges the Rift Compass:

- **Go Deeper**: the next, harder random realm (endless mode).
- **Way Home**: bank everything you found this run into your stash.

**When you fall:** if your whole party goes down, your lantern relights in the Yard. Glints, Star Seeds and parts are kept; un-banked run loot is lost.

**Story:** collect the four Spire Keys (Saltglass Reach, the Sunken Mire, the Chime Gardens, Kiln Hollow). Then enter the Null Spire, rescue Ossian, Old Tarn and Barnaby Croke, and shut down Null. After that the post starts arriving: follow a torn postmark through Ashfall to the Lost Post and get Null's letter back from Postmaster Stilt. Saves that had already finished the story carry on at chapter 6.

**Selective destruction:** crystals, crates, scrap, trees, boulders and barricades break and drop Glints, health orbs and parts. Buildings, terrain and quest props are indestructible.

### Characters

| | Health | Signature kit |
|---|---|---|
| **Wren Halloway**, storm engineer | low | Static step, coil sentries, a healing tonic |
| **Tumbler**, courier robot | medium | Overclock below 40% health, folds into a buggy, exploding decoy |
| **Kestra Vey**, cliff runner | medium | Light picks, climbing line |
| **Ossian**, moth knight | medium | Double jump and glide, dust gale, twin plasma rifles |
| **Old Tarn**, tortoise brawler | high | Mountain form (10 s), landslide slam |
| **Barnaby Croke**, bullfrog gambler | medium | Extreme luck, cane-whip combos, table talk |

### Controls

Button prompts switch automatically to whichever device you used last. The touch overlay hides itself when a controller connects.

| Action | Keyboard & mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD | Left stick (deadzone) | Left-side virtual stick |
| Look / aim | Mouse (click to lock) | Right stick | Drag right side |
| Attack | Left mouse | RT | FIRE |
| Gadget | Right mouse / F | LT | GADGET |
| Dodge / dash | Shift | B | DASH |
| Jump / glide (hold) | Space | A | JUMP |
| Interact / revive (hold) | E | X | USE |
| Special | Q | Y | SKILL |
| Alt ability | R | RB | ALT |
| Swap weapon | 1–4 / wheel | D-pad / LB | SWAP |
| Inventory | Tab | View | 🎒 |
| Pause | Esc / P | Start | ❚❚ |

Menus can be navigated with the arrow keys, WASD, the D-pad or the left stick. Confirm with Enter, Space or A; go back with Esc or B.

### Graphics and cinematics

**Settings → Video → Render quality** has four levels:

| Level | What you get |
|---|---|
| **Performance** | Flat, fast rendering with no post-processing. For older phones. |
| **Balanced** | Grass, volumetric-style haze, bloom and colour grading. The default on phones and tablets. |
| **High** | Adds contact shadows, light shafts, sharper shadows and denser grass. The default on computers. |
| **Ultra** | The highest resolution, shadow detail and grass density. For strong graphics cards. |

- **Smooth frame rate** lowers the resolution for a moment when a fight gets heavy. If a device still can't keep up, the game steps down one level and tells you.
- **Cinematics** turns the arrival fly-ins and boss introductions on or off. Any button skips a boss introduction, and simply moving skips a fly-in.
- **Impact freeze** is the split-second pause on heavy hits. Both are solo only: co-op never pauses or slows time.

## Multiplayer (friends & private parties)

Title screen → **Multiplayer**. Every player has a 6-character **friend code**; swap codes, add each other, then one player **creates a lobby** and invites friends (or shares the *join link*). Up to 4 players. When the host presses **Play**, everyone lands in the Lantern Yard together.

* Progress in a party (level, gear, story, bounties, currency) lives in its own save slot per party and is **never mixed with your single-player save**. Only the people in that party share it; each keeps their own copy on their device. Use **Saved parties → Continue** to pick it back up.
* No game server: players connect peer-to-peer through PeerJS (loaded on demand from a CDN, free public broker). Friends show "online" while they have the Multiplayer screen open; everyone must be online at the same time.

## Co-op (advanced: same-device tabs / WebSocket relay)

Open the **Co-op** menu, pick a transport and a room name, then press **Connect**. Everyone who joins the same room plays together:

- **Same device**: a BroadcastChannel between tabs or windows of one browser. No server needed.
- **WebSocket relay**: `server/relay.js` routes messages per room. If both browsers support it, the connection upgrades to a **WebRTC data channel** (peer-to-peer, using a public STUN server).

How a session works:

- The first player in a room becomes the **host**. The host runs enemy AI, bosses and hazards; everyone else mirrors them, and their hits are forwarded to the host.
- Loot is shared: every player gets their own drops from chests, broken props, kills and bosses.
- Downed teammates bleed out over 25 s. Hold interact next to one to revive them.
- Up to **4 players** per room; a fifth player joining is turned away with a "room full" message.
- Single player is just you by default. Optional **AI teammates** (0–3) can be added in Settings or the Co-op menu.

## Project structure

```
index.html               HUD, menus, touch overlay, import map (three → jsDelivr CDN)
style.css                responsive layout for the HUD, menus and touch controls
ui.css                   the visual skin on top of it: typography, glass panels, title screen, HUD
fonts/                   Saira (variable font), SIL Open Font License, see fonts/OFL.txt
js/main.js               renderer, lighting, game loop, state machine,
                         interactions, loot/run flow, death and return, localStorage saves
js/input.js              keyboard/mouse + touch (virtual stick, buttons) + gamepad (standard mapping)
models/models.bin        every sculpted model (heroes, enemies, bosses, weapons, armor, gadgets, props), compressed,
                         three detail levels each; made by tools/bake
js/assets.js             loads models.bin and builds posable rigs and static meshes from it
js/heromat.js            the cartoon look those models use: flat colours in two hard tones, and ink outlines
js/cast.js               which model each character, enemy, weapon and item uses; blinking, coat tails,
                         wings, springy parts and detail level by distance
js/save_upgrade.js       brings saves from before the new cast up to date
js/models.js             simple world props (trees, rocks, plants), toon material + ink outlines, shared math and noise helpers
js/gfx.js                quality levels and the shared lighting/haze shader patches
js/postfx.js             HDR post-processing: bloom, contact shadows, light shafts, grading, shockwaves
js/environment.js        per-realm looks: sky, planets, skyline, terrain material, grass, motes
js/stage.js              title-screen scene and the workshop's set dressing and lamps
js/fx.js                 explosions, smoke, muzzle flashes, impacts, decals, dissolving bodies
js/camera.js             follow camera with recoil and landing springs, cinematics, slow motion
js/icons.js, thumbs.js   vector icons, and portraits/weapon pictures rendered from the 3D models
js/fun.js                yard games, prizes (hats, dyes, pets), emotes, chatter, faces, daily challenge
js/estate.js             the house, gardens, pond, farm and street around the workshop
js/world.js              terrain, the Lantern Yard hub, realm generation, the rift
                         shader, selective destruction, pickups
js/combat.js             characters, weapons, gadgets, armor, loot tables, player controller,
                         projectiles/beams, allies (sporelings, sentries, decoys), AI bot brain
js/enemies.js            enemy types + AI, telegraphed hazards, multi-phase bosses
                         (incl. the Carillon's jump-on-the-beat phase)
js/story_multiplayer.js  procedural Web Audio SFX + music, story quests, run manager,
                         co-op networking (BroadcastChannel / WebSocket / WebRTC)
js/ui.js                 HUD, menus, controller focus navigation, dynamic button glyphs
server/relay.js          zero-dependency static server + RFC 6455 WebSocket relay
tools/bake/              sculpting tools that write models/models.bin (only needed to change a model)
```

**Changing a model:** the sculpts are code in `tools/bake/models/`. Run `npm install` once inside `tools/bake`, then `node bake.mjs <model id> ...` rebuilds those models and repacks `models/models.bin`. Raise the `?v=` number in `js/assets.js` so browsers fetch the new file.

**Saving:** progress auto-saves every 30 seconds and whenever you leave or close the tab, including the run you're in. The pause menu has **🏠 Home** (back to the Lantern Yard; during a run it asks twice, because un-banked loot is lost), **⚙ Settings** and **💾 Save & Quit**. Save & Quit stores your current run, and the title screen then offers **Continue Run**.

Progress saves to `localStorage` under the key `rrom_save_v1`. To erase it, use Settings → Erase save.

**Debugging:** the running game is exposed as `window.game` in the browser console. **Syntax check:** `npm run check`.
