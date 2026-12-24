"use client";

import { useEffect, useRef, useState } from "react";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../boton-enviar";
import { IconoDesplegar } from "../iconos";
import { CampoArea } from "../ui/campos";
import { CampoElegir } from "../ui/elegir";
import { Formulario } from "../ui/formulario";
import { Enlace } from "../ui/piezas";
import { seguirEnLoNuevo } from "../ui/ver-mas";
import { confirmarDondeQueda, deshacerDondeQueda } from "../propiedades/(lista)/acciones";
import { BotonQuitar, FormularioDeSaber } from "./formulario";

// Lo que no supo contestar: la pregunta, cuántas veces, quién y desde cuándo. Se contestan ahí mismo, de una en una: al guardar se
// abre la siguiente.

export interface PreguntaVista {
  id: string;
  titulo: string;
  veces: number;
  quien: string | null;
  desde: string;
  /** El chat donde salió. */
  chat: string | null;
  /** «¿Dónde queda esta casa?»: se contesta con una zona. `casa` null: ya no está en Mis casas. */
  zona: { casa: string | null; sitio: string; opciones: string[] } | null;
}

const A_LA_VISTA = 6;

export function PreguntasParaTi({ preguntas, zonas }: { preguntas: PreguntaVista[]; /** Todas las zonas, si alguna pregunta es de una casa. */ zonas: string[] }) {
  const [abierta, setAbierta] = useState<string | null>(preguntas[0]?.id ?? null);
  const [todas, setTodas] = useState(false);
  const lista = useRef<HTMLUListElement>(null);
  const seguir = useRef<string | null>(null);
  const visibles = todas ? preguntas : preguntas.slice(0, A_LA_VISTA);

  const contestada = (id: string) => {
    const i = preguntas.findIndex((p) => p.id === id);
    const otra = (preguntas[i + 1] ?? preguntas[i - 1])?.id ?? null;
    seguir.current = otra;
    setAbierta(otra);
  };
  // La contestada ya no está: el foco pasa a la que se abrió, sin mover la pantalla ni subir el teclado del teléfono. Si estaba en
  // «Ver las N», sale cuando la lista se pone al día.
  useEffect(() => {
    if (!seguir.current) return;
    const cabeza = [...(lista.current?.querySelectorAll<HTMLElement>("[data-pregunta]") ?? [])].find((x) => x.dataset.pregunta === seguir.current);
    if (!cabeza && preguntas.some((p) => p.id === seguir.current)) return;
    seguir.current = null;
    cabeza?.focus({ preventScroll: true });
  }, [preguntas, abierta]);

  return (
    <>
      <div className="u-cerebro-preguntas-titulos u-solo-pc" aria-hidden>
        <span>Pregunta</span>
        <span>Veces</span>
        <span>Quién</span>
        <span>Desde</span>
      </div>
      <ul className="u-cerebro-preguntas" ref={lista}>
        {visibles.map((p, i) => {
          const primeraZona = p.zona !== null && !visibles.slice(0, i).some((x) => x.zona);
          return (
            <li key={p.id} className="u-cerebro-pregunta" data-patty={primeraZona ? "cerebro-ubicaciones" : undefined}>
              <details
                className="u-cerebro-pregunta-caja"
                open={abierta === p.id}
                onToggle={(e) => {
                  const abre = e.currentTarget.open;
                  setAbierta((a) => (abre ? p.id : a === p.id ? null : a));
                }}
                data-patty={i === 0 ? "cerebro-pregunta" : undefined}
              >
                <summary className="u-cerebro-pregunta-cabeza" data-pregunta={p.id}>
                  <span className="u-cerebro-pregunta-tema">{p.titulo}</span>
                  <span className="u-cerebro-pregunta-datos">
                    <span>
                      {p.veces} <span className="u-cerebro-veces">{p.veces === 1 ? "vez" : "veces"}</span>
                    </span>
                    {p.quien ? <span className="u-corto">{p.quien}</span> : <span className="u-cerebro-nada">—</span>}
                    <span>{p.desde}</span>
                  </span>
                  <span className="u-cerebro-pregunta-flecha" aria-hidden>
                    <IconoDesplegar tamano={18} />
                  </span>
                </summary>
                <div className="u-cerebro-pregunta-cuerpo">
                  {p.zona ? (
                    <ElegirZona pregunta={p} zona={p.zona} zonas={zonas} alListo={() => contestada(p.id)} />
                  ) : (
                    <FormularioDeSaber id={p.id} nombre={`duda-${p.id}`} className="u-cerebro-contestar" alListo={() => contestada(p.id)}>
                      <CampoArea
                        nombre="respuesta"
                        etiqueta={`Qué quieres que conteste a «${p.titulo}»`}
                        sinEtiqueta
                        marcador="Escribe lo que quieres que conteste. Lo usa desde ya."
                        renglones={3}
                        maximo={LIMITES.respuesta}
                        obligatorio
                        dataPatty={i === 0 ? "cerebro-responder" : undefined}
                      />
                      <div className="u-cerebro-botones">
                        <BotonEnviar texto="Enseñárselo" pendiente="Guardando…" tipo="primario" name="que" value="guardar" />
                        <BotonQuitar texto="No hace falta" tipo="normal" ariaLabel={`No hace falta: quitar «${p.titulo}»`} />
                        {p.chat && <Enlace href={p.chat}>Ver chat</Enlace>}
                      </div>
                    </FormularioDeSaber>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {preguntas.length > visibles.length && (
        <div className="u-cerebro-mas">
          <button
            type="button"
            className="u-boton"
            data-tamano="chico"
            onClick={(e) => {
              seguirEnLoNuevo(e);
              setTodas(true);
            }}
          >
            Ver las {preguntas.length}
          </button>
        </div>
      )}
    </>
  );
}

function ElegirZona({ pregunta, zona, zonas, alListo }: { pregunta: PreguntaVista; zona: NonNullable<PreguntaVista["zona"]>; zonas: string[]; alListo: () => void }) {
  if (!zona.casa)
    return (
      <FormularioDeSaber id={pregunta.id} nombre={`duda-${pregunta.id}`} className="u-cerebro-contestar" alListo={alListo}>
        <p className="u-suave">Esa casa ya no está en Mis casas: esta pregunta sobra.</p>
        <div className="u-cerebro-botones">
          <BotonQuitar texto="Quitar la pregunta" tipo="normal" />
        </div>
      </FormularioDeSaber>
    );
  return (
    <div className="u-cerebro-contestar">
      <p className="u-suave">El sitio dice «{zona.sitio}». Con la zona clara calcula bien el traslado de las visitas.</p>
      {zona.opciones.length > 0 && (
        <Formulario accion={confirmarDondeQueda} alDeshacer={deshacerDondeQueda} alListo={alListo} className="u-cerebro-botones" etiqueta="Zonas probables">
          <input type="hidden" name="casa" value={zona.casa} />
          {zona.opciones.map((o) => (
            <BotonEnviar key={o} name="zona" value={o} texto={o} pendiente="Guardando…" tipo="suave" ariaLabel={`Queda en ${o}`} />
          ))}
        </Formulario>
      )}
      <Formulario accion={confirmarDondeQueda} alDeshacer={deshacerDondeQueda} alListo={alListo} className="u-cerebro-zona" etiqueta="Elegir la zona">
        <input type="hidden" name="casa" value={zona.casa} />
        <CampoElegir
          nombre="zona"
          etiqueta={zona.opciones.length ? "Otra zona" : "Zona"}
          marcador="Escribe la zona"
          sinResultados="No hay ninguna zona con ese nombre."
          opciones={zonas.map((z) => ({ valor: z, nombre: z }))}
        />
        <BotonEnviar texto="Guardar la zona" pendiente="Guardando…" tipo={zona.opciones.length ? "normal" : "primario"} />
        <Enlace href={`/panel/propiedades/${zona.casa}`}>Ver la casa</Enlace>
      </Formulario>
    </div>
  );
}
