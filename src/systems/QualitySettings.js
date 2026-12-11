// Graphics quality: three presets, remembered in this browser.
//
//   High         the full picture: up to 1.5 render pixels per screen pixel, the ice reflection
//                every frame at half resolution, 4096 px moon shadows, 4x multisampling
//   Balanced     the same look at a lower cost: up to 1.25 pixels, the reflection every other frame
//                (it is blurred and the scene behind it is mostly still), 2048 px moon shadows
//   Performance  for older or integrated graphics: 1 pixel, the reflection every other frame at a
//                third of the resolution, 2048 px shadows, 2x multisampling
//
// Whatever the preset, the adaptive resolution still steps down by a quarter when frames stay slow
// and back up (to the preset's ceiling) when they are quick again. Savings that change nothing on
// screen apply to every preset (see IceRink.setupReflectionPass and ChristmasVillage.frame).
const KEY = 'frost-fable-quality';

export const PRESETS = {
  high: { label: 'High', maxPixelRatio: 1.5, reflectEvery: 1, reflectScale: 0.5, shadowSize: 4096, samples: 4 },
  balanced: { label: 'Balanced', maxPixelRatio: 1.25, reflectEvery: 2, reflectScale: 0.5, shadowSize: 2048, samples: 4 },
  performance: { label: 'Performance', maxPixelRatio: 1.0, reflectEvery: 2, reflectScale: 0.34, shadowSize: 2048, samples: 2 },
};

export function savedQuality() {
  try {
    const q = localStorage.getItem(KEY);
    if (q && PRESETS[q]) return q;
  } catch {
    /* default */
  }
  return 'high';
}

/** Apply a preset to the running village (and remember it). */
export function applyQuality(app, name) {
  const p = PRESETS[name] ?? PRESETS.high;
  app.qualityName = PRESETS[name] ? name : 'high';
  try {
    localStorage.setItem(KEY, app.qualityName);
  } catch {
    /* this visit only */
  }
  // resolution ceiling (the adaptive step works under it)
  const max = Math.min(window.devicePixelRatio || 1, p.maxPixelRatio);
  app.quality = { ema: 1 / 60, slow: 0, quick: 0, max };
  if (app.renderer.getPixelRatio() !== max) app.renderer.setPixelRatio(max);
  // the ice reflection
  if (app.rink) {
    app.rink.reflectEvery = p.reflectEvery;
    app.reflectScale = p.reflectScale;
  }
  // moon shadows
  const moon = app.lighting?.moon;
  if (moon && moon.shadow.mapSize.x !== p.shadowSize) {
    moon.shadow.mapSize.set(p.shadowSize, p.shadowSize);
    moon.shadow.map?.dispose();
    moon.shadow.map = null;
    moon.shadow.needsUpdate = true;
  }
  // multisampling of the main render
  app.post?.setSamples(p.samples);
  app.onResize();
  return app.qualityName;
}
