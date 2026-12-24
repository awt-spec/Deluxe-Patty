"use client";

import { use, useEffect, useId, useRef, useState } from "react";
import type { Casa } from "@/lib/crm/casas";
import { quedaAbierto, quienes, type PreviaDeVender } from "@/lib/crm/casas-ciclo";
import { MOTIVOS_PAUSA } from "@/lib/crm/casas-marcas";
import { cambioDePrecio, comoCifra, cuentaDeVender, deQuien, lasVisitas, personasDe, precioPropuesto, type PrecioEnElCampo } from "@/lib/crm/casas-ventanas";
import { etiquetaComision, previaComision } from "@/lib/crm/cierre";
import { montoClaro } from "@/lib/crm/contable";
import { monedaDe } from "@/lib/crm/dinero";
import { diaEn } from "@/lib/formato";
import type { Resultado } from "@/lib/panel/resultado";
import type { Opcion } from "@/lib/panel/visita-reglas";
import { precioEscrito } from "@/lib/propiedades/datos-casa";
import { BotonEnviar } from "../boton-enviar";
import { Cuenta } from "../clientes/[id]/cuenta";
import { IconoCasa } from "../iconos";
import { Miniatura } from "../miniatura";
import { CampoDinero, CampoFichas, CampoTexto } from "../ui/campos";
import { Dialogo } from "../ui/dialogo";
import { CampoElegir } from "../ui/elegir";
import { Formulario } from "../ui/formulario";
import { ContextoFormulario } from "../ui/formulario-contexto";
import { Hoja } from "../ui/hoja";
import { BotonEnlace, Dato, Datos, Nota } from "../ui/piezas";
import { useAccion } from "../ui/usar-accion";
import { seguirEnLoNuevo } from "../ui/ver-mas";
import { clientesParaAnotar } from "./(lista)/acciones";
import { cambiarPrecio, deshacerCiclo, pausarCasa, previaDeVender, quitarReserva, reactivarCasa, reservarCasa, venderCasa } from "./ciclo-acciones";
import { CampoPrecio } from "./formulario-bloques";
import "./ciclo.css";

// Vender, reservar, pausar, volver a ofrecer y cambiarle el precio a una casa: las mismas ventanas en Mis casas y en su ficha. Guardan
// con las acciones de ciclo-acciones.ts, que ofrecen Deshacer y ponen al día la pantalla: quien las abre solo dice cuál y cuándo.

/** Lo que leen de la casa: una `Casa` (lib/crm/casas.ts) sirve tal cual. */
export type CasaDelCiclo = Pick<
  Casa,
  | "id"
  | "codigo"
  | "titulo"
  | "tipo"
  | "operacion"
  | "estado"
  | "precio"
  | "moneda"
  | "m2_construccion"
  | "m2_terreno"
  | "portada"
  | "delSitio"
  | "publicada"
  | "porM2"
  | "interesados"
  | "tambien"
  | "mejoresOfertas"
  | "visitas"
  | "reserva"
  | "pausa"
>;

export interface VentanaDelCiclo {
  casa: CasaDelCiclo;
  abierta: boolean;
  alCerrar: () => void;
  /** Después de guardar, con la ventana ya cerrada. */
  alListo?: () => void;
}
/** Para saber qué día es hoy: `corredor.zona_horaria`. */
type ConZona = VentanaDelCiclo & { zona: string };

type Accion = (f: FormData) => Promise<Resultado>;

/** Un código por ventana abierta: con un doble toque se hace una sola vez. */
function useUnaVez(accion: Accion): Accion {
  const codigo = useRef("");
  return (f) => {
    codigo.current ||= crypto.randomUUID();
    f.set("envio", codigo.current);
    return accion(f);
  };
}

/** «372 mil» viaja como 372000. */
const conCifra =
  (accion: Accion): Accion =>
  (f) => {
    if (f.has("precio")) {
      const { precio, moneda } = comoCifra({ precio: String(f.get("precio")), moneda: monedaDe(String(f.get("moneda"))) });
      f.set("precio", precio);
      f.set("moneda", moneda);
    }
    return accion(f);
  };

const terminar = ({ alCerrar, alListo }: Pick<VentanaDelCiclo, "alCerrar" | "alListo">) => () => {
  alCerrar();
  alListo?.();
};

