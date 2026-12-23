"use client";

import { useState, useSyncExternalStore } from "react";
import { almacenLocal } from "@/lib/panel/almacen";
import { hora } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { SIN_CASA, loGuardado, type Guardado, type TipoGuardado } from "@/lib/redes/guardado-estratega";
import { rutaPieza, rutaRedes } from "@/lib/redes/rutas";
import { IconoCamara, IconoCerrar, IconoDocumento, IconoIdea, IconoLapiz, IconoMegafono } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { CajaIcono, Tarjeta, type Icono, type Tono } from "../ui/piezas";
import { IconoImagen, IconoVideo } from "./iconos";
import type { CasaLista } from "./tipos";

// Lo que se armó en este navegador (estrategias, pautas, textos, videos a medias), para volver a abrirlo. No está en la base: se dice.

const oyentes = new Set<() => void>();
let leido: { corredorId: string; lista: Guardado[] } | null = null;

function releer() {
  leido = null;
  for (const avisarle of oyentes) avisarle();
}
function suscribir(alCambiar: () => void) {
  // Al volver a esta pantalla puede haber cosas nuevas del estudio de una casa: se lee otra vez.
  leido = null;
  oyentes.add(alCambiar);
  window.addEventListener("storage", releer);
  return () => {
    oyentes.delete(alCambiar);
    if (!oyentes.size) window.removeEventListener("storage", releer);
  };
}
function leer(corredorId: string) {
  if (leido?.corredorId !== corredorId) leido = { corredorId, lista: loGuardado(almacenLocal(), corredorId) };
  return leido.lista;
}

/** Lo guardado, lo más nuevo primero; null mientras la página llega del servidor, que no lo puede ver. */
export const useGuardado = (corredorId: string): Guardado[] | null =>
  useSyncExternalStore(
    suscribir,
    () => leer(corredorId),
    () => null,
  );

export const TIPO: Record<TipoGuardado, { nombre: string; de: string; Icono: Icono; tono: Tono; ruta: (casaId: string) => string }> = {
  estrategia: { nombre: "Estrategia", de: "la estrategia", Icono: IconoIdea, tono: "morado", ruta: (id) => rutaRedes("estrategia", id) },
  pauta: { nombre: "Pauta", de: "la pauta", Icono: IconoMegafono, tono: "azul", ruta: (id) => rutaRedes("pautas", id) },
  fotos: { nombre: "Fotos analizadas", de: "el análisis de las fotos", Icono: IconoCamara, tono: "azul", ruta: (id) => rutaRedes("fotos", id) },
  posts: { nombre: "Post mejorado", de: "los posts mejorados", Icono: IconoLapiz, tono: "verde", ruta: (id) => rutaRedes("post", id === SIN_CASA ? null : id) },
  imagen: { nombre: "Post e historia", de: "el post y la historia", Icono: IconoImagen, tono: "verde", ruta: (id) => rutaPieza(id, "post") },
  video: { nombre: "Video armado", de: "el video", Icono: IconoVideo, tono: "ambar", ruta: (id) => rutaPieza(id, "video") },
  texto: { nombre: "Texto", de: "el texto", Icono: IconoDocumento, tono: "gris", ruta: (id) => rutaPieza(id, "texto") },
};

const A_LA_VISTA = 5;

export function LoGuardado({ guardado, casas, ahora, zona }: { guardado: Guardado[] | null; casas: Map<string, CasaLista>; ahora: string; zona: string }) {
  const [todo, setTodo] = useState(false);
  // De una casa que ya se vendió o se borró no hay nada que seguir publicando.
  const lista = (guardado ?? []).filter((g) => casas.has(g.casaId) || (g.casaId === SIN_CASA && g.tipo === "posts"));
  const nombreDe = (g: Guardado) => casas.get(g.casaId)?.titulo ?? "Sin casa";

  const quitar = (g: Guardado) => {
    const almacen = almacenLocal();
    const antes = almacen?.getItem(g.clave);
    if (!almacen || !antes) return;
    almacen.removeItem(g.clave);
    releer();
    avisar({
      texto: `Quité ${TIPO[g.tipo].de}${g.casaId === SIN_CASA ? " sin casa" : ` de ${nombreDe(g)}`}.`,
      deshacer: async () => {
        almacen.setItem(g.clave, antes);
        releer();
      },
    });
  };

  return (
    <Tarjeta
      titulo="Guardado en este navegador"
      numero={lista.length || null}
      sinRelleno={lista.length > 0}
      pie={lista.length > 0 ? "Solo se ve en este aparato, con este navegador." : undefined}
      // En el teléfono, sin nada guardado, solo alejaría la lista de casas.
      className={lista.length === 0 ? "u-solo-pc" : undefined}
    >
      {!guardado ? (
        <span className="u-hueso u-redes-espera" role="status" aria-label="Cargando" />
      ) : lista.length === 0 ? (
        <p className="u-suave">Las estrategias, las pautas, los textos y los videos que armes quedan aquí para volver a abrirlos.</p>
      ) : (
        <>
          <ul className="u-lista">
            {lista.slice(0, todo ? undefined : A_LA_VISTA).map((g) => (
              <li key={g.clave} className="u-lista-item u-redes-guardado">
                <EnlaceRapido href={TIPO[g.tipo].ruta(g.casaId)} className="u-fila">
                  <CajaIcono Icono={TIPO[g.tipo].Icono} tono={TIPO[g.tipo].tono} />
                  <span className="u-fila-texto">
                    <span className="u-fila-titulo">
                      {TIPO[g.tipo].nombre} <span className="u-redes-guardado-cuando">{cuandoCorto(g.fecha, new Date(ahora), zona, (d) => hora(d, zona))}</span>
                    </span>
                    <span className="u-fila-detalle">{nombreDe(g)}</span>
                  </span>
                </EnlaceRapido>
                <button type="button" className="u-boton-icono" onClick={() => quitar(g)} aria-label={`Quitar ${TIPO[g.tipo].de} de ${nombreDe(g)}`}>
                  <IconoCerrar tamano={16} />
                </button>
              </li>
            ))}
          </ul>
          {lista.length > A_LA_VISTA && (
            <button type="button" className="u-boton u-redes-mas" data-tipo="liso" data-tamano="chico" onClick={() => setTodo(!todo)} aria-expanded={todo}>
              {todo ? "Ver menos" : `Ver todo (${lista.length})`}
            </button>
          )}
        </>
      )}
    </Tarjeta>
  );
}
