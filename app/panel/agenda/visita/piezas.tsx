"use client";

import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { duracionTexto } from "@/lib/agenda/formato";
import { enlaceMaps, enlaceWaze } from "@/lib/agenda/mapas";
import type { VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import { aFormulario } from "@/lib/panel/resultado";
import { LIMITES } from "@/lib/panel/texto-libre";
import type { CasaParaElegir, ClienteParaElegir, ComoAvisar } from "@/lib/panel/visita-reglas";
import { BotonEnviar } from "../../boton-enviar";
import { IconoAgenda, IconoCerrar, IconoDocumento, IconoReloj } from "../../iconos";
import { fichaDeCasaPatty } from "../../patty-herramientas-acciones";
import { avisar } from "../../ui/aviso-flotante";
import { CampoFichas } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { Formulario } from "../../ui/formulario";
import { Hoja } from "../../ui/hoja";
import { Menu, OpcionMenu } from "../../ui/menu";
import { useAccion } from "../../ui/usar-accion";
import { cambiarLaVisita, corregirResultado, deshacerVisita, guardarDetalleVisita } from "../acciones";
import { HojaComoTeFue } from "../como-te-fue";
import { casasParaVisita } from "./acciones";
import { duraciones } from "./duraciones";
import { ElegirCasa } from "./elegir-casa";
import { MandarloPorFuera, MensajeAlCliente } from "./mensaje";

// Los botones de la hoja de la visita (app/panel/agenda/visita/[id]/page.tsx).

/** Llegó con «Anótala» desde otra pantalla: la ventana sale abierta, una sola vez. */
export function AnotarAlLlegar({ visita }: { visita: VisitaPorAnotar }) {
  const [abierta, setAbierta] = useState(true);
  return <HojaComoTeFue visita={visita} abierta={abierta} alCerrar={() => setAbierta(false)} />;
}

export function ComoLlegar({ lugar, donde, tipo }: { /** Para el mapa: "Escazú, Costa Rica". */ lugar: string; /** Para leerlo: "Escazú". */ donde: string; tipo?: "primario" }) {
  return (
    <Menu boton="Cómo llegar" etiqueta={`Cómo llegar a ${donde}`} tipo={tipo}>
      <p className="u-menu-titulo">Te lleva al centro de {donde}, no a la casa</p>
      <OpcionMenu href={enlaceWaze(lugar)} fuera>
        Waze
      </OpcionMenu>
      <OpcionMenu href={enlaceMaps(lugar)} fuera>
        Google Maps
      </OpcionMenu>
    </Menu>
  );
}

interface Avisarle {
  /** El texto tal cual le va a llegar. */
  mensaje: string;
  como: ComoAvisar;
  telefono: string;
  /** "Laura", para las frases. */
  quien: string;
}

/** Le escribe al cliente, así que antes se ve qué le va a llegar. */
export function ConfirmarVisita({ id, mensaje, como, telefono, quien, ancho }: Avisarle & { id: string; ancho?: "todo" }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className="u-boton" data-tipo="primario" data-ancho={ancho} aria-haspopup="dialog" onClick={() => setAbierto(true)}>
        {como.puede ? "Confirmar y avisarle" : "Confirmar la visita"}
      </button>
      <Dialogo abierto={abierto} alCerrar={() => setAbierto(false)} titulo="Confirmar la visita">
        <Formulario accion={cambiarLaVisita} alDeshacer={deshacerVisita} alListo={() => setAbierto(false)} className="u-visita-dialogo" etiqueta={`Confirmar la visita de ${quien}`}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="estado" value="confirmada" />
          <MensajeAlCliente titulo={como.puede ? `A ${quien} le llega por WhatsApp:` : `Para decírselo a ${quien}:`} texto={mensaje} />
          <MandarloPorFuera como={como} telefono={telefono} texto={mensaje} />
          <div className="u-dialogo-botones">
            {como.puede && <BotonEnviar texto="Sin avisarle" pendiente="Confirmando…" tipo="normal" name="callada" value="si" />}
            {como.puede ? <BotonEnviar texto="Confirmar y avisarle" pendiente="Confirmando…" tipo="primario" name="avisar" value="si" /> : <BotonEnviar texto="Confirmarla" pendiente="Confirmando…" tipo="primario" />}
          </div>
        </Formulario>
      </Dialogo>
    </>
  );
}