/** De cuál se trata: la ventana tapa la lista. */
function LaCasa({ casa }: { casa: CasaDelCiclo }) {
  return (
    <div className="u-ciclo-casa">
      <span className="u-ciclo-casa-foto" aria-hidden>
        {casa.portada ? <Miniatura src={casa.portada} ancho={160} /> : <IconoCasa tamano={20} />}
      </span>
      <span className="u-ciclo-casa-datos">
        <strong className="u-ciclo-casa-titulo">{casa.titulo}</strong>
        <span className="u-ciclo-casa-detalle">
          {casa.codigo} · {casa.precio === null ? "Sin precio" : `${montoClaro(casa.precio, casa.moneda)}${casa.operacion === "alquiler" ? " al mes" : ""}`}
        </span>
      </span>
    </div>
  );
}

// --- A quién -------------------------------------------------------------------------------------------------------------

/** El id de un cliente, u otra respuesta: uno de su lista, alguien que no está, u otro corredor. */
type AQuien = "" | "lista" | "otra" | "corredor" | (string & {});
const esOtra = (v: AQuien) => v === "" || v === "lista" || v === "otra" || v === "corredor";

interface Persona {
  id: string;
  nombre: string;
  detalle: string;
}

const A_LA_VISTA = 4;

/** Quién fue, para tocarlo: los que la quieren primero. Manda `quien` y, de los que están a la vista, `cliente`. */
function ElegirPersona({ pregunta, gente, corredor, valor, alCambiar }: { pregunta: string; gente: Persona[]; /** «La vendió otro corredor»; sin él no se ofrece. */ corredor?: string; valor: AQuien; alCambiar: (v: AQuien) => void }) {
  const grupo = useId();
  const { error } = use(ContextoFormulario);
  const malo = error?.campo === "quien" && !error.seguir && !valor ? error.texto : null;
  const [todos, setTodos] = useState(false);
  const sobran = todos ? 0 : gente.length - A_LA_VISTA;
  // Uno solo escondido ocupa lo mismo que el botón que lo enseña.
  const vistos = sobran > 1 ? gente.slice(0, A_LA_VISTA) : gente;
  const opciones: Persona[] = [
    ...vistos,
    { id: "lista", nombre: gente.length ? "Otro de mis clientes" : "Uno de mis clientes", detalle: "" },
    { id: "otra", nombre: "Alguien que no está en mi lista", detalle: "" },
    ...(corredor ? [{ id: "corredor", nombre: corredor, detalle: "" }] : []),
  ];
  return (
    <fieldset className="u-campo u-ciclo-quien" data-error={malo ? "si" : undefined}>
      <legend className="u-campo-nombre">{pregunta}</legend>
      <input type="hidden" name="quien" value={valor === "" ? "" : esOtra(valor) ? (valor === "lista" ? "cliente" : valor) : "cliente"} />
      {!esOtra(valor) && <input type="hidden" name="cliente" value={valor} />}
      <div className="u-ciclo-personas">
        {opciones.map((p, i) => (
          <label key={p.id} className="u-ciclo-persona" data-otra={esOtra(p.id) ? "si" : undefined}>
            <input type="radio" name={grupo} className="u-ciclo-persona-marca" checked={valor === p.id} onChange={() => alCambiar(p.id)} aria-describedby={p.detalle ? `${grupo}-${i}` : undefined} />
            <span className="u-ciclo-persona-datos">
              <span className="u-ciclo-persona-nombre">{p.nombre}</span>
              {p.detalle && (
                <span className="u-ciclo-persona-detalle" id={`${grupo}-${i}`}>
                  {p.detalle}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      {sobran > 1 && (
        <button
          type="button"
          className="u-boton u-ciclo-mas"
          data-tamano="chico"
          onClick={(e) => {
            seguirEnLoNuevo(e);
            setTodos(true);
          }}
        >
          Ver {sobran} interesados más
        </button>
      )}
      {malo && (
        <p className="u-campo-error" role="alert">
          {malo}
        </p>
      )}
    </fieldset>
  );
}

/** Lo que falta saber según lo que tocó: cuál de sus clientes, o cómo se llama y su teléfono. */
function QuienEs({ valor, alElegir }: { valor: AQuien; /** El id, cuando lo elige de su lista. */ alElegir: (id: string) => void }) {
  if (valor === "lista") return <UnoDeSuLista alElegir={alElegir} />;
  if (valor !== "otra") return null;
  return (
    <div className="u-ciclo-dos">
      <CampoTexto nombre="nombre" etiqueta="Cómo se llama" maximo={120} />
      <CampoTexto nombre="telefono" etiqueta="Teléfono" tipo="tel" modo="tel" marcador="8888 7777" ayuda="Queda en tus clientes." />
    </div>
  );
}

/** El campo para buscar a uno de sus clientes. La lista se pide al abrirlo. */
export function UnoDeSuLista({ alElegir, etiqueta = "¿Cuál?" }: { alElegir: (id: string) => void; etiqueta?: string }) {
  const [opciones, setOpciones] = useState<Opcion[] | "falla" | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vigente = true;
    clientesParaAnotar().then(
      (r) => vigente && setOpciones(r.ok ? r.opciones : "falla"),
      () => vigente && setOpciones("falla"),
    );
    return () => {
      vigente = false;
    };
  }, [vez]);
  if (opciones === "falla")
    return (
      <NoLlego
        texto="No pude traer tus clientes. Revisa tu conexión."
        reintentar={() => {
          setOpciones(null);
          setVez((v) => v + 1);
        }}
      />
    );
  // Mientras llegan, el campo ya está en su lugar (lo que sigue no se mueve) y es el mismo: lo que ya se escribió no se pierde.
  return (
    <CampoElegir
      nombre="cliente"
      etiqueta={etiqueta}
      opciones={opciones ?? []}
      marcador={opciones ? "Escribe su nombre o su teléfono" : "Buscando tus clientes…"}
      sinResultados={opciones ? "No tienes un cliente con ese nombre." : "Un momento…"}
      alCambiar={alElegir}
    />
  );
}

function NoLlego({ texto, reintentar }: { texto: string; reintentar: () => void }) {
  return (
    <div className="u-nota" data-tono="rojo" role="alert">
      <span>{texto}</span>
      <button type="button" className="u-boton" data-tamano="chico" onClick={reintentar}>
        Volver a intentarlo
      </button>
    </div>
  );
}

/** Una casilla que maneja la ventana: de una puede depender otra. */
function Marca({ nombre, marcada, alCambiar, etiqueta, children }: { nombre: string; marcada: boolean; alCambiar: (v: boolean) => void; etiqueta: string; children?: React.ReactNode }) {
  return (
    <label className="u-casilla u-ciclo-marca">
      <input type="checkbox" className="u-casilla-marca" name={nombre} value="si" checked={marcada} onChange={(e) => alCambiar(e.target.checked)} />
      <span className="u-casilla-texto">
        <span className="u-casilla-nombre">{etiqueta}</span>
        {children && <span className="u-ciclo-marca-detalle">{children}</span>}
      </span>
    </label>
  );
}

function Botones({ alCerrar, texto, sale }: { alCerrar: () => void; texto: string; /** Lo que le va a llegar a alguien al tocar el botón: se ve aunque no se haya bajado hasta la casilla. */ sale?: string }) {
  return (
    <div className="u-ciclo-botones">
      {sale && (
        <p className="u-ciclo-sale" role="status">
          {sale}
        </p>
      )}
      <button type="button" className="u-boton" onClick={alCerrar}>
        Cancelar
      </button>
      <BotonEnviar tipo="primario" texto={texto} pendiente="Guardando…" />
    </div>
  );
}

// --- Vender o alquilar ---------------------------------------------------------------------------------------------------

/**
 * Marcarla vendida (o alquilada) y anotar a quién y en cuánto; en una que ya lo está, «Anotar la venta». Al abrirse pide qué más queda
 * abierto: las visitas que vienen, el anuncio y los que también la querían.
 */
export function HojaVender({ casa, abierta, alCerrar, alListo, zona }: ConZona) {
  const alquiler = casa.operacion === "alquiler";
  const cerrada = casa.estado === "vendida" || casa.estado === "alquilada";
  const titulo = cerrada ? (alquiler ? "Anotar el alquiler" : "Anotar la venta") : alquiler ? "Marcar como alquilada" : "Marcar como vendida";
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={titulo}>
      <AntesDeVender casa={casa}>{(previa) => <Vender casa={casa} previa={previa} zona={zona} cerrada={cerrada} alCerrar={alCerrar} alListo={alListo} />}</AntesDeVender>
    </Hoja>
  );
}

function AntesDeVender({ casa, children }: { casa: CasaDelCiclo; children: (p: PreviaDeVender) => React.ReactNode }) {
  const [llego, setLlego] = useState<Awaited<ReturnType<typeof previaDeVender>> | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vigente = true;
    previaDeVender(casa.id).then(
      (r) => vigente && setLlego(r),
      () => vigente && setLlego({ ok: false, error: "No se pudo abrir. Revisa tu conexión y vuelve a intentarlo." }),
    );
    return () => {
      vigente = false;
    };
  }, [casa.id, vez]);
  if (llego?.ok) return children(llego.previa);
  return (
    <div className="u-ciclo-espera">
      <LaCasa casa={casa} />
      {llego ? (
        <NoLlego
          texto={llego.error}
          reintentar={() => {
            setLlego(null);
            setVez((v) => v + 1);
          }}
        />
      ) : (
        <p className="u-suave" role="status">
          Un momento…
        </p>
      )}
    </div>
  );
}

