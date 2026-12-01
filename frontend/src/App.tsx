import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  PerfilNino,
  Cuento,
  Recompensa,
  VistaActiva,
  ConfiguracionAccesibilidad,
  TipoCuento,
} from './types/meexuu';
import {
  fetchPerfiles,
  fetchCuentos,
  fetchRecompensas,
  crearNuevoPerfil,
  enviarMetricaIntento,
  canjearRecompensaApi,
  cerrarSesion,
  EVENTO_SESION_VENCIDA,
  guardarSesion,
  leerSesion,
  type Sesion,
} from './services/api';
import { GestionInfantilView, PortadaInicioView, type DatosPerfilInfantil } from './views/InicioPerfilView';
import { MenuPrincipalView } from './views/MenuPrincipalView';
import { CatalogoCuentosView } from './views/CatalogoCuentosView';
import { ModuloLSMView } from './views/ModuloLSMView';
import { ModuloArticulacionView } from './views/ModuloArticulacionView';
import { AccesoView } from './views/AccesoTutorView';
import { PanelTutorView } from './views/PanelTutorView';
import { useNavegacionAccesible } from './utils/navegacionAccesible';
import {
  guardarCatalogoLocal,
  guardarResultadoLSM,
  leerCatalogoLocal,
  sincronizarResultadosLocales,
} from './services/practicaLocal';

function resolveVistaFromPathname(pathname: string): VistaActiva {
  if (pathname === '/practica-v1') return 'PRACTICA_V1';
  if (pathname === '/practica-v2') return 'PRACTICA_V2';
  if (pathname === '/menu') return 'MENU_PRINCIPAL';
  if (pathname === '/cuentos') return 'CATALOGO_CUENTOS';
  if (pathname === '/articulacion') return 'MODULO_2_ARTICULACION';
  if (pathname === '/tutor') return 'PANEL_TUTOR';
  if (pathname === '/ingreso-nino') return 'INGRESO_NINO';
  if (pathname === '/registro-tutor') return 'REGISTRO_TUTOR';
  return 'INICIO_PERFIL';
}

const vistasInfantiles: VistaActiva[] = ['MENU_PRINCIPAL', 'CATALOGO_CUENTOS', 'PRACTICA_V2', 'MODULO_2_ARTICULACION'];

function perfilVacio(sesion: Sesion | null): PerfilNino {
  return {
    id_perfil: sesion?.rol === 'nino' ? sesion.idPerfil : 0,
    id_tutor: sesion?.idTutor ?? 0,
    nombre_apodo: '',
    fecha_nacimiento: '',
    tipo_sordera: 'TOTAL',
    nivel_lectura: 'NO_LECTOR',
    puntos_acumulados: 0,
  };
}

