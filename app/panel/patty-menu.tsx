"use client";

import { useId } from "react";
import { HERRAMIENTAS, type Herramienta } from "@/lib/panel/herramientas-patty";
import {
  IconoAgregar,
  IconoArriba,
  IconoBuscar,
  IconoCamara,
  IconoCheck,
  IconoDocumento,
  IconoEstrella,
  IconoLlave,
  IconoMegafono,
  IconoReloj,
  IconoResumen,
} from "./iconos";
import { IconoHistoria, IconoVideo } from "./patty-iconos";
import type { Icono } from "./ui/piezas";

/** Qué pasa al tocar una herramienta. `escribir` deja el comienzo del pedido en la caja para completarlo. */
export type AccionMenu =
  | { que: "casa" }
  | { que: "sitio" }
  | { que: "abrir"; tipo: Herramienta }
  | { que: "preguntar"; texto: string }
  | { que: "escribir"; texto: string };

type Entrada = { nombre: string; ayuda: string; Icono: Icono; accion: AccionMenu };

const ICONO: Record<Herramienta, Icono> = {
  revisar: IconoCheck,
  mejorar: IconoEstrella,
  fotos: IconoCamara,
  ficha: IconoDocumento,
  post: IconoMegafono,
  historia: IconoHistoria,
  video: IconoVideo,
  duenos: IconoLlave,
};

function deCasa(tipo: Herramienta): Entrada {
  const h = HERRAMIENTAS.find((x) => x.id === tipo)!;
  return { nombre: h.nombre, ayuda: h.ayuda, Icono: ICONO[tipo], accion: { que: "abrir", tipo } };
}

const GRUPOS: { nombre: string; entradas: Entrada[] }[] = [
  {
    nombre: "Tus casas",
    entradas: [
      { nombre: "Casa nueva", ayuda: "Con el texto del anuncio, fotos o tus palabras", Icono: IconoAgregar, accion: { que: "casa" } },
      deCasa("revisar"),
      deCasa("mejorar"),
      { nombre: "Subir fotos al sitio", ayuda: "A una casa que ya está en el sitio", Icono: IconoArriba, accion: { que: "sitio" } },
      deCasa("fotos"),
      deCasa("ficha"),
    ],
  },
  { nombre: "Redes sociales", entradas: [deCasa("post"), deCasa("historia"), deCasa("video")] },
  {
    nombre: "Tu negocio",
    entradas: [
      { nombre: "¿Cómo va el mes?", ayuda: "Lo ganado, clientes y ofertas", Icono: IconoResumen, accion: { que: "preguntar", texto: "¿Cómo va el mes? Dame las cifras del negocio." } },
      deCasa("duenos"),
      { nombre: "Buscar en internet", ayuda: "Precios de la zona, noticias, trámites", Icono: IconoBuscar, accion: { que: "escribir", texto: "Busca en internet: " } },
      { nombre: "Apartar tiempo", ayuda: "«Aparta mañana en la tarde»", Icono: IconoReloj, accion: { que: "escribir", texto: "Aparta " } },
    ],
  },
];

/** Todo lo que la asistente hace con un toque, por grupos. */
export function HerramientasPatty({ alElegir, apagadas }: { alElegir: (accion: AccionMenu) => void; apagadas: boolean }) {
  const id = useId();
  return (
    <div className="u-patty-herramientas">
      {GRUPOS.map((g, i) => (
        <section key={g.nombre} className="u-patty-grupo" aria-labelledby={`${id}-${i}`}>
          <h3 className="u-patty-bloque-titulo" id={`${id}-${i}`}>
            {g.nombre}
          </h3>
          <ul className="u-patty-grupo-lista">
            {g.entradas.map((h) => (
              <li key={h.nombre} className="u-patty-grupo-una">
                {/* Lo que se escribe a mano se puede empezar aunque esté contestando otra cosa. */}
                <button type="button" className="u-patty-herramienta" title={h.ayuda} disabled={apagadas && h.accion.que !== "escribir"} onClick={() => alElegir(h.accion)}>
                  <h.Icono tamano={18} />
                  <span className="u-patty-herramienta-texto">
                    <span className="u-patty-herramienta-nombre">{h.nombre}</span>
                    <span className="u-patty-herramienta-ayuda">{h.ayuda}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
