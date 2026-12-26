import { describe, expect, it } from 'vitest'
import { resolveFallbackModelUrl, MODEL_3D_PRESETS } from './Model3DExtension'

describe('3D model presets', () => {
  it('includes procedural sun and galaxy presets with 2D GLB fallbacks', () => {
    expect(MODEL_3D_PRESETS.map((p) => p.src)).toContain('procedural:sun')
    expect(MODEL_3D_PRESETS.map((p) => p.src)).toContain('procedural:galaxy')
    expect(resolveFallbackModelUrl('procedural:sun')).toEqual({
      url: '/models-3d/sun-hd.glb',
      extraPitchDeg: 0,
      isSun: true,
    })
    expect(resolveFallbackModelUrl('procedural:galaxy')).toEqual({
      url: '/models-3d/milky_way_galaxy.glb',
      extraPitchDeg: 90,
      isSun: false,
    })
    expect(resolveFallbackModelUrl('/models-3d/mercury.glb')).toEqual({
      url: '/models-3d/mercury.glb',
      extraPitchDeg: 0,
      isSun: false,
    })
  })
})