function Vender({ casa, previa, zona, cerrada, alCerrar, alListo }: Omit<ConZona, "abierta"> & { previa: PreviaDeVender; cerrada: boolean }) {
  const alquiler = previa.casa.operacion === "alquiler";
  const [hoy] = useState(() => diaEn(zona));
  const reservo = previa.candidatos.find((c) => c.reservo)?.id ?? "";
  const [quien, setQuien] = useState<AQuien>(reservo);
  /** El que buscó en su lista. */
  const [buscado, setBuscado] = useState("");
  /** `vez` vuelve a dibujar el campo cuando se propone otro precio. */
  const [propuesto, setPropuesto] = useState(() => ({ ...precioPropuesto(previa, reservo), vez: 0 }));
  const [escrito, setEscrito] = useState<PrecioEnElCampo & { comision: string }>({ precio: propuesto.precio, moneda: propuesto.moneda, comision: "" });
  /** Ya escribió el precio: tocar otra persona no se lo quita. */
  const [suyo, setSuyo] = useState(false);
  const [marcas, setMarcas] = useState({ visitas: true, avisar: true, anuncio: true, otra: true });
  const marcar = (cambio: Partial<typeof marcas>) => setMarcas((m) => ({ ...m, ...cambio }));
  const vender = useUnaVez(conCifra(venderCasa));

  if (previa.yaAnotada)
    return (
      <div className="u-ciclo-espera">
        <LaCasa casa={casa} />
        <Nota tono="verde">{previa.yaAnotada.texto} Para corregir el precio o la comisión, abre su ficha.</Nota>
        <BotonEnlace href={previa.yaAnotada.href} tipo="primario">
          Abrir la ficha de {previa.yaAnotada.cliente}
        </BotonEnlace>
      </div>
    );

  const proponer = (cliente: string | null) => {
    if (suyo) return;
    const p = precioPropuesto(previa, cliente);
    setPropuesto((antes) => ({ ...p, vez: antes.vez + 1 }));
    setEscrito((e) => ({ ...e, ...p }));
  };
  const comprador = esOtra(quien) ? (quien === "lista" ? buscado : "") : quien;
  const deOtro = quien === "corredor";
  /** Antes de elegir no se sabe a quién se le escribe: el primero de la lista suele ser justo el que la compró. */
  const seSabe = !!comprador || deOtro || quien === "otra";
  const { visitas, suyas, otros } = quedaAbierto(previa, comprador || null);
  const cuenta = deOtro ? null : cuentaDeVender(previa, escrito);
  const comision = previaComision({ ...comoCifra(escrito), comision: escrito.comision, comisionPct: previa.comisionPct, operacion: previa.casa.operacion });
  const [avisables, sinChat] = [visitas.filter((v) => !v.noSeLeEscribe), visitas.filter((v) => v.noSeLeEscribe)];
  const [aEllos, sinEllos, porGoogle] = [avisables, sinChat, visitas.filter((v) => v.porGoogle)].map(personasDe) as [string[], string[], string[]];
  const sinRecordatorio = otros.filter((o) => !o.conRecordatorio);
  const { anuncio } = previa;

  return (
    <Formulario accion={vender} alDeshacer={deshacerCiclo} alListo={terminar({ alCerrar, alListo })} className="u-ciclo-hoja">
      <input type="hidden" name="id" value={casa.id} />
      <LaCasa casa={casa} />
      <ElegirPersona
        pregunta={alquiler ? "¿A quién se la alquilaste?" : "¿A quién se la vendiste?"}
        gente={previa.candidatos.map((c) => ({ id: c.id, nombre: c.nombre, detalle: deQuien({ ...c, viene: previa.visitas.find((v) => v.clienteId === c.id)?.cuando }) }))}
        corredor={alquiler ? "La alquiló otro corredor" : "La vendió otro corredor"}
        valor={quien}
        alCambiar={(v) => {
          setQuien(v);
          setBuscado("");
          proponer(esOtra(v) ? null : v);
        }}
      />
      <QuienEs
        valor={quien}
        alElegir={(id) => {
          setBuscado(id);
          proponer(id);
        }}
      />

      {deOtro ? (
        <p className="u-suave">Queda como {previa.quedaComo} y no cuenta en tus {alquiler ? "alquileres" : "ventas"}.</p>
      ) : (
        <div
          className="u-ciclo-montos"
          onChange={(e) => {
            const campo = e.target;
            if (!(campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement)) return;
            if (campo.name === "precio") setSuyo(true);
            if (campo.name === "precio" || campo.name === "comision") setEscrito((x) => ({ ...x, [campo.name]: campo.value }));
            if (campo.name === "moneda") setEscrito((x) => ({ ...x, moneda: monedaDe(campo.value) }));
          }}
        >
          <div className="u-ciclo-dos">
            <CampoDinero key={propuesto.vez} nombre="precio" nombreMoneda="moneda" etiqueta={alquiler ? "Renta de cada mes" : "Precio final"} valor={propuesto.precio} moneda={propuesto.moneda} />
            <CampoTexto nombre="fecha" etiqueta="¿Qué día fue?" tipo="date" valor={hoy} tope={hoy} />
          </div>
          <CampoTexto
            nombre="comision"
            etiqueta={etiquetaComision(previa.comisionPct, previa.casa.operacion)}
            modo="decimal"
            ayuda={comision?.error ? <span className="u-ciclo-ojo">{comision.texto}</span> : comision?.texto}
          />
          {cuenta && <Cuenta filas={cuenta.filas} moneda={cuenta.moneda} />}
        </div>
      )}

      {(visitas.length > 0 || anuncio || otros.length > 0) && (
        <fieldset className="u-ciclo-ademas">
          <legend className="u-campo-nombre">Al guardar, también</legend>
          {visitas.length > 0 && (
            <Marca
              nombre="cancelar_visitas"
              marcada={marcas.visitas}
              alCambiar={(v) => marcar({ visitas: v })}
              etiqueta={visitas.length === 1 ? `Cancelar la visita de ${visitas[0]!.cliente}` : `Cancelar las ${visitas.length} visitas que vienen`}
            >
              {visitas.length === 1 ? `Es ${visitas[0]!.cuando}` : lasVisitas(visitas)}
            </Marca>
          )}
          {seSabe && marcas.visitas && visitas.length > 0 && (
            <div className="u-ciclo-avisar">
              {avisables.length > 0 && (
                <Marca nombre="avisar" marcada={marcas.avisar} alCambiar={(v) => marcar({ avisar: v })} etiqueta={`${aEllos.length === 1 ? "Avisarle" : "Avisarles"} a ${quienes(aEllos)} por WhatsApp`} />
              )}
              {avisables.length > 0 && marcas.avisar && (
                <figure className="u-ciclo-mensaje">
                  <figcaption className="u-ciclo-mensaje-que">{avisables.length === 1 ? "Le va a llegar esto" : aEllos.length === 1 ? "Le va a llegar uno por cada visita" : "A cada quien, con el día de su visita"}</figcaption>
                  <blockquote className="u-ciclo-mensaje-texto">{avisables[0]!.mensaje}</blockquote>
                </figure>
              )}
              {sinChat.length > 0 && (
                <p className="u-suave">
                  A {quienes(sinEllos)} no {sinEllos.length === 1 ? "le" : "les"} puedo escribir desde aquí: {sinEllos.length === 1 ? "avísale" : "avísales"} desde tu WhatsApp.
                </p>
              )}
              {porGoogle.length > 0 && (
                <p className="u-suave">
                  A {quienes(porGoogle)} Google {porGoogle.length === 1 ? "le" : "les"} manda además la cancelación por correo.
                </p>
              )}
            </div>
          )}
          {anuncio?.id && (
            <Marca nombre="bajar_anuncio" marcada={marcas.anuncio} alCambiar={(v) => marcar({ anuncio: v })} etiqueta="Pausar el anuncio aquí">
              En Encuentra24 lo quitas tú.
            </Marca>
          )}
          {otros.length > 0 && (
            <Marca nombre="ofrecer_otra" marcada={marcas.otra} alCambiar={(v) => marcar({ otra: v })} etiqueta={otros.length === 1 ? `Recordarme mañana ofrecerle otra casa a ${otros[0]!.nombre}` : "Recordarme mañana ofrecerles otra casa"}>
              {otros.length > 1 && `También la querían ${quienes(otros.map((o) => o.nombre))}. `}
              {sinRecordatorio.length < otros.length && (otros.length === 1 ? "Ya tiene un recordatorio: ese no cambia." : "A quien ya tiene un recordatorio no se le cambia.")}
            </Marca>
          )}
        </fieldset>
      )}
      {(suyas.length > 0 || (anuncio && !anuncio.id) || previa.enElSitio) && (
        <Nota>
          {suyas.length > 0 && (
            <p>
              La visita de {suyas[0]!.cliente} ({suyas[0]!.cuando}) se queda en la agenda.
            </p>
          )}
          {anuncio && !anuncio.id && (
            <p>
              Sigue en Encuentra24: quítala de allá.{" "}
              {anuncio.url && (
                <a href={anuncio.url} target="_blank" rel="noreferrer" className="u-enlace">
                  Abrir el anuncio
                </a>
              )}
            </p>
          )}
          {previa.enElSitio && <p>{previa.enElSitio}</p>}
        </Nota>
      )}
      <Botones
        alCerrar={alCerrar}
        texto={cerrada ? (alquiler ? "Anotar el alquiler" : "Anotar la venta") : `Marcarla ${previa.quedaComo}`}
        sale={seSabe && marcas.visitas && marcas.avisar && aEllos.length > 0 ? `${aEllos.length === 1 ? "Le" : "Les"} va a llegar un WhatsApp a ${quienes(aEllos)}.` : undefined}
      />
    </Formulario>
  );
}

