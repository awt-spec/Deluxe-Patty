import { NOMBRE_CEREBRO } from "../cerebro/nombre";
import { IconoAgenda, IconoAjustes, IconoAnuncio, IconoCasa, IconoChats, IconoIdea, IconoInicio, IconoLlave, IconoMegafono, IconoPersonas, IconoResumen } from "../iconos";
import type { ClaveSeccion } from "@/lib/panel/secciones";
import type { Icono } from "./piezas";

// Las secciones del panel, en una sola lista: el menú de la izquierda, la barra de abajo del teléfono, "Todo" (/panel/mas) y
// los íconos del buscador salen de aquí, así que las cuatro dicen lo mismo. Qué ruta es de qué sección: lib/panel/secciones.ts.

export interface Seccion {
  clave: ClaveSeccion;
  ruta: string;
  nombre: string;
  /** Para qué sirve, en una línea: hasta unas 30 letras, para que en el teléfono no salga cortado. */
  detalle: string;
  Icono: Icono;
  /** Cómo la señala la guía de la asistente (`data-patty`). */
  lugar: string;
}

export const GRUPOS_SECCIONES: { titulo: string; secciones: Seccion[] }[] = [
  {
    titulo: "Tu día",
    secciones: [
      { clave: "inicio", ruta: "/panel", nombre: "Inicio", detalle: "Lo que te espera y cómo va tu día", Icono: IconoInicio, lugar: "nav-inicio" },
      { clave: "chats", ruta: "/panel/conversaciones", nombre: "Chats", detalle: "Lo que dicen tus clientes", Icono: IconoChats, lugar: "nav-chats" },
      { clave: "agenda", ruta: "/panel/agenda", nombre: "Agenda", detalle: "Tus visitas y tu horario", Icono: IconoAgenda, lugar: "nav-agenda" },
    ],
  },
  {
    titulo: "Vender",
    secciones: [
      { clave: "clientes", ruta: "/panel/clientes", nombre: "Clientes", detalle: "En qué va cada uno y qué sigue", Icono: IconoPersonas, lugar: "nav-clientes" },
      { clave: "casas", ruta: "/panel/propiedades", nombre: "Mis casas", detalle: "Lo que ofreces y cómo le va", Icono: IconoCasa, lugar: "nav-propiedades" },
      { clave: "duenos", ruta: "/panel/duenos", nombre: "Dueños directos", detalle: "Casas que venden sus dueños", Icono: IconoLlave, lugar: "nav-duenos" },
    ],
  },
  {
    titulo: "Promocionar",
    secciones: [
      { clave: "redes", ruta: "/panel/redes", nombre: "Redes sociales", detalle: "Posts, pautas y estrategia", Icono: IconoMegafono, lugar: "nav-redes" },
      { clave: "anuncios", ruta: "/panel/anuncios", nombre: "Anuncios", detalle: "Publicarlos y renovarlos", Icono: IconoAnuncio, lugar: "nav-anuncios" },
    ],
  },
  {
    titulo: "Tu negocio",
    secciones: [
      { clave: "negocio", ruta: "/panel/negocio", nombre: "Resultados", detalle: "Lo ganado y por qué se pierden", Icono: IconoResumen, lugar: "nav-negocio" },
      { clave: "cerebro", ruta: "/panel/cerebro", nombre: NOMBRE_CEREBRO, detalle: "Lo que sabe y cómo contesta", Icono: IconoIdea, lugar: "nav-cerebro" },
      { clave: "ajustes", ruta: "/panel/ajustes", nombre: "Ajustes", detalle: "Tu cuenta, Google y tu energía", Icono: IconoAjustes, lugar: "nav-ajustes" },
    ],
  },
];

export const SECCIONES: Seccion[] = GRUPOS_SECCIONES.flatMap((g) => g.secciones);
export const seccion = (clave: ClaveSeccion): Seccion => SECCIONES.find((s) => s.clave === clave)!;

/** Las cuatro de la barra del teléfono; la asistente va en medio y lo demás en "Todo" (☰ arriba a la izquierda). */
export const BARRA_TELEFONO: ClaveSeccion[] = ["inicio", "chats", "agenda", "clientes"];
