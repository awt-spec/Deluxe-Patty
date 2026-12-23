import { nombreParaVolver } from "./secciones";

// A dónde volver desde lo que no se encontró o no abrió (app/panel/not-found.tsx y error.tsx).

export interface Destino {
  href: string;
  texto: string;
}

/** La lista a la que pertenece una pantalla: "/panel/clientes/123" → Clientes. Si no es de ninguna, el Inicio. */
export function listaDe(ruta: string): Destino {
  const href = ruta.split(/[?#]/)[0]!.split("/").slice(0, 3).join("/");
  const texto = nombreParaVolver(href);
  return texto ? { href, texto } : { href: "/panel", texto: "Inicio" };
}

/** "Volver a Clientes", "Volver a la casa", "Volver al chat". */
export const volverA = (nombre: string) => `Volver ${nombre.startsWith("El ") ? "al" : "a"} ${nombre.replace(/^El /, "").replace(/^La(s?) /, "la$1 ")}`;