// --- Reservar ------------------------------------------------------------------------------------------------------------

/** Reservarla, o cambiar quién la reservó y hasta cuándo. En una reservada también se quita la reserva. */
export function HojaReservar({ casa, abierta, alCerrar, alListo, zona }: ConZona) {
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={casa.estado === "reservada" ? "La reserva" : "Reservar"}>
      <Reservar casa={casa} zona={zona} alCerrar={alCerrar} alListo={alListo} />
    </Hoja>
  );
}

function Reservar({ casa, zona, alCerrar, alListo }: Omit<ConZona, "abierta">) {
  const { reserva } = casa;
  const reservada = casa.estado === "reservada";
  const [hoy] = useState(() => diaEn(zona));
  const [quien, setQuien] = useState<AQuien>(reserva?.anotada ? (reserva.clienteId ?? "") : "");
  const reservar = useUnaVez(reservarCasa);
  const { hacer, ocupado } = useAccion();
  const conocidos = [...casa.interesados, ...casa.tambien].map((c) => ({ id: c.id, nombre: c.nombre, detalle: deQuien({ ...c, reservo: !!reserva?.anotada && c.id === reserva.clienteId }) }));
  // Quien la reservó y ya no está entre los que la quieren sigue siendo quien la reservó.
  const gente = reserva?.anotada && reserva.clienteId && !conocidos.some((c) => c.id === reserva.clienteId) ? [{ id: reserva.clienteId, nombre: reserva.cliente ?? "Quien la reservó", detalle: "La reservó" }, ...conocidos] : conocidos;
  const { vienen } = casa.visitas;
  return (
    <Formulario accion={reservar} alDeshacer={deshacerCiclo} alListo={terminar({ alCerrar, alListo })} className="u-ciclo-hoja">
      <input type="hidden" name="id" value={casa.id} />
      <LaCasa casa={casa} />
      <ElegirPersona pregunta="¿Quién la reservó?" gente={gente} valor={quien} alCambiar={setQuien} />
      <QuienEs valor={quien} alElegir={() => {}} />
      <CampoTexto nombre="hasta" etiqueta="Hasta cuándo" opcional tipo="date" valor={reserva?.hasta ?? ""} minimo={hoy} ayuda="Ese día te aviso para saber si firmaron." />
      {!reservada && (
        <p className="u-suave">
          Sigue en tus casas en oferta, marcada como reservada, y quien la reserva pasa a Negociando.
          {vienen > 0 && ` ${vienen === 1 ? "La visita que viene sigue" : `Las ${vienen} visitas que vienen siguen`} en la agenda.`}
        </p>
      )}
      {reservada && (
        <button type="button" className="u-boton u-ciclo-suelta" data-tipo="peligro" disabled={ocupado} aria-busy={ocupado} onClick={() => hacer(quitarReserva, { id: casa.id }, { alDeshacer: deshacerCiclo, alListo: terminar({ alCerrar, alListo }) })}>
          {ocupado ? "Un momento…" : "Se cayó la reserva: volver a ofrecerla"}
        </button>
      )}
      <Botones alCerrar={alCerrar} texto={reservada ? "Guardar" : "Reservarla"} />
    </Formulario>
  );
}

