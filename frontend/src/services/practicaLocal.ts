import type { Cuento, PerfilNino } from '../types/meexuu';
import { enviarMetricaIntento, ErrorRegistroIntento, leerSesion } from './api';

const PREFIJO_RESULTADOS = 'dix12:resultado:';
const CLAVE_PERFILES_ANTERIOR = 'dix12:perfiles';
const clavePerfil = (idPerfil: number) => `dix12:perfil:${idPerfil}`;
const claveCatalogo = (idPerfil: number) => `dix12:catalogo:${idPerfil}`;
const claveBorrador = (idPerfil: number) => `dix12:borrador:${idPerfil}`;

export interface BorradorIntento {
  idEjercicio: number;
  clave: string;
  segundos: number;
}

export interface ResultadoLocal {
  id_perfil: number;
  id_ejercicio: number;
  porcentaje_precision: number;
  clave_cliente: string;
  fecha_hora_cliente: string;
}

function leer<T>(clave: string): T | null {
  try {
    const valor = localStorage.getItem(clave);
    return valor === null ? null : JSON.parse(valor) as T;
  } catch {
    return null;
  }
}

export function guardarCatalogoLocal(idPerfil: number, perfiles: PerfilNino[], cuentos: Cuento[]) {
  try {
    const perfil = perfiles.find((item) => item.id_perfil === idPerfil);
    if (!perfil) return;
    localStorage.setItem(clavePerfil(idPerfil), JSON.stringify({
      id_perfil: perfil.id_perfil,
      id_tutor: perfil.id_tutor,
      nombre_apodo: perfil.nombre_apodo,
      fecha_nacimiento: '',
      tipo_sordera: perfil.tipo_sordera,
      nivel_lectura: perfil.nivel_lectura,
      puntos_acumulados: perfil.puntos_acumulados,
    }));
    localStorage.setItem(claveCatalogo(idPerfil), JSON.stringify(cuentos));
  } catch {
    // La práctica sigue disponible con el catálogo incluido en la aplicación.
  }
}

export function leerCatalogoLocal(idPerfil: number) {
  const perfil = leer<PerfilNino>(clavePerfil(idPerfil)) ??
    leer<PerfilNino[]>(CLAVE_PERFILES_ANTERIOR)?.find((item) => item.id_perfil === idPerfil);
  const sesion = leerSesion();
  const coincide = perfil?.id_perfil === idPerfil && perfil.id_tutor === sesion?.idTutor;
  return {
    perfiles: coincide ? [perfil] : [],
    cuentos: coincide ? leer<Cuento[]>(claveCatalogo(idPerfil)) ?? [] : [],
  };
}

export function leerBorradorIntento(idPerfil: number): BorradorIntento | null {
  const borrador = leer<BorradorIntento>(claveBorrador(idPerfil));
  if (!borrador || !Number.isInteger(borrador.idEjercicio) || typeof borrador.clave !== 'string' ||
      !Number.isInteger(borrador.segundos) || borrador.segundos < 1 || borrador.segundos > 5 ||
      leer<ResultadoLocal>(PREFIJO_RESULTADOS + borrador.clave)) return null;
  return borrador;
}

export function guardarBorradorIntento(idPerfil: number, borrador: BorradorIntento) {
  try {
    localStorage.setItem(claveBorrador(idPerfil), JSON.stringify(borrador));
  } catch {
    // Sin almacenamiento, el intento se puede continuar en la pantalla actual.
  }
}

export function borrarBorradorIntento(idPerfil: number, clave: string) {
  try {
    if (leer<BorradorIntento>(claveBorrador(idPerfil))?.clave === clave) {
      localStorage.removeItem(claveBorrador(idPerfil));
    }
  } catch {
    // El estado de almacenamiento puede cambiar durante la sesión.
  }
}

type Respuesta = Awaited<ReturnType<typeof enviarMetricaIntento>>;
const enCurso = new Map<string, Promise<Respuesta>>();

function sincronizarResultado(resultado: ResultadoLocal): Promise<Respuesta> {
  const clave = resultado.clave_cliente;
  const existente = enCurso.get(clave);
  if (existente) return existente;
  const envio = enviarMetricaIntento(resultado).then((respuesta) => {
    if (respuesta.source !== 'postgresql') throw new Error('El intento sigue pendiente de sincronización');
    try {
      localStorage.removeItem(PREFIJO_RESULTADOS + clave);
    } catch {
      // La clave única permite reintentar si no se pudo retirar el resultado de la cola.
    }
    return respuesta;
  }).finally(() => enCurso.delete(clave));
  enCurso.set(clave, envio);
  return envio;
}

export async function guardarResultadoLSM(resultado: ResultadoLocal) {
  try {
    localStorage.setItem(PREFIJO_RESULTADOS + resultado.clave_cliente, JSON.stringify(resultado));
  } catch {
    if (!navigator.onLine) throw new Error('El navegador no tiene espacio para guardar este intento sin conexión.');
    const respuesta = await sincronizarResultado(resultado);
    borrarBorradorIntento(resultado.id_perfil, resultado.clave_cliente);
    return respuesta;
  }
  borrarBorradorIntento(resultado.id_perfil, resultado.clave_cliente);
  if (!navigator.onLine) return null;

  try {
    return await sincronizarResultado(resultado);
  } catch {
    return null;
  }
}

const sincronizaciones = new Map<number, Promise<Set<number>>>();

export function sincronizarResultadosLocales(idPerfil: number) {
  const existente = sincronizaciones.get(idPerfil);
  if (existente) return existente;
  const nueva = (async () => {
    const perfiles = new Set<number>();
    if (!navigator.onLine) return perfiles;
    let pendientes: ResultadoLocal[];
    try {
      pendientes = Object.keys(localStorage)
        .filter((clave) => clave.startsWith(PREFIJO_RESULTADOS))
        .map((clave) => leer<ResultadoLocal>(clave))
        .filter((dato): dato is ResultadoLocal => dato !== null && dato.id_perfil === idPerfil)
        .sort((a, b) => a.fecha_hora_cliente.localeCompare(b.fecha_hora_cliente));
    } catch {
      return perfiles;
    }
    for (const resultado of pendientes) {
      const sesion = leerSesion();
      if (sesion?.rol !== 'nino' || sesion.idPerfil !== idPerfil) break;
      try {
        await sincronizarResultado(resultado);
        perfiles.add(resultado.id_perfil);
      } catch (error) {
        // Un intento inválido se conserva sin bloquear la sincronización de los demás.
        if (!(error instanceof ErrorRegistroIntento) || error.status >= 500 || error.status === 401) break;
      }
    }
    return perfiles;
  })().finally(() => { sincronizaciones.delete(idPerfil); });
  sincronizaciones.set(idPerfil, nueva);
  return nueva;
}
