// Atajos de teclado del panel en computadora (menú lateral): "g" y luego una letra para ir a una sección,
// y "/" para abrir el chat de la asistente. Ctrl/⌘+K es del buscador general (app/panel/ui/marco-cliente.tsx), que
// funciona en cualquier tamaño y también con el cursor en un campo. Puro, para probarlo sin navegador.

export const ATAJOS_IR: Record<string, string> = {
  i: "/panel",
  h: "/panel/conversaciones",
  a: "/panel/agenda",
  c: "/panel/clientes",
  m: "/panel/propiedades",
  d: "/panel/duenos",
  r: "/panel/negocio",
};

/** Para la lista de atajos del menú de la cuenta, en el orden del menú. */
export const AYUDA_ATAJOS: [tecla: string, lugar: string][] = [
  ["i", "Inicio"],
  ["h", "Chats"],
  ["a", "Agenda"],
  ["c", "Clientes"],
  ["m", "Mis casas"],
  ["d", "Dueños"],
  ["r", "Resultados"],
];

/** Se pueden apagar desde el menú de la cuenta (a quien dicta o usa lector de pantalla, una letra suelta le cambia la pantalla). */
export const CLAVE_ATAJOS = "panel-atajos";

/** Cuánto espera la segunda tecla después de "g". */
export const ESPERA_G_MS = 1200;

/**
 * Quien acaba de escribir en un campo sigue escribiendo: si el campo se fue (al mandar un mensaje, por ejemplo), "la señora paga…"
 * abría la agenda con "g" y "a". Durante este rato las letras sueltas no hacen nada.
 */
export const CALMA_CAMPO_MS = 5000;

export interface Tecla {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** Si la tecla se escribió en un campo (input, textarea, select o editable). */
  enCampo: boolean;
  /** Hace cuántos milisegundos se tecleó en un campo por última vez; sin dato, nunca. */
  desdeCampo?: number;
}

export type Atajo = { tipo: "ir"; ruta: string } | { tipo: "asistente" } | { tipo: "esperar-g" } | null;

/** Qué hace una tecla, sabiendo cuándo se tocó la última "g" (o null). */
export function atajoDe(t: Tecla, gEn: number | null, ahora: number): Atajo {
  if (t.enCampo || t.altKey || t.ctrlKey || t.metaKey) return null;
  if ((t.desdeCampo ?? Infinity) < CALMA_CAMPO_MS) return null;
  const k = t.key.toLowerCase();
  if (gEn !== null && ahora - gEn <= ESPERA_G_MS && ATAJOS_IR[k]) return { tipo: "ir", ruta: ATAJOS_IR[k]! };
  if (t.key === "/") return { tipo: "asistente" };
  if (k === "g") return { tipo: "esperar-g" };
  return null;
}

/** Casillas y botones no son para escribir: con el foco ahí los atajos sí sirven. */
const SIN_TEXTO = ["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image"];

/** Si el elemento donde se tocó la tecla es un lugar para escribir. */
export function esCampo(e: EventTarget | null): boolean {
  const el = e as (HTMLElement & { type?: string }) | null;
  if (!el || typeof el.tagName !== "string") return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !SIN_TEXTO.includes(el.type ?? "text");
}