// --- Pausar y volver a ofrecer --------------------------------------------------------------------------------------------

/** Dejar de ofrecerla un tiempo, con su motivo. En una pausada, cambia el motivo. */
export function DialogoPausar({ casa, abierta, alCerrar, alListo }: VentanaDelCiclo) {
  const pausada = casa.estado === "inactiva";
  const antes = pausada ? (MOTIVOS_PAUSA.find((m) => m.texto === casa.pausa?.motivo)?.id ?? (casa.pausa?.desde ? "otro" : undefined)) : undefined;
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={pausada ? "¿Por qué está pausada?" : "¿Por qué la pausas?"}>
      <Formulario accion={pausarCasa} alDeshacer={deshacerCiclo} alListo={terminar({ alCerrar, alListo })} className="u-ciclo-ventana">
        <input type="hidden" name="id" value={casa.id} />
        <p className="u-dialogo-texto">
          <span>
            <strong className="u-ciclo-nombre">{casa.titulo}</strong> {pausada ? "no se le está ofreciendo a nadie." : "deja de ofrecerse hasta que la reactives. Sus clientes, sus fotos y sus datos se quedan."}
          </span>
        </p>
        <CampoFichas nombre="motivo" etiqueta="Motivo" sinEtiqueta opciones={MOTIVOS_PAUSA.map((m) => ({ valor: m.id, nombre: m.texto }))} valor={antes} />
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
          <BotonEnviar tipo="primario" texto={pausada ? "Guardar el motivo" : "Pausarla"} pendiente="Guardando…" />
        </div>
      </Formulario>
    </Dialogo>
  );
}

