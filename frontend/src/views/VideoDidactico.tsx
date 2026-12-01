import type { ReglaSenaLSM } from '../utils/lsmClassifier';

interface VideoDidacticoProps {
  src: string;
  titulo: string;
  muted?: boolean;
}

export function VideoDidactico({ src, titulo, muted = false }: VideoDidacticoProps) {
  return (
    <video
      className="video-didactico"
      src={src}
      aria-label={titulo}
      controls
      playsInline
      muted={muted}
      preload="metadata"
    />
  );
}

export function tieneVideoSena(regla: ReglaSenaLSM) {
  return Boolean(regla.videoMp4 || regla.youtubeId);
}

export function VideoSena({ regla }: { regla: ReglaSenaLSM }) {
  const titulo = `Video LSM de ${regla.palabra}`;
  return (
    <figure className="video-sena">
      {regla.videoMp4 ? (
        <VideoDidactico src={regla.videoMp4} titulo={titulo} muted />
      ) : (
        <iframe
          className="video-sena-externo"
          src={`https://www.youtube-nocookie.com/embed/${regla.youtubeId}?rel=0`}
          title={titulo}
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      )}
      <figcaption>
        <a href={regla.fuenteUrl} target="_blank" rel="noreferrer">
          {regla.videoMp4 ? 'Diccionario DIELSEME (SEP) · Aulex' : 'Fuente del video'}
        </a>
      </figcaption>
    </figure>
  );
}

export function videoArticulacion(palabra: string): string | undefined {
  const nombre = palabra.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const disponibles = ['ma-ma', 'pa-pa', 'a-mor', 'ca-sa', 'so-pa', 'a-gua', 'es-tre-lla', 'son-ri-sa', 'a-mi-gos'];
  return disponibles.includes(nombre) ? `/videos/articulacion/${nombre}.mp4` : undefined;
}