/** Lo que se hace de vez en cuando: moverla, cambiar cuánto dura y cancelarla. */
export function MasDeLaVisita({ id, minutos, cancelar }: { id: string; minutos: number; cancelar: Avisarle }) {
  const [abierto, setAbierto] = useState<"dura" | "cancelar" | null>(null);
  const cerrar = () => setAbierto(null);
  const { mensaje, como, telefono, quien } = cancelar;
  return (
    <>
      <Menu boton="Más" etiqueta="Más para hacer con esta visita">
        <OpcionMenu href={`/panel/agenda/visita/${id}/mover`} Icono={IconoAgenda}>
          Moverla a otra hora
        </OpcionMenu>
        <OpcionMenu Icono={IconoReloj} detalle={`Ahora: ${duracionTexto(minutos)}`} alTocar={() => setAbierto("dura")}>
          Cambiar cuánto dura
        </OpcionMenu>
        <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => setAbierto("cancelar")}>
          Cancelar la visita
        </OpcionMenu>
      </Menu>

      <Dialogo abierto={abierto === "dura"} alCerrar={cerrar} titulo="¿Cuánto dura la visita?">
        <Formulario accion={guardarDetalleVisita} alDeshacer={deshacerVisita} alListo={cerrar} className="u-visita-dialogo">
          <input type="hidden" name="id" value={id} />
          <CampoFichas nombre="minutos" etiqueta="Cuánto dura" sinEtiqueta opciones={duraciones(minutos)} valor={String(minutos)} />
          <div className="u-dialogo-botones">
            <BotonEnviar texto="Guardar" pendiente="Guardando…" tipo="primario" />
          </div>
        </Formulario>
      </Dialogo>

      <Dialogo abierto={abierto === "cancelar"} alCerrar={cerrar} titulo={`¿Cancelar la visita de ${quien}?`}>
        <Formulario accion={cambiarLaVisita} alDeshacer={deshacerVisita} alListo={cerrar} className="u-visita-dialogo">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="estado" value="cancelada" />
          <MensajeAlCliente titulo={como.puede ? `Si le avisas, a ${quien} le llega por WhatsApp:` : `Para decírselo a ${quien}:`} texto={mensaje} />
          <MandarloPorFuera como={como} telefono={telefono} texto={mensaje} />
          <div className="u-dialogo-botones">
            {como.puede && <BotonEnviar texto="Cancelar sin avisarle" pendiente="Cancelando…" tipo="normal" name="callada" value="si" />}
            {como.puede ? <BotonEnviar texto="Cancelar y avisarle" pendiente="Cancelando…" tipo="peligro" name="avisar" value="si" /> : <BotonEnviar texto="Sí, cancelarla" pendiente="Cancelando…" tipo="peligro" />}
          </div>
        </Formulario>
      </Dialogo>
    </>
  );
}

/** Se canceló y al final sí va: vuelve a quedar por confirmar. Al cliente no se le escribe. */
export function RecuperarVisita({ id, quien }: { id: string; quien: string }) {
  const { ocupado, hacer } = useAccion();
  return (
    <button type="button" className="u-boton" data-tipo="primario" disabled={ocupado} aria-label={`Recuperar la visita de ${quien}`} onClick={() => hacer(corregirResultado, { id, estado: "agendada" }, { alDeshacer: deshacerVisita })}>
      {ocupado ? "Recuperando…" : "Recuperar la visita"}
    </button>
  );
}

// --- Para no olvidar ------------------------------------------------------------------------------

const ESPERA_MS = 900;

/** La nota se guarda sola al dejar de escribir y al salir de la caja. Si no se pudo, lo escrito se queda y se vuelve a intentar. */
export function NotaDeLaVisita({ id, nota }: { id: string; nota: string }) {
  const [texto, setTexto] = useState(nota);
  const [estado, setEstado] = useState<{ como: "quieta" | "guardando" | "guardada" } | { como: "mal"; porque: string }>({ como: "quieta" });
  const guardado = useRef(nota);
  const escrito = useRef(nota);
  const corriendo = useRef(false);
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const guardar = useCallback(async () => {
    clearTimeout(reloj.current);
    if (corriendo.current) return;
    corriendo.current = true;
    const falta = () => escrito.current.trim() !== guardado.current.trim();
    try {
      if (!falta()) return;
      // Lo que se escriba mientras se guarda va en la vuelta siguiente.
      for (; falta(); await new Promise((r) => setTimeout(r, falta() ? ESPERA_MS : 0))) {
        if (navigator.onLine === false) {
          setEstado({ como: "mal", porque: "Sin conexión: no cierres esta pantalla, se guarda al volver." });
          return;
        }
        setEstado({ como: "guardando" });
        const va = escrito.current;
        const r = await guardarDetalleVisita(aFormulario({ id, notas: va }));
        if (!r.ok) {
          setEstado({ como: "mal", porque: r.error });
          return;
        }
        guardado.current = va;
      }
      setEstado({ como: "guardada" });
    } catch (e) {
      unstable_rethrow(e);
      setEstado({ como: "mal", porque: "No se guardó. Revisa la conexión." });
    } finally {
      corriendo.current = false;
    }
  }, [id]);

  useEffect(() => {
    const volver = () => void guardar();
    window.addEventListener("online", volver);
    return () => {
      window.removeEventListener("online", volver);
      // Si se va de la pantalla con algo a medio guardar.
      void guardar();
    };
  }, [guardar]);

  return (
    <div className="u-visita-nota">
      <textarea
        className="u-entrada"
        rows={3}
        maxLength={LIMITES.nota}
        value={texto}
        aria-label="Nota de la visita"
        aria-describedby="visita-nota-estado"
        placeholder="Llevar el plano. Pide ver el cuarto de pilas."
        onChange={(e) => {
          setTexto(e.target.value);
          escrito.current = e.target.value;
          clearTimeout(reloj.current);
          reloj.current = setTimeout(() => void guardar(), ESPERA_MS);
        }}
        onBlur={() => void guardar()}
      />
      <p className="u-campo-ayuda u-visita-nota-estado" id="visita-nota-estado" role="status" data-tono={estado.como === "mal" ? "rojo" : undefined}>
        {estado.como === "guardando" && "Guardando…"}
        {estado.como === "guardada" && "Guardada"}
        {estado.como === "quieta" && "Se guarda sola. Solo la ves tú."}
        {estado.como === "mal" && (
          <>
            {estado.porque}{" "}
            <button type="button" className="u-enlace" onClick={() => void guardar()}>
              Reintentar
            </button>
          </>
        )}
      </p>
    </div>
  );
}

