import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { FaceDetector, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { PerfilNino, Cuento, VistaActiva } from '../types/meexuu';
import {
  obtenerReglaSenaLSM,
  evaluarManoContraSena,
} from '../utils/lsmClassifier';
import { crearSeguimientoGesto, reconocerGesto } from '../utils/gestosPractica';
import type { GestoPractica } from '../utils/gestosPractica';
import { crearEstabilizadorEncuadre, hayPocaLuz, manoEnZonaGuia } from '../utils/encuadrePractica';
import type { AvisoEncuadre } from '../utils/encuadrePractica';
import {
  borrarBorradorIntento,
  guardarBorradorIntento,
  leerBorradorIntento,
} from '../services/practicaLocal';
import type { BorradorIntento } from '../services/practicaLocal';
import { useConexion, useRecursosSinConexion } from '../utils/conexion';
import { ReferenciaSena } from './ReferenciaSena';
import { tieneVideoSena, VideoSena } from './VideoDidactico';

/* =============================================================================
 * MÓDULO 1 — SESIÓN DE SEÑAS (/practica-v2)
 * Con Clasificador Real de Señas LSM sobre MediaPipe HandLandmarker (21 puntos 3D)
 * y Videos Oficiales de Referencia de WikiSigns.org (https://www.wikisigns.org/list/es/lsm)
 * ============================================================================= */

interface ModuloLSMViewProps {
  perfilActivo: PerfilNino;
  cuentos: Cuento[];
  senaInicial?: { palabra: string; idEjercicio: number; idCuento?: number };
  modoDemo?: boolean;
  pausaSensorialActiva: boolean;
  onToggleDemo?: () => void;
  onRegistrarIntento: (
    idEjercicio: number,
    precision: number,
    claveCliente: string
  ) => Promise<{
    titulo: string;
    mensaje: string;
    icono: string;
    cuento_completado?: boolean;
    aviso?: string;
    puntos_otorgados?: number;
  }>;
  onCambiarSena: (idEjercicio: number, direccion: -1 | 1) => void;
  onNavigate: (vista: VistaActiva, path?: string) => void;
}

const ICONO_POR_SENA: Record<string, string> = {
  HOLA: '👋',
  ADIÓS: '👋',
  LUNA: '🌙',
  CONEJO: '🐰',
  GATO: '🐱',
  MAMÁ: '👩',
  PAPÁ: '👨',
  CASA: '🏠',
  AMIGO: '🤝',
  ÁRBOL: '🌳',
  PERRO: '🐕',
  PELOTA: '⚽',
  'BUENOS DÍAS': '🌅',
  LIBRO: '📖',
  GRACIAS: '🙏',
  FAMILIA: '👨‍👩‍👧',
  COMER: '🍎',
  FELIZ: '😊',
};

const IMAGEN_POR_SENA: Record<string, string> = {
  HOLA: '/hola.png',
  LUNA: '/luna.png',
  CONEJO: '/conejo.jpeg',
  MAMÁ: '/mam%C3%A1.jpeg',
  PAPÁ: '/pap%C3%A1.jpeg',
};

interface EjercicioLSMItem {
  id_ejercicio: number;
  id_cuento: number;
  titulo_cuento: string;
  palabra_o_sena: string;
  orden_en_cuento: number;
  imagen_sena: string | null;
  aprobada: boolean;
}

const EJERCICIOS_LSM_RESPALDO: EjercicioLSMItem[] = [
  { id_ejercicio: 1, id_cuento: 1, titulo_cuento: 'El Conejito y la Luna', palabra_o_sena: 'HOLA', orden_en_cuento: 1, imagen_sena: '/hola.png', aprobada: false },
  { id_ejercicio: 2, id_cuento: 1, titulo_cuento: 'El Conejito y la Luna', palabra_o_sena: 'LUNA', orden_en_cuento: 2, imagen_sena: '/luna.png', aprobada: false },
  { id_ejercicio: 3, id_cuento: 1, titulo_cuento: 'El Conejito y la Luna', palabra_o_sena: 'CONEJO', orden_en_cuento: 3, imagen_sena: '/conejo.jpeg', aprobada: false },
  { id_ejercicio: 4, id_cuento: 2, titulo_cuento: 'Mis Primeros Saludos', palabra_o_sena: 'MAMÁ', orden_en_cuento: 1, imagen_sena: '/mam%C3%A1.jpeg', aprobada: false },
  { id_ejercicio: 5, id_cuento: 2, titulo_cuento: 'Mis Primeros Saludos', palabra_o_sena: 'PAPÁ', orden_en_cuento: 2, imagen_sena: '/pap%C3%A1.jpeg', aprobada: false },
  { id_ejercicio: 6, id_cuento: 2, titulo_cuento: 'Mis Primeros Saludos', palabra_o_sena: 'ADIÓS', orden_en_cuento: 3, imagen_sena: null, aprobada: false },
  { id_ejercicio: 10, id_cuento: 4, titulo_cuento: 'El Gato Mimoso en Casa', palabra_o_sena: 'GATO', orden_en_cuento: 1, imagen_sena: null, aprobada: false },
  { id_ejercicio: 11, id_cuento: 4, titulo_cuento: 'El Gato Mimoso en Casa', palabra_o_sena: 'CASA', orden_en_cuento: 2, imagen_sena: null, aprobada: false },
  { id_ejercicio: 12, id_cuento: 4, titulo_cuento: 'El Gato Mimoso en Casa', palabra_o_sena: 'AMIGO', orden_en_cuento: 3, imagen_sena: null, aprobada: false },
  { id_ejercicio: 13, id_cuento: 5, titulo_cuento: 'Colores en el Parque', palabra_o_sena: 'ÁRBOL', orden_en_cuento: 1, imagen_sena: null, aprobada: false },
  { id_ejercicio: 14, id_cuento: 5, titulo_cuento: 'Colores en el Parque', palabra_o_sena: 'PERRO', orden_en_cuento: 2, imagen_sena: null, aprobada: false },
  { id_ejercicio: 15, id_cuento: 5, titulo_cuento: 'Colores en el Parque', palabra_o_sena: 'PELOTA', orden_en_cuento: 3, imagen_sena: null, aprobada: false },
  { id_ejercicio: 19, id_cuento: 7, titulo_cuento: 'La Escuela de los Amigos', palabra_o_sena: 'BUENOS DÍAS', orden_en_cuento: 1, imagen_sena: null, aprobada: false },
  { id_ejercicio: 20, id_cuento: 7, titulo_cuento: 'La Escuela de los Amigos', palabra_o_sena: 'LIBRO', orden_en_cuento: 2, imagen_sena: null, aprobada: false },
  { id_ejercicio: 21, id_cuento: 7, titulo_cuento: 'La Escuela de los Amigos', palabra_o_sena: 'GRACIAS', orden_en_cuento: 3, imagen_sena: null, aprobada: false },
  { id_ejercicio: 22, id_cuento: 8, titulo_cuento: 'Un Día con mi Familia', palabra_o_sena: 'FAMILIA', orden_en_cuento: 1, imagen_sena: null, aprobada: false },
  { id_ejercicio: 23, id_cuento: 8, titulo_cuento: 'Un Día con mi Familia', palabra_o_sena: 'COMER', orden_en_cuento: 2, imagen_sena: null, aprobada: false },
  { id_ejercicio: 24, id_cuento: 8, titulo_cuento: 'Un Día con mi Familia', palabra_o_sena: 'FELIZ', orden_en_cuento: 3, imagen_sena: null, aprobada: false },
];

const PASOS_PREPARACION = [
  { icono: '🖐️', texto: 'Prepara tus manos' },
  { icono: '👀', texto: 'Mira las esquinas guía' },
  { icono: '✨', texto: '¡Listo para empezar!' },
];

const MAX_INTENTOS = 3;
const TIEMPO_AUTOAVANCE_MS = 4000;

type ManosDetectadas = ReturnType<HandLandmarker['detectForVideo']>['landmarks'];
type ProgresoGesto = { comando: GestoPractica | null; progreso: number };

type Fase = 'REFERENCIA' | 'PREPARACION' | 'CAMARA' | 'ERROR_CAMARA' | 'GUIA';

function IndicadorGesto({ icono, etiqueta, progreso }: {
  icono: string;
  etiqueta: string;
  progreso: number;
}) {
  return (
    <div className="indicador-gesto">
      <span className="anillo-gesto" aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <circle className="anillo-gesto-fondo" cx="24" cy="24" r="20" />
          <circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={`${progreso} 100`} />
        </svg>
        <span>{icono}</span>
      </span>
      <span>{etiqueta}</span>
    </div>
  );
}

function mensajeErrorCamara(error: unknown): string {
  const nombre = error instanceof Error ? error.name : '';
  switch (nombre) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'El permiso de cámara está bloqueado. Abre los permisos del sitio en el navegador, permite la cámara y vuelve a intentar.';
    case 'NotFoundError':
      return 'No encontramos una cámara. Conecta una cámara o usa la guía visual.';
    case 'NotReadableError':
    case 'AbortError':
      return 'La cámara no está disponible. Cierra otras aplicaciones que puedan estar usándola y vuelve a intentar.';
    default:
      return 'No pudimos encender la cámara. Revisa la conexión o usa la guía visual.';
  }
}
type Resultado = 'EXITO_INICIAL' | 'EXITO' | 'CASI';

