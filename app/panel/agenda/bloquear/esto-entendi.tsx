"use client";

import { useState } from "react";
import { rangoHorasTexto } from "@/lib/agenda/apartar-ia";
import { minutosDe } from "@/lib/agenda/tiempo";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { BotonEnviar } from "../../boton-enviar";
import { IconoCerrar, IconoCheck } from "../../iconos";
import { Formulario } from "../../ui/formulario";
import { Enlace, Nota } from "../../ui/piezas";
import { useAccion } from "../../ui/usar-accion";
import { cambiarAMananaPanel, deshacerApartadosPanel, guardarApartadosPanel, type Propuesta, type RenglonApartado } from "./acciones";

// Lo que se entendió de lo escrito, renglón por renglón, antes de guardar nada: se quita lo que sobre, se contesta la duda o se vuelve a
// escribir. Después queda a la vista qué se guardó, con Deshacer.

export interface Guardado {
  texto: string;
  ids: string[];
  quitados: { inicio: string; fin: string; motivo: string | null }[];
}

export function EstoEntendi({
  propuesta,
  alEntender,
  alCambiar,
  alGuardar,
}: {
  propuesta: Propuesta;
  /** Lo vuelve a leer con la respuesta a la duda puesta. */
  alEntender: (texto: string) => Promise<Resultado | void>;
  alCambiar: () => void;
  alGuardar: (g: Guardado) => void;
}) {
  const [fuera, setFuera] = useState<string[]>([]);
  const [cambiados, setCambiados] = useState<Record<string, RenglonApartado>>({});
  const { ocupado, hacer } = useAccion();
  const sacar = (clave: string) => setFuera((f) => [...f, clave]);
  const apartados = propuesta.apartados.filter((a) => !fuera.includes(a.clave)).map((a) => cambiados[a.clave] ?? a);
  const quitar = propuesta.quitar.filter((q) => !fuera.includes(q.id));
  const hayAlgo = apartados.length + quitar.length > 0;
  const conDudas = propuesta.dudas.length > 0;
  const listo = hayAlgo && !conDudas;
  // Con una pregunta que se contesta tocando, el botón de abajo es la salida, no lo principal.
  const seContesta = propuesta.dudas.some((d) => d.opciones.length > 0);

  const guardar = async () => {
    const r = await guardarApartadosPanel(
      apartados,
      quitar.map((q) => q.id),
    );
    if (!r.ok) return mal(r.motivo);
    alGuardar({ texto: r.texto, ids: r.ids, quitados: r.quitados });
  };
  const aLaManana = async (a: RenglonApartado) => {
    const r = await cambiarAMananaPanel(a);
    if (!r.ok) return mal(r.motivo);
    // La clave sale de las horas: se deja la de antes para que siga siendo el mismo renglón.
    setCambiados((c) => ({ ...c, [a.clave]: { ...r.renglon, clave: a.clave } }));
  };

  return (
    <Formulario accion={guardar} className="u-horario-entendi" etiqueta="Esto entendí">
      <blockquote className="u-horario-cita">{propuesta.texto}</blockquote>
      {propuesta.aviso && <Nota tono="ambar">{propuesta.aviso}</Nota>}

      {apartados.length > 0 && (
        <div>
          <h3 className="u-campo-nombre">Voy a apartar</h3>
          <ul className="u-horario-renglones">
            {apartados.map((a) => (
              <li key={a.clave}>
                <Renglon texto={sinPartirHora(a.texto)} alSacar={() => sacar(a.clave)} etiqueta={`No apartar ${a.texto}`} />
                {a.hora_supuesta && a.hora_inicio && a.hora_fin && (
                  <p className="u-horario-supuesta">
                    Entendí {rangoHorasTexto(minutosDe(a.hora_inicio), minutosDe(a.hora_fin))}
                    <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" aria-disabled={ocupado} onClick={() => hacer(() => aLaManana(a), {})} data-patty="apartar-ia-manana">
                      ¿Era de la mañana?
                    </button>
                  </p>
                )}
                {a.choques.map((c) => (
                  <p key={c.id} className="u-horario-choque">
                    {sinPartirHora(c.texto)} <Enlace href={`/panel/agenda/visita/${c.id}`}>Ver la visita</Enlace>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {quitar.length > 0 && (
        <div>
          <h3 className="u-campo-nombre">Voy a quitar lo que tenías apartado</h3>
          <ul className="u-horario-renglones">
            {quitar.map((q) => (
              <li key={q.id}>
                <Renglon texto={sinPartirHora(q.texto)} alSacar={() => sacar(q.id)} etiqueta={`Dejar apartado ${q.texto}`} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {propuesta.dudas.map((d) => (
        <div key={d.pregunta} className="u-nota u-horario-duda" data-tono="ambar" role="group" aria-label="Una duda">
          <p>{d.pregunta}</p>
          {d.opciones.length > 0 && (
            <div className="u-horario-atajos">
              {d.opciones.map((o) => (
                <button key={o} type="button" className="u-boton" data-tamano="chico" aria-disabled={ocupado} onClick={() => hacer(() => alEntender(`${propuesta.texto} (${o})`), {})}>
                  {o}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}

      {propuesta.notas.map((n) => (
        <p key={n} className={hayAlgo ? "u-suave" : undefined}>
          {n}
        </p>
      ))}
      {!hayAlgo && !conDudas && !propuesta.notas.length && <p>No entendí qué día ni a qué hora. Dímelo de otra forma, por ejemplo «el martes de 2 a 4».</p>}

      <div className="u-horario-enviar">
        {listo && <BotonEnviar texto={!quitar.length ? "Sí, apartarlo" : apartados.length ? "Sí, guardarlo" : "Sí, quitarlo"} pendiente="Guardando…" tipo="primario" dataPatty="apartar-ia-confirmar" />}
        <button type="button" className="u-boton" data-tipo={listo || seContesta ? undefined : "primario"} onClick={alCambiar} data-patty="apartar-ia-cambiar">
          {hayAlgo ? "Cambiar algo" : "Decirlo de otra forma"}
        </button>
      </div>
    </Formulario>
  );
}

const Renglon = ({ texto, etiqueta, alSacar }: { texto: string; etiqueta: string; alSacar: () => void }) => (
  <div className="u-horario-renglon">
    <strong>{texto}</strong>
    <button type="button" className="u-boton-icono" aria-label={etiqueta} onClick={alSacar}>
      <IconoCerrar tamano={17} />
    </button>
  </div>
);

/** Lo que se acaba de guardar. Se puede deshacer mientras se siga en la pantalla: el aviso de abajo se va pronto. */
export function Listo({ guardado, alDeshacer }: { guardado: Guardado; alDeshacer: () => void }) {
  const { ocupado, hacer } = useAccion();
  const deshacer = async () => {
    const r = await deshacerApartadosPanel(guardado.ids, guardado.quitados);
    return r.ok ? bien(r.texto) : mal(r.motivo);
  };
  return (
    <div className="u-nota u-horario-listo" data-tono="verde" role="status">
      <IconoCheck tamano={18} />
      <span>{guardado.texto}</span>
      {guardado.ids.length + guardado.quitados.length > 0 && (
        <button type="button" className="u-boton" data-tamano="chico" aria-disabled={ocupado} onClick={() => hacer(deshacer, {}, { alListo: alDeshacer })} data-patty="apartar-ia-deshacer">
          Deshacer
        </button>
      )}
    </div>
  );
}
