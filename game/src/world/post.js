import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, NoiseEffect, BlendFunction, HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export function makePost(renderer, scene, camera, quality = 'high') {
  const c = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: quality === 'high' ? 4 : 0 });
  c.addPass(new RenderPass(scene, camera));
  let ao = null;
  if (quality !== 'low') {
    ao = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
    Object.assign(ao.configuration, { aoRadius: 2.2, distanceFalloff: 1, intensity: 2.6, halfRes: true, depthAwareUpsampling: true, gammaCorrection: false });
    ao.setQualityMode(quality === 'high' ? 'Medium' : 'Low'); c.addPass(ao);
  }
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.3, intensity: 0.55, radius: 0.72 });
  const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false }); grain.blendMode.opacity.value = 0.03;
  c.addPass(new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new HueSaturationEffect({ saturation: 0.16 }), new BrightnessContrastEffect({ contrast: 0.13, brightness: 0.0 }), new VignetteEffect({ darkness: 0.38, offset: 0.28 })));
  c.addPass(new EffectPass(camera, new SMAAEffect(), grain));
  return { composer: c, ao, bloom };
}
