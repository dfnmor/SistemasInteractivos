# 🤟🏽 Plataforma Interactiva de LSM y Articulación Oral

> **Clave del Sistema:** `TSI-2026-MEEXUU`  
> **Marco Metodológico:** MEEXUU Framework (Fase 1: Análisis, Fase 2: Diseño y Evaluación DIX09)  
> **Normativa de Accesibilidad:** WCAG 2.2 Nivel AAA (Contraste ≥ 7:1, Blancos Táctiles ≥ 48×48 dp), EN 301 549, ISO/IEC 25010 y Diseño Universal para el Aprendizaje (DUA Principios I, II y III).

Es un sistema interactivo accesible conectado de punta a punta a **PostgreSQL 15+**, diseñado para **niños de 6 años con hipoacusia** (parcial o total) en etapa de adquisición de Lengua de Señas Mexicana (LSM) y articulación oral.

---

## 🔄 Flujo Funcional de Punta a Punta (Conectado a PostgreSQL)

1. **Registro e ingreso (`/`)**: El tutor registra su cuenta y administra los perfiles infantiles en PostgreSQL. Cada niño entra a su perfil con el código emitido por su tutor y conserva el nivel de lectura asignado (`NO_LECTOR`, `LECTURA_INICIAL`, `LECTOR_AVANZADO`).
2. **Catálogo de Cuentos (`/cuentos`)**: Consulta desde `TABLA_CUENTO` los **9 cuentos (3 por cada nivel de lectura)** junto con sus ejercicios reales de `TABLA_EJERCICIO_CUENTO` y el estado de avance en `TABLA_PROGRESO_CUENTO`.
3. **Narrativa de Cuento y Nodos de Práctica**: Reproduce la narración ilustrada completa y permite abrir cada práctica con su video de referencia.
4. **Práctica de Seña — Módulo 1 (`/practica-v1` y `/practica-v2`)**:
   - Activa la cámara real del dispositivo mediante `navigator.mediaDevices.getUserMedia` con el contorno guía superpuesto sobre el video.
   - Evalúa las señas con MediaPipe. Registra los intentos en `TABLA_METRICA_INTENTO` o los conserva localmente mientras se recupera la conexión.
5. **Mejoras de Usabilidad y Accesibilidad DIX09 (`/practica-v2`)**:
   - **a) Cuenta regresiva visual 3-2-1** con íconos grandes y **sin sonido** antes de activar la cámara.
   - **b) Marco animado alrededor del contorno guía** que cambia de aspecto cuando se detecta al niño en el encuadre.
   - **c) Retroalimentación formativa ante fallos**: Reproduce automáticamente la seña de referencia en **cámara lenta (`0.5x`)** con el mensaje **«¡Casi! Intenta otra vez»**, ícono de ánimo (`💪🌟`) y contador de **hasta 3 intentos sin penalización**.
   - **d) Botón grande y siempre visible «Ver seña de nuevo»** (`≥ 48×48 dp`).
   - **e) Multimodalidad y Contraste AAA**: Retroalimentación que combina siempre **ícono + texto + color**, con botones `≥ 48×48 dp` y relación de contraste `≥ 7:1`.
6. **Puntos y Canje de Recompensas**: Al acertar un ejercicio o completar un cuento se suman puntos en `TABLA_PERFIL` en PostgreSQL y se muestran en tiempo real en la barra superior. El niño puede canjear sus puntos por cualquiera de las recompensas de `TABLA_RECOMPENSA`, registrando el canje en `TABLA_CANJE_RECOMPENSA`.
7. **Panel del Tutor (`/tutor`)**: Muestra en vivo desde PostgreSQL el progreso por cuento (`TABLA_PROGRESO_CUENTO`), el historial de intentos (`TABLA_METRICA_INTENTO`), la precisión promedio y las recompensas canjeadas (`TABLA_CANJE_RECOMPENSA`).

---

## Práctica de señas

La aplicación usa `/practica-v2` para las sesiones infantiles. En el código se conserva la vista de comparación DIX09 en `frontend/src/views/PracticaSenaV1View.tsx`.