/** Volver a ofrecer una vendida o alquilada: antes dice qué pasa con la venta anotada. A una pausada le basta `reactivarCasa` suelta. */
export function DialogoReactivar({ casa, abierta, alCerrar, alListo }: VentanaDelCiclo) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo="¿Volver a ofrecerla?">
      <Formulario accion={reactivarCasa} alDeshacer={deshacerCiclo} alListo={terminar({ alCerrar, alListo })} className="u-ciclo-ventana">
        <input type="hidden" name="id" value={casa.id} />
        <p className="u-dialogo-texto">
          <span>
            <strong className="u-ciclo-nombre">{casa.titulo}</strong> vuelve a tus casas en oferta.
          </span>
        </p>
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
          <BotonEnviar tipo="primario" texto="Volver a ofrecerla" pendiente="Un momento…" />
        </div>
      </Formulario>
    </Dialogo>
  );
}

// --- El precio -----------------------------------------------------------------------------------------------------------

/**
 * Otro precio, con el de hoy y lo que han ofrecido a la vista. `mandaElSitio`: los datos de esta casa se ponen al día desde el sitio web
 * (`avisoDelSitio`); sin saberlo, se asume de las que vienen de allá.
 */
export function HojaPrecio({ casa, abierta, alCerrar, alListo, mandaElSitio = casa.delSitio }: VentanaDelCiclo & { mandaElSitio?: boolean }) {
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo="Cambiar el precio">
      {mandaElSitio ? <PrecioDelSitio casa={casa} alCerrar={alCerrar} /> : <OtroPrecio casa={casa} alCerrar={alCerrar} alListo={alListo} />}
    </Hoja>
  );
}

