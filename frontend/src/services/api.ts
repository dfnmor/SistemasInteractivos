import {
  PerfilNino,
  Cuento,
  Recompensa,
  EstadisticasPerfilData,
  TipoSordera,
  NivelLectura,
  MetricaIntento,
} from '../types/meexuu';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

interface DatosSesion {
  token: string;
  idTutor: number;
  vence: number;
}

export type Sesion =
  | (DatosSesion & { rol: 'tutor' })
  | (DatosSesion & { rol: 'nino'; idPerfil: number });

const CLAVE_SESION = 'sysonrisas:sesion';
let sesionActual: Sesion | null = null;
try {
  const guardada: Sesion | null = JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? 'null');
  if (guardada?.vence && guardada.vence > Date.now() && guardada.token &&
      (guardada.rol === 'tutor' || (guardada.rol === 'nino' && guardada.idPerfil))) {
    sesionActual = guardada;
  }
} catch {
  // La sesión puede usarse en memoria si el navegador bloquea el almacenamiento.
}

export const EVENTO_SESION_VENCIDA = 'sesion-vencida';
export const leerSesion = () => sesionActual;

export function guardarSesion(sesion: Sesion | null) {
  sesionActual = sesion;
  try {
    if (sesion) sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    else sessionStorage.removeItem(CLAVE_SESION);
  } catch {
    // Se conserva el estado en memoria durante la visita.
  }
}

async function solicitudAutenticada(url: string, init: RequestInit = {}, token = sesionActual?.token) {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 && token && token === sesionActual?.token) {
    guardarSesion(null);
    window.dispatchEvent(new Event(EVENTO_SESION_VENCIDA));
  }
  return res;
}

async function leerRespuesta<T>(res: Response): Promise<T> {
  const datos = await res.json().catch(() => null);
  if (!res.ok || !datos) throw new Error(datos?.error || 'No se pudo completar la solicitud.');
  return datos as T;
}

