// La cuenta de quien entra al panel: qué contraseña se acepta y qué se le dice cuando no. Son los mismos límites con los que
// soporte crea los accesos en /admin.

export const MIN_CONTRASENA = 10;
/** Son bytes, no letras: lo que pasa de ahí no cuenta para comprobarla (una tilde ocupa dos). */
const MAX_CONTRASENA = 72;

export type ContrasenaLeida = { ok: true; valor: string } | { ok: false; motivo: string; campo: "nueva" | "otra" };

/** La cuenta compartida de la demostración: ahí no se cambia la contraseña ni se saca a los demás. */
export const esCuentaDemo = (correo: string | null | undefined) =>
  !!correo && correo.trim().toLowerCase() === process.env.DEMO_CORREO?.trim().toLowerCase();

export function leerContrasena(nueva: string, otra: string, correo: string | null | undefined): ContrasenaLeida {
  const no = (motivo: string): ContrasenaLeida => ({ ok: false, motivo, campo: "nueva" });
  if (!nueva.trim()) return no("Escribe la contraseña nueva.");
  if (nueva.length < MIN_CONTRASENA) return no(`Es corta: tiene que llevar al menos ${MIN_CONTRASENA} caracteres. Una frase es fácil de recordar.`);
  if (new TextEncoder().encode(nueva).length > MAX_CONTRASENA) return no("Es demasiado larga. Usa una más corta.");
  if (nueva.trim().toLowerCase() === correo?.trim().toLowerCase()) return no("Es tu correo: usa otra que nadie más sepa.");
  if (nueva !== otra) return { ok: false, motivo: "Las dos no son iguales. Vuelve a escribirla.", campo: "otra" };
  return { ok: true, valor: nueva };
}

/** Por qué el servidor de sesiones no aceptó el cambio, y qué hacer. */
export function motivoContrasena(e: { code?: string; status?: number }): { motivo: string; campo?: "nueva" } {
  if (e.code === "same_password") return { motivo: "Es la que ya tienes. Escribe una distinta.", campo: "nueva" };
  if (e.code === "weak_password") return { motivo: "Es fácil de adivinar. Usa una más larga, por ejemplo una frase.", campo: "nueva" };
  if (e.code === "reauthentication_needed") return { motivo: "Por seguridad, sal, vuelve a entrar y cámbiala enseguida." };
  if (e.status === 429) return { motivo: "Van muchos intentos seguidos. Espera unos minutos y vuelve a probar." };
  return { motivo: "No se pudo cambiar. Vuelve a intentarlo en un momento." };
}
