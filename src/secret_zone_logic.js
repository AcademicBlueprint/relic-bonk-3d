// Pure Secret Loading Zone state & re-entry guard (shared by browser and Node tests)

import { SECRET_BUFFS } from './config.js';

export function createSecretZoneState() {
  return {
    active: false,
    currentZoneId: null,
    stageIndex: 0,
    returnPos: { x: 0, z: 10 },
    completedIds: new Set(),
    buffClaimed: false,
  };
}

export function canEnterSecretZone(szState, stageIndex, zoneId, unlockAllCheat = false) {
  if (!szState || !zoneId) return false;
  if (szState.active) return false;
  if (!unlockAllCheat && szState.completedIds.has(zoneId)) return false;
  return stageIndex >= 0 && stageIndex < SECRET_BUFFS.length;
}
