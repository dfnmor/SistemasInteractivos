import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const wasmDir = fileURLToPath(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url));
const modelosDir = fileURLToPath(new URL('../recursos/vision/', import.meta.url));
const modelos = ['hand_landmarker.task', 'blaze_face_short_range.tflite'];

export function recursosLocales(): Plugin {
  const vision = new Map([
    ...readdirSync(wasmDir).map((nombre) => [nombre, join(wasmDir, nombre)] as const),
    ...modelos.map((nombre) => [nombre, join(modelosDir, nombre)] as const),
  ]);

  return {
    name: 'recursos-dix12',
    configureServer(server) {
      server.middlewares.use('/vision', (req, res, next) => {
        const nombre = req.url?.split('?')[0].slice(1) ?? '';
        const ruta = vision.get(nombre);
        if (!ruta) return next();
        res.setHeader('Content-Type', nombre.endsWith('.wasm')
          ? 'application/wasm'
          : nombre.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        createReadStream(ruta).on('error', next).pipe(res);
      });
    },
    generateBundle() {
      for (const [nombre, ruta] of vision) {
        this.emitFile({ type: 'asset', fileName: `vision/${nombre}`, source: readFileSync(ruta) });
      }
    },
    writeBundle(salida, bundle) {
      if (!salida.dir) return;
      const imagenes = readdirSync(salida.dir).filter((nombre) => /\.(png|jpe?g)$/i.test(nombre));
      const videos = ['cuentos', 'articulacion'].flatMap((grupo) => {
        const carpeta = join(salida.dir!, 'videos', grupo);
        return existsSync(carpeta) ? readdirSync(carpeta).filter((archivo) => archivo.endsWith('.mp4'))
          .map((archivo) => `videos/${grupo}/${archivo}`) : [];
      });
      const rutas = [...new Set(['index.html', ...Object.keys(bundle), ...imagenes, ...videos])].sort();
      const plantilla = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf-8');
      const hash = createHash('sha256').update(plantilla);
      for (const ruta of rutas) hash.update(ruta).update(readFileSync(join(salida.dir, ruta)));
      const worker = plantilla
        .replace('VERSION_DEL_BUILD', hash.digest('hex').slice(0, 16))
        .replace('[] /* RECURSOS_DEL_BUILD */', JSON.stringify(rutas.map((ruta) => `/${encodeURI(ruta)}`)));
      writeFileSync(join(salida.dir, 'sw.js'), worker);
    },
  };
}