// --- La casa --------------------------------------------------------------------------------------

type Casas = { ok: true; casas: CasaParaElegir[] } | { ok: false };

/** Elegir la casa que va a ver, o cambiarla. La lista se pide al abrir. */
export function CambiarCasa({
  id,
  casa,
  cliente,
  quien,
  children,
  tipo,
  chico = false,
}: {
  id: string;
  /** La de ahora; null si todavía no se sabe. */
  casa: string | null;
  cliente: Pick<ClienteParaElegir, "busca" | "interes">;
  quien: string;
  children: React.ReactNode;
  tipo?: "primario" | "suave" | "liso";
  chico?: boolean;
}) {
  const [abierta, setAbierta] = useState(false);
  const [lista, setLista] = useState<Casas | null>(null);
  const [elegida, setElegida] = useState(casa ?? "");
  const pedir = async () => {
    setLista(null);
    try {
      setLista({ ok: true, casas: await casasParaVisita(id) });
    } catch (e) {
      unstable_rethrow(e);
      setLista({ ok: false });
    }
  };
  return (
    <>
      <button
        type="button"
        className="u-boton"
        data-tipo={tipo}
        data-tamano={chico ? "chico" : undefined}
        aria-haspopup="dialog"
        onClick={() => {
          setElegida(casa ?? "");
          setAbierta(true);
          void pedir();
        }}
      >
        {children}
      </button>
      <Hoja abierta={abierta} alCerrar={() => setAbierta(false)} titulo={casa ? "Cambiar la casa" : "¿Qué casa va a ver?"}>
        <div className="u-visita-hoja">
          {!lista ? (
            <p className="u-suave" role="status">
              Buscando tus casas…
            </p>
          ) : !lista.ok ? (
            <p role="alert">
              No pude traer tus casas.{" "}
              <button type="button" className="u-enlace" onClick={() => void pedir()}>
                Volver a intentar
              </button>
            </p>
          ) : (
            <Formulario accion={guardarDetalleVisita} alDeshacer={deshacerVisita} alListo={() => setAbierta(false)} className="u-visita-dialogo">
              <input type="hidden" name="id" value={id} />
              <ElegirCasa casas={lista.casas} cliente={{ ...cliente, nombre: quien }} valor={elegida} alCambiar={setElegida} cambiando />
              <p className="u-suave">A {quien} no le llega ningún aviso.</p>
              <BotonEnviar texto={elegida ? "Guardar" : "Dejarla sin casa"} pendiente="Guardando…" tipo="primario" ancho="todo" />
            </Formulario>
          )}
        </div>
      </Hoja>
    </>
  );
}

/** La ficha en PDF se arma en el momento: mientras tanto lo dice, y al terminar queda el enlace (el navegador puede frenar la ventana). */
export function FichaPdf({ casa }: { casa: string }) {
  const [estado, setEstado] = useState<"nada" | "armando" | { url: string }>("nada");
  const armar = async () => {
    if (estado === "armando") return;
    setEstado("armando");
    try {
      const r = await fichaDeCasaPatty(casa);
      if (!r.ok) {
        avisar({ texto: r.motivo, tono: "mal" });
        setEstado("nada");
        return;
      }
      setEstado({ url: r.url });
      const ventana = window.open(r.url, "_blank");
      if (ventana) ventana.opener = null;
      else avisar({ texto: "La ficha está lista: toca «Abrir la ficha»." });
    } catch (e) {
      unstable_rethrow(e);
      avisar({ texto: "No pude armar la ficha. Revisa la conexión y vuelve a intentarlo.", tono: "mal" });
      setEstado("nada");
    }
  };
  return typeof estado === "object" ? (
    <a href={estado.url} target="_blank" rel="noreferrer" className="u-boton">
      <IconoDocumento tamano={18} />
      Abrir la ficha
    </a>
  ) : (
    <button type="button" className="u-boton" aria-busy={estado === "armando"} disabled={estado === "armando"} onClick={() => void armar()}>
      <IconoDocumento tamano={18} />
      {estado === "armando" ? "Armando la ficha…" : "Ficha PDF"}
    </button>
  );
}
