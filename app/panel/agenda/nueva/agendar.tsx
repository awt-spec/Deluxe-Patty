"use client";

import { useState } from "react";
import { duracionTexto, etiquetaCorta } from "@/lib/agenda/formato";
import { mensajeVisita } from "@/lib/agenda/mensaje-visita";
import { instanteLocal } from "@/lib/agenda/tiempo";
import { normalizarTelefono } from "@/lib/panel/formularios";
import { LIMITES } from "@/lib/panel/texto-libre";
import { comoAvisar, primerNombre, queDecir, textoDeGuardar, type CasaParaElegir, type ClienteParaElegir, type VisitaPorDelante } from "@/lib/panel/visita-reglas";
import { BotonEnviar } from "../../boton-enviar";
import { CampoArea, CampoFichas } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { AccionesFijas, Columna, Rejilla, Tarjeta } from "../../ui/piezas";
import { agendarVisita, deshacerVisita } from "../acciones";
import { AvisoAlCliente } from "../visita/aviso-al-cliente";
import { Cuando, type HorasIniciales } from "../visita/cuando";
import { ComoQueda, DudasEnLaBarra, useDiaPrevisto } from "../visita/dia";
import { ElegirCasa } from "../visita/elegir-casa";
import { ElegirCliente } from "./elegir-cliente";

// Agendar una visita en una sola pantalla: con quién, qué casa y cuándo; al lado, cómo queda ese día y las palabras exactas que le van a
// llegar al cliente. Nada se da por elegido que no se vea.

interface Inicial {
  cliente: string;
  casa: string;
  fecha: string;
  hora: string;
  minutos: number;
}

