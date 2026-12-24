"use client";

import { useEffect, useRef } from "react";
import { hora } from "@/lib/panel/formato-panel";
import type { CalificacionEnPrueba, Linea, LineaRespuesta } from "@/lib/simulador/guardado";
import { fraseUso } from "@/lib/simulador/uso";
import { TextoDeChat } from "../conversaciones/mensajes";
import { IconoCampana, IconoFlecha } from "../iconos";
import { Miniatura } from "../miniatura";
import { Chip } from "../ui/piezas";
import { Pulgares, QueAprendio } from "./calificar-respuesta";
import type { Prueba } from "./usar-prueba";

/** El teléfono del cliente de prueba no es de nadie: en el aviso de verdad va el del cliente. */
const sinTelefono = (aviso: string) => aviso.replace(/\n?^Teléfono:.*$/m, "");

interface Props {
  p: Prueba;
  asistente: string;
  /** Quién usa el panel: a quien le llegan los avisos. */
  corredor: string;
  zona: string;
  /** La respuesta que se ve en «En qué se basó». */
  elegida: string | null;
  alVerUso: (l: LineaRespuesta) => void;
  alEnsenar: (l: LineaRespuesta) => void;
}

/** Lo dicho en la prueba. Quien la hace escribe como el cliente: lo suyo va a la derecha, como en su WhatsApp. */
export function Globos({ p, asistente, corredor, zona, elegida, alVerUso, alEnsenar }: Props) {
  const { lineas, calificaciones } = p.prueba;
  const ultimaDelCliente = useRef<HTMLDivElement>(null);
  const final = useRef<HTMLDivElement>(null);
  const pregunto = lineas.findLastIndex((l) => l.tipo === "cliente");

  // Lo nuevo a la vista, sin pasarse de la pregunta: una respuesta larga se lee desde el comienzo.
  useEffect(() => {
    if (!lineas.length) return;
    final.current?.scrollIntoView({ block: "end" });
    ultimaDelCliente.current?.scrollIntoView({ block: "nearest" });
  }, [lineas.length, p.ocupado]);

  const respuesta = (l: LineaRespuesta) => {
    const c: CalificacionEnPrueba | undefined = calificaciones[l.id];
    return (
      <div key={l.id} className="u-probar-respuesta" data-elegida={l.id === elegida ? "si" : undefined}>
        <div className="u-probar-globo" data-de="asistente" data-revisar={l.porRevisar ? "si" : undefined}>
          {l.porRevisar && <p className="u-probar-revisar">No saldría sola: trae un dato que no está en lo tuyo. Te la dejaría para revisar.</p>}
          <TextoDeChat texto={l.texto} suyo={false} />
          {l.en !== undefined && <span className="u-probar-hora">{hora(new Date(l.en), zona)}</span>}
        </div>
        {l.opciones && (
          <ul className="u-probar-horarios" aria-label="Horarios que ofrece">
            {l.opciones.map((o) => (
              <li key={o.id}>
                <button type="button" className="u-boton" data-tamano="chico" disabled={p.ocupado || p.llena} title={o.detalle ?? undefined} onClick={() => void p.mandar(o.titulo, { opcion: o.id })}>
                  {o.titulo}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="u-probar-pie">
          <Pulgares calificacion={c} alCambiar={(nueva) => p.calificar(l.id, nueva)} alEnsenar={() => alEnsenar(l)} />
          {l.uso && (
            <button type="button" className="u-probar-uso" onClick={() => alVerUso(l)}>
              <span>{fraseUso(l.uso)}</span>
              <IconoFlecha tamano={13} />
            </button>
          )}
        </div>
        <QueAprendio calificacion={c} ocupado={p.ocupado || p.llena} alRepetir={() => void p.mandar(l.pregunta)} />
      </div>
    );
  };

  const linea = (l: Linea, i: number) => {
    if (l.tipo === "asistente") return respuesta(l);
    if (l.tipo === "nota")
      return (
        <p key={i} className="u-probar-nota">
          {l.texto}
        </p>
      );
    if (l.tipo === "fotos")
      return (
        <div key={i} className="u-probar-fotos">
          <p className="u-suave">
            Le mandaría {l.fotos.length === 1 ? "esta foto" : `estas ${l.fotos.length} fotos`}
            {l.fotos[0]?.pie && `: ${l.fotos[0].pie}`}
          </p>
          <ul className="u-probar-fotos-lista">
            {l.fotos.map((f) => (
              <li key={f.url}>
                <Miniatura src={f.url} ancho={320} alt="" loading="lazy" />
              </li>
            ))}
          </ul>
        </div>
      );
    if (l.tipo === "aviso")
      return (
        <div key={i} className="u-probar-aviso">
          <p className="u-probar-aviso-titulo">
            <IconoCampana tamano={16} /> Así te avisaría, {corredor}
          </p>
          <TextoDeChat texto={sinTelefono(l.texto)} suyo />
        </div>
      );
    return (
      <div key={i} ref={i === pregunto ? ultimaDelCliente : undefined} className="u-probar-globo" data-de="cliente">
        <TextoDeChat texto={l.texto} suyo />
        {l.en !== undefined && <span className="u-probar-hora">{hora(new Date(l.en), zona)}</span>}
      </div>
    );
  };

  return (
    <div className="u-probar-hilo" role="log" aria-label="Conversación de prueba">
      {lineas.map(linea)}
      {p.ocupado && (
        <p className="u-probar-escribiendo" role="status">
          {asistente} está escribiendo
          <span className="u-probar-puntos" aria-hidden />
        </p>
      )}
      {p.prueba.estado.escalada && !p.ocupado && (
        <p className="u-probar-devolver">
          <Chip tono="ambar">El chat ya es tuyo</Chip>
          <button type="button" className="u-boton" data-tamano="chico" onClick={p.devolver}>
            Que {asistente} siga contestando
          </button>
        </p>
      )}
      <div ref={final} className="u-probar-final" />
    </div>
  );
}