function PrecioDelSitio({ casa, alCerrar }: { casa: CasaDelCiclo; alCerrar: () => void }) {
  return (
    <div className="u-ciclo-espera">
      <LaCasa casa={casa} />
      <Nota tono="azul">
        <p>El precio de esta casa viene de tu sitio web: cámbialo allá y en unos minutos se pone al día aquí.</p>
        <p>Si ya no está en tu sitio, lo cambias en su ficha.</p>
      </Nota>
      <div className="u-dialogo-botones">
        <button type="button" className="u-boton" onClick={alCerrar}>
          Cerrar
        </button>
        <BotonEnlace href={`/panel/propiedades/${casa.id}?ver=datos`}>Ver sus datos</BotonEnlace>
      </div>
    </div>
  );
}

function OtroPrecio({ casa, alCerrar, alListo }: Omit<VentanaDelCiclo, "abierta">) {
  const caja = useRef<HTMLDivElement>(null);
  const [cambio, setCambio] = useState<string | null>(null);
  const oferta = casa.mejoresOfertas[0];
  const { comparacion } = casa.porM2;
  // Vino a escribir una cifra: en la computadora ya está lista para teclear encima. Un momento después de dibujarse, porque la hoja se
  // abre luego que lo de adentro y al abrirse se lleva el foco a la «×».
  useEffect(() => {
    if (!window.matchMedia("(min-width: 900px)").matches) return;
    const cuadro = requestAnimationFrame(() => {
      const campo = caja.current?.querySelector<HTMLInputElement>('input[name="precio"]');
      campo?.focus();
      campo?.select();
    });
    return () => cancelAnimationFrame(cuadro);
  }, []);
  const leer = () => {
    const precio = caja.current?.querySelector<HTMLInputElement>('input[name="precio"]')?.value ?? "";
    const p = precioEscrito(precio, caja.current?.querySelector<HTMLSelectElement>('select[name="moneda"]')?.value, casa.operacion);
    setCambio(p.tipo === "bien" || p.tipo === "duda" ? cambioDePrecio({ precio: p.valor, moneda: p.moneda }, casa) : null);
  };
  return (
    <Formulario accion={conCifra(cambiarPrecio)} alDeshacer={deshacerCiclo} alListo={terminar({ alCerrar, alListo })} className="u-ciclo-hoja">
      <input type="hidden" name="id" value={casa.id} />
      <LaCasa casa={casa} />
      <div ref={caja} onInput={leer} className="u-ciclo-precio">
        <CampoPrecio casa={casa} />
        {cambio && (
          <p className="u-ciclo-cambio" role="status">
            {cambio}
          </p>
        )}
      </div>
      <Datos columnas={1}>
        {casa.precio !== null && (
          <Dato nombre="Hoy">
            <span className="u-num">
              {montoClaro(casa.precio, casa.moneda)}
              {casa.operacion === "alquiler" ? " al mes" : ""}
            </span>
          </Dato>
        )}
        {casa.porM2.texto && (
          <Dato nombre="Por metro">
            {casa.porM2.texto}
            {comparacion && <span className="u-ciclo-chico">{comparacion.texto}</span>}
          </Dato>
        )}
        {oferta && (
          <Dato nombre="Mejor oferta">
            {oferta.texto}
            <span className="u-ciclo-chico">De {oferta.cliente}</span>
          </Dato>
        )}
        <Dato nombre="Lleva">
          {casa.publicada.dias} {casa.publicada.dias === 1 ? "día" : "días"}
          <span className="u-ciclo-chico">{casa.publicada.texto}</span>
        </Dato>
      </Datos>
      <Botones alCerrar={alCerrar} texto="Guardar el precio" />
    </Formulario>
  );
}
