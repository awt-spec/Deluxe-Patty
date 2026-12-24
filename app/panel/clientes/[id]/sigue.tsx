"use client";

import { useState } from "react";
import { PEDIR_RECOMENDACION } from "@/lib/crm/seguimiento";
import { cambiarLaVisita, deshacerVisita } from "../../agenda/acciones";
import { ComoTeFue } from "../../agenda/como-te-fue";
import { IconoAgenda, IconoChats, IconoCheck, IconoEstrella, IconoIdea, IconoReloj, IconoTelefono } from "../../iconos";
import { BotonEnlace, CajaIcono, Tarjeta, type Icono } from "../../ui/piezas";
import { anotarActividad, cumplirSeguimiento, deshacerCambio, guardarSeguimiento } from "../acciones";
import type { Ficha, PasoEnPantalla } from "./armar";
import { useFicha } from "./contexto";
import { DejarloPara, PonerRecordatorio } from "./recordatorio";

// Qué hacer con este cliente, lo más urgente primero, y con los botones para hacerlo ahí mismo. Al resolver algo pregunta qué sigue: que
// nadie se quede sin un próximo paso.

const ICONO: Record<PasoEnPantalla["tipo"], Icono> = {
  contestar: IconoChats,
  resultado: IconoAgenda,
  recordatorio: IconoReloj,
  visita: IconoAgenda,
  oferta: IconoEstrella,
  enfriado: IconoTelefono,
  ninguno: IconoIdea,
};

type DeQueSigue = Pick<Ficha, "id" | "alias" | "telefono" | "chat" | "pasos" | "recomendado" | "hoy"> & { /** Tiene casas que le sirven y no conoce. */ hayCasas: boolean };

/** El botón que se tocó ya no está: el foco pasa a la pregunta, que queda más arriba. */
const enfocar = (pregunta: HTMLElement | null) => pregunta?.focus({ preventScroll: true });

export function QueSigue({ f }: { f: DeQueSigue }) {
  const [listo, setListo] = useState(false);
  // Con la pregunta abierta, «ponle un próximo paso» diría lo mismo dos veces.
  const pasos = listo ? f.pasos.filter((p) => p.tipo !== "ninguno") : f.pasos;
  if (pasos.length === 0 && !listo && !f.recomendado) return null;
  return (
    <Tarjeta titulo="Qué sigue" sinRelleno>
      {listo && (
        <div className="u-cliente-ahora-que">
          <p ref={enfocar} tabIndex={-1} className="u-cliente-paso-que">
            <IconoCheck tamano={18} /> Hecho. ¿Y ahora qué sigue con {f.alias}?
          </p>
          <PonerRecordatorio cliente={f.id} hoy={f.hoy} alListo={() => setListo(false)}>
            <button type="button" className="u-boton" data-tamano="chico" data-tipo="liso" onClick={() => setListo(false)}>
              Nada por ahora
            </button>
          </PonerRecordatorio>
        </div>
      )}
      {pasos.length > 0 && (
        <ol className="u-cliente-pasos">
          {pasos.map((p, i) => (
            <Paso key={p.clave} p={p} f={f} principal={i === 0 && !listo} alHacer={setListo} />
          ))}
        </ol>
      )}
      {pasos.length === 0 && !listo && f.recomendado && <Recomendado cuando={f.recomendado} />}
    </Tarjeta>
  );
}

