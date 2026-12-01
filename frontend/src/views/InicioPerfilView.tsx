import React, { useState } from 'react';
import { generarCodigoNino } from '../services/api';
import type { NivelLectura, PerfilNino, TipoSordera } from '../types/meexuu';

interface PortadaInicioProps {
  perfil?: PerfilNino;
  onEntrar: () => void;
}

export function PortadaInicioView({ perfil, onEntrar }: PortadaInicioProps) {
  return (
    <section className="portada-inicio" aria-labelledby="titulo-portada-inicio">
      <div className="portada-inicio-saludo" aria-hidden="true">🤟🏽 👋🏽</div>
      <h1 id="titulo-portada-inicio">¡Hola!</h1>
      <p className="portada-inicio-frase">Aprendamos juntos con LSM y habla</p>

      {perfil && (
        <div className="portada-inicio-perfil">
          <span aria-hidden="true">🧒</span>
          <span>{perfil.nombre_apodo.split('(')[0].trim()}</span>
        </div>
      )}

      <button type="button" className="btn-dark-wireframe" onClick={onEntrar}>
        <span aria-hidden="true">{perfil ? '▶' : '🔑'}</span>
        <span>{perfil ? 'Continuar' : 'Iniciar sesión'}</span>
      </button>
    </section>
  );
}

export interface DatosPerfilInfantil {
  nombre_apodo: string;
  fecha_nacimiento: string;
  tipo_sordera: TipoSordera;
  nivel_lectura: NivelLectura;
}

interface GestionInfantilProps {
  perfiles: PerfilNino[];
  perfil?: PerfilNino;
  onSeleccionar: (perfil: PerfilNino) => void;
  onCrear: (datos: DatosPerfilInfantil) => Promise<void>;
}

export function GestionInfantilView({ perfiles, perfil, onSeleccionar, onCrear }: GestionInfantilProps) {
  const [formulario, mostrarFormulario] = useState(false);
  const [apodo, setApodo] = useState('');
  const [fecha, setFecha] = useState('');
  const [audicion, setAudicion] = useState<TipoSordera>('TOTAL');
  const [lectura, setLectura] = useState<NivelLectura>('NO_LECTOR');
  const [codigo, setCodigo] = useState<{ id: number; valor: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const crear = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setError('');
    setOcupado(true);
    try {
      await onCrear({ nombre_apodo: apodo, fecha_nacimiento: fecha, tipo_sordera: audicion, nivel_lectura: lectura });
      setApodo('');
      setFecha('');
      mostrarFormulario(false);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo crear el perfil.');
    } finally {
      setOcupado(false);
    }
  };

  const generar = async (id: number) => {
    setError('');
    setOcupado(true);
    try {
      const respuesta = await generarCodigoNino(id);
      setCodigo({ id, valor: respuesta.codigo });
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo generar el código.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="card-aaa" aria-labelledby="titulo-perfiles-tutor">
      <h2 className="section-title" id="titulo-perfiles-tutor">Perfiles infantiles</h2>
      {perfiles.length > 0 ? (
        <div className="perfiles-tutor" role="group" aria-label="Elegir perfil infantil">
          {perfiles.map((opcion) => (
            <button
              key={opcion.id_perfil}
              type="button"
              className={opcion.id_perfil === perfil?.id_perfil ? 'btn-primary-aaa' : 'btn-secondary-aaa'}
              aria-pressed={opcion.id_perfil === perfil?.id_perfil}
              onClick={() => onSeleccionar(opcion)}
            >
              {opcion.nombre_apodo.split('(')[0].trim()}
            </button>
          ))}
        </div>
      ) : <p>Crea un perfil para que el niño pueda ingresar con un código.</p>}
      <button type="button" className="btn-primary-aaa" aria-expanded={formulario}
        onClick={() => mostrarFormulario((visible) => !visible)}>
        {formulario ? 'Cerrar formulario' : 'Crear perfil infantil'}
      </button>
      {formulario && (
        <form className="perfil-formulario" onSubmit={crear}>
          <label htmlFor="apodo-infantil">Nombre o apodo</label>
          <input id="apodo-infantil" className="form-input-aaa" value={apodo}
            onChange={(e) => setApodo(e.target.value)} maxLength={100} required />
          <label htmlFor="fecha-infantil">Fecha de nacimiento</label>
          <input id="fecha-infantil" className="form-input-aaa" type="date" value={fecha}
            onChange={(e) => setFecha(e.target.value)} required />
          <label htmlFor="audicion-infantil">Condición auditiva</label>
          <select id="audicion-infantil" className="form-input-aaa" value={audicion}
            onChange={(e) => setAudicion(e.target.value as TipoSordera)}>
            <option value="TOTAL">Sordera total</option><option value="PARCIAL">Sordera parcial</option>
          </select>
          <label htmlFor="lectura-infantil">Nivel de lectura</label>
          <select id="lectura-infantil" className="form-input-aaa" value={lectura}
            onChange={(e) => setLectura(e.target.value as NivelLectura)}>
            <option value="NO_LECTOR">Sin lectura</option>
            <option value="LECTURA_INICIAL">Lectura inicial</option>
            <option value="LECTOR_AVANZADO">Lectura avanzada</option>
          </select>
          <button type="submit" className="btn-primary-aaa" disabled={ocupado}>Guardar perfil</button>
        </form>
      )}
      {perfil && (
        <div className="codigo-infantil">
          <h3>Código de acceso de {perfil.nombre_apodo.split('(')[0].trim()}</h3>
          <p>Cada código nuevo sustituye el anterior y cierra la sesión infantil activa.</p>
          <button type="button" className="btn-secondary-aaa" disabled={ocupado}
            onClick={() => void generar(perfil.id_perfil)}>Generar código de acceso</button>
          {codigo?.id === perfil.id_perfil && <output aria-label="Código generado">{codigo.valor}</output>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
