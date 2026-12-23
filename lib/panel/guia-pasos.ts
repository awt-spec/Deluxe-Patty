// Lo que la asistente pide hacer en pantalla ("llévame a…"): los pasos que vienen al final de su respuesta, separados del
// texto. Puro; quien los hace es app/panel/guia.tsx.

export type Paso =
  | { tipo: "ir"; ruta: string }
  | { tipo: "señalar"; lugar: string; texto: string }
  | { tipo: "tocar"; lugar: string }
  | { tipo: "escribir"; lugar: string; texto: string };

const PASO = /^<<\s*(ir|señalar|senalar|tocar|escribir)\s+([^|>]+?)\s*(?:\|\s*([^>]*?)\s*)?>>\s*$/gim;

/** Separa el texto que se lee de los pasos que Patty pide hacer en pantalla. */
export function separarPasos(texto: string): { texto: string; pasos: Paso[] } {
  const pasos: Paso[] = [];
  const limpio = texto.replace(PASO, (_, accion: string, objetivo: string, extra?: string) => {
    const a = accion.toLowerCase();
    const o = objetivo.trim();
    if (a === "ir") {
      if (/^\/panel(\/[\w\-/?=&.]*)?$/.test(o)) pasos.push({ tipo: "ir", ruta: o });
    } else if (/^[a-z0-9-]+$/.test(o)) {
      if (a === "tocar") pasos.push({ tipo: "tocar", lugar: o });
      else if (a === "escribir") pasos.push({ tipo: "escribir", lugar: o, texto: (extra ?? "").slice(0, 500) });
      else pasos.push({ tipo: "señalar", lugar: o, texto: (extra ?? "").slice(0, 120) });
    }
    return "";
  });
  return { texto: limpio.replace(/\n{3,}/g, "\n\n").trim(), pasos: pasos.slice(0, 8) };
}

/** Si para «ir» hay que abrir la pantalla. Ya en ella, solo si está en otra de sus partes (?ver=…) y desde ahí no se ve lo que sigue. */
export function hayQueIr(ruta: string, aqui: string, seVeLoQueSigue: boolean): boolean {
  if (ruta === aqui) return false;
  const [pantalla, parte] = ruta.split("?");
  if (parte || pantalla !== aqui.split("?")[0]) return true;
  return !seVeLoQueSigue;
}

/** Lo que no se ve hasta abrir algo, y el lugar de quien lo abre. Lo plegado (<details>) no va aquí: la guía lo despliega sola. */
const DENTRO_DE: [RegExp, string][] = [
  [/^nuevo-/, "nav-nuevo"],
  // En el teléfono, el PDF también está en ese menú.
  [/^resultados-(excel|pdf)$/, "resultados-mas"],
  // En el teléfono se abren en una hoja aparte.
  [/^redes-chat-(caja|enviar)$/, "redes-chat-abrir"],
  [/^probar-casa$/, "probar-quien"],
];

export const quienLoAbre = (lugar: string): string | null => DENTRO_DE.find(([es]) => es.test(lugar))?.[1] ?? null;

/** En el teléfono, lo que en computadora está en el menú de la izquierda queda en «Todo»: qué buscar ahí. null si no está ahí. */
export function enTodo(lugar: string, secciones: readonly { lugar: string; nombre: string }[]): string | null {
  const seccion = secciones.find((s) => s.lugar === lugar)?.nombre;
  if (seccion) return `Toca aquí y elige «${seccion}»`;
  if (lugar === "nav-energia") return "Toca aquí: más abajo está la energía que queda";
  if (lugar === "nav-cuenta") return "Toca aquí: al final está «Tu sesión», para salir";
  return null;
}

/** La respuesta en texto corto para el globo (sin markdown ni enlaces). */
export function resumenParaGlobo(texto: string, max = 260): string {
  const plano = texto
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,6}|>|[-*]|\d+\.)\s+/gm, "")
    .replace(/[*_`|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plano.length > max ? `${plano.slice(0, max - 1).trimEnd()}…` : plano;
}

export type Caja = { top: number; left: number; width: number; height: number };

/** Una lista o una sección que llena la pantalla: centrada no dejaría ver ni su título. */
export const esAlta = (alto: number, ventana: number) => alto > ventana * 0.4;

/** Dónde queda cada cosa sin taparse: qué parte se señala (de algo muy alto, su título), la nota al lado y el globo en la otra mitad. */
export function acomodar(caja: Caja, ventana: number): { punto: Caja; nota: { top: number } | { bottom: number }; lado: "arriba" | "abajo" } {
  const punto = esAlta(caja.height, ventana) ? { ...caja, height: 80 } : caja;
  const debajo = punto.top + punto.height + 14;
  return {
    punto,
    // Debajo de lo que señala; si no cabe, encima.
    nota: debajo > ventana - 90 ? { bottom: ventana - punto.top + 14 } : { top: debajo },
    lado: punto.top < ventana * 0.42 ? "abajo" : "arriba",
  };
}
