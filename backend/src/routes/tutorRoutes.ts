import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Request, RequestHandler, Response, Router } from 'express';
import { query } from '../config/db';

const router = Router();
const derivar = promisify(scrypt) as (
  clave: string, sal: string, longitud: number, opciones: { N: number; r: number; p: number; maxmem: number }
) => Promise<Buffer>;
const OPCIONES = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const DURACION = 8 * 60 * 60 * 1000;
const VENTANA = 15 * 60 * 1000;
const CODIGO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const HASH_DEMO = '$2b$10$MeexuuHashTutorDemo2026ArditaS1234567890';

type Identidad =
  | { rol: 'tutor'; idTutor: number }
  | { rol: 'nino'; idTutor: number; idPerfil: number };
type Sesion = Identidad & { vence: number };

const sesiones = new Map<string, Sesion>();
const intentos = new Map<string, { total: number; vence: number }>();

function tokenDe(req: Request): string {
  return req.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1] ?? '';
}

function digest(valor: string) {
  return createHash('sha256').update(valor).digest();
}

function correoDe(req: Request): string {
  return typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
}

async function prepararClave(clave: string) {
  const sal = randomBytes(16).toString('hex');
  const hash = await derivar(clave, sal, 64, OPCIONES);
  return `scrypt$${sal}$${hash.toString('hex')}`;
}

async function claveCorrecta(clave: string, guardada: string | undefined) {
  const partes = guardada?.match(/^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/);
  const calculada = await derivar(clave, partes?.[1] ?? '0'.repeat(32), 64, OPCIONES);
  return partes ? timingSafeEqual(calculada, Buffer.from(partes[2], 'hex')) : false;
}

function responderSesion(res: Response, identidad: Identidad, status = 200) {
  const ahora = Date.now();
  for (const [token, sesion] of sesiones) {
    if (sesion.vence <= ahora) sesiones.delete(token);
  }
  const token = randomBytes(32).toString('hex');
  const sesion = { ...identidad, vence: ahora + DURACION };
  sesiones.set(token, sesion);
  res.status(status).json({ token, ...sesion });
}

function limitar(operacion: string, maximo: number): RequestHandler {
  return (req, res, next) => {
    const ahora = Date.now();
    for (const [origen, intento] of intentos) {
      if (intento.vence <= ahora) intentos.delete(origen);
    }
    const origen = `${operacion}:${req.ip ?? 'desconocido'}`;
    const intento = intentos.get(origen) ?? { total: 0, vence: ahora + VENTANA };
    if (intento.total >= maximo) {
      res.set('Retry-After', String(Math.ceil((intento.vence - ahora) / 1000)));
      res.status(429).json({ error: 'Demasiados intentos. Prueba de nuevo en unos minutos.' });
      return;
    }
    intento.total++;
    intentos.set(origen, intento);
    next();
  };
}

export const requerirSesion: RequestHandler = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const token = tokenDe(req);
  const sesion = sesiones.get(token);
  if (!sesion || sesion.vence <= Date.now()) {
    sesiones.delete(token);
    res.status(401).json({ error: 'Inicia sesión para continuar.' });
    return;
  }
  res.locals.sesion = sesion;
  res.locals.idTutor = sesion.idTutor;
  next();
};

export const requerirTutor: RequestHandler[] = [requerirSesion, (_req, res, next) => {
  if (res.locals.sesion.rol !== 'tutor') {
    res.status(403).json({ error: 'Esta sección es para tutores.' });
    return;
  }
  next();
}];

// Limita las rutas de práctica y canje al perfil autorizado por la sesión.
export function autorizarPerfil(idSolicitado: (req: Request) => unknown): RequestHandler {
  return async (req, res, next) => {
    const sesion = res.locals.sesion as Sesion;
    const id = Number(idSolicitado(req));
    if (!Number.isSafeInteger(id) || id < 1) {
      res.status(400).json({ error: 'Selecciona un perfil infantil válido.' });
      return;
    }
    if (sesion.rol === 'nino' && id !== sesion.idPerfil) {
      res.status(403).json({ error: 'No puedes acceder a ese perfil.' });
      return;
    }
    try {
      const perfil = await query('SELECT 1 FROM TABLA_PERFIL WHERE id_perfil = $1 AND id_tutor = $2', [id, sesion.idTutor]);
      if (!perfil.rowCount) {
        res.status(403).json({ error: 'No puedes acceder a ese perfil.' });
        return;
      }
      next();
    } catch {
      res.status(503).json({ error: 'La base de datos no está disponible.' });
    }
  };
}

