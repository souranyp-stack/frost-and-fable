// Fog that thins with height. The scene's FogExp2 is kept for everything near the ground (the
// village looks as before: nothing there is more than about 12 m up), but above 12 m its density
// falls off with a 70 m scale height, and beyond 250 m a light haze is added at every height. Distant peaks then rise clear of misty valleys instead of
// fading out with everything else at the same distance. The mountains' own shader
// (AlpineRange) uses the same formula so the land and the mountains meet without a seam.
import * as THREE from 'three';

let installed = false;

export function installHeightFog() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = /* glsl */ `
    #ifdef USE_FOG
      varying float vFogDepth;
      varying float vFogWorldY;
    #endif
  `;
  C.fog_vertex = /* glsl */ `
    #ifdef USE_FOG
      vFogDepth = - mvPosition.z;
      // world height: the view-space position turned back into the world (rotation only)
      vFogWorldY = cameraPosition.y + ( transpose( mat3( viewMatrix ) ) * mvPosition.xyz ).y;
    #endif
  `;
  C.fog_pars_fragment = /* glsl */ `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      varying float vFogDepth;
      varying float vFogWorldY;
      #ifdef FOG_EXP2
        uniform float fogDensity;
      #else
        uniform float fogNear;
        uniform float fogFar;
      #endif
    #endif
  `;
  C.fog_fragment = /* glsl */ `
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogDensityH = fogDensity * exp( - max( vFogWorldY - 12.0, 0.0 ) / 70.0 );
        float fogFactor = 1.0 - exp( - fogDensityH * fogDensityH * vFogDepth * vFogDepth );
        // and a gentle haze with distance beyond 250 m, at every height (aerial perspective)
        fogFactor = 1.0 - ( 1.0 - fogFactor ) * exp( - max( vFogDepth - 250.0, 0.0 ) * 0.0006 );
      #else
        float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
      #endif
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    #endif
  `;
}
