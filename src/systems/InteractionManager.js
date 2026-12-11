// Reusable interaction zones. A zone is a place in the world with a prompt and, optionally, an
// action for the E key. Each frame the manager finds the nearest zone the player is inside that
// suits what she is doing (on skates or on foot) and tells the UI what to show.
//
//   manager.add({
//     id: 'fire', kind: 'fire', x, z, radius,     // where (a circle on the ground)
//     inner: 0,                                   // optional dead zone at the centre
//     when: 'walking' | 'skating' | 'any',
//     label: 'Warm up',                           // the prompt text
//     sub: 'by the fire',                         // optional second line (e.g. a shop's status)
//     action: (zone) => {...} | null,             // E does this; null = information only
//     data: {...},                                // anything a later stage needs (shop ids...)
//   })
//
// Shops register as kind 'shop' with `data.upcoming = true` and no action, so the prompt names
// the shop and says it opens soon, and Stage 06 can attach the interiors to the same zones.
import { skateEvents } from './SkateEvents.js';

export class InteractionManager {
  constructor() {
    this.zones = [];
    this.active = null;
    this.enabled = true;
    this.onChange = null; // (zone | null) => void, for the UI
  }

  add(zone) {
    const z = { when: 'walking', inner: 0, action: null, data: {}, ...zone };
    this.zones.push(z);
    return z; // the stored zone: change its label or action later through this
  }

  byKind(kind) {
    return this.zones.filter((z) => z.kind === kind);
  }

  /** Pick the zone the player is in. `state` is 'walking' | 'skating' | anything else (no zones);
   *  `place` is 'outside' or the id of the shop she is in (zones carry `place`, default outside). */
  update(position, state, place = 'outside') {
    let best = null;
    let bestD = Infinity;
    if (this.enabled) {
      for (const z of this.zones) {
        if (z.when !== 'any' && z.when !== state) continue;
        if ((z.place ?? 'outside') !== place) continue;
        if (z.available && !z.available()) continue;
        const d = Math.hypot(position.x - z.x, position.z - z.z);
        if (d > z.radius || d < z.inner) continue;
        // prefer the zone whose centre is nearest, relative to its size
        const score = d / z.radius;
        if (score < bestD) {
          bestD = score;
          best = z;
        }
      }
    }
    if (best !== this.active) {
      this.active = best;
      this.onChange?.(best);
    }
    return best;
  }

  /** E pressed: run the active zone's action, if it has one. */
  interact() {
    const z = this.active;
    if (!z?.action) return false;
    skateEvents.emit('interact', { zone: z.id, kind: z.kind, strength: 0.4 });
    z.action(z);
    return true;
  }

  /** Re-announce the current zone (after its label changed). */
  refresh() {
    this.onChange?.(this.active);
  }
}
