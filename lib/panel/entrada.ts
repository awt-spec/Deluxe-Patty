import { esRutaInterna, hayCookieDeSesion } from "./sesion-vencida";

// La entrada (/entrar): a dónde lleva si ya se entró. Puro.

/** La sesión abierta en este navegador es la de la demo: /entrar deja entrar con la cuenta propia. */
export const COOKIE_DEMO = "sesion-demo";

/**
 * Con la sesión abierta, /entrar no pide nada: lleva al panel o a la pantalla pedida. No comprueba la sesión: lo hace el panel,
 * que si ya no sirve vuelve aquí con `aviso=sesion`, y ahí sí se pide entrar. null: mostrar la entrada.
 */
export function aDondeEntrar(galletas: string[], aviso: string | undefined, volver: unknown): string | null {
  if (aviso === "sesion" || !hayCookieDeSesion(galletas) || galletas.includes(COOKIE_DEMO)) return null;
  return esRutaInterna(volver) ? volver : "/panel";
}
