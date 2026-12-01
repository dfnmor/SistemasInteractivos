const prefijo = 'senas-sonrisas-dix12-';
const cacheActual = prefijo + 'VERSION_DEL_BUILD';
const recursos = [] /* RECURSOS_DEL_BUILD */;
const rutasApp = new Set(['/', '/menu', '/cuentos', '/practica-v1', '/practica-v2', '/articulacion', '/tutor', '/ingreso-nino', '/registro-tutor']);

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(cacheActual).then((cache) =>
    cache.addAll(recursos.map((url) => new Request(url, { cache: 'reload' })))
  ));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const versiones = await caches.keys();
    await Promise.all(versiones.filter((clave) => clave.startsWith(prefijo) && clave !== cacheActual)
      .map((clave) => caches.delete(clave)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;
  const url = new URL(peticion.url);
  if (peticion.method !== 'GET' || url.origin !== self.location.origin) return;
  const pagina = peticion.mode === 'navigate' && rutasApp.has(url.pathname.replace(/\/$/, '') || '/');
  if (!pagina && !recursos.includes(url.pathname)) return;

  evento.respondWith((async () => {
    const cache = await caches.open(cacheActual);
    const guardado = await cache.match(pagina ? '/index.html' : url.pathname);
    if (!guardado) return fetch(peticion);
    const rango = peticion.headers.get('Range');
    if (!rango || !url.pathname.endsWith('.mp4')) return guardado;
    return recuperarRango(guardado, rango);
  })());
});


async function recuperarRango(recurso, rango) {
  const contenido = await recurso.blob();
  const partes = /^bytes=(\d*)-(\d*)$/i.exec(rango);
  const total = contenido.size;
  if (!partes || (!partes[1] && !partes[2])) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }
  const inicio = partes[1] ? Number(partes[1]) : Math.max(0, total - Number(partes[2]));
  const fin = partes[1] && partes[2] ? Math.min(Number(partes[2]), total - 1) : total - 1;
  if (inicio > fin || !Number.isSafeInteger(inicio) || !Number.isSafeInteger(fin)) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }
  return new Response(contenido.slice(inicio, fin + 1), {
    status: 206,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Type': recurso.headers.get('Content-Type') || 'video/mp4',
      'Content-Range': `bytes ${inicio}-${fin}/${total}`,
      'Content-Length': String(fin - inicio + 1),
    },
  });
}
