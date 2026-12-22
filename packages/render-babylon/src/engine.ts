/**
 * Creates the Babylon engine: WebGL2 by default, WebGPU on request (`?renderer=webgpu`) with a recorded reason when it
 * has to fall back. WebGPU is a lazy chunk so the WebGL path does not pay for it.
 */
import { Engine } from '@babylonjs/core/Engines/engine.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';

export type Backend = 'webgl2' | 'webgpu';
export type BackendWish = 'auto' | 'webgl' | 'webgpu';

export interface EngineChoice {
  engine: AbstractEngine;
  backend: Backend;
  /** Why the wished-for backend was not used, or null. */
  fallbackReason: string | null;
}

/** Reads `?renderer=webgl|webgpu` from a query string; anything else is `auto`. */
export function wishFromQuery(search: string): BackendWish {
  const v = new URLSearchParams(search).get('renderer');
  return v === 'webgl' || v === 'webgpu' ? v : 'auto';
}

function webgl(canvas: HTMLCanvasElement): Engine {
  return new Engine(canvas, true, { antialias: false, stencil: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }, true);
}

async function webgpu(canvas: HTMLCanvasElement): Promise<AbstractEngine> {
  const { WebGPUEngine } = await import('@babylonjs/core/Engines/webgpuEngine.js');
  await import('@babylonjs/core/Engines/WebGPU/Extensions/index.js');
  if (!(await WebGPUEngine.IsSupportedAsync)) throw new Error('WebGPU is not available in this browser');
  const e = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true, setMaximumLimits: true });
  await e.initAsync();
  return e;
}

export async function createEngine(canvas: HTMLCanvasElement, wish: BackendWish = 'auto'): Promise<EngineChoice> {
  if (wish === 'webgpu') {
    try {
      return { engine: await webgpu(canvas), backend: 'webgpu', fallbackReason: null };
    } catch (e) {
      return { engine: webgl(canvas), backend: 'webgl2', fallbackReason: e instanceof Error ? e.message : String(e) };
    }
  }
  return { engine: webgl(canvas), backend: 'webgl2', fallbackReason: null };
}
