import { Pool, QueryResult, QueryResultRow } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Configuración del Pool de PostgreSQL (`db_meexuu`)
 */
export const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'db_meexuu',
  user: process.env.DB_USER || 'meexuu_admin',
  password: process.env.DB_PASSWORD || 'meexuu_secret_2026',
  connectionTimeoutMillis: 3000,
  idleTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.warn('[DB Pool Warning] Error inesperado en cliente inactivo de PostgreSQL:', err.message);
});

/**
 * Verificación de salud de la conexión con PostgreSQL (Docker `db_meexuu`)
 */
export async function checkDatabaseConnection(): Promise<{
  connected: boolean;
  database: string;
  serverTime?: string;
  mode: 'postgresql' | 'offline';
  error?: string;
}> {
  const dbName = process.env.DB_NAME || 'db_meexuu';
  try {
    const result = await pool.query('SELECT NOW() as server_time, current_database() as db_name');
    return {
      connected: true,
      database: result.rows[0]?.db_name || dbName,
      serverTime: result.rows[0]?.server_time,
      mode: 'postgresql',
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error de conexión desconocido';
    return {
      connected: false,
      database: dbName,
      mode: 'offline',
      error: message,
    };
  }
}

/**
 * Helper para ejecutar consultas SQL en PostgreSQL
 */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}
