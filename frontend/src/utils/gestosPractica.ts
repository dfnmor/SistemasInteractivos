import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { extraerCaracteristicasMano } from './lsmClassifier';
import { proyectarEnVisor } from './encuadrePractica';

export type GestoPractica = 'REINTENTAR' | 'SIGUIENTE';

export const TIEMPO_GESTO_MS = 2000;
const MAXIMO_ENTRE_CUADROS_MS = 350;

export function reconocerGesto(
  manos: NormalizedLandmark[][],
  video: HTMLVideoElement
): GestoPractica | null {
  if (manos.length !== 1 || !video.clientWidth || !video.clientHeight) return null;

  const mano = manos[0];
  const dedos = extraerCaracteristicasMano(mano);
  const dedosLargos = [dedos.indiceExt, dedos.medioExt, dedos.anularExt, dedos.meniqueExt];

  const centro = proyectarEnVisor(mano[9], video);
  if (!centro) return null;
  const x = centro.x / video.clientWidth;
  const y = centro.y / video.clientHeight;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;

  if (x < 0 || x > 1 || y < 0 || y > 1) return null;

  if (
    x <= 0.45 && y <= 0.45 &&
    dedos.pulgarExt >= 0.55 && dedosLargos.every((extension) => extension >= 0.70)
  ) {
    return 'REINTENTAR';
  }

  const subidaPulgar = mano[2].y - mano[4].y;
  if (
    dedosLargos.every((extension) => extension <= 0.35) &&
    mano[4].y < Math.min(mano[6].y, mano[10].y) &&
    subidaPulgar > Math.max(0.02, Math.abs(mano[4].x - mano[2].x))
  ) {
    return 'SIGUIENTE';
  }

  return null;
}

export function crearSeguimientoGesto() {
  let vioPosturaNeutra = false;
  let comando: GestoPractica | null = null;
  let inicio = 0;
  let ultimaMuestra = 0;

  return (candidato: GestoPractica | null, ahora: number) => {
    if (!candidato) {
      vioPosturaNeutra = true;
      comando = null;
      return { comando: null, progreso: 0 };
    }
    if (!vioPosturaNeutra) return { comando: null, progreso: 0 };

    if (comando !== candidato || ahora - ultimaMuestra > MAXIMO_ENTRE_CUADROS_MS) {
      comando = candidato;
      inicio = ahora;
    }
    ultimaMuestra = ahora;
    const progreso = Math.min(100, Math.floor((ahora - inicio) / TIEMPO_GESTO_MS * 10) * 10);
    if (progreso === 100) vioPosturaNeutra = false;
    return { comando, progreso };
  };
}
