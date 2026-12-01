import { useEffect, useState } from 'react';

export function useRecursosSinConexion() {
  const [listos, setListos] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let activo = true;
    void navigator.serviceWorker.ready.then(() => { if (activo) setListos(true); });
    return () => { activo = false; };
  }, []);
  return listos;
}

export function useConexion() {
  const [enLinea, setEnLinea] = useState(() => navigator.onLine);
  useEffect(() => {
    const actualizar = () => setEnLinea(navigator.onLine);
    window.addEventListener('online', actualizar);
    window.addEventListener('offline', actualizar);
    return () => {
      window.removeEventListener('online', actualizar);
      window.removeEventListener('offline', actualizar);
    };
  }, []);
  return enLinea;
}
