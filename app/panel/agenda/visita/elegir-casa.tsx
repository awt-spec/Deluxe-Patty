"use client";

import { useMemo } from "react";
import { precioEnTexto } from "@/lib/propiedades/datos-casa";
import { avisoDeCasa, casasPara, opcionesDeCasa, type CasaParaElegir, type ClienteParaElegir } from "@/lib/panel/visita-reglas";
import { IconoCasa } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { CampoElegir } from "../../ui/elegir";
import { Nota } from "../../ui/piezas";
import "./elegir.css";

const A_LA_VISTA = 3;

/** La casa de una visita: las que le sirven a ese cliente, a un toque; todas, buscando. */
export function ElegirCasa({
  casas,
  cliente,
  valor,
  alCambiar,
  sinEtiqueta = false,
}: {
  casas: CasaParaElegir[];
  /** Para quién es, si ya se sabe: `nombre` como se le dice ("Laura"). */
  cliente: (Pick<ClienteParaElegir, "busca" | "interes"> & { nombre: string }) | null;
  valor: string;
  alCambiar: (id: string) => void;
  /** Cuando el título de la tarjeta ya lo pregunta. */
  sinEtiqueta?: boolean;
}) {
  const sugeridas = useMemo(() => casasPara(cliente, casas).leSirven.slice(0, A_LA_VISTA), [cliente, casas]);
  const opciones = useMemo(() => opcionesDeCasa(cliente, casas), [cliente, casas]);
  const elegida = casas.find((c) => c.id === valor) ?? null;
  const aviso = elegida && avisoDeCasa(elegida.estado);
  return (
    <div className="u-visita-elegir">
      <CampoElegir
        nombre="casa"
        etiqueta="Casa que va a ver"
        sinEtiqueta={sinEtiqueta}
        opciones={opciones}
        valor={valor}
        alCambiar={alCambiar}
        marcador="Busca por nombre, zona o código"
        sinResultados="No tienes una casa así. Revisa que no esté pausada."
        ayuda={elegida ? opciones.find((o) => o.valor === elegida.id)?.detalle : "Si todavía no sabes cuál, déjalo vacío."}
      />
      {aviso && <Nota tono={elegida.estado === "reservada" ? "ambar" : "rojo"}>{aviso}</Nota>}
      {!elegida && sugeridas.length > 0 && (
        <div className="u-visita-sugeridas" role="group" aria-label={`Le sirven a ${cliente!.nombre}`}>
          <p className="u-visita-sugeridas-titulo">Le sirven a {cliente!.nombre}</p>
          {sugeridas.map((c) => (
            <button key={c.id} type="button" className="u-visita-sugerida" onClick={() => alCambiar(c.id)}>
              <span className="u-visita-sugerida-foto">{c.foto ? <Miniatura src={c.foto} ancho={120} /> : <IconoCasa tamano={20} />}</span>
              <span className="u-visita-sugerida-texto">
                <span className="u-visita-sugerida-nombre">{c.titulo}</span>
                <span className="u-suave">{[c.estado === "reservada" ? "Reservada" : null, c.zona ?? c.canton, c.precio ? precioEnTexto(Number(c.precio), c.moneda, c.operacion) : null].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
