import React, { useState } from 'react';
import { iniciarSesionNino, iniciarSesionTutor, registrarTutor } from '../services/api';
import type { Sesion } from '../services/api';

type TipoAcceso = 'tutor' | 'registro' | 'nino';

interface AccesoProps {
  tipo: TipoAcceso;
  onSesion: (sesion: Sesion) => void;
  onCambiar: (tipo: TipoAcceso | 'inicio') => void;
  sesionVencida: boolean;
}

export function AccesoView({ tipo, onSesion, onCambiar, sesionVencida }: AccesoProps) {
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [codigo, setCodigo] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const esNino = tipo === 'nino';
  const registro = tipo === 'registro';
  const titulo = esNino ? 'Entrar para aprender' : registro ? 'Crear cuenta de tutor' : 'Ingreso de tutores';

  const ingresar = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setCargando(true);
    setError('');
    try {
      const sesion = esNino ? await iniciarSesionNino(codigo)
        : registro ? await registrarTutor(nombre, email, clave)
        : await iniciarSesionTutor(email, clave);
      onSesion(sesion);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo completar el ingreso.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <section className="card-aaa acceso-cuenta" aria-labelledby="titulo-acceso">
      <h1 id="titulo-acceso" className="section-title">{titulo}</h1>
      {sesionVencida && <p role="status">La sesión terminó. Ingresa de nuevo para continuar.</p>}
      {esNino && <p>Usa el código que te dio tu tutor.</p>}
      <form onSubmit={ingresar}>
        {esNino ? (
          <div className="form-group-aaa">
            <label className="form-label-aaa" htmlFor="codigo-infantil">Código de acceso</label>
            <input className="form-input-aaa" id="codigo-infantil" autoComplete="off"
              autoCapitalize="characters" spellCheck={false} maxLength={24}
              value={codigo} onChange={(e) => setCodigo(e.target.value)} required />
          </div>
        ) : (
          <>
            {registro && (
              <div className="form-group-aaa">
                <label className="form-label-aaa" htmlFor="nombre-tutor">Nombre</label>
                <input className="form-input-aaa" id="nombre-tutor" autoComplete="name"
                  maxLength={100} value={nombre} onChange={(e) => setNombre(e.target.value)} required />
              </div>
            )}
            <div className="form-group-aaa">
              <label className="form-label-aaa" htmlFor="correo-tutor">Correo electrónico</label>
              <input className="form-input-aaa" id="correo-tutor" type="email" autoComplete="username"
                maxLength={150} value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="form-group-aaa">
              <label className="form-label-aaa" htmlFor="clave-tutor">Contraseña</label>
              <input className="form-input-aaa" id="clave-tutor" type="password"
                autoComplete={registro ? 'new-password' : 'current-password'}
                minLength={registro ? 12 : undefined} maxLength={256} value={clave}
                onChange={(e) => setClave(e.target.value)} required />
              {registro && <p className="text-support">Usa al menos 12 caracteres.</p>}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="btn-primary-aaa" type="submit" disabled={cargando}>
          {cargando ? 'Verificando…' : registro ? 'Registrar mi cuenta' : 'Entrar'}
        </button>
      </form>
      <div className="acceso-acciones">
        {!esNino && (
          <button type="button" className="btn-secondary-aaa" onClick={() => onCambiar(registro ? 'tutor' : 'registro')}>
            {registro ? 'Ya tengo cuenta' : 'Crear cuenta'}
          </button>
        )}
        <button type="button" className="btn-secondary-aaa" onClick={() => onCambiar('inicio')}>Volver a inicio</button>
      </div>
    </section>
  );
}