async function solicitarSesion(ruta: string, datos: Record<string, string>) {
  return leerRespuesta<Sesion>(await fetch(`${API_BASE}/tutor/${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  }));
}

export const iniciarSesionTutor = (email: string, clave: string) =>
  solicitarSesion('sesion', { email, clave });

export const registrarTutor = (nombre: string, email: string, clave: string) =>
  solicitarSesion('registro', { nombre, email, clave });

export const iniciarSesionNino = (codigo: string) => solicitarSesion('nino/sesion', { codigo });

export async function cerrarSesion(token: string) {
  await solicitudAutenticada(`${API_BASE}/tutor/sesion`, { method: 'DELETE' }, token);
}

export async function generarCodigoNino(idPerfil: number) {
  return leerRespuesta<{ codigo: string }>(await solicitudAutenticada(
    `${API_BASE}/tutor/perfiles/${idPerfil}/codigo`, { method: 'POST' }
  ));
}

export class SesionTutorVencida extends Error {}

export async function fetchHealthStatus(): Promise<{
  online: boolean;
  dbConnected: boolean;
  mode: string;
}> {
  try {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) throw new Error('Health endpoint error');
    const json = await res.json();
    return {
      online: true,
      dbConnected: Boolean(json.database?.connected),
      mode: json.database?.mode || 'postgresql',
    };
  } catch {
    return {
      online: false,
      dbConnected: false,
      mode: 'offline',
    };
  }
}

export async function fetchPerfiles(signal?: AbortSignal): Promise<PerfilNino[]> {
  const res = await solicitudAutenticada(`${API_BASE}/perfiles`, { signal });
  if (!res.ok) throw new Error('Error al obtener perfiles desde la API');
  const json = await res.json();
  return json.data;
}

export async function crearNuevoPerfil(payload: {
  nombre_apodo: string;
  fecha_nacimiento: string;
  tipo_sordera: TipoSordera;
  nivel_lectura: NivelLectura;
}): Promise<PerfilNino> {
  const res = await solicitudAutenticada(`${API_BASE}/perfiles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await leerRespuesta<{ data: PerfilNino }>(res);
  return json.data;
}

export async function actualizarPerfilAdaptativo(
  id_perfil: number,
  token: string,
  payload: {
    nombre_apodo?: string;
    tipo_sordera?: TipoSordera;
    nivel_lectura?: NivelLectura;
  }
): Promise<PerfilNino> {
  const res = await solicitudAutenticada(`${API_BASE}/perfiles/${id_perfil}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, token);
  if (res.status === 401) throw new SesionTutorVencida();
  if (!res.ok) throw new Error('Error al actualizar perfil en PostgreSQL');
  const json = await res.json();
  return json.data;
}

export async function fetchCuentos(params?: {
  tipo?: string;
  nivel_lectura?: string;
  id_perfil?: number;
}, signal?: AbortSignal): Promise<Cuento[]> {
  const search = new URLSearchParams();
  if (params?.tipo) search.set('tipo', params.tipo);
  if (params?.nivel_lectura) search.set('nivel_lectura', params.nivel_lectura);
  if (params?.id_perfil) search.set('id_perfil', String(params.id_perfil));

  const res = await solicitudAutenticada(`${API_BASE}/cuentos?${search.toString()}`, { signal });
  if (!res.ok) throw new Error('Error al obtener catálogo de cuentos desde la API');
  const json = await res.json();
  return json.data;
}

export class ErrorRegistroIntento extends Error {
  constructor(public readonly status: number) {
    super('No se pudo registrar el intento.');
  }
}

export async function enviarMetricaIntento(payload: {
  id_perfil: number;
  id_ejercicio: number;
  porcentaje_precision: number;
  clave_cliente?: string;
  fecha_hora_cliente?: string;
}): Promise<{
  source?: 'postgresql' | 'in-memory-fallback';
  puntos_acumulados_actualizados?: number;
  retroalimentacion: {
    titulo: string;
    mensaje: string;
    icono: string;
  };
  cuento_completado?: boolean;
  id_cuento?: number;
  data?: MetricaIntento;
}> {
  const res = await solicitudAutenticada(`${API_BASE}/metricas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: payload.clave_cliente ? AbortSignal.timeout(4500) : undefined,
  });
  if (!res.ok) throw new ErrorRegistroIntento(res.status);
  return await res.json();
}

export async function fetchEstadisticasPerfil(
  id_perfil: number,
  token: string
): Promise<EstadisticasPerfilData> {
  const res = await solicitudAutenticada(`${API_BASE}/metricas/perfil/${id_perfil}`, {}, token);
  if (res.status === 401) throw new SesionTutorVencida();
  if (!res.ok) throw new Error('Error al obtener estadísticas del perfil desde PostgreSQL');
  const json = await res.json();
  return json.data;
}

export async function fetchRecompensas(id_perfil: number, signal?: AbortSignal): Promise<Recompensa[]> {
  const res = await solicitudAutenticada(`${API_BASE}/recompensas?id_perfil=${id_perfil}`, { signal });
  if (!res.ok) throw new Error('Error al obtener recompensas desde PostgreSQL');
  const json = await res.json();
  return json.data;
}

export async function canjearRecompensaApi(
  id_perfil: number,
  id_recompensa: number
): Promise<{
  ok: boolean;
  mensaje: string;
  puntos_acumulados_actualizados?: number;
}> {
  const res = await solicitudAutenticada(`${API_BASE}/recompensas/canjear`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_perfil, id_recompensa }),
  });
  const json = await res.json();
  if (!res.ok) {
    return { ok: false, mensaje: json.error || 'No se pudo realizar el canje' };
  }
  return {
    ok: true,
    mensaje: json.message,
    puntos_acumulados_actualizados: json.puntos_acumulados_actualizados,
  };
}
