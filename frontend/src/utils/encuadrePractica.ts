import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type AvisoEncuadre = 'LUZ' | 'PERSONAS' | null;

export function proyectarEnVisor(punto: NormalizedLandmark, video: HTMLVideoElement) {
  const { clientWidth: ancho, clientHeight: alto, videoWidth, videoHeight } = video;
  if (!ancho || !alto || !videoWidth || !videoHeight) return null;
  const escala = Math.max(ancho / videoWidth, alto / videoHeight);
  return {
    x: ancho / 2 - (punto.x - 0.5) * videoWidth * escala,
    y: alto / 2 + (punto.y - 0.5) * videoHeight * escala,
  };
}

export function manoEnZonaGuia(mano: NormalizedLandmark[], video: HTMLVideoElement): boolean {
  const centro = proyectarEnVisor(mano[9], video);
  if (!centro) return false;
  // Corresponde al marco .guia-esquinas, centrado al 54 % del alto del visor.
  const semiancho = Math.min(video.clientWidth * 0.62, 280) / 2;
  return Math.abs(centro.x - video.clientWidth / 2) <= semiancho &&
    Math.abs(centro.y - video.clientHeight * 0.54) <= semiancho * 1.05;
}

export function hayPocaLuz(imagen: ImageData): boolean {
  const { data, width, height } = imagen;
  let sumaCentro = 0;
  let sumaExterior = 0;
  let pixelesCentro = 0;
  let pixelesOscuros = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      const luminancia = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (x >= width / 4 && x < width * 3 / 4 && y >= height / 4 && y < height * 3 / 4) {
        sumaCentro += luminancia;
        pixelesCentro++;
        if (luminancia < 55) pixelesOscuros++;
      } else {
        sumaExterior += luminancia;
      }
    }
  }
  const centro = sumaCentro / pixelesCentro;
  const exterior = sumaExterior / (width * height - pixelesCentro);
  return centro < 42 || (pixelesOscuros / pixelesCentro > 0.6 && exterior - centro > 65);
}

export function crearEstabilizadorEncuadre() {
  let aviso: AvisoEncuadre = null;
  let anterior: AvisoEncuadre = null;
  let coincidencias = 0;
  return (candidato: AvisoEncuadre) => {
    coincidencias = candidato === anterior ? coincidencias + 1 : 1;
    anterior = candidato;
    if (coincidencias >= 2) aviso = candidato;
    return aviso;
  };
}
