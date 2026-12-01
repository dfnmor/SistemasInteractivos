import { Request, Response } from 'express';
import { PoolClient } from 'pg';
import { pool, query } from '../config/db';
import { MetricaIntento, ResultadoIntento } from '../models/types';

/**
 * CU-05 / CU-06 / RF-07 / RNF-08 / DIX09:
 * Registrar cada intento en TABLA_METRICA_INTENTO vía API.
 * - Si porcentaje_precision > 60 -> CORRECTO (+25 puntos en la primera aprobación)
 * - Si porcentaje_precision <= 60 -> REINTENTO (0 puntos, sin penalización)
 */
export const registrarMetricaIntento = async (req: Request, res: Response): Promise<void> => {
  const { id_perfil, id_ejercicio, porcentaje_precision, clave_cliente, fecha_hora_cliente } = req.body;
  const uuidValido = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  if (clave_cliente !== undefined && (
    typeof clave_cliente !== 'string' || !uuidValido.test(clave_cliente) ||
    typeof fecha_hora_cliente !== 'string' || !Number.isFinite(Date.parse(fecha_hora_cliente))
  )) {
    res.status(400).json({ error: 'El identificador o la fecha del intento son inválidos' });
    return;
  }

  if (
    !id_perfil ||
    !id_ejercicio ||
    porcentaje_precision === undefined ||
    !Number.isFinite(Number(porcentaje_precision))
  ) {
    res.status(400).json({
      error: 'Se requieren id_perfil, id_ejercicio y porcentaje_precision',
    });
    return;
  }

  const precision = Math.round(Math.min(100, Math.max(0, Number(porcentaje_precision))) * 100) / 100;
  const aprobado = precision > 60;
  const resultado: ResultadoIntento = aprobado ? 'CORRECTO' : 'REINTENTO';

  const retroalimentacionDUA =
    resultado === 'CORRECTO'
      ? {
          titulo: '¡Excelente! Seña reconocida correctamente',
          mensaje: `Lograste una precisión del ${precision.toFixed(0)}%.`,
          icono: '🌟',
          nivelConfort: 'ZONA_SEGURA',
        }
      : {
          titulo: '¡Casi! Intenta otra vez',
          mensaje: `Tu ejecución tuvo ${precision.toFixed(0)}% de coincidencia. Observa la seña en cámara lenta (0.5x) e inténtalo de nuevo sin penalización.`,
          icono: '💪',
          nivelConfort: 'ZONA_SEGURA',
        };

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    const ejercicioRes = await client.query<{
      id_cuento: number;
      orden_dificultad: number;
    }>(
      `SELECT e.id_cuento, c.orden_dificultad
       FROM TABLA_EJERCICIO_CUENTO e
       JOIN TABLA_CUENTO c ON c.id_cuento = e.id_cuento
       WHERE e.id_ejercicio = $1`,
      [Number(id_ejercicio)]
    );
    if (ejercicioRes.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Ejercicio no encontrado' });
      return;
    }

    const idCuento = ejercicioRes.rows[0].id_cuento;
    // Serializa la aprobación, los puntos y la verificación de reenvíos por perfil.
    const perfilBloqueado = await client.query<{ puntos_acumulados: number }>(
      'SELECT puntos_acumulados FROM TABLA_PERFIL WHERE id_perfil = $1 FOR UPDATE',
      [Number(id_perfil)]
    );
    if (!perfilBloqueado.rowCount) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Perfil no encontrado' });
      return;
    }
    if (clave_cliente) {
      const previo = await client.query<MetricaIntento>(
        `SELECT *, fecha_hora AT TIME ZONE current_setting('TimeZone') AS fecha_hora
         FROM TABLA_METRICA_INTENTO WHERE clave_cliente = $1`,
        [clave_cliente]
      );
      const vueltoAEnviar = previo.rows[0];
      if (vueltoAEnviar) {
        if (vueltoAEnviar.id_perfil !== Number(id_perfil) ||
            vueltoAEnviar.id_ejercicio !== Number(id_ejercicio) ||
            Number(vueltoAEnviar.porcentaje_precision) !== precision) {
          await client.query('ROLLBACK');
          res.status(409).json({ error: 'El identificador corresponde a otro intento' });
          return;
        }
        const progreso = await client.query(
          "SELECT 1 FROM TABLA_PROGRESO_CUENTO WHERE id_perfil = $1 AND id_cuento = $2 AND estado = 'COMPLETADO'",
          [Number(id_perfil), idCuento]
        );
        await client.query('COMMIT');
        res.json({
          source: 'postgresql',
          data: vueltoAEnviar,
          id_cuento: idCuento,
          cuento_completado: Boolean(progreso.rowCount),
          puntos_acumulados_actualizados: perfilBloqueado.rows[0].puntos_acumulados,
          retroalimentacion: retroalimentacionDUA,
        });
        return;
      }
    }

    const aprobacionAnterior = await client.query(
      `SELECT 1
       FROM TABLA_METRICA_INTENTO
       WHERE id_perfil = $1 AND id_ejercicio = $2 AND porcentaje_precision > 60
       LIMIT 1`,
      [Number(id_perfil), Number(id_ejercicio)]
    );
    const puntosOtorgados = !aprobado
      ? 0
      : aprobacionAnterior.rowCount === 0
      ? 25
      : 10;
    const valores = [Number(id_perfil), Number(id_ejercicio), precision, resultado, puntosOtorgados];
    const insertRes = clave_cliente
      ? await client.query<MetricaIntento>(
          `INSERT INTO TABLA_METRICA_INTENTO
            (id_perfil, id_ejercicio, porcentaje_precision, resultado, puntos_otorgados, fecha_hora, clave_cliente)
           VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7)
           RETURNING *, fecha_hora AT TIME ZONE current_setting('TimeZone') AS fecha_hora`,
          [...valores, new Date(fecha_hora_cliente).toISOString(), clave_cliente]
        )
      : await client.query<MetricaIntento>(
          `INSERT INTO TABLA_METRICA_INTENTO
            (id_perfil, id_ejercicio, porcentaje_precision, resultado, puntos_otorgados, fecha_hora)
           VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP) RETURNING *`,
          valores
        );

    const perfilRes = await client.query(
      `UPDATE TABLA_PERFIL
       SET puntos_acumulados = puntos_acumulados + $1
       WHERE id_perfil = $2
       RETURNING puntos_acumulados`,
      [puntosOtorgados, Number(id_perfil)]
    );

    const progresoRes = await client.query<{ total: number; aprobados: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (
           WHERE EXISTS (
             SELECT 1
             FROM TABLA_METRICA_INTENTO m
             WHERE m.id_perfil = $1
               AND m.id_ejercicio = e.id_ejercicio
               AND m.porcentaje_precision > 60
           )
         )::int AS aprobados
       FROM TABLA_EJERCICIO_CUENTO e
       WHERE e.id_cuento = $2`,
      [Number(id_perfil), idCuento]
    );
    const cuentoCompletado =
      progresoRes.rows[0].total > 0 &&
      progresoRes.rows[0].aprobados === progresoRes.rows[0].total;

    await client.query(
      `INSERT INTO TABLA_PROGRESO_CUENTO
         (id_perfil, id_cuento, estado, puntos_obtenidos, fecha_completado)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id_perfil, id_cuento)
       DO UPDATE SET
         estado = EXCLUDED.estado,
         puntos_obtenidos = TABLA_PROGRESO_CUENTO.puntos_obtenidos + EXCLUDED.puntos_obtenidos,
         fecha_completado = CASE
           WHEN EXCLUDED.estado = 'COMPLETADO'
             THEN COALESCE(TABLA_PROGRESO_CUENTO.fecha_completado, EXCLUDED.fecha_completado)
           ELSE NULL
         END`,
      [
        Number(id_perfil),
        idCuento,
        cuentoCompletado ? 'COMPLETADO' : 'EN_PROGRESO',
        puntosOtorgados,
        cuentoCompletado ? new Date().toISOString() : null,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      source: 'postgresql',
      data: insertRes.rows[0],
      id_cuento: idCuento,
      cuento_completado: cuentoCompletado,
      puntos_acumulados_actualizados: perfilRes.rows[0]?.puntos_acumulados,
      retroalimentacion: retroalimentacionDUA,
    });
  } catch (_err) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('[Métricas] No se pudo revertir la transacción:', rollbackError);
      }
    }
    res.status(503).json({ error: 'El intento se podrá sincronizar cuando PostgreSQL esté disponible.' });
  } finally {
    client?.release();
  }
};

/**
 * CU-07 / CU-08 / RF-12:
 * Obtener panel de seguimiento con datos reales desde PostgreSQL:
 * - Progreso por cuento (TABLA_PROGRESO_CUENTO)
 * - Intentos registrados (TABLA_METRICA_INTENTO)
 * - Precisión promedio
 * - Recompensas canjeadas (TABLA_CANJE_RECOMPENSA)
 */
export const getEstadisticasPerfil = async (req: Request, res: Response): Promise<void> => {
  const idPerfil = Number(req.params.id_perfil);

  if (Number.isNaN(idPerfil)) {
    res.status(400).json({ error: 'id_perfil inválido' });
    return;
  }

  try {
    const perfilRes = await query(
      `SELECT id_perfil, id_tutor, nombre_apodo, fecha_nacimiento, tipo_sordera, nivel_lectura, puntos_acumulados
       FROM TABLA_PERFIL WHERE id_perfil = $1 AND id_tutor = $2`,
      [idPerfil, res.locals.idTutor]
    );

    if (perfilRes.rowCount === 0) {
      res.status(404).json({ error: 'Perfil no encontrado' });
      return;
    }

    const metricasRes = await query(
      `SELECT m.*, m.fecha_hora AT TIME ZONE current_setting('TimeZone') AS fecha_hora,
              e.palabra_o_sena, c.titulo AS titulo_cuento, c.tipo AS tipo_cuento
       FROM TABLA_METRICA_INTENTO m
       JOIN TABLA_EJERCICIO_CUENTO e ON m.id_ejercicio = e.id_ejercicio
       JOIN TABLA_CUENTO c ON e.id_cuento = c.id_cuento
       WHERE m.id_perfil = $1
       ORDER BY m.fecha_hora DESC`,
      [idPerfil]
    );

    const progresoRes = await query(
      `SELECT pc.*, c.titulo AS titulo_cuento, c.tipo AS tipo_cuento, c.nivel_lectura
       FROM TABLA_PROGRESO_CUENTO pc
       JOIN TABLA_CUENTO c ON pc.id_cuento = c.id_cuento
       WHERE pc.id_perfil = $1
       ORDER BY pc.id_cuento ASC`,
      [idPerfil]
    );

    const canjesRes = await query(
      `SELECT cr.id_canje, cr.id_perfil, cr.id_recompensa, cr.fecha_canje,
              r.nombre AS nombre_recompensa, r.icono_url, r.costo_puntos
       FROM TABLA_CANJE_RECOMPENSA cr
       JOIN TABLA_RECOMPENSA r ON cr.id_recompensa = r.id_recompensa
       WHERE cr.id_perfil = $1
       ORDER BY cr.fecha_canje DESC`,
      [idPerfil]
    );

    const metricas = metricasRes.rows;
    const progresos = progresoRes.rows;
    const canjes = canjesRes.rows;

    const cuentosCompletados = progresos.filter((p) => p.estado === 'COMPLETADO').length;
    const senasAcertadas = metricas.filter(
      (m) => m.tipo_cuento === 'LSM' && m.resultado === 'CORRECTO'
    ).length;
    const palabrasPronunciadas = metricas.filter(
      (m) => m.tipo_cuento === 'ARTICULACION' && m.resultado === 'CORRECTO'
    ).length;
    const precisionPromedio =
      metricas.length > 0
        ? Number(
            (
              metricas.reduce((acc, m) => acc + Number(m.porcentaje_precision), 0) /
              metricas.length
            ).toFixed(1)
          )
        : 0;

    res.json({
      source: 'postgresql',
      data: {
        perfil: perfilRes.rows[0],
        resumen: {
          cuentos_completados: cuentosCompletados,
          cuentos_en_progreso: progresos.filter((p) => p.estado === 'EN_PROGRESO').length,
          senas_acertadas: senasAcertadas,
          palabras_pronunciadas: palabrasPronunciadas,
          total_intentos: metricas.length,
          precision_promedio: precisionPromedio,
          tiempo_uso_estimado_min: Math.max(10, metricas.length * 4 + cuentosCompletados * 8),
        },
        progreso_cuentos: progresos,
        historial_intentos: metricas,
        recompensas_canjeadas: canjes,
      },
    });
  } catch {
    res.status(503).json({ error: 'La base de datos no está disponible.' });
  }
};