router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.post('/registro', limitar('registro', 8), async (req, res) => {
  const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
  const email = correoDe(req);
  const clave = req.body?.clave;
  if (!nombre || nombre.length > 100 || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof clave !== 'string' || clave.length < 12 || clave.length > 256) {
    res.status(400).json({ error: 'Escribe tu nombre, un correo válido y una contraseña de 12 a 256 caracteres.' });
    return;
  }
  try {
    const hash = await prepararClave(clave);
    const { rows } = await query<{ id_tutor: number }>(
      'INSERT INTO TABLA_TUTOR (nombre, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id_tutor',
      [nombre, email, hash]
    );
    if (!rows.length) {
      res.status(409).json({ error: 'Ya existe una cuenta con ese correo. Inicia sesión.' });
      return;
    }
    responderSesion(res, { rol: 'tutor', idTutor: rows[0].id_tutor }, 201);
  } catch {
    res.status(503).json({ error: 'No se pudo registrar la cuenta. Revisa la conexión al servidor.' });
  }
});

router.post('/sesion', limitar('tutor', 12), async (req, res) => {
  const email = correoDe(req);
  const clave = req.body?.clave;
  if (!email || email.length > 150 || typeof clave !== 'string' || clave.length > 256) {
    res.status(400).json({ error: 'Escribe tu correo y contraseña.' });
    return;
  }
  try {
    const { rows } = await query<{ id_tutor: number; password_hash: string }>(
      'SELECT id_tutor, password_hash FROM TABLA_TUTOR WHERE lower(email) = $1', [email]
    );
    const tutor = rows[0];
    const accesoMigrado = await claveCorrecta(clave, tutor?.password_hash);
    const anterior = process.env.TUTOR_ACCESS_PASSWORD;
    const puedeMigrar = tutor?.password_hash === HASH_DEMO &&
      tutor.id_tutor === Number(process.env.TUTOR_ID ?? 1) &&
      anterior && anterior.length >= 12 && timingSafeEqual(digest(clave), digest(anterior));
    if (!tutor || (!accesoMigrado && !puedeMigrar)) {
      res.status(401).json({ error: 'El correo o la contraseña no son correctos.' });
      return;
    }
    if (puedeMigrar) {
      await query('UPDATE TABLA_TUTOR SET password_hash = $1 WHERE id_tutor = $2 AND password_hash = $3',
        [await prepararClave(clave), tutor.id_tutor, HASH_DEMO]);
    }
    iniciarSesionCorrecta(req, 'tutor');
    responderSesion(res, { rol: 'tutor', idTutor: tutor.id_tutor });
  } catch {
    res.status(503).json({ error: 'No se pudo iniciar sesión. Revisa la conexión al servidor.' });
  }
});

function iniciarSesionCorrecta(req: Request, operacion: string) {
  intentos.delete(`${operacion}:${req.ip ?? 'desconocido'}`);
}

router.post('/nino/sesion', limitar('nino', 12), async (req, res) => {
  const entrada = req.body?.codigo;
  const codigo = typeof entrada === 'string' && entrada.length <= 24 ? entrada.toUpperCase().replace(/[\s-]/g, '') : '';
  if (!/^[2-9A-HJ-NP-Z]{10}$/.test(codigo)) {
    res.status(400).json({ error: 'Escribe el código de diez caracteres que te dio tu tutor.' });
    return;
  }
  try {
    const { rows } = await query<{ id_perfil: number; id_tutor: number }>(
      'SELECT id_perfil, id_tutor FROM TABLA_PERFIL WHERE codigo_acceso_hash = $1', [digest(codigo).toString('hex')]
    );
    const perfil = rows[0];
    if (!perfil) {
      res.status(401).json({ error: 'Ese código no funciona. Pídele a tu tutor que lo revise.' });
      return;
    }
    iniciarSesionCorrecta(req, 'nino');
    responderSesion(res, { rol: 'nino', idTutor: perfil.id_tutor, idPerfil: perfil.id_perfil });
  } catch {
    res.status(503).json({ error: 'No se pudo comprobar el código. Revisa la conexión al servidor.' });
  }
});

router.post('/perfiles/:id/codigo', requerirTutor, async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({ error: 'Selecciona un perfil infantil válido.' });
    return;
  }
  try {
    const codigo = Array.from({ length: 10 }, () => CODIGO[randomInt(CODIGO.length)]).join('');
    const { rowCount } = await query(
      'UPDATE TABLA_PERFIL SET codigo_acceso_hash = $1 WHERE id_perfil = $2 AND id_tutor = $3',
      [digest(codigo).toString('hex'), id, res.locals.idTutor]
    );
    if (!rowCount) {
      res.status(404).json({ error: 'Perfil infantil no encontrado.' });
      return;
    }
    for (const [token, sesion] of sesiones) {
      if (sesion.rol === 'nino' && sesion.idPerfil === id) sesiones.delete(token);
    }
    res.json({ codigo: `${codigo.slice(0, 5)}-${codigo.slice(5)}` });
  } catch {
    res.status(503).json({ error: 'No se pudo generar el código. Intenta de nuevo.' });
  }
});

router.delete('/sesion', (req, res) => {
  sesiones.delete(tokenDe(req));
  res.status(204).end();
});

export default router;
