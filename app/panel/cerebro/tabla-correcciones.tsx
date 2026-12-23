"use client";

import { useState } from "react";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { Chip, Enlace } from "../ui/piezas";
import { Tabla } from "../ui/tabla";
import { diferenciaPalabras, type Parte } from "./resumen";

// Lo que propuso la asistente al lado de lo que mandó el corredor, con lo que cambió marcado, y cuáles usa hoy de ejemplo.

export interface CorreccionVista {
  id: string;
  original: string;
  corregido: string;
  cuando: string;
  /** "12 dic", en la zona del corredor. */
  dia: string;
  enUso: boolean;
  /** El cliente, o de dónde salió si no fue con uno. */
  quien: string;
  chat: string | null;
}

/** A partir de aquí el texto se corta en la tabla y se abre con «Ver completa». */
const LARGO = 260;

function Marcado({ partes, como: Marca }: { partes: Parte[]; como: "del" | "ins" }) {
  return partes.map((p, i) => (p.cambio ? <Marca key={i}>{p.texto}</Marca> : <span key={i}>{p.texto}</span>));
}
const Propuso = ({ c }: { c: CorreccionVista }) => <Marcado partes={diferenciaPalabras(c.original, c.corregido).antes} como="del" />;
const Mando = ({ c }: { c: CorreccionVista }) => <Marcado partes={diferenciaPalabras(c.original, c.corregido).despues} como="ins" />;

export function TablaCorrecciones({ correcciones }: { correcciones: CorreccionVista[] }) {
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const sobran = correcciones.some((c) => !c.enUso);
  return (
    <div className="u-cerebro-correcciones">
      <Tabla
        etiqueta="Lo que le corregiste"
        unidad={["corrección", "correcciones"]}
        buscar={correcciones.length > 8 ? "Buscar en tus correcciones" : undefined}
        porPagina={10}
        filtros={sobran ? [{ clave: "uso", todos: "En uso o no", opciones: [{ valor: "si", nombre: "Las que usa" }, { valor: "no", nombre: "Las que ya no" }] }] : []}
        ordenInicial={{ clave: "cuando", direccion: "desc" }}
        columnas={[
          { clave: "quien", titulo: "Con quién", orden: "asc", ancho: "16%" },
          { clave: "antes", titulo: "Lo que propuso", tel: "todo" },
          { clave: "despues", titulo: "Lo que mandaste", tel: "todo" },
          { clave: "uso", titulo: "Ejemplo", ancho: "100px", tel: "arriba" },
          { clave: "cuando", titulo: "Fecha", lado: "derecha", orden: "desc", ancho: "92px", tel: "no" },
        ]}
        filas={correcciones.map((c) => {
          const larga = c.original.length > LARGO || c.corregido.length > LARGO;
          const abierta = !larga || abiertas.has(c.id);
          return {
            id: c.id,
            celdas: {
              quien: (
                <span className="u-cerebro-cosa">
                  {c.chat ? (
                    <Enlace href={c.chat}>
                      <span className="u-cerebro-dos">{c.quien}</span>
                    </Enlace>
                  ) : (
                    <span className="u-cerebro-dos">{c.quien}</span>
                  )}
                  <span className="u-cerebro-cosa-pie">{c.dia}</span>
                </span>
              ),
              antes: (
                <p className="u-cerebro-texto" data-corto={abierta ? undefined : "si"}>
                  <Propuso c={c} />
                </p>
              ),
              despues: (
                <>
                  <p className="u-cerebro-texto" data-corto={abierta ? undefined : "si"}>
                    <Mando c={c} />
                  </p>
                  {larga && (
                    <button
                      type="button"
                      className="u-enlace u-cerebro-ver"
                      aria-expanded={abierta}
                      onClick={() =>
                        setAbiertas((s) => {
                          const n = new Set(s);
                          if (!n.delete(c.id)) n.add(c.id);
                          return n;
                        })
                      }
                    >
                      {abierta ? "Ver menos" : "Ver completa"}
                    </button>
                  )}
                </>
              ),
              uso: c.enUso ? (
                <Chip tono="verde" punto>
                  En uso
                </Chip>
              ) : null,
              cuando: c.dia,
            },
            orden: { quien: c.quien, cuando: c.cuando },
            texto: paraBuscar(`${c.quien} ${c.original} ${c.corregido}`),
            filtros: { uso: c.enUso ? "si" : "no" },
          };
        })}
      />
    </div>
  );
}
