import { Request, Response } from 'express';
import { query } from '../config/db';
import { PerfilNino, TipoSordera, NivelLectura } from '../models/types';

const TIPOS_SORDERA_VALIDOS: TipoSordera[] = ['TOTAL', 'PARCIAL'];
const NIVELES_LECTURA_VALIDOS: NivelLectura[] = [
  'NO_LECTOR',
  'LECTURA_INICIAL',
  'LECTOR_AVANZADO',
];

/**
 * CU-01 / CU-02: Listar todos los perfiles adaptativos de niños registrados
 */
export const getPerfiles = async (_req: Request, res: Response): Promise<void> => {
  const sesion = res.locals.sesion;
  try {
    const result = await query(
      `SELECT id_perfil, id_tutor, nombre_apodo, fecha_nacimiento,
              tipo_sordera, nivel_lectura, puntos_acumulados
       FROM TABLA_PERFIL
       WHERE id_tutor = $1 AND ($2::int IS NULL OR id_perfil = $2)
       ORDER BY id_perfil`,
      [sesion.idTutor, sesion.rol === 'nino' ? sesion.idPerfil : null]
    );
    res.json({ source: 'postgresql', total: result.rowCount, data: result.rows });
  } catch {
    res.status(503).json({ error: 'La base de datos no está disponible.' });
  }
};

/**
 * CU-01: Obtener detalle de un perfil adaptativo por su ID (Inicio de Sesión del Niño)
 */
export const getPerfilById = async (req: Request, res: Response): Promise<void> => {
  const idPerfil = Number(req.params.id);

  if (Number.isNaN(idPerfil)) {
    res.status(400).json({ error: 'ID de perfil inválido' });
    return;
  }

  try {
    const perfilRes = await query<PerfilNino>(
      `SELECT id_perfil, id_tutor, nombre_apodo, fecha_nacimiento,
              tipo_sordera, nivel_lectura, puntos_acumulados
       FROM TABLA_PERFIL WHERE id_perfil = $1 AND id_tutor = $2`,
      [idPerfil, res.locals.idTutor]
    );

    if (perfilRes.rowCount === 0) {
      res.status(404).json({ error: 'Perfil infantil no encontrado' });
      return;
    }

    const progresoRes = await query(
      `SELECT pc.*, c.titulo AS titulo_cuento, c.tipo AS tipo_cuento
       FROM TABLA_PROGRESO_CUENTO pc
       JOIN TABLA_CUENTO c ON pc.id_cuento = c.id_cuento
       WHERE pc.id_perfil = $1
       ORDER BY pc.id_cuento ASC`,
      [idPerfil]
    );

    const canjesRes = await query(
      `SELECT cr.*, r.nombre AS nombre_recompensa, r.icono_url, r.costo_puntos
       FROM TABLA_CANJE_RECOMPENSA cr
       JOIN TABLA_RECOMPENSA r ON cr.id_recompensa = r.id_recompensa
       WHERE cr.id_perfil = $1
       ORDER BY cr.fecha_canje DESC`,
      [idPerfil]
    );

    res.json({
      source: 'postgresql',
      data: {
        ...perfilRes.rows[0],
        progreso_cuentos: progresoRes.rows,
        recompensas_canjeadas: canjesRes.rows,
      },
    });
  } catch {
    res.status(503).json({ error: 'La base de datos no está disponible.' });
  }
};

/**
 * CU-02: Crear Cuenta / Gestionar Perfil (Padre/Tutor registra nuevo perfil infantil)
 */
