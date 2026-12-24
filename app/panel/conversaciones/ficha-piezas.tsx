"use client";

import { use, useState } from "react";
import { DIAS_RECORDATORIO } from "@/lib/crm/seguimiento";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../boton-enviar";
import { cumplirSeguimiento, deshacerCambio, guardarNotas, guardarSeguimiento, posponerSeguimiento } from "../clientes/acciones";
import { IconoCasa, IconoReloj } from "../iconos";
import { CampoArea, CampoTexto } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { Menu, OpcionMenu } from "../ui/menu";
import { useAccion } from "../ui/usar-accion";
import { BotonAccion } from "./boton-accion";
import { ContextoChat } from "./contexto";

// Lo que se toca en el resumen del cliente.

const DIA: Record<(typeof DIAS_RECORDATORIO)[number], string> = { 1: "Mañana", 3: "En 3 días", 7: "En una semana", 30: "En un mes" };

/** «Mandársela»: abre la ventana de mandar una casa, con esa ya elegida. Sin casa, para buscar otra. */
export function Mandarsela({ casa, titulo, persona }: { casa?: string; titulo?: string; persona: string }) {
  const { mandarCasa } = use(ContextoChat);
  return casa ? (
    <button type="button" className="u-boton" data-tamano="chico" data-tipo="suave" onClick={() => mandarCasa(casa)}>
      Mandársela
      <span className="u-oculto">
        {" "}
        a {persona}: {titulo}
      </span>
    </button>
  ) : (
    <button type="button" className="u-enlace" onClick={() => mandarCasa(null)}>
      <IconoCasa tamano={16} />
      Mandarle otra
    </button>
  );
}

export function YaLoHice({ cliente }: { cliente: string }) {
  return (
    <BotonAccion accion={cumplirSeguimiento} datos={{ cliente }} alDeshacer={deshacerCambio} pendiente="Un momento…" tipo="suave" chico>
      Ya lo hice
    </BotonAccion>
  );
}

/** Para otro día, de un toque. Si ya tenía un recordatorio, lo corre; si no, lo pone. */
export function Recordarmelo({ cliente, yaTiene }: { cliente: string; yaTiene: boolean }) {
  const { ocupado, hacer } = useAccion();
  return (
    <Menu
      boton={
        <>
          <IconoReloj tamano={17} />
          {ocupado ? "Un momento…" : yaTiene ? "Dejarlo para después" : "Recordármelo"}
        </>
      }
      etiqueta={yaTiene ? "Dejarlo para después" : "Recordármelo"}
      chico
      lado="izquierda"
    >
      {DIAS_RECORDATORIO.map((d) => (
        <OpcionMenu key={d} alTocar={() => hacer(yaTiene ? posponerSeguimiento : guardarSeguimiento, { cliente, dias: String(d) }, { alDeshacer: deshacerCambio })}>
          {DIA[d]}
        </OpcionMenu>
      ))}
    </Menu>
  );
}

/** El que tiene puesto y, plegado, el formulario para ponerle uno o cambiarlo. */
export function Recordatorio({ cliente, fecha, nota, dia, hoy }: { cliente: string; fecha: string | null; nota: string | null; /** El día, en palabras. */ dia: string | null; hoy: string }) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto)
    return (
      <div className="u-chat-parte-linea">
        <p className={fecha ? "u-chat-parte-dato" : "u-chat-parte-nada"}>{fecha ? `${nota?.trim() || "Llamar"} · ${dia}` : "No tiene."}</p>
        <button type="button" className="u-enlace" onClick={() => setAbierto(true)}>
          {fecha ? "Cambiarlo" : "Ponerle uno"}
          <span className="u-oculto">: recordatorio</span>
        </button>
      </div>
    );
  return (
    <Formulario accion={guardarSeguimiento} alDeshacer={deshacerCambio} alListo={() => setAbierto(false)} className="u-chat-forma">
      <input type="hidden" name="cliente" value={cliente} />
      <CampoTexto nombre="nota" etiqueta="Qué tienes que hacer" valor={nota ?? ""} marcador="Llamar" maximo={LIMITES.nota} />
      <CampoTexto nombre="fecha" etiqueta="Qué día" tipo="date" valor={fecha ?? hoy} minimo={hoy} />
      <div className="u-chat-parte-botones">
        <BotonEnviar tipo="primario" chico texto="Guardar" pendiente="Guardando…" />
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
        {fecha && (
          <BotonAccion accion={guardarSeguimiento} datos={{ cliente, quitar: "si" }} alDeshacer={deshacerCambio} alListo={() => setAbierto(false)} pendiente="Quitando…" tipo="liso" chico>
            Quitarlo
          </BotonAccion>
        )}
      </div>
    </Formulario>
  );
}

export function Notas({ cliente, notas, persona }: { cliente: string; notas: string; persona: string }) {
  const [cambio, setCambio] = useState(false);
  return (
    <Formulario accion={guardarNotas} alDeshacer={deshacerCambio} alListo={() => setCambio(false)} className="u-chat-notas" etiqueta={`Notas de ${persona}`}>
      <input type="hidden" name="cliente" value={cliente} />
      <div onInput={() => setCambio(true)}>
        <CampoArea nombre="notas" etiqueta={`Tus notas de ${persona}`} sinEtiqueta valor={notas} renglones={3} maximo={LIMITES.notas} marcador="Solo las ves tú" />
      </div>
      {cambio && <BotonEnviar tipo="primario" chico texto="Guardar las notas" pendiente="Guardando…" />}
    </Formulario>
  );
}
