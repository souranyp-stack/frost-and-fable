// Sound-design hooks for Stage 07. Gameplay and effects code emits these events; nothing
// listens yet and nothing here makes a sound. Each event's `detail` carries the skater
// (main or NPC), where it happened and how strong it was, so a later audio system can pick
// a sample, set its volume from `strength` (0-1) and pan it from `position`.
//
//   push-off     a skating stride starts                       { side: 'left'|'right' }
//   blade-slide  continuous glide, sent ~4 times a second      { speed }
//   ice-scrape   a blade skids sideways (brake, hockey stop,   { phase: 'start'|'end' }
//                sharp turn); start and end of each scrape
//   jump-takeoff the blades leave the ice
//   jump-land    the blades touch down again                   { fall }
//   spin-start   a spin begins
//
// Usage: skateEvents.on('jump-land', (e) => play('land', e.detail.strength))
class SkateEventBus extends EventTarget {
  constructor() {
    super();
    this.counts = {}; // for QA: how often each event fired
  }

  emit(type, detail = {}) {
    this.counts[type] = (this.counts[type] || 0) + 1;
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  on(type, fn) {
    this.addEventListener(type, fn);
    return () => this.removeEventListener(type, fn);
  }
}

export const skateEvents = new SkateEventBus();