function Paso({ p, f, principal, alHacer }: { p: PasoEnPantalla; f: DeQueSigue; principal: boolean; alHacer: (listo: boolean) => void }) {
  const { abrir, hacer, mandar, ocupado } = useFicha();
  const tipo = principal ? "primario" : undefined;
  /** Lo da por hecho y pregunta qué sigue; si se arrepiente, la pregunta se va. */
  const cumplir = (accion: typeof cumplirSeguimiento, datos?: Record<string, string>) =>
    hacer(accion, datos, {
      alListo: () => alHacer(true),
      alDeshacer: (vuelta) => {
        alHacer(false);
        return deshacerCambio(vuelta);
      },
    });
  const llamar = (
    <BotonEnlace href={`tel:${f.telefono}`} chico Icono={IconoTelefono} etiqueta={`Llamar a ${f.alias}`} className="u-solo-pc">
      Llamar
    </BotonEnlace>
  );
  const yaLeHable = (
    <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => cumplir(anotarActividad, { tipo: "llamada", texto: "" })}>
      Ya le hablé
    </button>
  );
  const botones: Record<PasoEnPantalla["tipo"], () => React.ReactNode> = {
    contestar: () => (
      <>
        <BotonEnlace href={`/panel/conversaciones/${f.chat}`} chico tipo={tipo}>
          {p.que === "respuesta" ? "Revisar la respuesta" : "Contestarle"}
        </BotonEnlace>
        {p.que === "hablar" && (
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => abrir("atendido")}>
            Ya lo atendí
          </button>
        )}
      </>
    ),
    resultado: () => p.anotar && <ComoTeFue visita={p.anotar} chico tipo={tipo} />,
    recordatorio: () => (
      <>
        <button type="button" className="u-boton" data-tamano="chico" data-tipo={tipo} disabled={ocupado} onClick={() => cumplir(cumplirSeguimiento)}>
          Ya lo hice
        </button>
        {llamar}
        <DejarloPara alias={f.alias} />
      </>
    ),
    visita: () => (
      <>
        {p.porConfirmar && (
          <button type="button" className="u-boton" data-tamano="chico" data-tipo={tipo} disabled={ocupado} onClick={() => hacer(cambiarLaVisita, { id: p.visita!, estado: "confirmada" }, { alDeshacer: deshacerVisita })}>
            Confirmarla
          </button>
        )}
        <BotonEnlace href={`/panel/agenda/visita/${p.visita}`} chico>
          {p.ahora ? "Ver la visita" : "Prepararla"}
        </BotonEnlace>
      </>
    ),
    oferta: () => (
      <>
        {yaLeHable}
        {llamar}
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => abrir("oferta")}>
          Cambió la oferta
        </button>
      </>
    ),
    enfriado: () => (
      <>
        {f.hayCasas && (
          <button type="button" className="u-boton" data-tamano="chico" data-tipo={tipo} onClick={() => mandar(null)}>
            Mandarle una casa
          </button>
        )}
        {llamar}
        {yaLeHable}
      </>
    ),
    ninguno: () => null,
  };
  return (
    <li className="u-cliente-paso">
      <CajaIcono Icono={ICONO[p.tipo]} tono={p.tono} />
      <div className="u-cliente-paso-texto">
        <p className="u-cliente-paso-que">{p.texto}</p>
        {(p.detalle || p.sobre) && (
          <p className="u-cliente-paso-detalle">
            {p.detalle && (
              <span className="u-cliente-tono" data-tono={p.tono}>
                {p.detalle}
              </span>
            )}
            {/* En el teléfono, lo que dijo está justo arriba, en «Antes de llamar». */}
            {p.sobre && <span className={`u-cliente-paso-sobre${p.tipo === "contestar" ? " u-solo-pc" : ""}`}>{p.sobre}</span>}
          </p>
        )}
        {p.tipo === "ninguno" ? <PonerRecordatorio cliente={f.id} hoy={f.hoy} /> : <div className="u-cliente-botones u-cliente-paso-botones">{botones[p.tipo]()}</div>}
      </div>
    </li>
  );
}

/** Quien ya cerró es quien mejor recomienda, y el mejor momento es cuando ya se instaló. */
function Recomendado({ cuando }: { cuando: NonNullable<Ficha["recomendado"]> }) {
  const { hacer, ocupado } = useFicha();
  const luego = cuando === "luego";
  return (
    <div className="u-cliente-paso">
      <CajaIcono Icono={IconoIdea} tono="verde" />
      <div className="u-cliente-paso-texto">
        <p className="u-cliente-paso-que">Pídele que te recomiende</p>
        <p className="u-suave">{luego ? "Mejor dentro de un mes, cuando ya se haya instalado." : "Ya tuvo tiempo de instalarse: es buen momento."}</p>
        <div className="u-cliente-botones">
          <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => hacer(guardarSeguimiento, { dias: luego ? "30" : "1", nota: PEDIR_RECOMENDACION })}>
            {luego ? "Recordármelo en un mes" : "Recordármelo mañana"}
          </button>
          <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => hacer(anotarActividad, { tipo: "nota", texto: "Le pedí que me recomiende" })}>
            Ya se lo pedí
          </button>
        </div>
      </div>
    </div>
  );
}