## 🚀 Pasos Exactos para Levantar el Sistema Completo

### 1. Clonar el Repositorio

```bash
git clone https://github.com/dfnmor/SistemasInteractivos.git
cd SistemasInteractivos
```

### 2. Levantar PostgreSQL 15 con Docker Compose

```bash
docker-compose up -d
```

Verifica que el contenedor `meexuu_postgres_db` esté corriendo en el puerto `5432`:

```bash
docker ps
```

### 3. Ejecutar `schema.sql` y `seed.sql` en PostgreSQL (`db_meexuu`)

Al iniciar el contenedor por primera vez, Docker ejecuta automáticamente `/database/schema.sql` y `/database/seed.sql`. Para ejecutarlos o recargarlos manualmente en cualquier momento:

**Opción A — Usando Docker CLI:**
```bash
docker exec -i meexuu_postgres_db psql -U meexuu_admin -d db_meexuu < database/schema.sql
docker exec -i meexuu_postgres_db psql -U meexuu_admin -d db_meexuu < database/seed.sql
```

**Opción B — Usando el script automatizado del Backend:**
```bash
cd backend
npm install
npm run db:migrate
```
*(Este comando aplica en orden `/database/schema.sql` y `/database/seed.sql`, insertando 1 tutor, 2 perfiles de ejemplo con sordera parcial y total, 9 cuentos —3 por nivel—, 27 ejercicios y 3 recompensas).*

Si la base ya existía antes de añadir las imágenes de señas, los scripts de inicialización de Docker no se vuelven a ejecutar automáticamente. Aplica la migración aditiva sin borrar datos:

En PowerShell, desde la raíz del repositorio:

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -LiteralPath 'database/migrations/001_imagen_sena.sql' -Raw -Encoding UTF8 | docker exec -i meexuu_postgres_db psql -X -v ON_ERROR_STOP=1 --single-transaction -U meexuu_admin -d db_meexuu
```

### 4. Levantar el Servidor Backend (`/backend`)

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

- Servidor activo en: `http://localhost:4000`
- Endpoint de verificación de salud y conexión a PostgreSQL: `http://localhost:4000/api/health`

### 5. Levantar la Aplicación Frontend (`/frontend`)

En otra terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

- Cliente web activo en: `http://localhost:5173`

---

### Controles accesibles (DIX11)

- **Teclado.** Usa Tab o las flechas para mover el foco y Enter o Espacio para activar el control resaltado. En práctica, Espacio pausa o reanuda cuando el foco está fuera de un control, R muestra la seña otra vez y N pasa a la siguiente.
- **Pulsador.** Activa **Barrido con pulsador**. El foco cambia cada 2,5 segundos. Configura el pulsador para enviar Enter o Espacio y activar el control resaltado.
- **Gestos.** Cuando aparezca el resultado, baja la mano y mantenla abierta arriba a la izquierda durante dos segundos para reintentar. Para avanzar, mantén el pulgar hacia arriba durante dos segundos. El anillo indica cuánto falta.
- **Avance automático.** Actívalo desde la práctica de señas. Tras un acierto, hay cuatro segundos para pausar el avance. Al reanudar, continúa el tiempo restante. El avance se detiene al terminar el cuento o activar Pausa Sensorial.

### Práctica de señas sin internet (DIX12)

Sirve el frontend compilado por HTTPS o en `localhost`. Para verificarlo en local, usa `npm run build` y luego `npm run preview` desde `frontend`. Abre la app con conexión, selecciona el perfil y espera el mensaje **Práctica disponible sin internet en este dispositivo**. Después, podrás volver a abrir la app en ese navegador y usar el reconocimiento de manos y las guías locales. La preparación se realiza una vez por versión. Los videos de WikiSigns siguen disponibles cuando hay internet.

