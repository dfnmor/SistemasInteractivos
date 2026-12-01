BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tutor_correo_canonico ON TABLA_TUTOR (lower(email));
ALTER TABLE TABLA_PERFIL ADD COLUMN IF NOT EXISTS codigo_acceso_hash CHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS idx_perfil_codigo_acceso ON TABLA_PERFIL (codigo_acceso_hash);

COMMIT;
