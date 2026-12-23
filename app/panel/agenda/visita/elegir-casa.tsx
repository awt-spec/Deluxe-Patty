"use client";

import { useMemo, useState } from "react";
import { precioEnTexto } from "@/lib/propiedades/datos-casa";
import { avisoDeCasa, casasPara, opcionesDeCasa, type CasaParaElegir, type ClienteParaElegir } from "@/lib/panel/visita-reglas";
import { IconoCasa } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { CampoElegir } from "../../ui/elegir";
import { Nota } from "../../ui/piezas";
import "./elegir.css";

/** A un toque: al elegir la primera vez, pocas; al cambiarla hay una hoja entera para eso. */
const [AL_ELEGIR, AL_CAMBIAR] = [3, 6];

/** La casa de una visita: las que le sirven a ese cliente, a un toque; todas, buscando. */
export function ElegirCasa({
  casas,
  cliente,
  valor,
  alCambiar,
  sinEtiqueta = false,
  cambiando = false,
}: {
  casas: CasaParaElegir[];
  /** Para quién es, si ya se sabe: `nombre` como se le dice ("Laura"). */
  cliente: (Pick<ClienteParaElegir, "busca" | "interes"> & { nombre: string }) | null;
  valor: string;
  alCambiar: (id: string) => void;
  /** Cuando el título de la tarjeta ya lo pregunta. */
  sinEtiqueta?: boolean;
  /** Ya tenía una: las otras salen a la vista aunque haya una elegida y, si le sirven pocas, también las demás. */
  cambiando?: boolean;
}) {
  const { leSirven, lasDemas } = useMemo(() => casasPara(cliente, casas), [cliente, casas]);
  const opciones = useMemo(() => opcionesDeCasa(cliente, casas), [cliente, casas]);
  const elegida = casas.find((c) => c.id === valor) ?? null;
  const aviso = elegida && avisoDeCasa(elegida.estado);
  // Al cambiarla, la lista no se mueve al tocar una: queda marcada en su lugar.
  const [deAntes] = useState(valor);
  const otras = (de: CasaParaElegir[], cuantas: number) => de.filter((c) => c.id !== deAntes).slice(0, cuantas);
  const suyas = cambiando ? otras(leSirven, AL_CAMBIAR) : elegida ? [] : leSirven.slice(0, AL_ELEGIR);
  const demas = cambiando ? otras(lasDemas, AL_CAMBIAR - suyas.length) : [];
  const marcada = cambiando ? valor : null;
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
      {suyas.length > 0 && <AUnToque titulo={`Le sirven a ${cliente!.nombre}`} casas={suyas} marcada={marcada} alElegir={alCambiar} />}
      {demas.length > 0 && <AUnToque titulo={suyas.length ? "Las demás" : deAntes ? "Tus otras casas" : "Tus casas"} casas={demas} marcada={marcada} alElegir={alCambiar} />}
    </div>
  );
}

/** `marcada`: la elegida, si las casas se quedan a la vista después de tocar una. */
function AUnToque({ titulo, casas, marcada, alElegir }: { titulo: string; casas: CasaParaElegir[]; marcada: string | null; alElegir: (id: string) => void }) {
  return (
    <div className="u-visita-sugeridas" role="group" aria-label={titulo}>
      <p className="u-visita-sugeridas-titulo">{titulo}</p>
      {casas.map((c) => (
        <button key={c.id} type="button" className="u-visita-sugerida" aria-pressed={marcada === null ? undefined : c.id === marcada} onClick={() => alElegir(c.id)}>
          <span className="u-visita-sugerida-foto">{c.foto ? <Miniatura src={c.foto} ancho={120} /> : <IconoCasa tamano={20} />}</span>
          <span className="u-visita-sugerida-texto">
            <span className="u-visita-sugerida-nombre">{c.titulo}</span>
            <span className="u-suave">{[c.estado === "reservada" ? "Reservada" : null, c.zona ?? c.canton, c.precio ? precioEnTexto(Number(c.precio), c.moneda, c.operacion) : null].filter(Boolean).join(" · ")}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