export const ModuloLSMView: React.FC<ModuloLSMViewProps> = ({
  perfilActivo,
  pausaSensorialActiva,
  cuentos,
  senaInicial,
  modoDemo = false,
  onToggleDemo,
  onRegistrarIntento,
  onNavigate,
}) => {
  const enLinea = useConexion();
  const recursosSinConexion = useRecursosSinConexion();
  const esNoLector = perfilActivo.nivel_lectura === 'NO_LECTOR';

  const todosEjerciciosLSM = useMemo<EjercicioLSMItem[]>(() => {
    const desdeApi = cuentos
      .filter((c) => c.tipo === 'LSM')
      .flatMap((c) =>
        (c.ejercicios || [])
          .slice()
          .sort((a, b) => a.orden_en_cuento - b.orden_en_cuento)
          .map((ej) => {
            const palabra = ej.palabra_o_sena.trim().toLocaleUpperCase('es');
            return {
              id_ejercicio: ej.id_ejercicio,
              id_cuento: c.id_cuento,
              titulo_cuento: c.titulo,
              palabra_o_sena: palabra,
              orden_en_cuento: ej.orden_en_cuento,
              imagen_sena: ej.imagen_sena || IMAGEN_POR_SENA[palabra] || null,
              aprobada: Boolean(ej.aprobada),
            };
          })
      );
    return desdeApi.length > 0 ? desdeApi : EJERCICIOS_LSM_RESPALDO;
  }, [cuentos]);

  const [idEjercicioSeleccionado, setIdEjercicioSeleccionado] = useState<number>(
    senaInicial?.idEjercicio ?? 1
  );

  useEffect(() => {
    if (senaInicial?.idEjercicio) {
      setIdEjercicioSeleccionado(senaInicial.idEjercicio);
    }
  }, [senaInicial?.idEjercicio]);

  const senaActual = useMemo(() => {
    const elegido =
      todosEjerciciosLSM.find((e) => e.id_ejercicio === idEjercicioSeleccionado) ||
      todosEjerciciosLSM[0];
    return {
      id_ejercicio: elegido.id_ejercicio,
      id_cuento: elegido.id_cuento,
      titulo_cuento: elegido.titulo_cuento,
      palabra: elegido.palabra_o_sena,
      imagen_sena: elegido.imagen_sena,
      aprobada: elegido.aprobada,
    };
  }, [todosEjerciciosLSM, idEjercicioSeleccionado]);

  const reglaLSM = useMemo(
    () => obtenerReglaSenaLSM(senaActual.palabra),
    [senaActual.palabra]
  );
  const categoria = reglaLSM.categoria;
  const iconoSena = ICONO_POR_SENA[senaActual.palabra] || '✋';

  const [videoSolicitado, setVerVideoWikisigns] = useState(false);
  const verVideoWikisigns = enLinea && videoSolicitado;
  const [borradorPendiente, setBorradorPendiente] = useState(
    () => leerBorradorIntento(perfilActivo.id_perfil)
  );
  const borradorActivoRef = useRef<BorradorIntento | null>(null);
  const idEjercicioRef = useRef(senaActual.id_ejercicio);
  const [intentoInterrumpido, setIntentoInterrumpido] = useState(false);
  const [avisoEncuadre, setAvisoEncuadre] = useState<AvisoEncuadre>(null);
  const [manoFueraDeGuia, setManoFueraDeGuia] = useState(false);
  const [puntosOtorgados, setPuntosOtorgados] = useState<number>();
  const [fase, setFase] = useState<Fase>('REFERENCIA');
  const [cuentaReferencia, setCuentaReferencia] = useState(5);
  const [referenciaPausada, setReferenciaPausada] = useState(false);
  const [pasoPreparacion, setPasoPreparacion] = useState(0);
  const [preparacionPausada, setPreparacionPausada] = useState(false);
  const [videoReal, setVideoReal] = useState(false);
  const [videoEnReproduccion, setVideoEnReproduccion] = useState(false);
  const [modeloListo, setModeloListo] = useState(false);
  const [errorCamara, setErrorCamara] = useState('');
  const solicitudCamaraRef = useRef(0);
  const solicitandoCamaraRef = useRef(false);
  const [ninoDetectado, setNinoDetectado] = useState(true);

  const [referencia, setReferencia] = useState<'OCULTA' | 'NORMAL' | 'LENTA'>(
    'OCULTA'
  );
  const [intentosFallidos, setIntentosFallidos] = useState(0);
  const [analizando, setAnalizando] = useState(false);
  const [resultado, setResultado] = useState<Resultado>('EXITO_INICIAL');
  const [precision, setPrecision] = useState<number>(88);
  const [precisionEnVivo, setPrecisionEnVivo] = useState<number>(0);
  const [pistaEnVivo, setPistaEnVivo] = useState<string>(
    reglaLSM.instruccionCorta
  );
  const [senaDetectadaEnVivo, setSenaDetectadaEnVivo] =
    useState<string>('NINGUNA');
  const [manosDetectadas, setManosDetectadas] = useState(false);
  const [cuenta, setCuenta] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mostrarResultado, setMostrarResultado] = useState(false);
  const [cuentoCompletado, setCuentoCompletado] = useState(false);
  const [errorIntento, setErrorIntento] = useState<string | null>(null);
  const [avisoIntento, setAvisoIntento] = useState<string | null>(null);
  const [ultimoIntentoAprobado, setUltimoIntentoAprobado] = useState(false);
  const [pausaPractica, setPausaPractica] = useState(false);
  const [paginaOculta, setPaginaOculta] = useState(() => document.hidden);
  const [autoavanceActivo, setAutoavanceActivo] = useState(false);
  const [pausaAutoavance, setPausaAutoavance] = useState(false);
  const [segundosAutoavance, setSegundosAutoavance] = useState(4);
  const [progresoGesto, setProgresoGesto] = useState<ProgresoGesto | null>(null);
  const [esperandoManoNueva, setEsperandoManoNueva] = useState(false);
  const restanteAutoavanceRef = useRef(TIEMPO_AUTOAVANCE_MS);
  const procesarGestoRef = useRef<((manos: ManosDetectadas, video: HTMLVideoElement, ahora: number) => boolean) | null>(null);
  const esperarRetirarManoRef = useRef(false);

  const practicaPausada = pausaPractica || pausaSensorialActiva || paginaOculta;

  useEffect(() => {
    const onVisibilityChange = () => setPaginaOculta(document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const pausaDeteccionRef = useRef(practicaPausada);
  useEffect(() => {
    pausaDeteccionRef.current = practicaPausada;
  }, [practicaPausada]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const capturaActivaRef = useRef(false);
  const manoPresenteRef = useRef(false);
  const guardandoRef = useRef(false);
  const intentoFinalizadoRef = useRef(false);
  const muestrasPrecisionRef = useRef<number[]>([]);
  const precisionEnVivoRef = useRef<number>(0);
  const palabraObjetivoRef = useRef<string>(senaActual.palabra);

  useEffect(() => {
    idEjercicioRef.current = senaActual.id_ejercicio;
    palabraObjetivoRef.current = senaActual.palabra;
    setPistaEnVivo(obtenerReglaSenaLSM(senaActual.palabra).instruccionCorta);
  }, [senaActual.palabra]);

  const visualSena = (pequena = false, lenta = false) => {
    if (!pequena && verVideoWikisigns && tieneVideoSena(reglaLSM)) {
      return <VideoSena regla={reglaLSM} />;
    }

    return (
      <div className={lenta ? 'demostracion-lenta-local' : undefined}>
        <ReferenciaSena regla={reglaLSM} imagen={senaActual.imagen_sena} compacta={pequena} />
      </div>
    );
  };

  const detenerCamara = useCallback(() => {
    solicitudCamaraRef.current += 1;
    solicitandoCamaraRef.current = false;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => detenerCamara, [detenerCamara]);

  const suspenderCaptura = useCallback(() => {
    if (!capturaActivaRef.current) return;
    capturaActivaRef.current = false;
    muestrasPrecisionRef.current = [];
    precisionEnVivoRef.current = 0;
    setPrecisionEnVivo(0);
    setCuenta(null);
    setIntentoInterrumpido(Boolean(borradorActivoRef.current));
  }, []);

  const limpiarCaptura = useCallback(() => {
    suspenderCaptura();
    setAvisoEncuadre(null);
    setManoFueraDeGuia(false);
    detenerCamara();
    capturaActivaRef.current = false;
    manoPresenteRef.current = false;
    muestrasPrecisionRef.current = [];
    precisionEnVivoRef.current = 0;
    setPrecisionEnVivo(0);
    setManosDetectadas(false);
    setCuenta(null);
    setVideoReal(false);
    setVideoEnReproduccion(false);
    setModeloListo(false);
    esperarRetirarManoRef.current = false;
    setEsperandoManoNueva(false);
    setMostrarResultado(false);
    setUltimoIntentoAprobado(false);
    intentoFinalizadoRef.current = false;
    setReferencia('OCULTA');
  }, [detenerCamara, suspenderCaptura]);

  const mostrarErrorCamara = useCallback((mensaje: string) => {
    limpiarCaptura();
    setErrorCamara(mensaje);
    setFase('ERROR_CAMARA');
  }, [limpiarCaptura]);

  const abrirGuia = () => {
    limpiarCaptura();
    setVerVideoWikisigns(false);
    setFase('GUIA');
  };

  const registrarIntento = useCallback(
    async (valor: number) => {
      if (guardandoRef.current) return;
      const inicio = Date.now();
      intentoFinalizadoRef.current = true;
      setGuardando(true);
      guardandoRef.current = true;
      setAnalizando(true);
      setReferencia('OCULTA');
      setMostrarResultado(false);
      setUltimoIntentoAprobado(false);
      setErrorIntento(null);
      setAvisoIntento(null);
      try {
        const borrador = borradorActivoRef.current;
        const clave = borrador?.idEjercicio === senaActual.id_ejercicio
          ? borrador.clave
          : crypto.randomUUID();
        const resultadoGuardado = await onRegistrarIntento(senaActual.id_ejercicio, valor, clave);
        borradorActivoRef.current = null;
        setIntentoInterrumpido(false);
        setPuntosOtorgados(resultadoGuardado.puntos_otorgados);
        const esperaRestante = 800 - (Date.now() - inicio);
        if (esperaRestante > 0) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, esperaRestante)
          );
        }

        const aprobado = valor > 60;
        setPrecision(valor);
        setResultado(aprobado ? 'EXITO' : 'CASI');
        restanteAutoavanceRef.current = TIEMPO_AUTOAVANCE_MS;
        setSegundosAutoavance(4);
        setPausaAutoavance(false);
        setUltimoIntentoAprobado(aprobado);
        setIntentosFallidos((actuales) =>
          aprobado ? 0 : actuales >= MAX_INTENTOS ? 1 : actuales + 1
        );
        setCuentoCompletado(Boolean(resultadoGuardado.cuento_completado));
        setAvisoIntento(resultadoGuardado.aviso || null);
        setMostrarResultado(true);
        if (!aprobado) {
          setReferencia('LENTA');
        }
      } catch (error) {
        intentoFinalizadoRef.current = false;
        setErrorIntento(
          error instanceof Error
            ? error.message
            : 'No se pudo guardar el resultado. Intenta de nuevo.'
        );
      } finally {
        setGuardando(false);
        guardandoRef.current = false;
        setAnalizando(false);
      }
    },
    [onRegistrarIntento, senaActual.id_ejercicio]
  );

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (fase !== 'CAMARA' || !videoReal || !video || !stream) return;
    video.srcObject = stream;
    video.muted = true;
    void video.play().catch(() => {
      if (streamRef.current === stream) {
        mostrarErrorCamara('No pudimos iniciar la imagen de la cámara. Vuelve a intentar o usa la guía visual.');
      }
    });
  }, [fase, videoReal, mostrarErrorCamara]);

  // Detección y Clasificación Geométrica en Tiempo Real con MediaPipe HandLandmarker
  useEffect(() => {
    let activo = true;
    let frame = 0;
    let ultimo = -1;
    let frameCounter = 0;
    let prevWristX: number | null = null;
    let prevWristY: number | null = null;
    let movimientoSuavizado = 0;
    let detectorRostros: FaceDetector | null = null;
    let ultimaRevision = -Infinity;
    let avisoActual: AvisoEncuadre = null;
    const estabilizarAviso = crearEstabilizadorEncuadre();
    const muestraLuz = document.createElement('canvas');
    muestraLuz.width = 32;
    muestraLuz.height = 24;
    const contextoLuz = muestraLuz.getContext('2d', { willReadFrequently: true });

    const iniciar = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/vision');
        const opcionesManos = {
          baseOptions: { modelAssetPath: '/vision/hand_landmarker.task' },
          runningMode: 'VIDEO' as const,
          numHands: 3,
          minHandDetectionConfidence: 0.65,
        };
        const landmarker = await HandLandmarker.createFromOptions(vision, {
          ...opcionesManos,
          baseOptions: { ...opcionesManos.baseOptions, delegate: 'GPU' },
        }).catch(() => HandLandmarker.createFromOptions(vision, opcionesManos));
        if (!activo) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setModeloListo(true);
        void FaceDetector.createFromOptions(vision, {
          baseOptions: { modelAssetPath: '/vision/blaze_face_short_range.tflite' },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.62,
        }).then((detector) => {
          if (activo) detectorRostros = detector;
          else detector.close();
        }).catch(() => {
          // La detección de manos sigue disponible si el dispositivo no puede ejecutar ambos modelos.
        });

        const detectar = () => {
          if (!activo) return;
          frame = requestAnimationFrame(detectar);
          if (pausaDeteccionRef.current || document.hidden) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext('2d');
          if (
            video &&
            canvas &&
            ctx &&
            video.readyState >= 2 &&
            video.currentTime !== ultimo
          ) {
            ultimo = video.currentTime;
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            const ahora = performance.now();
            let manos: ManosDetectadas;
            try {
              manos = landmarker.detectForVideo(video, ahora).landmarks;
            } catch {
              mostrarErrorCamara('Se interrumpió el reconocimiento de señas. Vuelve a intentarlo o usa la guía visual.');
              return;
            }
            if (ahora - ultimaRevision >= 350) {
              ultimaRevision = ahora;
              let rostros = 0;
              if (detectorRostros) {
                try {
                  rostros = detectorRostros.detectForVideo(video, ahora).detections.length;
                } catch {
                  detectorRostros.close();
                  detectorRostros = null;
                }
              }
              let pocaLuz = false;
              if (contextoLuz) {
                contextoLuz.drawImage(video, 0, 0, muestraLuz.width, muestraLuz.height);
                pocaLuz = hayPocaLuz(contextoLuz.getImageData(0, 0, muestraLuz.width, muestraLuz.height));
              }
              const nuevoAviso = estabilizarAviso(rostros > 1 || manos.length > 2
                ? 'PERSONAS' : pocaLuz ? 'LUZ' : null);
              if (nuevoAviso !== avisoActual) {
                avisoActual = nuevoAviso;
                setAvisoEncuadre(nuevoAviso);
              }
            }

            if (avisoActual || manos.length > 2) {
              suspenderCaptura();
              manoPresenteRef.current = false;
              setManosDetectadas(false);
              setManoFueraDeGuia(false);
              return;
            }
            if (procesarGestoRef.current?.(manos, video, ahora)) return;
            const manosEnGuia = manos.filter((mano) => manoEnZonaGuia(mano, video));
            const presente = manosEnGuia.length > 0;
            setManoFueraDeGuia(!presente && manos.length > 0);
            if (manos.length === 0 && esperarRetirarManoRef.current) {
              esperarRetirarManoRef.current = false;
              setEsperandoManoNueva(false);
            }

            if (presente !== manoPresenteRef.current) {
              manoPresenteRef.current = presente;
              setManosDetectadas(presente);
              setNinoDetectado(presente);
              if (
                presente &&
                !esperarRetirarManoRef.current &&
                !capturaActivaRef.current &&
                !guardandoRef.current &&
                !intentoFinalizadoRef.current
              ) {
                const anterior = borradorActivoRef.current;
                const borrador = anterior?.idEjercicio === idEjercicioRef.current ? anterior : {
                  idEjercicio: idEjercicioRef.current,
                  clave: crypto.randomUUID(),
                  segundos: 5,
                };
                borradorActivoRef.current = borrador;
                guardarBorradorIntento(perfilActivo.id_perfil, borrador);
                capturaActivaRef.current = true;
                muestrasPrecisionRef.current = [];
                setIntentoInterrumpido(false);
                setCuenta(borrador.segundos);
              }
            }

            if (!presente) suspenderCaptura();

            if (!presente) {
              prevWristX = null;
              prevWristY = null;
              movimientoSuavizado = 0;
              precisionEnVivoRef.current = 0;
            }

            if (presente) {
              const wrist = manosEnGuia[0][0];
              if (prevWristX !== null && prevWristY !== null) {
                const delta = Math.hypot(
                  wrist.x - prevWristX,
                  wrist.y - prevWristY
                );
                movimientoSuavizado = movimientoSuavizado * 0.75 + delta * 0.25;
              }
              prevWristX = wrist.x;
              prevWristY = wrist.y;

              const evaluacion = evaluarManoContraSena(
                palabraObjetivoRef.current,
                manosEnGuia,
                movimientoSuavizado
              );

              precisionEnVivoRef.current = evaluacion.porcentajeCoincidencia;
              if (capturaActivaRef.current) {
                muestrasPrecisionRef.current.push(
                  evaluacion.porcentajeCoincidencia
                );
              }

              frameCounter += 1;
              if (frameCounter % 3 === 0) {
                setPrecisionEnVivo(evaluacion.porcentajeCoincidencia);
                setPistaEnVivo(evaluacion.pista);
                setSenaDetectadaEnVivo(evaluacion.senaReconocida);
              }

              const conexiones = HandLandmarker.HAND_CONNECTIONS;
              ctx.lineWidth = 3.5;
              ctx.strokeStyle = evaluacion.posturaCorrecta
                ? '#34D399'
                : '#FBBF24';

              for (const puntos of manos) {
                for (const { start, end } of conexiones) {
                  ctx.beginPath();
                  ctx.moveTo(
                    puntos[start].x * canvas.width,
                    puntos[start].y * canvas.height
                  );
                  ctx.lineTo(
                    puntos[end].x * canvas.width,
                    puntos[end].y * canvas.height
                  );
                  ctx.stroke();
                }

                const dedoDePunto = (idx: number): boolean => {
                  if (idx >= 1 && idx <= 4) return evaluacion.estadoDedos.pulgar;
                  if (idx >= 5 && idx <= 8) return evaluacion.estadoDedos.indice;
                  if (idx >= 9 && idx <= 12) return evaluacion.estadoDedos.medio;
                  if (idx >= 13 && idx <= 16)
                    return evaluacion.estadoDedos.anular;
                  if (idx >= 17 && idx <= 20)
                    return evaluacion.estadoDedos.menique;
                  return evaluacion.posturaCorrecta;
                };

                puntos.forEach((p, idx) => {
                  ctx.fillStyle = dedoDePunto(idx) ? '#34D399' : '#F97316';
                  ctx.beginPath();
                  ctx.arc(
                    p.x * canvas.width,
                    p.y * canvas.height,
                    5,
                    0,
                    Math.PI * 2
                  );
                  ctx.fill();
                });
              }
            }
          }
        };
        frame = requestAnimationFrame(detectar);
      } catch {
        if (activo) {
          mostrarErrorCamara('No pudimos cargar el reconocimiento de señas. Revisa tu conexión a internet o practica con la guía visual.');
        }
      }
    };

    if (fase === 'CAMARA' && videoReal) void iniciar();
    return () => {
      activo = false;
      cancelAnimationFrame(frame);
      detectorRostros?.close();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, [fase, videoReal, mostrarErrorCamara, suspenderCaptura, perfilActivo.id_perfil]);

  // Cuenta regresiva 5, 4, 3, 2, 1 que al llegar a 0 califica automáticamente sin bloquearse
  useEffect(() => {
    if (practicaPausada || cuenta === null || !capturaActivaRef.current) return;
    if (cuenta > 0) {
      const timer = window.setTimeout(() => {
        if (!capturaActivaRef.current) return;
        const restantes = cuenta - 1;
        const borrador = borradorActivoRef.current;
        if (restantes > 0 && borrador) {
          const actualizado = { ...borrador, segundos: restantes };
          borradorActivoRef.current = actualizado;
          guardarBorradorIntento(perfilActivo.id_perfil, actualizado);
        }
        setCuenta(restantes);
      }, 1000);
      return () => window.clearTimeout(timer);
    }
    capturaActivaRef.current = false;
    setCuenta(null);

    // Evaluar la postura sostenida en los últimos cuadros de la captura (sin inflar si la seña es incorrecta)
    const muestras = muestrasPrecisionRef.current.slice(-24);
    let calificacionFinal = precisionEnVivoRef.current;
    if (muestras.length > 0) {
      const promedioReciente =
        muestras.reduce((acc, v) => acc + v, 0) / muestras.length;
      calificacionFinal = Math.round(
        promedioReciente * 0.65 + precisionEnVivoRef.current * 0.35
      );
    }
    void registrarIntento(calificacionFinal);
  }, [cuenta, practicaPausada, registrarIntento, perfilActivo.id_perfil]);

  // Al cambiar de seña se reinicia el estado del intento, pero si la cámara ya estaba encendida permanece encendida
  useEffect(() => {
    setIntentosFallidos(0);
    setResultado('EXITO_INICIAL');
    setPrecision(88);
    setPrecisionEnVivo(0);
    precisionEnVivoRef.current = 0;
    setReferencia('OCULTA');
    setMostrarResultado(false);
    setCuentoCompletado(false);
    setErrorIntento(null);
    setUltimoIntentoAprobado(false);
    intentoFinalizadoRef.current = false;
    manoPresenteRef.current = false;
    capturaActivaRef.current = false;
    muestrasPrecisionRef.current = [];
    setCuenta(null);
    if (!streamRef.current && !solicitandoCamaraRef.current) {
      setFase((actual) => actual === 'GUIA' ? actual : 'REFERENCIA');
      setCuentaReferencia(5);
      setReferenciaPausada(false);
      setPasoPreparacion(0);
      setPreparacionPausada(false);
    }
  }, [senaActual.id_ejercicio]);

  const encenderCamara = useCallback(async () => {
    if (solicitandoCamaraRef.current || streamRef.current) return;
    solicitandoCamaraRef.current = true;
    const solicitud = ++solicitudCamaraRef.current;
    setFase('CAMARA');
    setErrorCamara('');
    setNinoDetectado(false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        mostrarErrorCamara('El navegador no puede acceder a la cámara. Abre la aplicación en una conexión segura o continúa con la guía visual.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 },
        audio: false,
      });
      if (solicitud !== solicitudCamaraRef.current) {
        stream.getTracks().forEach((pista) => pista.stop());
        return;
      }
      streamRef.current = stream;
      const pista = stream.getVideoTracks()[0];
      const alDesconectar = () => {
        if (streamRef.current === stream) {
          mostrarErrorCamara('La cámara se desconectó. Vuelve a conectarla o continúa con la guía visual.');
        }
      };
      if (!pista || pista.readyState === 'ended') {
        alDesconectar();
        return;
      }
      pista.addEventListener('ended', alDesconectar, { once: true });
      setVideoReal(true);
    } catch (error) {
      if (solicitud === solicitudCamaraRef.current) {
        mostrarErrorCamara(mensajeErrorCamara(error));
      }
    } finally {
      if (solicitud === solicitudCamaraRef.current) solicitandoCamaraRef.current = false;
    }
  }, [mostrarErrorCamara]);

  useEffect(() => {
    if (borradorPendiente || fase !== 'REFERENCIA' || practicaPausada || referenciaPausada || verVideoWikisigns) return;
    if (cuentaReferencia === 0) {
      setFase('PREPARACION');
      return;
    }

    const timer = window.setTimeout(
      () => setCuentaReferencia((c) => Math.max(0, c - 1)),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [borradorPendiente, fase, cuentaReferencia, practicaPausada, referenciaPausada, verVideoWikisigns]);

  useEffect(() => {
    if (fase !== 'PREPARACION' || practicaPausada || preparacionPausada) return;
    const t = setTimeout(() => {
      if (pasoPreparacion < PASOS_PREPARACION.length - 1) {
        setPasoPreparacion((p) => p + 1);
      } else {
        encenderCamara();
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [fase, pasoPreparacion, practicaPausada, preparacionPausada, encenderCamara]);

  const evaluarIntento = (valor: number) => {
    setNinoDetectado(true);
    void registrarIntento(valor);
  };

  const ejerciciosDelCuentoActual = useMemo(
    () =>
      todosEjerciciosLSM.filter((e) => e.id_cuento === senaActual.id_cuento),
    [todosEjerciciosLSM, senaActual.id_cuento]
  );

  const indiceGlobalActual = todosEjerciciosLSM.findIndex(
    (e) => e.id_ejercicio === senaActual.id_ejercicio
  );
  const siguienteSenaGlobal =
    indiceGlobalActual >= 0 &&
    indiceGlobalActual < todosEjerciciosLSM.length - 1
      ? todosEjerciciosLSM[indiceGlobalActual + 1]
      : todosEjerciciosLSM[0];

  const indiceEnCuento = ejerciciosDelCuentoActual.findIndex(
    (ejercicio) => ejercicio.id_ejercicio === senaActual.id_ejercicio
  );
  const siguienteEnCuento = indiceEnCuento < 0 ? undefined : ejerciciosDelCuentoActual[indiceEnCuento + 1];
  const idSiguienteAuto = siguienteEnCuento?.id_ejercicio;
  const idSiguienteManual = siguienteSenaGlobal.id_ejercicio;
  const puedeReintentar = mostrarResultado || errorIntento !== null;
  const ofreceAutoavance = Boolean(
    fase === 'CAMARA' && idSiguienteAuto && mostrarResultado && ultimoIntentoAprobado && !cuentoCompletado
  );
  const autoavanceEnPausa = pausaAutoavance || practicaPausada || referencia !== 'OCULTA';
  const gestosVisibles = fase === 'CAMARA' && modeloListo && mostrarResultado;
  const gestosEnPausa = Boolean(avisoEncuadre) || practicaPausada || referencia === 'NORMAL' || verVideoWikisigns;

  const terminarCapturaParaCambiar = useCallback(() => {
    procesarGestoRef.current = null;
    const manoEnCamara = Boolean(streamRef.current && manoPresenteRef.current);
    esperarRetirarManoRef.current = manoEnCamara;
    setEsperandoManoNueva(manoEnCamara);
    capturaActivaRef.current = false;
    manoPresenteRef.current = false;
    muestrasPrecisionRef.current = [];
    setCuenta(null);
    setManosDetectadas(false);
    setVerVideoWikisigns(false);
    setReferencia('OCULTA');
    setMostrarResultado(false);
    setErrorIntento(null);
    setUltimoIntentoAprobado(false);
  }, []);

  const reintentar = useCallback(() => {
    if (guardandoRef.current) return;
    terminarCapturaParaCambiar();
    intentoFinalizadoRef.current = false;
  }, [terminarCapturaParaCambiar]);

  const avanzarSena = useCallback((idEjercicio: number) => {
    if (guardandoRef.current || idEjercicio === idEjercicioSeleccionado) return;
    terminarCapturaParaCambiar();
    setIdEjercicioSeleccionado(idEjercicio);
  }, [idEjercicioSeleccionado, terminarCapturaParaCambiar]);

  useEffect(() => {
    if (!gestosVisibles || gestosEnPausa) return;
    const seguir = crearSeguimientoGesto();

    procesarGestoRef.current = (manos, video, ahora) => {
      const estado = seguir(reconocerGesto(manos, video), ahora);
      setProgresoGesto((anterior) => anterior?.comando === estado.comando &&
        anterior.progreso === estado.progreso ? anterior : estado);
      if (estado.progreso < 100 || guardandoRef.current) return false;
      if (estado.comando === 'REINTENTAR') reintentar();
      else avanzarSena(idSiguienteManual);
      return true;
    };
    return () => {
      procesarGestoRef.current = null;
      setProgresoGesto(null);
    };
  }, [gestosVisibles, gestosEnPausa, idSiguienteManual, reintentar, avanzarSena]);

  useEffect(() => {
    if (!ofreceAutoavance || !autoavanceActivo || autoavanceEnPausa || !idSiguienteAuto) return;
    const final = performance.now() + restanteAutoavanceRef.current;
    const dibujarContador = window.setInterval(() => {
      setSegundosAutoavance(Math.max(0, Math.ceil((final - performance.now()) / 1000)));
    }, 100);
    const avanzar = window.setTimeout(() => {
      if (!document.hidden) avanzarSena(idSiguienteAuto);
    }, restanteAutoavanceRef.current);
    return () => {
      restanteAutoavanceRef.current = Math.max(0, final - performance.now());
      window.clearInterval(dibujarContador);
      window.clearTimeout(avanzar);
    };
  }, [ofreceAutoavance, autoavanceActivo, autoavanceEnPausa, idSiguienteAuto, avanzarSena]);

  useEffect(() => {
    const atajo = (evento: KeyboardEvent) => {
      if (borradorPendiente || evento.defaultPrevented || evento.altKey || evento.ctrlKey || evento.metaKey || evento.repeat) return;
      const objetivo = evento.target;
      if (objetivo instanceof HTMLElement &&
          objetivo.closest('input, select, textarea, [contenteditable="true"]')) return;
      const tecla = evento.key.toLowerCase();
      if (tecla === ' ' && !(objetivo instanceof HTMLElement && objetivo.closest('button, a, summary'))) {
        if (fase === 'ERROR_CAMARA' || fase === 'GUIA') return;
        evento.preventDefault();
        setPausaPractica((pausada) => !pausada);
      } else if (tecla === 'r' && fase !== 'ERROR_CAMARA') {
        evento.preventDefault();
        if (fase === 'GUIA' || fase === 'REFERENCIA') {
          if (enLinea && tieneVideoSena(reglaLSM)) {
            setReferenciaPausada(true);
            setVerVideoWikisigns((visible) => !visible);
          }
        } else {
          setReferencia((actual) => actual === 'NORMAL' ? 'OCULTA' : 'NORMAL');
        }
      } else if (tecla === 'n' && fase !== 'ERROR_CAMARA' && (fase !== 'GUIA' || idSiguienteAuto)) {
        evento.preventDefault();
        avanzarSena(fase === 'GUIA' ? idSiguienteAuto! : idSiguienteManual);
      } else if (tecla === 'escape' && referencia === 'NORMAL') {
        evento.preventDefault();
        setReferencia('OCULTA');
      }
    };
    window.addEventListener('keydown', atajo);
    return () => window.removeEventListener('keydown', atajo);
  }, [borradorPendiente, enLinea, fase, referencia, reglaLSM, avanzarSena, idSiguienteAuto, idSiguienteManual]);
  const esCasi = resultado === 'CASI';
  const referenciaEnResultado = referencia === 'LENTA' && gestosVisibles;

  const contenidoReferencia = referencia !== 'OCULTA' && (
    <div
      className={referenciaEnResultado ? 'card-aaa referencia-en-resultado' : 'referencia-overlay'}
      role={referenciaEnResultado ? 'region' : 'dialog'}
      aria-label="Demostración de seña de referencia"
      onClick={(e) => e.stopPropagation()}
      style={{ overflowY: 'auto' }}
    >
      {referencia === 'LENTA' && (
        <p
          style={{
            margin: 0,
            fontWeight: 700,
            fontSize: '1.2rem',
            color: referenciaEnResultado ? 'var(--text-primary)' : '#FDE68A',
          }}
        >
          <span aria-hidden="true">💪🌟 </span>¡Casi! Intenta otra vez
        </p>
      )}
      <div className="referencia-visual">
        {visualSena(false, referencia === 'LENTA')}
      </div>
      <span
        className="pill-label"
        style={{
          backgroundColor: '#FFFFFF',
          color: '#0F172A',
          fontSize: '0.95rem',
        }}
      >
        {referencia === 'LENTA'
          ? `🐢 Guía paso a paso: ${senaActual.palabra}`
          : `▶ Seña: ${senaActual.palabra}`}
      </span>
      {!esNoLector && (
        <div
          style={{
            fontSize: '0.85rem',
            color: '#F8FAFC',
            maxWidth: '340px',
            textAlign: 'left',
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            padding: '8px 12px',
            borderRadius: '10px',
          }}
        >
          {reglaLSM.pasos.map((paso) => (
            <div key={paso}>{paso}</div>
          ))}
        </div>
      )}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          flexWrap: 'wrap',
          justifyContent: 'center',
        }}
      >
        <button
          type="button"
          className="btn-secondary-aaa"
          disabled={!enLinea || !tieneVideoSena(reglaLSM)}
          onClick={() => setVerVideoWikisigns((v) => !v)}
        >
          {verVideoWikisigns
            ? '🖼️ Ver imagen'
            : '🎬 Video de referencia'}
        </button>
        <button
          type="button"
          className="btn-success-aaa"
          onClick={referencia === 'LENTA' ? reintentar : () => setReferencia('OCULTA')}
        >
          ✓ {esNoLector ? '¡Listo!' : '¡Listo, intentar de nuevo!'}
        </button>
      </div>
    </div>
  );

  if (borradorPendiente) {
    const ejercicio = todosEjerciciosLSM.find((item) => item.id_ejercicio === borradorPendiente.idEjercicio);
    return (
      <section className="card-aaa" aria-labelledby="titulo-intento-interrumpido">
        <h1 id="titulo-intento-interrumpido" className="section-title">Retoma tu práctica</h1>
        <p>{ejercicio ? `Seña de ${ejercicio.palabra_o_sena} · ` : ''}{borradorPendiente.segundos} s de captura pendientes.</p>
        <div className="dix11-practica-controles">
          <button
            type="button"
            className="btn-primary-aaa"
            disabled={!ejercicio}
            onClick={() => {
              borradorActivoRef.current = borradorPendiente;
              setBorradorPendiente(null);
              setIdEjercicioSeleccionado(borradorPendiente.idEjercicio);
              setIntentoInterrumpido(true);
              void encenderCamara();
            }}
          >
            Reanudar intento
          </button>
          <button
            type="button"
            className="btn-secondary-aaa"
            onClick={() => {
              borrarBorradorIntento(perfilActivo.id_perfil, borradorPendiente.clave);
              setBorradorPendiente(null);
            }}
          >
            Empezar un nuevo intento
          </button>
        </div>
      </section>
    );
  }

  if (fase === 'ERROR_CAMARA' || fase === 'GUIA') {
    const enGuia = fase === 'GUIA';
    const siguiente = siguienteEnCuento;
    return (
      <section className="card-aaa" aria-labelledby="titulo-guia-senas">
        <h1 className="section-title" id="titulo-guia-senas">
          {enGuia ? '👋 Práctica con guía visual' : '📷 La cámara necesita ayuda'}
        </h1>
        {enGuia ? (
          <>
            <h2>Seña de {senaActual.palabra}</h2>
            <div className="sena-intro-visual">{visualSena()}</div>
            <ul>
              {reglaLSM.pasos.map((paso) => <li key={paso}>{paso}</li>)}
            </ul>
            <p className="text-support">Practica a tu ritmo. La guía no califica ni otorga estrellas.</p>
            {enLinea && tieneVideoSena(reglaLSM) && (
              <button type="button" className="btn-secondary-aaa" onClick={() => setVerVideoWikisigns((actual) => !actual)}>
                {verVideoWikisigns ? 'Ver ilustración' : 'Ver o repetir video de la seña'}
              </button>
            )}
            {siguiente && (
              <button type="button" className="btn-primary-aaa" onClick={() => avanzarSena(siguiente.id_ejercicio)}>
                Siguiente seña de la guía
              </button>
            )}
          </>
        ) : (
          <>
            <p role="alert">{errorCamara}</p>
            <button type="button" className="btn-primary-aaa" onClick={abrirGuia}>
              Continuar en modo guía visual
            </button>
          </>
        )}
        <button type="button" className="btn-secondary-aaa" onClick={() => void encenderCamara()}>
          {enGuia ? 'Practicar con cámara' : 'Volver a intentar la cámara'}
        </button>
        <button type="button" className="btn-secondary-aaa" onClick={() => onNavigate('CATALOGO_CUENTOS', '/cuentos')}>
          Volver a cuentos
        </button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="titulo-sesion-senas"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      {/* 1. Encabezado idéntico al Wireframe 3: "← Sesión de señas" + ícono circular derecho */}
      <div
        className="screen-back-header"
        style={{ justifyContent: 'space-between' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            className="btn-back-circle"
            onClick={() => {
              detenerCamara();
              onNavigate('CATALOGO_CUENTOS', '/cuentos');
            }}
            aria-label="Volver al catálogo de cuentos"
          >
            ←
          </button>
          <h1
            id="titulo-sesion-senas"
            className="section-title"
            style={{ fontSize: '1.25rem' }}
          >
            Sesión de señas
          </h1>
        </div>

        <button
          type="button"
          onClick={onToggleDemo}
          style={{
            width: '48px',
            height: '48px',
            padding: 0,
            borderRadius: '50%',
            backgroundColor: '#DBEAFE',
            color: '#0052A3',
            border: '2px solid #93C5FD',
            fontSize: '1.2rem',
          }}
          title="Perfil activo (Toca para alternar modo demostración ?demo=1)"
          aria-label="Perfil activo"
        >
          👤
        </button>
      </div>

      {/* 2. Pastilla de la seña actual + selector de señas del cuento y del catálogo completo */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <span
          className="pill-label"
          style={{
            fontSize: '1.15rem',
            padding: '8px 22px',
            backgroundColor: '#EFF6FF',
            color: '#1E3A8A',
            border: '2px solid #93C5FD',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              backgroundColor: '#2563EB',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.95rem',
            }}
          >
            ✋
          </span>
          <span>
            {senaActual.palabra}
            {!esNoLector ? ` (${categoria})` : ''}
          </span>
        </span>

        {/* Botones rápidos de las señas del cuento activo + selector desplegable de todas las 18 señas LSM */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            width: '100%',
          }}
        >
          {ejerciciosDelCuentoActual.map((ej, idx) => {
            const esActual = ej.id_ejercicio === senaActual.id_ejercicio;
            return (
              <button
                key={ej.id_ejercicio}
                type="button"
                aria-pressed={esActual}
                onClick={() => avanzarSena(ej.id_ejercicio)}
                style={{
                  minHeight: '48px',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  fontSize: '0.84rem',
                  backgroundColor: esActual
                    ? 'var(--primary-aaa)'
                    : ej.aprobada
                    ? 'var(--success-bg)'
                    : 'var(--bg-surface)',
                  color: esActual
                    ? '#FFFFFF'
                    : ej.aprobada
                    ? 'var(--success-text)'
                    : 'var(--text-primary)',
                  border: `2px solid ${
                    esActual
                      ? 'var(--primary-aaa)'
                      : ej.aprobada
                      ? 'var(--success-border)'
                      : 'var(--border-strong)'
                  }`,
                }}
              >
                {ej.aprobada ? '✓ ' : `${idx + 1}. `}
                {ej.palabra_o_sena}
              </button>
            );
          })}

          <select
            aria-label="Cambiar a otra seña del catálogo LSM"
            className="form-input-aaa"
            value={senaActual.id_ejercicio}
            onChange={(e) =>
              avanzarSena(Number(e.target.value))
            }
            style={{
              minHeight: '48px',
              padding: '6px 12px',
              borderRadius: '999px',
              fontSize: '0.84rem',
              fontWeight: 700,
              maxWidth: '220px',
            }}
          >
            {todosEjerciciosLSM.map((ej) => (
              <option key={ej.id_ejercicio} value={ej.id_ejercicio}>
                {ej.aprobada ? '✓ ' : '✋ '}
                {ej.palabra_o_sena} ({ej.titulo_cuento})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tarjeta superior con la guía de la seña y acceso al video de WikiSigns.org */}
      {fase !== 'REFERENCIA' && (
        <div
          className="sena-preview-card"
          style={{
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '8px',
          }}
          aria-label={`Guía de la seña: ${senaActual.palabra}`}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {visualSena(true)}
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                  Seña: {senaActual.palabra}
                </div>
                {!esNoLector && (
                  <div
                    style={{
                      fontSize: '0.84rem',
                      color: 'var(--text-secondary)',
                      fontWeight: 600,
                    }}
                  >
                    {manosDetectadas ? pistaEnVivo : reglaLSM.instruccionCorta}
                  </div>
                )}
              </div>
            </div>

            {manosDetectadas && (
              <span
                className="pill-label"
                style={{
                  backgroundColor:
                    precisionEnVivo > 60 ? '#DCFCE7' : '#FEF3C7',
                  color: precisionEnVivo > 60 ? '#065F46' : '#92400E',
                  border: `2px solid ${
                    precisionEnVivo > 60 ? '#047857' : '#B45309'
                  }`,
                }}
              >
                {precisionEnVivo > 60 ? '✓ ' : '🖐️ '}
                En vivo: {precisionEnVivo}%
              </span>
            )}
          </div>
        </div>
      )}

      {(!enLinea || recursosSinConexion) && (
        <p className="text-support" role="status">
          {enLinea ? 'Práctica disponible sin internet en este dispositivo.'
            : 'Estás sin internet. Puedes usar la cámara y las guías. Tus intentos se guardarán en este dispositivo.'}
        </p>
      )}
      <div className="dix11-practica-controles">
        <button type="button" className="btn-secondary-aaa" onClick={abrirGuia}>
          Practicar sin cámara
        </button>
        <button
          type="button"
          className="btn-secondary-aaa"
          aria-keyshortcuts="Space"
          aria-pressed={pausaPractica}
          onClick={() => setPausaPractica((pausada) => !pausada)}
        >
          {pausaPractica ? 'Reanudar práctica' : 'Pausar práctica'}
        </button>
        <button
          type="button"
          className="btn-secondary-aaa"
          aria-pressed={autoavanceActivo}
          onClick={() => setAutoavanceActivo((activo) => !activo)}
        >
          Avance automático
        </button>
      </div>
      {!esNoLector && <p className="text-support dix11-atajos">Teclado · Espacio: pausa · R: repetir · N: siguiente</p>}

      {avisoEncuadre && (
        <p className="aviso-encuadre" role="status">
          {avisoEncuadre === 'LUZ'
            ? '💡 Hay poca luz o contraluz. Pon una luz frente a ti y evita una ventana a tus espaldas.'
            : '👤 Que solo aparezca el niño en cámara. Las demás personas pueden hacerse a un lado.'}
          {' '}La captura está en pausa.
        </p>
      )}
      {fase === 'CAMARA' && !avisoEncuadre && (manoFueraDeGuia || intentoInterrumpido) && (
        <p className="aviso-encuadre" role="status">
          ✋ Coloca tu mano dentro del marco para {intentoInterrumpido ? 'continuar el intento' : 'iniciar la captura'}.
        </p>
      )}

      {/* 3. Visor de cámara AR con MediaPipe HandLandmarker y Clasificador LSM */}
      <div
        className={`ar-camera-stage camara-lsm-stage${gestosVisibles ? ' camara-lsm-stage--gestos' : ''}`}
        style={{ cursor: 'default' }}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          onPlaying={() => setVideoEnReproduccion(true)}
          onPause={() => setVideoEnReproduccion(false)}
          muted
          className="ar-video-element"
          style={{ display: fase === 'CAMARA' && videoReal ? 'block' : 'none' }}
          aria-label="Cámara activa para practicar la seña"
        />
        <canvas
          ref={canvasRef}
          className="hand-landmarks-canvas"
          aria-hidden="true"
        />

        {/* Etiqueta "EN VIVO · Detección activa" (Wireframe 3) */}
        {fase === 'CAMARA' && <div className="live-pill-mockup" role="status">
          <span
            aria-hidden="true"
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              backgroundColor: manosDetectadas ? '#10B981' : '#F59E0B',
              display: 'inline-block',
            }}
          />
          <span>
            {!videoReal
              ? 'Esperando acceso a la cámara…'
              : !modeloListo || !videoEnReproduccion
              ? 'Preparando reconocimiento…'
              : esNoLector
              ? 'EN VIVO'
              : manosDetectadas
              ? `EN VIVO · Detectado: ${senaDetectadaEnVivo} (${precisionEnVivo}%)`
              : 'EN VIVO · Detección activa'}
          </span>
        </div>}

        {gestosVisibles && (
          <div className="visor-gestos" aria-label="Controles por gestos">
            <div className="zona-gesto-reintentar">
              <IndicadorGesto
                icono="✋"
                etiqueta="Reintentar"
                progreso={progresoGesto?.comando === 'REINTENTAR' ? progresoGesto.progreso : 0}
              />
            </div>
            <div className="zona-gesto-siguiente">
              <IndicadorGesto
                icono="👍"
                etiqueta="Siguiente"
                progreso={progresoGesto?.comando === 'SIGUIENTE' ? progresoGesto.progreso : 0}
              />
            </div>
            <p className="instruccion-gestos">
              {gestosEnPausa ? 'Gestos en pausa' : 'Baja la mano y luego mantén el gesto durante 2 segundos.'}
            </p>
          </div>
        )}

        {esperandoManoNueva && !mostrarResultado && (
          <p className="instruccion-gestos" role="status">Retira la mano del cuadro y vuélvela a mostrar.</p>
        )}

        {cuenta !== null && (
          <div
            className="hand-countdown"
            role="status"
            aria-live="assertive"
          >
            {cuenta}
          </div>
        )}
        {guardando && (
          <div className="hand-saving" role="status" aria-live="polite">
            <span className="hand-loader" aria-hidden="true" />
            Calificando seña ({precisionEnVivoRef.current || precisionEnVivo}%)
          </div>
        )}

        {/* Marco con esquinas guía que se ilumina en verde cuando la postura de la seña es correcta (>60%) */}
        <div
          className={`guia-esquinas ${
            manosDetectadas && precisionEnVivo > 60 ? 'detectado' : 'esperando'
          }`}
        >
          <span className="esq esq-tl" />
          <span className="esq esq-tr" />
          <span className="esq esq-bl" />
          <span className="esq esq-br" />

          {modeloListo && !gestosVisibles && cuenta === null && !guardando && !manosDetectadas && (
            <>
              <svg
                width="120"
                height="130"
                viewBox="0 0 120 130"
                aria-hidden="true"
              >
                <circle cx="40" cy="24" r="4" fill="#34D399" />
                <circle cx="60" cy="18" r="4" fill="#34D399" />
                <circle cx="80" cy="24" r="4" fill="#34D399" />
                <circle cx="94" cy="44" r="4" fill="#34D399" />
                <line
                  x1="60"
                  y1="95"
                  x2="60"
                  y2="125"
                  stroke="#34D399"
                  strokeWidth="4"
                />
                <text
                  x="60"
                  y="84"
                  textAnchor="middle"
                  fontSize="56"
                  fill="#FFFFFF"
                >
                  ✋
                </text>
              </svg>

              <span className="guia-pill">COLOCA TU MANO AQUÍ</span>
            </>
          )}
        </div>

        {/* Pantalla inicial de observación de la seña (Imagen + Video WikiSigns LSM) */}
        {fase === 'REFERENCIA' && (
          <div
            className="prep-overlay sena-intro-overlay"
            role="status"
            aria-live="polite"
            style={{ overflowY: 'auto', padding: '16px' }}
          >
            <p className="sena-intro-title" style={{ margin: 0 }}>
              Observa cómo hacer la seña
            </p>
            <div className="sena-intro-visual">{visualSena()}</div>
            <p className="sena-intro-word" style={{ margin: '4px 0' }}>
              {senaActual.palabra}
            </p>
            {!esNoLector && (
              <p
                style={{
                  margin: '0 0 8px 0',
                  fontSize: '0.88rem',
                  maxWidth: '340px',
                  color: '#E2E8F0',
                }}
              >
                {reglaLSM.instruccionCorta}
              </p>
            )}

            <div
              style={{
                display: 'flex',
                gap: '8px',
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <button
                type="button"
                className="btn-secondary-aaa"
                disabled={!enLinea || !tieneVideoSena(reglaLSM)}
                onClick={() => {
                  setVerVideoWikisigns((v) => !v);
                  setReferenciaPausada(true);
                }}
              >
                {verVideoWikisigns ? '🖼️ Ver ilustración' : enLinea ? '🎬 Ver video LSM' : 'Video disponible con internet'}
              </button>
              <button
                type="button"
                className="btn-primary-aaa"
                onClick={() => setFase('PREPARACION')}
              >
                ▶ Practicar ahora ({cuentaReferencia}s)
              </button>
            </div>
          </div>
        )}

        {fase === 'PREPARACION' && (
          <div
            className="prep-overlay"
            role="status"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="prep-pasos" aria-hidden="true">
              {PASOS_PREPARACION.map((p, i) => (
                <div
                  key={p.icono}
                  className={`prep-paso ${
                    i === pasoPreparacion
                      ? 'activo'
                      : i < pasoPreparacion
                      ? 'hecho'
                      : ''
                  }`}
                >
                  {i < pasoPreparacion ? '✓' : p.icono}
                </div>
              ))}
            </div>
            <p style={{ margin: 0, fontWeight: 700, fontSize: '1.08rem' }}>
              <span aria-hidden="true">
                {PASOS_PREPARACION[pasoPreparacion].icono}{' '}
              </span>
              {esNoLector ? '' : PASOS_PREPARACION[pasoPreparacion].texto}
            </p>
            <div
              style={{
                display: 'flex',
                gap: '10px',
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <button
                type="button"
                className="btn-secondary-aaa"
                onClick={() => setPreparacionPausada((p) => !p)}
                aria-pressed={preparacionPausada}
              >
                {preparacionPausada ? '▶ Continuar' : '⏸ Sin prisa'}
              </button>
              <button
                type="button"
                className="btn-primary-aaa"
                onClick={encenderCamara}
              >
                ⏭ Saltar e iniciar
              </button>
            </div>
          </div>
        )}

        {!referenciaEnResultado && contenidoReferencia}
      </div>

      {referenciaEnResultado && contenidoReferencia}

      {/* Controles principales debajo del visor: "Ver seña de nuevo" y "Calificar seña ahora" */}
      {fase !== 'REFERENCIA' && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary-aaa"
            style={{
              flex: 1,
              minHeight: '56px',
              fontSize: '1rem',
              borderRadius: '16px',
            }}
            aria-keyshortcuts="R"
            onClick={() => setReferencia('NORMAL')}
          >
            <span aria-hidden="true">🔁</span>
            <span>Ver seña de nuevo</span>
          </button>

          {fase === 'CAMARA' && !mostrarResultado && (
            <button
              type="button"
              className="btn-primary-aaa"
              style={{
                flex: 1,
                minHeight: '56px',
                fontSize: '1rem',
                borderRadius: '16px',
              }}
              disabled={analizando || guardando || practicaPausada || Boolean(avisoEncuadre) || esperandoManoNueva || !manosDetectadas}
              onClick={() => {
                capturaActivaRef.current = false;
                setCuenta(null);
                const muestras = muestrasPrecisionRef.current.slice(-20);
                let puntaje = precisionEnVivoRef.current || precisionEnVivo || 0;
                if (muestras.length > 0) {
                  const promedio =
                    muestras.reduce((a, b) => a + b, 0) / muestras.length;
                  puntaje = Math.round(
                    promedio * 0.6 + (precisionEnVivoRef.current || 0) * 0.4
                  );
                }
                void registrarIntento(puntaje);
              }}
            >
              <span aria-hidden="true">✓</span>
              <span>
                {manosDetectadas
                  ? `Calificar ahora (${precisionEnVivo}%)`
                  : 'Muestra tu mano para calificar'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* 4. Tarjeta inferior idéntica al Wireframe 3:
             "¡Excelente postura! 88%" con "Calibración base / Coincidencia alta" */}
      {mostrarResultado && (
        <div
          className="card-aaa"
          style={{
            borderColor: esCasi ? 'var(--warn-border)' : '#10B981',
            borderWidth: '2px',
            backgroundColor: esCasi ? 'var(--warn-bg)' : 'var(--bg-surface)',
          }}
          role="status"
          aria-live="polite"
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                aria-hidden="true"
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  backgroundColor: esCasi ? '#FEF3C7' : '#DCFCE7',
                  color: esCasi ? '#92400E' : '#047857',
                  border: `2px solid ${esCasi ? '#B45309' : '#047857'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.4rem',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {esCasi ? '💪' : '✓'}
              </div>

              <div>
                <h2 className="section-title">
                  {esCasi ? '¡Casi! Intenta otra vez' : '¡Excelente postura!'}
                </h2>
                {!esNoLector && (
                  <p className="text-support">
                    {esCasi
                      ? `Intento ${intentosFallidos} de ${MAX_INTENTOS} sin penalización · ${reglaLSM.instruccionCorta}`
                      : `Seña "${senaActual.palabra}" reconocida${puntosOtorgados ? ` (+${puntosOtorgados} ★)` : ''}`}
                  </p>
                )}
              </div>
            </div>

            <div
              style={{
                fontSize: '1.45rem',
                fontWeight: 700,
                color: esCasi ? '#92400E' : '#047857',
                whiteSpace: 'nowrap',
              }}
            >
              ✨ {precision}%
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px',
              marginTop: '14px',
            }}
          >
            <div>
              <div className="progress-track-aaa" style={{ height: '10px' }}>
                <div
                  className="progress-fill-success"
                  style={{ width: `${precision}%` }}
                />
              </div>
              <p
                className="text-support"
                style={{
                  fontWeight: 700,
                  marginTop: '4px',
                  fontSize: '0.82rem',
                  textAlign: 'center',
                }}
              >
                Calibración base
              </p>
            </div>

            <div>
              <div className="progress-track-aaa" style={{ height: '10px' }}>
                <div
                  className={
                    esCasi ? 'progress-fill-aaa' : 'progress-fill-success'
                  }
                  style={{ width: `${precision}%` }}
                />
              </div>
              <p
                className="text-support"
                style={{
                  fontWeight: 700,
                  marginTop: '4px',
                  fontSize: '0.82rem',
                  textAlign: 'center',
                }}
              >
                {esCasi
                  ? `Intento ${intentosFallidos}/${MAX_INTENTOS} (0 pts restados)`
                  : 'Coincidencia alta'}
              </p>
            </div>
          </div>
        </div>
      )}

      {autoavanceActivo && ofreceAutoavance && (
        <div className="card-aaa tarjeta-autoavance">
          <p role="timer" aria-live="off">
            {autoavanceEnPausa ? 'Avance en pausa' : 'Siguiente seña'} · {segundosAutoavance} s
          </p>
          <button
            type="button"
            className="btn-secondary-aaa"
            onClick={() => setPausaAutoavance((pausado) => !pausado)}
          >
            {pausaAutoavance ? 'Reanudar avance' : 'Pausar avance'}
          </button>
        </div>
      )}

      {errorIntento && (
        <div
          className="card-aaa"
          role="alert"
          style={{ borderColor: 'var(--warn-border)' }}
        >
          {errorIntento}
        </div>
      )}
      {avisoIntento && (
        <div
          className="card-aaa"
          role="status"
          style={{ borderColor: 'var(--warn-border)' }}
        >
          {avisoIntento}
        </div>
      )}

      {cuentoCompletado ? (
        <div
          className="cuento-completado-celebracion"
          role="status"
          aria-live="polite"
        >
          <span className="destellos-cuento" aria-hidden="true">
            ✨ ⭐ ✨
          </span>
          <h2 className="section-title">¡Terminaste el cuento!</h2>
          <button
            type="button"
            className="btn-primary-aaa"
            onClick={() => avanzarSena(idSiguienteManual)}
          >
            Practicar siguiente seña ({siguienteSenaGlobal.palabra_o_sena}) →
          </button>
          <button
            type="button"
            className="btn-secondary-aaa"
            onClick={() => {
              detenerCamara();
              onNavigate('CATALOGO_CUENTOS', '/cuentos');
            }}
          >
            Ver cuentos
          </button>
        </div>
      ) : (
        puedeReintentar && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              type="button"
              className="btn-secondary-aaa"
              disabled={analizando}
              onClick={reintentar}
            >
              Intentar de nuevo
            </button>

            <button
              type="button"
              className="btn-primary-aaa"
              disabled={analizando}
              aria-keyshortcuts="N"
              onClick={() => avanzarSena(idSiguienteManual)}
            >
              Siguiente seña: {siguienteSenaGlobal.palabra_o_sena} →
            </button>
          </div>
        )
      )}

      {/* Modo demostración (?demo=1): botones "Simular acierto/fallo" y etiquetas "(DIX09)" */}
      {modoDemo && (
        <div className="demo-panel">
          <strong>🧪 Modo demostración (?demo=1) · Mejoras (DIX09)</strong>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-success-aaa"
              style={{ flex: 1 }}
              disabled={analizando}
              onClick={() => evaluarIntento(92)}
            >
              ✓ Simular acierto (+25 ★)
            </button>
            <button
              type="button"
              className="btn-secondary-aaa"
              style={{ flex: 1 }}
              disabled={analizando}
              onClick={() => evaluarIntento(52)}
            >
              ✗ Simular fallo
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary-aaa"
              style={{ flex: 1 }}
              onClick={() => setNinoDetectado((d) => !d)}
            >
              {ninoDetectado
                ? '🟢 Marco: Niño detectado (DIX09)'
                : '🔵 Marco: Buscando niño (DIX09)'}
            </button>
            <button
              type="button"
              className="btn-secondary-aaa"
              style={{ flex: 1 }}
              onClick={() => {
                setPasoPreparacion(0);
                setPreparacionPausada(false);
                detenerCamara();
                setVideoReal(false);
                setReferencia('OCULTA');
                setCuentaReferencia(5);
                setFase('REFERENCIA');
              }}
            >
              🖐️ Repetir preparación (DIX09)
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
