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
