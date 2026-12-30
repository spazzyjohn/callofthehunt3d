export interface DeviceProfile {
  isMobile: boolean;
  isLowMemory: boolean;
  isLowEnd: boolean;
  isSoftwareGl: boolean;
  maxDpr: number;
  textureScale: number;
  terrainSegs: number;
  waterSegs: number;
  recommendedDrawDist: number;
}

export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function detectDeviceProfile(isSoftwareGl: boolean): DeviceProfile {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const coarsePointer =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)').matches) &&
    window.innerWidth <= 1180;
  const isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || coarsePointer;

  const navAny = (typeof navigator !== 'undefined' ? navigator : {}) as {
    deviceMemory?: number;
    hardwareConcurrency?: number;
  };
  const memGb = navAny.deviceMemory ?? (isMobile ? 4 : 8);
  const cores = navAny.hardwareConcurrency ?? (isMobile ? 4 : 8);

  const isLowMemory = memGb <= 3 || (isMobile && memGb <= 4 && cores <= 4);
  const isLowEnd = isSoftwareGl || isLowMemory || (isMobile && cores <= 4);

  return {
    isMobile,
    isLowMemory,
    isLowEnd,
    isSoftwareGl,
    maxDpr: isSoftwareGl ? 1.0 : isLowEnd ? 1.0 : isMobile ? 1.15 : 1.25,
    textureScale: isLowEnd ? 0.5 : isMobile ? 0.75 : 1.0,
    terrainSegs: isLowEnd ? 128 : isMobile ? 168 : 210,
    waterSegs: isLowEnd ? 48 : isMobile ? 64 : 88,
    recommendedDrawDist: isLowEnd ? 115 : isMobile ? 145 : 195,
  };
}
