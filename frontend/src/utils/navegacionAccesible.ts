import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

const CONTROLES = 'button, a[href], input, select, textarea, summary, [tabindex]';
const CONTROLES_PULSADOR = 'button, a[href], summary';
const AVANCE_PULSADOR_MS = 2500;
const DIRECCIONES: Record<string, number> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
};

function controlesVisibles(raiz: HTMLElement, selector: string): HTMLElement[] {
  return Array.from(raiz.querySelectorAll<HTMLElement>(selector)).filter((control) =>
    control.tabIndex >= 0 &&
    !control.matches(':disabled, [aria-disabled="true"]') &&
    !control.closest('[inert], [hidden], [aria-hidden="true"]') &&
    control.getClientRects().length > 0 &&
    getComputedStyle(control).visibility === 'visible'
  );
}

function moverFocoConFlechas(raiz: HTMLElement, evento: KeyboardEvent) {
  if (evento.defaultPrevented || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
  const direccion = DIRECCIONES[evento.key];
  const origen = evento.target;
  if (!direccion || !(origen instanceof HTMLElement) ||
      (origen !== document.body && !raiz.contains(origen)) ||
      origen.closest('input, select, textarea, [contenteditable="true"], [role="slider"], [role="spinbutton"]')) return;

  const grupo = origen.tabIndex === -1 ? origen.closest('main') : null;
  const controles = controlesVisibles(grupo ?? raiz, CONTROLES);
  if (!controles.length) return;
  const actual = controles.indexOf(origen);
  const siguiente = actual < 0
    ? (direccion > 0 ? controles[0] : controles[controles.length - 1])
    : controles[(actual + direccion + controles.length) % controles.length];
  evento.preventDefault();
  siguiente.focus();
}

export function useNavegacionAccesible(raiz: RefObject<HTMLDivElement>) {
  const [barridoActivo, setBarridoActivo] = useState(false);

  useEffect(() => {
    const onKeyDown = (evento: KeyboardEvent) => {
      if (raiz.current) moverFocoConFlechas(raiz.current, evento);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [raiz]);

  useEffect(() => {
    if (!barridoActivo) return;
    const avanzar = () => {
      if (!raiz.current || document.hidden || !document.hasFocus()) return;
      const actual = document.activeElement;
      if (actual?.matches('input, select, textarea, iframe, [contenteditable="true"]')) return;

      const controles = controlesVisibles(raiz.current, CONTROLES_PULSADOR);
      if (!controles.length) return;
      const indice = actual instanceof HTMLElement ? controles.indexOf(actual) : -1;
      controles[(indice + 1) % controles.length].focus();
    };
    const temporizador = window.setInterval(avanzar, AVANCE_PULSADOR_MS);
    return () => window.clearInterval(temporizador);
  }, [barridoActivo, raiz]);

  return { barridoActivo, setBarridoActivo };
}