export const App: React.FC = () => {
  const [vistaSolicitada, setVistaActiva] = useState<VistaActiva>(() =>
    resolveVistaFromPathname(window.location.pathname)
  );
  const [sesion, setSesion] = useState(leerSesion);
  const [sesionVencida, setSesionVencida] = useState(false);
  const esTutor = sesion?.rol === 'tutor';
  const esNino = sesion?.rol === 'nino';
  const vistaActiva = esNino && vistaSolicitada !== 'INICIO_PERFIL' && !vistasInfantiles.includes(vistaSolicitada)
    ? 'MENU_PRINCIPAL' : vistaSolicitada;
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const vistaAnterior = useRef(vistaActiva);
  const { barridoActivo, setBarridoActivo } = useNavegacionAccesible(shellRef);

  useEffect(() => {
    if (vistaAnterior.current === vistaActiva) return;
    vistaAnterior.current = vistaActiva;
    mainRef.current?.focus();
  }, [vistaActiva]);

  const [perfiles, setPerfiles] = useState<PerfilNino[]>([]);
  const [errorPerfiles, setErrorPerfiles] = useState('');
  const [perfilActivo, setPerfilActivo] = useState<PerfilNino>(() => perfilVacio(leerSesion()));
  const perfilActualRef = useRef(perfilActivo.id_perfil);
  useEffect(() => {
    perfilActualRef.current = perfilActivo.id_perfil;
  }, [perfilActivo.id_perfil]);
  const [cuentos, setCuentos] = useState<Cuento[]>([]);
  const [idPerfilDelCatalogo, setIdPerfilDelCatalogo] = useState<number | null>(null);
  const [recompensas, setRecompensas] = useState<Recompensa[]>([]);

  const [ejercicioSeleccionado, setEjercicioSeleccionado] = useState<{
    palabra: string;
    idEjercicio: number;
    idCuento?: number;
  }>({ palabra: 'HOLA', idEjercicio: 1, idCuento: 1 });

  const [configAccesibilidad, setConfigAccesibilidad] =
    useState<ConfiguracionAccesibilidad>({
      tamanoTexto: 'NORMAL',
      contraste: 'AAA_ESTANDAR',
      velocidadAnimacion: 1.0,
      nivelDecibeles: 42,
      pausaSensorialActiva: false,
      modoPreExploracionSilenciosa: false,
    });

  const handleNavigate = useCallback((vista: VistaActiva, customPath?: string) => {
    setVistaActiva(vista);
    const defaultPaths: Record<VistaActiva, string> = {
      INICIO_PERFIL: '/',
      INGRESO_NINO: '/ingreso-nino',
      REGISTRO_TUTOR: '/registro-tutor',
      MENU_PRINCIPAL: '/menu',
      CATALOGO_CUENTOS: '/cuentos',
      PRACTICA_V1: '/practica-v1',
      PRACTICA_V2: '/practica-v2',
      MODULO_2_ARTICULACION: '/articulacion',
      PANEL_TUTOR: '/tutor',
    };
    const nextPath = customPath || defaultPaths[vista] || '/';
    const search = window.location.search;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', `${nextPath}${search}`);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setVistaActiva(resolveVistaFromPathname(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (esNino && vistaSolicitada !== vistaActiva) {
      window.history.replaceState({}, '', '/menu');
      setVistaActiva('MENU_PRINCIPAL');
    }
  }, [esNino, vistaActiva, vistaSolicitada]);

  const ultimaCargaPerfil = useRef(0);
  const cargarDatosPerfil = useCallback(async (idPerfil: number) => {
    const solicitud = ++ultimaCargaPerfil.current;
    const limite = AbortSignal.timeout(4500);
    const datos = navigator.onLine ? await Promise.all([
      fetchPerfiles(limite),
      fetchCuentos({ id_perfil: idPerfil }, limite),
      fetchRecompensas(idPerfil, limite),
    ]).catch(() => null) : null;
    const respaldoLocal = datos ? null : leerCatalogoLocal(idPerfil);
    const listaPerfiles = datos?.[0] ?? respaldoLocal?.perfiles ?? [];
    const listaCuentos = datos?.[1] ?? respaldoLocal?.cuentos ?? [];
    const listaRecompensas = datos?.[2] ?? [];
    if (datos) guardarCatalogoLocal(idPerfil, listaPerfiles, listaCuentos);

    if (solicitud !== ultimaCargaPerfil.current) return;
    setPerfiles(listaPerfiles);
    const encontrado = listaPerfiles.find((p) => p.id_perfil === idPerfil);
    if (encontrado) {
      setPerfilActivo(encontrado);
    }
    setCuentos(listaCuentos);
    setIdPerfilDelCatalogo(idPerfil);
    setRecompensas(listaRecompensas);
  }, []);

  const limpiarCuenta = useCallback(() => {
    ultimaCargaPerfil.current++;
    setPerfiles([]);
    setCuentos([]);
    setIdPerfilDelCatalogo(null);
    setRecompensas([]);
    setErrorPerfiles('');
    setEjercicioSeleccionado({ palabra: 'HOLA', idEjercicio: 1, idCuento: 1 });
  }, []);

  const caducarSesion = useCallback(() => {
    if (!sesion) return;
    guardarSesion(null);
    setSesion(null);
    setSesionVencida(true);
    limpiarCuenta();
    setPerfilActivo(perfilVacio(null));
    handleNavigate(sesion.rol === 'tutor' ? 'PANEL_TUTOR' : 'INGRESO_NINO');
  }, [sesion, limpiarCuenta, handleNavigate]);

  useEffect(() => {
    if (!sesion) return;
    const temporizador = window.setTimeout(caducarSesion, Math.max(0, sesion.vence - Date.now()));
    window.addEventListener(EVENTO_SESION_VENCIDA, caducarSesion);
    return () => {
      window.clearTimeout(temporizador);
      window.removeEventListener(EVENTO_SESION_VENCIDA, caducarSesion);
    };
  }, [sesion, caducarSesion]);

  useEffect(() => {
    if (sesion?.rol !== 'tutor') return;
    const solicitud = ++ultimaCargaPerfil.current;
    fetchPerfiles(AbortSignal.timeout(4500)).then((lista) => {
      if (solicitud !== ultimaCargaPerfil.current) return;
      setPerfiles(lista);
      if (lista[0]) setPerfilActivo(lista[0]);
    }).catch((fallo) => {
      if (solicitud === ultimaCargaPerfil.current) setErrorPerfiles(fallo.message);
    });
    return () => { ultimaCargaPerfil.current++; };
  }, [sesion]);

  useEffect(() => {
    if (sesion?.rol !== 'nino') return;
    const { idPerfil } = sesion;
    let activo = true;
    const sincronizar = async () => {
      if (!activo) return;
      const perfilesActualizados = await sincronizarResultadosLocales(idPerfil);
      if (activo && perfilesActualizados.has(idPerfil)) await cargarDatosPerfil(idPerfil);
    };
    const alConectar = () => {
      if (!activo) return;
      void cargarDatosPerfil(idPerfil);
      void sincronizar();
    };
    window.addEventListener('online', alConectar);
    const temporizador = window.setInterval(() => void sincronizar(), 30_000);
    alConectar();
    return () => {
      activo = false;
      ultimaCargaPerfil.current++;
      window.removeEventListener('online', alConectar);
      window.clearInterval(temporizador);
    };
  }, [sesion, cargarDatosPerfil]);

  useEffect(() => {
    const rootHtml = document.documentElement;
    rootHtml.setAttribute('data-contrast', configAccesibilidad.contraste);
    rootHtml.setAttribute('data-font-scale', configAccesibilidad.tamanoTexto);
    const atenuar =
      configAccesibilidad.pausaSensorialActiva ||
      configAccesibilidad.nivelDecibeles > 65;
    rootHtml.setAttribute('data-luminance-attenuated', String(atenuar));
  }, [configAccesibilidad]);

  const handleUpdateConfig = (partial: Partial<ConfiguracionAccesibilidad>) => {
    setConfigAccesibilidad((prev) => ({ ...prev, ...partial }));
  };

  const handleSelectPerfil = (perfil: PerfilNino) => {
    setPerfilActivo(perfil);
  };

  const handleCreatePerfil = async (payload: DatosPerfilInfantil) => {
    const creado = await crearNuevoPerfil(payload);
    setPerfiles((prev) => [...prev, creado]);
    setPerfilActivo(creado);
  };

  const ingresar = (nueva: Sesion) => {
    limpiarCuenta();
    guardarSesion(nueva);
    setSesion(nueva);
    setPerfilActivo(perfilVacio(nueva));
    setSesionVencida(false);
    handleNavigate(nueva.rol === 'tutor' ? 'PANEL_TUTOR'
      : vistasInfantiles.includes(vistaSolicitada) ? vistaSolicitada : 'MENU_PRINCIPAL');
  };

  const salir = (destino: 'INICIO_PERFIL' | 'INGRESO_NINO' = 'INICIO_PERFIL') => {
    if (sesion) void cerrarSesion(sesion.token).catch(() => {});
    guardarSesion(null);
    setSesion(null);
    setSesionVencida(false);
    limpiarCuenta();
    setPerfilActivo(perfilVacio(null));
    handleNavigate(destino);
  };

  const handleCanjearRecompensa = async (
    idRecompensa: number
  ): Promise<{ ok: boolean; mensaje: string }> => {
    const res = await canjearRecompensaApi(perfilActivo.id_perfil, idRecompensa);
    if (res.ok) {
      await cargarDatosPerfil(perfilActivo.id_perfil);
    }
    return { ok: res.ok, mensaje: res.mensaje };
  };

  const handleRegistrarIntento = useCallback(async (
    idEjercicio: number,
    precision: number,
    claveCliente?: string
  ) => {
    const datos = {
      id_perfil: perfilActivo.id_perfil,
      id_ejercicio: idEjercicio,
      porcentaje_precision: precision,
    };
    const res = claveCliente
      ? await guardarResultadoLSM({
          ...datos,
          clave_cliente: claveCliente,
          fecha_hora_cliente: new Date().toISOString(),
        })
      : await enviarMetricaIntento(datos);
    if (!res) {
      return {
        titulo: 'Intento guardado en este dispositivo',
        mensaje: 'El resultado se sincronizará cuando el servidor esté disponible.',
        icono: '💾',
        aviso: 'Intento guardado en este dispositivo. Las estrellas y el progreso se actualizarán al sincronizar.',
      };
    }
    if (typeof res.puntos_acumulados_actualizados === 'number') {
      const puntos = res.puntos_acumulados_actualizados;
      setPerfilActivo((prev) =>
        prev.id_perfil === datos.id_perfil ? { ...prev, puntos_acumulados: puntos } : prev
      );
    }
    if (perfilActualRef.current === datos.id_perfil) {
      await cargarDatosPerfil(datos.id_perfil);
    }
    return {
      ...res.retroalimentacion,
      cuento_completado: res.cuento_completado,
      puntos_otorgados: res.data?.puntos_otorgados,
    };
  }, [cargarDatosPerfil, perfilActivo.id_perfil]);

  const handleCambiarSena = useCallback((
    idEjercicio: number,
    direccion: -1 | 1
  ) => {
    const cuentoActual = cuentos.find((cuento) =>
      cuento.ejercicios?.some((ejercicio) => ejercicio.id_ejercicio === idEjercicio)
    );
    if (!cuentoActual) return;

    const ejercicios = cuentoActual.ejercicios
      ?.slice()
      .sort((a, b) => a.orden_en_cuento - b.orden_en_cuento) || [];
    const indiceActual = ejercicios.findIndex(
      (ejercicio) => ejercicio.id_ejercicio === idEjercicio
    );
    const destino = ejercicios[indiceActual + direccion];
    if (!destino) return;

    setEjercicioSeleccionado({
      palabra: destino.palabra_o_sena,
      idEjercicio: destino.id_ejercicio,
      idCuento: cuentoActual.id_cuento,
    });
  }, [cuentos]);

  const handlePracticarEjercicio = (
    tipo: TipoCuento,
    palabra: string,
    idEjercicio: number,
    idCuento?: number
  ) => {
    setEjercicioSeleccionado({ palabra, idEjercicio, idCuento });
    if (tipo === 'LSM') {
      handleNavigate('PRACTICA_V2', '/practica-v2');
    } else {
      handleNavigate('MODULO_2_ARTICULACION', '/articulacion');
    }
  };

  const perfilDelTutor = perfiles.find((perfil) => perfil.id_perfil === perfilActivo.id_perfil) ?? perfiles[0];
  const esNoLector = perfilActivo.nivel_lectura === 'NO_LECTOR';

  const enPanel = esTutor && vistaActiva === 'PANEL_TUTOR';
  const mostrarPortada = vistaActiva === 'INICIO_PERFIL' || (esTutor && !enPanel) ||
    (!sesion && vistaActiva === 'PRACTICA_V1');

  if (mostrarPortada) {
    const continuar = () => {
      if (esNino) handleNavigate('MENU_PRINCIPAL');
      else if (esTutor) salir('INGRESO_NINO');
      else handleNavigate('INGRESO_NINO');
    };

    return (
      <div className="app-shell" ref={shellRef} data-barrido={barridoActivo ? 'activo' : undefined}>
        <div className="wireframe-device-frame">
          <header className="wireframe-top-bar">
            <span className="wireframe-brand-title">Señas y Sonrisas</span>
            <button
              type="button"
              className="icon-btn-48"
              aria-label="Barrido con pulsador"
              title="Barrido con pulsador"
              aria-pressed={barridoActivo}
              onClick={() => setBarridoActivo((activo) => !activo)}
            >
              <span aria-hidden="true">↹</span>
            </button>
          </header>
          <main className="wireframe-screen-body" ref={mainRef} tabIndex={-1}>
            <PortadaInicioView
              perfil={esNino && perfilActivo.nombre_apodo ? perfilActivo : undefined}
              onEntrar={continuar}
            />
          </main>
          <nav className="bottom-nav-aaa portada-navegacion" aria-label="Opciones de inicio">
            {esNino ? (
              <button type="button" className="bottom-nav-btn" onClick={() => salir()}>
                <span aria-hidden="true">↪</span>
                <span>Cerrar sesión</span>
              </button>
            ) : (
              <button type="button" className="bottom-nav-btn" onClick={() => handleNavigate('PANEL_TUTOR')}>
                <span aria-hidden="true">📈</span>
                <span>Panel del tutor</span>
              </button>
            )}
          </nav>
        </div>
      </div>
    );
  }

  if (!sesion || enPanel) {
    const tipo = vistaActiva === 'PANEL_TUTOR' ? 'tutor'
      : vistaActiva === 'REGISTRO_TUTOR' ? 'registro' : 'nino';
    return (
      <div className="app-shell" ref={shellRef} data-barrido={barridoActivo ? 'activo' : undefined}>
        <main className="wireframe-screen-body pantalla-cuentas" ref={mainRef} tabIndex={-1}>
          {sesion?.rol === 'tutor' ? (
            <>
              <div className="encabezado-cuenta">
                <h1 className="section-title">Panel de tutores</h1>
                <button type="button" className="btn-secondary-aaa" onClick={() => salir()}>Cerrar sesión</button>
              </div>
              {errorPerfiles && <p role="alert">{errorPerfiles}</p>}
              <GestionInfantilView
                perfiles={perfiles}
                perfil={perfilDelTutor}
                onSeleccionar={handleSelectPerfil}
                onCrear={handleCreatePerfil}
              />
              {perfilDelTutor && (
                <PanelTutorView
                  key={perfilDelTutor.id_perfil}
                  token={sesion.token}
                  onSesionVencida={caducarSesion}
                  perfilActivo={perfilDelTutor}
                  onPerfilActualizado={(actualizado) => {
                    setPerfilActivo((actual) =>
                      actual.id_perfil === actualizado.id_perfil ? actualizado : actual
                    );
                    setPerfiles((prev) => prev.map((perfil) =>
                      perfil.id_perfil === actualizado.id_perfil ? actualizado : perfil
                    ));
                  }}
                />
              )}
            </>
          ) : (
            <AccesoView key={tipo} tipo={tipo} onSesion={ingresar} sesionVencida={sesionVencida}
              onCambiar={(opcion) => handleNavigate(opcion === 'tutor' ? 'PANEL_TUTOR'
                : opcion === 'registro' ? 'REGISTRO_TUTOR'
                : opcion === 'nino' ? 'INGRESO_NINO' : 'INICIO_PERFIL')} />
          )}
        </main>
      </div>
    );
  }

  const subtituloHeader =
    vistaActiva === 'CATALOGO_CUENTOS' ? 'Cuentos LSM' : 'Inicio';

  return (
    <div
      className="app-shell"
      ref={shellRef}
      data-barrido={barridoActivo ? 'activo' : undefined}
    >
      <div className="wireframe-device-frame">
        {/* ===================================================================
            BARRA SUPERIOR IDÉNTICA A LOS WIREFRAMES 1 Y 2 (p. 9)
            "Señas y Sonrisas (Inicio / Cuentos LSM) | ☆ [puntos] | 🔔 | 🛡"
           =================================================================== */}
        <header className="wireframe-top-bar" role="banner">
          <button
            type="button"
            className="wireframe-brand"
            aria-label="Volver a la portada"
            onClick={() => handleNavigate('INICIO_PERFIL')}
            title="Volver a la portada"
          >
            <span>
              <span className="wireframe-brand-title">Señas y Sonrisas</span>
              {!esNoLector && (
                <span className="wireframe-brand-sub">{subtituloHeader}</span>
              )}
            </span>
          </button>

          <div className="wireframe-top-actions">
            <div
              className="star-counter-badge"
              aria-label={`Puntos acumulados: ${perfilActivo.puntos_acumulados}`}
            >
              <span>☆</span>
              <span>{perfilActivo.puntos_acumulados}</span>
            </div>

            <button
              type="button"
              className="icon-btn-48"
              aria-pressed={configAccesibilidad.pausaSensorialActiva}
              onClick={() =>
                handleUpdateConfig({
                  pausaSensorialActiva: !configAccesibilidad.pausaSensorialActiva,
                })
              }
              title="Pausa sensorial / Calma visual"
              aria-label="Activar o desactivar pausa sensorial"
            >
              🔔
            </button>

            <button
              type="button"
              className="icon-btn-48"
              onClick={() =>
                handleUpdateConfig({
                  contraste:
                    configAccesibilidad.contraste === 'AAA_ESTANDAR'
                      ? 'AAA_ALTO_CONTRASTE'
                      : 'AAA_ESTANDAR',
                })
              }
              title="Alternar contraste WCAG 2.2 AAA"
              aria-label="Alternar modo de alto contraste AAA"
            >
              🛡
            </button>
          </div>
        </header>

        <div className="controles-navegacion-accesible">
          <button
            type="button"
            className="btn-secondary-aaa"
            aria-pressed={barridoActivo}
            onClick={() => setBarridoActivo((activo) => !activo)}
          >
            ↹ Barrido con pulsador
          </button>
          {barridoActivo && (
            <p className="text-support" role="status">
              Pulsa Enter o Espacio para activar el control resaltado.
            </p>
          )}
        </div>

        {configAccesibilidad.pausaSensorialActiva && (
          <div
            className="sensory-pause-banner"
            style={{ margin: '10px 14px 0 14px' }}
            role="alert"
          >
            <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>
              🌿 Pausa sensorial activa (Brillo suavizado y sin límite de tiempo)
            </div>
            <button
              type="button"
              className="btn-primary-aaa"
              style={{ padding: '6px 12px', fontSize: '0.84rem' }}
              onClick={() => handleUpdateConfig({ pausaSensorialActiva: false })}
            >
              Reanudar
            </button>
          </div>
        )}

        {/* ===================================================================
            CUERPO DE LA PANTALLA ACTIVA SEGÚN EL WIREFRAME
           =================================================================== */}
        <main className="wireframe-screen-body" ref={mainRef} tabIndex={-1}>
          {!perfilActivo.nombre_apodo && <p role="status">Cargando tu perfil…</p>}
          {perfilActivo.nombre_apodo && (
            <>
          {vistaActiva === 'MENU_PRINCIPAL' && (
            <MenuPrincipalView
              perfilActivo={perfilActivo}
              recompensas={recompensas}
              onNavigate={handleNavigate}
              onCanjearRecompensa={handleCanjearRecompensa}
            />
          )}

          {vistaActiva === 'CATALOGO_CUENTOS' && (
            <CatalogoCuentosView
              key={perfilActivo.id_perfil}
              perfilActivo={perfilActivo}
              cuentos={idPerfilDelCatalogo === perfilActivo.id_perfil ? cuentos : []}
              onNavigate={handleNavigate}
              onPracticarEjercicio={handlePracticarEjercicio}
            />
          )}

          {vistaActiva === 'PRACTICA_V2' && (
            <ModuloLSMView
              key={`${perfilActivo.id_perfil}:${ejercicioSeleccionado.idEjercicio}`}
              perfilActivo={perfilActivo}
              cuentos={cuentos}
              senaInicial={ejercicioSeleccionado}
              pausaSensorialActiva={configAccesibilidad.pausaSensorialActiva}
              onRegistrarIntento={handleRegistrarIntento}
              onCambiarSena={handleCambiarSena}
              onNavigate={handleNavigate}
            />
          )}

          {vistaActiva === 'MODULO_2_ARTICULACION' && (
            <ModuloArticulacionView
              key={ejercicioSeleccionado.idEjercicio}
              perfilActivo={perfilActivo}
              cuentos={cuentos}
              palabraInicial={ejercicioSeleccionado}
              onRegistrarIntento={handleRegistrarIntento}
              onCambiarSena={handleCambiarSena}
              onNavigate={handleNavigate}
            />
          )}

            </>
          )}
        </main>

        {/* ===================================================================
            BARRA DE NAVEGACIÓN INFERIOR DE 4 PESTAÑAS IDÉNTICA A LOS WIREFRAMES 1 Y 2
            "🏠 Inicio | 📖 Cuentos | 📹 Práctica | 📈 Progreso"
           =================================================================== */}
        <nav
          className="bottom-nav-aaa"
          aria-label="Navegación principal de Señas y Sonrisas"
        >
          <button
            type="button"
            className="bottom-nav-btn"
            aria-label="Inicio"
            aria-current={vistaActiva === 'MENU_PRINCIPAL' ? 'page' : undefined}
            onClick={() => handleNavigate('MENU_PRINCIPAL', '/menu')}
          >
            <span style={{ fontSize: '1.25rem' }} aria-hidden="true">
              🏠
            </span>
            <span>{esNoLector ? '' : 'Inicio'}</span>
          </button>

          <button
            type="button"
            className="bottom-nav-btn"
            aria-label="Cuentos"
            aria-current={vistaActiva === 'CATALOGO_CUENTOS' ? 'page' : undefined}
            onClick={() => handleNavigate('CATALOGO_CUENTOS', '/cuentos')}
          >
            <span style={{ fontSize: '1.25rem' }} aria-hidden="true">
              📖
            </span>
            <span>{esNoLector ? '' : 'Cuentos'}</span>
          </button>

          <button
            type="button"
            className="bottom-nav-btn"
            aria-label="Práctica"
            aria-current={
              vistaActiva === 'PRACTICA_V2' ||
              vistaActiva === 'MODULO_2_ARTICULACION'
                ? 'page'
                : undefined
            }
            onClick={() => handleNavigate('PRACTICA_V2', '/practica-v2')}
          >
            <span style={{ fontSize: '1.25rem' }} aria-hidden="true">
              📹
            </span>
            <span>{esNoLector ? '' : 'Práctica'}</span>
          </button>

          <button type="button" className="bottom-nav-btn" aria-label="Cerrar sesión" onClick={() => salir()}>
            <span style={{ fontSize: '1.25rem' }} aria-hidden="true">↪</span>
            <span>Cerrar sesión</span>
          </button>
        </nav>
      </div>
    </div>
  );
};

export default App;
