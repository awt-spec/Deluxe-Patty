"use client";

import { useRef, useState } from "react";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { IconoAgenda, IconoCerrar, IconoReloj } from "../../iconos";
import { CampoTexto } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { Menu, OpcionMenu } from "../../ui/menu";
import { Tarjeta } from "../../ui/piezas";
import { deshacerCambio, guardarSeguimiento } from "../acciones";
import type { Ficha } from "./armar";
import { useFicha } from "./contexto";
import { DIAS } from "./opciones";

type Recordatorio = Ficha["recordatorio"];

/** Qué hay que hacer y para cuándo: con tocar un día queda puesto. */
export function PonerRecordatorio({
  cliente,
  hoy,
  actual = null,
  enSuTarjeta = false,
  alListo,
  children,
}: {
  cliente: string;
  /** AAAA-MM-DD */
  hoy: string;
  actual?: Recordatorio;
  /** El de la tarjeta Recordatorio: es al que lleva la guía de la asistente. */
  enSuTarjeta?: boolean;
  alListo?: () => void;
  /** Otra salida, junto a los días. */
  children?: React.ReactNode;
}) {
  const [otro, setOtro] = useState(false);
  const conFecha = otro || !!actual;
  const listo = () => {
    setOtro(false);
    alListo?.();
  };
  return (
    <Formulario accion={guardarSeguimiento} alDeshacer={deshacerCambio} alListo={listo} limpiar={!actual} className="u-cliente-recordar">
      <input type="hidden" name="cliente" value={cliente} />
      <CampoTexto nombre="nota" etiqueta="Qué tienes que hacer" opcional valor={actual?.nota ?? ""} maximo={LIMITES.nota} marcador="Llamar por la oferta" dataPatty={enSuTarjeta ? "cliente-recordatorio-texto" : undefined} />
      {conFecha && (
        <div className="u-cliente-recordar-dia">
          <CampoTexto nombre="fecha" etiqueta="Día" tipo="date" minimo={actual && actual.fecha < hoy ? actual.fecha : hoy} valor={actual?.fecha ?? ""} />
          <BotonEnviar tipo="primario" texto="Guardar" pendiente="Guardando…" />
        </div>
      )}
      <div className="u-cliente-botones" role="group" aria-label="Para cuándo">
        {DIAS.map((d) => (
          <BotonEnviar key={d.valor} tipo="normal" chico name="dias" value={d.valor} texto={d.nombre} pendiente="Guardando…" />
        ))}
        {!conFecha && (
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => setOtro(true)}>
            Otro día…
          </button>
        )}
        {children}
      </div>
    </Formulario>
  );
}

/** Dejarlo para otro día sin abrir nada más. Los días se cuentan desde hoy, como en la tarjeta: «Mañana» es mañana. */
export function DejarloPara({ alias }: { alias: string }) {
  const { hacer, irA } = useFicha();
  return (
    <Menu boton="Dejarlo para…" etiqueta={`Dejarlo para otro día: lo de ${alias}`} chico lado="izquierda">
      {DIAS.map((d) => (
        <OpcionMenu key={d.valor} Icono={IconoReloj} alTocar={() => hacer(guardarSeguimiento, { dias: d.valor })}>
          {d.nombre}
        </OpcionMenu>
      ))}
      <OpcionMenu Icono={IconoAgenda} alTocar={() => irA("recordatorio-dia")}>
        Otro día…
      </OpcionMenu>
      <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => hacer(guardarSeguimiento, { quitar: "si" })}>
        Quitar el recordatorio
      </OpcionMenu>
    </Menu>
  );
}

/** Lo próximo que hay que hacer con él, y cambiarlo. */
export function TarjetaRecordatorio({ f }: { f: Pick<Ficha, "id" | "alias" | "recordatorio" | "hoy"> }) {
  const { hacer, ocupado } = useFicha();
  const plegado = useRef<HTMLDetailsElement>(null);
  const cerrar = () => {
    const d = plegado.current;
    if (!d) return;
    // Lo que se tocó queda escondido: con teclado se sigue desde aquí y no desde el principio de la página.
    const foco = document.activeElement;
    const suyo = !foco || foco === document.body || d.contains(foco);
    d.open = false;
    if (suyo) d.querySelector("summary")?.focus({ preventScroll: true });
  };
  const { recordatorio: r } = f;
  return (
    <Tarjeta id="recordatorio" titulo="Recordatorio" dataPatty="cliente-recordatorio" className="u-cliente-recordatorio">
      {r ? (
        <div>
          <p className="u-cliente-recordatorio-que">{r.texto}</p>
          <p className="u-suave">
            {r.dia} ·{" "}
            <span className="u-cliente-tono" data-tono={r.tono}>
              {r.detalle}
            </span>
          </p>
        </div>
      ) : (
        <p className="u-suave">No tienes nada pendiente con {f.alias}.</p>
      )}
      <details ref={plegado} id="recordatorio-dia" className="u-cliente-cambiar">
        <summary className="u-enlace">{r ? "Cambiarlo" : "Ponerle uno"}</summary>
        <PonerRecordatorio key={r?.fecha} cliente={f.id} hoy={f.hoy} actual={r} enSuTarjeta alListo={cerrar}>
          {r && (
            <button type="button" className="u-boton" data-tamano="chico" data-tipo="peligro" disabled={ocupado} onClick={() => hacer(guardarSeguimiento, { quitar: "si" }, { alListo: cerrar })}>
              Quitarlo
            </button>
          )}
        </PonerRecordatorio>
      </details>
    </Tarjeta>
  );
}
