// Little surprises to discover in the shops: each interaction that reveals something counts once.
// Progress is remembered in this browser (when storage is available) and shown as a small counter.
const KEY = 'frost-fable-collectibles';

export class CollectibleManager {
  constructor() {
    this.items = new Map(); // id -> label
    this.found = new Set();
    try {
      for (const id of JSON.parse(localStorage.getItem(KEY) || '[]')) this.found.add(id);
    } catch {
      /* private mode or storage blocked: start fresh */
    }
    this.onChange = null; // (found, total, label | null) => void
  }

  register(id, label) {
    this.items.set(id, label);
  }

  get total() {
    return this.items.size;
  }

  get count() {
    let n = 0;
    for (const id of this.found) if (this.items.has(id)) n++;
    return n;
  }

  /** Mark one as found. Returns true the first time. */
  discover(id) {
    if (this.suspended) return false; // a film is playing: what she does on screen isn't the visitor's find
    if (!this.items.has(id) || this.found.has(id)) return false;
    this.found.add(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.found]));
    } catch {
      /* not saved, still counted this visit */
    }
    this.onChange?.(this.count, this.total, this.items.get(id));
    return true;
  }
}
