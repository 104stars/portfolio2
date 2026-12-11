// Preferencia del sistema «reducir movimiento». Se lee una vez, al cargar (como antes): la
// intro, la flotación, el encendido y el cambio de color se adaptan a ella.
export const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;