Si falta luz, hay contraluz o aparecen varias personas en el encuadre, la práctica muestra un aviso y suspende la captura. Al hacer una pausa o recargar durante un intento, se conservan la seña y los segundos pendientes. La captura se reanuda al volver a colocar la mano en el marco. El navegador guarda esos datos y los resultados pendientes, sin conservar imágenes ni video.

Para una base existente, aplica la migración aditiva `database/migrations/002_intentos_sin_conexion.sql`. Desde PowerShell, con el contenedor del proyecto activo:

```powershell
Get-Content -Raw -Encoding UTF8 database/migrations/002_intentos_sin_conexion.sql | docker exec -i meexuu_postgres_db psql -v ON_ERROR_STOP=1 -U meexuu_admin -d db_meexuu
```

Los resultados obtenidos sin conexión se envían cuando la app vuelve a estar en línea y PostgreSQL está disponible. Mientras tanto, quedan pendientes las estrellas y el progreso del panel.

Los modelos locales provienen del catálogo oficial de MediaPipe. Se empaquetan junto con los archivos WASM de la versión de `@mediapipe/tasks-vision` registrada en el proyecto.

- [Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker)
- [Face Detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)

### Registro e ingreso

En la portada, abre **Panel del tutor** y elige **Crear cuenta** y registra tu nombre, correo y una contraseña de al menos 12 caracteres. Desde el panel, crea un perfil infantil y genera su código. Desde la portada, el niño pulsa **Iniciar sesión** e ingresa su código. Con esa sesión puede abrir cuentos, practicar y consultar sus trofeos. El panel y las métricas del tutor requieren una sesión de tutor.

Para una base existente, aplica la migración aditiva de cuentas desde PowerShell, en la raíz del repositorio:

```powershell
Get-Content -Raw -Encoding UTF8 database/migrations/003_cuentas_y_acceso_infantil.sql | docker exec -i meexuu_postgres_db psql -v ON_ERROR_STOP=1 -U meexuu_admin -d db_meexuu
```

Si necesitas conservar el tutor de ejemplo y sus perfiles, configura temporalmente `TUTOR_ACCESS_PASSWORD` y `TUTOR_ID` en el backend. Ingresa con el correo de ese tutor y esa contraseña. El primer ingreso guarda la contraseña de forma segura en PostgreSQL. Las cuentas nuevas se crean directamente en la app. En un despliegue remoto, sirve la app y la API por HTTPS.

### Videos de cuentos y articulación

Cada cuento incluye una narración original ilustrada, con voz sintetizada en español y subtítulos integrados. Las nueve demostraciones de articulación usan un modelo animado de la boca. Los MP4 se empaquetan con la app y quedan disponibles al completar la preparación sin conexión. Los clips de referencia en LSM se cargan con internet.

PELOTA, LUNA, ÁRBOL y FAMILIA enlazan a las entradas correspondientes del [Diccionario DIELSEME (SEP) alojado en Aulex](https://aulex.org/lsm/). Para regenerar los videos originales del proyecto en Windows se requieren Python con Pillow, FFmpeg y la voz Microsoft Sabina. Usa `python frontend/media/generar_videos.py --ffmpeg RUTA_A_FFMPEG` desde la raíz.

La última escena vista se guarda por perfil y cuento en el navegador. Si no hay una escena guardada, el cuento abre en el primer ejercicio pendiente.

## 👩‍💻 Equipo de Desarrollo (ARDITAS)

- **Olga Daniela Calderón Amezcua** — Investigación, Requerimientos y Estrategias DUA
- **María Fernanda Rodríguez Rodríguez** — Accesibilidad WCAG 2.2 AAA / DUA y Arquitectura UML
- **Evelyn Vanessa Campos Aguayo** — Casos de Uso y Modelado Relacional de Datos
- **Dafneé Alejandra Moreno Juárez** — Ergonomía Infantil, XR/NUI, Librería 3D y Objetos Tangibles (TUI)
- **Yaretzi Castillo Morales** — Diseño UX/UI Inclusivo, Bosquejos Gráficos e Interfaces Dinámicas
- **Revisor Académico:** Dr. Luis Roberto Ramos Aguiar