export function Agendar({
  clientes,
  casas,
  porDelante,
  inicial,
  horas,
  dia,
  duraciones,
  envio,
  zona,
  contacto,
  hoy,
  ahora,
  volverA,
}: {
  clientes: ClienteParaElegir[];
  casas: CasaParaElegir[];
  /** Las visitas que ya están en pie, para avisar si ese cliente tiene una. */
  porDelante: VisitaPorDelante[];
  inicial: Inicial;
  horas: HorasIniciales;
  /** El día desde el que se llegó. */
  dia: string | null;
  duraciones: { valor: string; nombre: string }[];
  envio: string;
  /** Zona horaria del corredor. */
  zona: string;
  /** Quién lo va a estar esperando: sale en el mensaje. */
  contacto: string;
  hoy: string;
  /** La hora del servidor, para saber si todavía se le puede escribir. */
  ahora: string;
  /** El chat desde el que se llegó: ahí se vuelve al agendar. */
  volverA: string | null;
}) {
  const [cliente, setCliente] = useState(inicial.cliente);
  const [nuevo, setNuevo] = useState<{ nombre: string; telefono: string } | null>(clientes.length ? null : { nombre: "", telefono: "" });
  const [casa, setCasa] = useState(inicial.casa);
  const [eligioCasa, setEligioCasa] = useState(false);
  const [minutos, setMinutos] = useState(inicial.minutos);
  const [fecha, setFecha] = useState(inicial.fecha);
  const [hora, setHora] = useState(inicial.hora);
  const [avisar, setAvisar] = useState(true);
  const [dijoQueSi, setDijoQueSi] = useState(false);

  const dia_ = useDiaPrevisto({ fecha, hora, minutos, casa });
  // Si el teléfono de «alguien nuevo» ya es de un cliente suyo, la visita va a quedar con esa persona: se dice desde aquí.
  const numero = nuevo && normalizarTelefono(nuevo.telefono);
  const elegido = clientes.find((c) => (nuevo ? c.telefono === numero : c.id === cliente)) ?? null;
  const suCasa = casas.find((c) => c.id === casa) ?? null;
  const escrito = nuevo?.nombre.trim();
  const quien = elegido?.nombre || (elegido && !escrito) ? primerNombre(elegido!) : escrito ? primerNombre({ nombre: escrito, telefono: "" }) : null;
  const como = elegido ? comoAvisar({ nombre: quien!, chat: elegido.chat, escribio: elegido.escribio }, new Date(ahora)) : nuevo && comoAvisar(null, new Date(ahora));
  const inicio = instanteLocal(fecha, hora, zona);
  const mensaje = inicio && mensajeVisita(queDecir(false, dijoQueSi), { inicio, casa: suCasa?.titulo ?? null, zona, quien: contacto });
  const leAviso = avisar && como?.puede === true;
  // Lo que se iba a preguntar de la hora al guardar ya está a la vista: un toque alcanza.
  const dudas = dia_.alDia && !dia_.dia?.problema ? (dia_.dia?.dudas ?? []) : [];
  const conDudas = dudas.length > 0;
  // En la barra del teléfono cabe poco: solo lo primero que falta y el día corto, para que nunca se corte.
  const falta = quien ? "Falta la hora" : "Falta con quién";
  const [diaCorto, horaElegida] = inicio ? etiquetaCorta(inicio, zona).split(" · ") : [];

  const alElegirCliente = (id: string) => {
    setCliente(id);
    setNuevo(null);
    // La casa que le interesa, si todavía no se eligió otra.
    const suya = clientes.find((c) => c.id === id)?.interes;
    if (!eligioCasa) setCasa(casas.some((c) => c.id === suya) ? suya! : inicial.casa);
  };

  return (
    <Formulario
      accion={async (f) => {
        const r = await agendarVisita(f);
        return r.ok && volverA ? { ...r, ir: volverA } : r;
      }}
      alDeshacer={deshacerVisita}
      className="u-visita-armar"
      etiqueta="Agendar visita"
    >
      <input type="hidden" name="envio" value={envio} />
      {conDudas && <input type="hidden" name="dudas_vistas" value="si" />}
      <Rejilla columnas="ancha" className="u-visita-armar-dos">
        <Columna>
          <Tarjeta
            titulo="¿Con quién?"
            className="u-visita-armar-quien"
            accion={
              clientes.length > 0 && (
                <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={() => setNuevo(nuevo ? null : { nombre: "", telefono: "" })}>
                  {nuevo ? "Elegirlo de la lista" : "Es alguien nuevo"}
                </button>
              )
            }
          >
            <ElegirCliente clientes={clientes} elegido={elegido} suyas={porDelante.filter((v) => v.cliente === elegido?.id)} alCambiar={alElegirCliente} nuevo={nuevo} alCambiarNuevo={setNuevo} />
          </Tarjeta>
          <Tarjeta titulo="¿Qué casa?" className="u-visita-armar-casa">
            <ElegirCasa
              casas={casas}
              cliente={elegido && { ...elegido, nombre: quien! }}
              valor={casa}
              alCambiar={(id) => {
                setCasa(id);
                setEligioCasa(true);
              }}
              sinEtiqueta
            />
          </Tarjeta>
          <Tarjeta titulo="¿Cuándo?" className="u-visita-armar-cuando">
            <Cuando
              casa={casa}
              minutos={minutos}
              dia={dia}
              iniciales={horas}
              fecha={fecha}
              hora={hora}
              hoy={hoy}
              alElegir={(f, h) => {
                setFecha(f);
                setHora(h);
              }}
            />
            <CampoFichas nombre="minutos" etiqueta="Cuánto dura" opciones={duraciones} valor={String(inicial.minutos)} alCambiar={(v) => setMinutos(Number(v))} dataPatty="agenda-duracion" />
          </Tarjeta>
          <Tarjeta titulo="Para no olvidar" className="u-visita-armar-nota">
            <CampoArea nombre="notas" etiqueta="Nota de la visita" sinEtiqueta renglones={2} maximo={LIMITES.nota} marcador="Llevar el plano. Pide ver el cuarto de pilas." ayuda="Solo la ves tú." />
          </Tarjeta>
        </Columna>
        <Columna className="u-visita-armar-lado">
          <ComoQueda dia={dia_} quien={quien} />
          <AvisoAlCliente
            quien={quien ?? "tu cliente"}
            como={como}
            telefono={elegido?.telefono ?? numero}
            mensaje={mensaje}
            avisar={avisar}
            alAvisar={setAvisar}
            dijoQueSi={dijoQueSi}
            alDecirQueSi={setDijoQueSi}
          />
          <div className="u-solo-pc">
            <BotonEnviar texto={textoDeGuardar("Agendar", { conDudas, leAviso })} pendiente="Agendando…" tipo="primario" ancho="todo" />
          </div>
        </Columna>
      </Rejilla>
      <AccionesFijas etiqueta="Agendar">
        {conDudas && <DudasEnLaBarra dudas={dudas} />}
        <p className="u-visita-armar-resumen">
          {inicio && quien ? (
            <>
              <strong>{diaCorto}</strong>
              <span className="u-suave">{conDudas && leAviso ? horaElegida : `${horaElegida} · ${duracionTexto(minutos)}`}</span>
            </>
          ) : (
            <span className="u-suave">{falta}</span>
          )}
        </p>
        <BotonEnviar texto={textoDeGuardar("Agendar", { conDudas, leAviso, corto: true })} pendiente="Agendando…" tipo="primario" />
      </AccionesFijas>
    </Formulario>
  );
}
