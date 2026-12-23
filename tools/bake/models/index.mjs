// Every model the baker knows, by the id the game asks for.
import GUNS from './weapons.mjs';
import { CREW } from './crew.mjs';
import { FOE, BOSS } from './foes.mjs';
import { THING, GADGET, ARMOR } from './gear.mjs';
export const REGISTRY = {};
const FERAL = CREW.sporeling_feral; delete CREW.sporeling_feral; REGISTRY.foe_sporeling = FERAL;
for (const [p, set] of [['crew_', CREW], ['foe_', FOE], ['boss_', BOSS], ['thing_', THING], ['gadget_', GADGET], ['armor_', ARMOR], ['gun_', GUNS]]) for (const [k, f] of Object.entries(set)) REGISTRY[p + k] = f;
