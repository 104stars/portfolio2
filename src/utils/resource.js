// Recursos asíncronos para `use()` de React (Suspense): cada clave crea su promesa una sola vez,
// así React recibe la misma promesa en cada render mientras espera.

const cache = new Map();

/** Promesa única por clave: `factory` solo se llama la primera vez. */
export function resource(key, factory) {
  if (!cache.has(key)) cache.set(key, factory());
  return cache.get(key);
}

/**
 * Pesos de Manrope que usa el lienzo de la pantalla. El canvas 2D mide el texto al dibujar, así
 * que la fuente tiene que estar cargada antes del primer fotograma.
 */
export const fontsReady = () =>
  resource("fonts", () =>
    Promise.all([
      document.fonts.load('600 12px "Manrope Variable"'),
      document.fonts.load('750 12px "Manrope Variable"'),
    ]).catch(() => {}),
  );