export const createPerfil = async (req: Request, res: Response): Promise<void> => {
  const {
    nombre_apodo,
    fecha_nacimiento,
    tipo_sordera,
    nivel_lectura,
  } = req.body;

  if (typeof nombre_apodo !== 'string' || !nombre_apodo.trim() || nombre_apodo.trim().length > 100 ||
      typeof fecha_nacimiento !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha_nacimiento)) {
    res.status(400).json({
      error: 'Escribe un nombre de hasta 100 caracteres y una fecha de nacimiento válida.',
    });
    return;
  }

  const nacimiento = new Date(`${fecha_nacimiento}T00:00:00.000Z`);
  if (Number.isNaN(nacimiento.getTime()) || nacimiento.toISOString().slice(0, 10) !== fecha_nacimiento) {
    res.status(400).json({ error: 'La fecha de nacimiento no es válida.' });
    return;
  }

  if (!TIPOS_SORDERA_VALIDOS.includes(tipo_sordera)) {
    res.status(400).json({
      error: `tipo_sordera inválido. Valores permitidos: ${TIPOS_SORDERA_VALIDOS.join(', ')}`,
    });
    return;
  }

  if (!NIVELES_LECTURA_VALIDOS.includes(nivel_lectura)) {
    res.status(400).json({
      error: `nivel_lectura inválido. Valores permitidos: ${NIVELES_LECTURA_VALIDOS.join(', ')}`,
    });
    return;
  }

  try {
    const result = await query<PerfilNino>(
      `INSERT INTO TABLA_PERFIL (id_tutor, nombre_apodo, fecha_nacimiento, tipo_sordera, nivel_lectura, puntos_acumulados)
       VALUES ($1, $2, $3, $4, $5, 0)
       RETURNING id_perfil, id_tutor, nombre_apodo, fecha_nacimiento,
                 tipo_sordera, nivel_lectura, puntos_acumulados`,
      [res.locals.idTutor, nombre_apodo.trim(), fecha_nacimiento, tipo_sordera, nivel_lectura]
    );

    res.status(201).json({
      source: 'postgresql',
      message: 'Perfil adaptativo creado exitosamente',
      data: result.rows[0],
    });
  } catch {
    res.status(503).json({ error: 'La base de datos no está disponible.' });
  }
};

/**
 * CU-02: Actualizar configuración adaptativa del perfil (tipo_sordera, nivel_lectura o nombre_apodo)
 */
export const updatePerfil = async (req: Request, res: Response): Promise<void> => {
  const idPerfil = Number(req.params.id);
  const { nombre_apodo, tipo_sordera, nivel_lectura } = req.body;

  if (Number.isNaN(idPerfil)) {
    res.status(400).json({ error: 'ID de perfil inválido' });
    return;
  }

  if (tipo_sordera && !TIPOS_SORDERA_VALIDOS.includes(tipo_sordera)) {
    res.status(400).json({ error: 'tipo_sordera debe ser TOTAL o PARCIAL' });
    return;
  }

  if (nivel_lectura && !NIVELES_LECTURA_VALIDOS.includes(nivel_lectura)) {
    res.status(400).json({
      error: 'nivel_lectura debe ser NO_LECTOR, LECTURA_INICIAL o LECTOR_AVANZADO',
    });
    return;
  }

  try {
    const result = await query<PerfilNino>(
      `UPDATE TABLA_PERFIL
       SET nombre_apodo = COALESCE($1, nombre_apodo),
           tipo_sordera = COALESCE($2, tipo_sordera),
           nivel_lectura = COALESCE($3, nivel_lectura)
       WHERE id_perfil = $4 AND id_tutor = $5
       RETURNING id_perfil, id_tutor, nombre_apodo, fecha_nacimiento,
                 tipo_sordera, nivel_lectura, puntos_acumulados`,
      [nombre_apodo || null, tipo_sordera || null, nivel_lectura || null, idPerfil, res.locals.idTutor]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Perfil no encontrado' });
      return;
    }

    res.json({
      source: 'postgresql',
      message: 'Perfil adaptativo actualizado correctamente',
      data: result.rows[0],
    });
  } catch {
    res.status(503).json({ error: 'La base de datos no está disponible.' });
  }
};

/**
 * Listar tutores registrados (TABLA_TUTOR)
 */
export const getTutores = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await query(
      'SELECT id_tutor, nombre, email, fecha_registro FROM TABLA_TUTOR WHERE id_tutor = $1',
      [res.locals.idTutor]
    );
    res.json({ source: 'postgresql', data: result.rows });
  } catch {
    res.status(503).json({ error: 'La base de datos no está disponible.' });
  }
};

