import React, { useState } from 'react';
import type { ReglaSenaLSM } from '../utils/lsmClassifier';

const DEDOS = {
  pulgar: 'Pulgar',
  indice: 'Índice',
  medio: 'Medio',
  anular: 'Anular',
  menique: 'Meñique',
};
const POSICIONES = { EXT: 'Estira', FLEX: 'Dobla', PINZA: 'Curva', LIBRE: 'Libre' };

interface ReferenciaSenaProps {
  regla: ReglaSenaLSM;
  imagen?: string | null;
  compacta?: boolean;
}

export function ReferenciaSena({ regla, imagen, compacta = false }: ReferenciaSenaProps) {
  const [imagenFallida, setImagenFallida] = useState<string | null>(null);
  if (imagen && imagen !== imagenFallida) {
    return (
      <img
        className={`sena-imagen${compacta ? ' sena-imagen-pequena' : ''}`}
        src={imagen}
        alt={`Seña de ${regla.palabra.toLocaleLowerCase('es')}`}
        onError={() => setImagenFallida(imagen)}
      />
    );
  }

  if (compacta) return <span aria-hidden="true">✋</span>;

  return (
    <figure className="referencia-dedos">
      <figcaption>Posición de los dedos · {regla.palabra}</figcaption>
      <ul>
        {(Object.keys(DEDOS) as Array<keyof typeof DEDOS>).map((dedo) => {
          const posicion = regla.dedosEsperados[dedo];
          return (
            <li key={dedo}>
              <span className={`forma-dedo forma-dedo--${posicion}`} aria-hidden="true" />
              <span>{DEDOS[dedo]}</span>
              <strong>{POSICIONES[posicion]}</strong>
            </li>
          );
        })}
      </ul>
      <p>{regla.instruccionCorta}</p>
    </figure>
  );
}
