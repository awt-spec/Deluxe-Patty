import type { ReactNode } from "react";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { montoClaro } from "@/lib/crm/contable";
import { monedaDe } from "@/lib/crm/dinero";
import { ORIGENES } from "@/lib/crm/datos-cliente";
import { buscaVacia, type Busca } from "@/lib/crm/perfil";
import type { CasaParaMandar } from "@/lib/crm/propuestas";
import { nombreDelDia } from "@/lib/crm/seguimiento";
import type { Cliente } from "@/lib/crm/cartera";
import type { EstadoCita } from "@/lib/datos/tipos";
import { fechaCortaEn, precio } from "@/lib/formato";
import type { Chat } from "@/lib/panel/chat";
import { aQuien } from "@/lib/panel/chat-reglas";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { textoPaso } from "@/lib/panel/paso";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { ComoTeFue } from "../agenda/como-te-fue";
import { IconoAgenda, IconoAlerta, IconoCasa, IconoFlecha, IconoPersonas } from "../iconos";
import { Miniatura } from "../miniatura";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { BotonEnlace, Dato, Datos, Enlace, Nota } from "../ui/piezas";
import { leerCartera, leerCasas, leerChat } from "./datos";
import { Mandarsela, Notas, Recordarmelo, Recordatorio, YaLoHice } from "./ficha-piezas";

// El resumen del cliente, al lado del chat: qué sigue con él, qué busca, la casa y el dinero, y lo que se le puede mandar. Lo demás está
// en su ficha. Los números son los mismos de Clientes e Inicio.

const CUANTAS_CASAS = 3;

function Parte({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="u-chat-parte">
      <div className="u-chat-parte-cabeza">
        <h3 className="u-chat-parte-titulo">{titulo}</h3>
        {accion}
      </div>
      {children}
    </section>
  );
}

function Casa({ foto, titulo, detalle, href, children }: { foto: string | null; titulo: string; detalle: string; href: string; children?: ReactNode }) {
  return (
    <div className="u-chat-casa">
      <span className="u-chat-casa-foto" aria-hidden>
        {foto ? <Miniatura src={foto} ancho={160} className="u-chat-casa-imagen" loading="lazy" /> : <IconoCasa tamano={20} />}
      </span>
      <div className="u-chat-casa-texto">
        <EnlaceRapido href={href} className="u-chat-casa-nombre">
          {titulo}
        </EnlaceRapido>
        {detalle && <p className="u-chat-casa-detalle">{detalle}</p>}
        {children}
      </div>
    </div>
  );
}

function LoQueBusca({ busca }: { busca: Busca }) {
  const { operacion, tipo, zonas, presupuesto_max, moneda, habitaciones } = busca;
  return (
    <Datos columnas={2}>
      {(operacion || tipo) && <Dato nombre="Quiere">{[operacion === "venta" ? "Comprar" : operacion === "alquiler" ? "Alquilar" : null, tipo].filter(Boolean).join(" ")}</Dato>}
      {!!zonas?.length && <Dato nombre="En">{zonas.join(", ")}</Dato>}
      {presupuesto_max && <Dato nombre="Hasta">{montoClaro(presupuesto_max, monedaDe(moneda))}</Dato>}
      {habitaciones && <Dato nombre="Cuartos">{habitaciones} o más</Dato>}
    </Datos>
  );
}

/** «Otro cliente también la quiere»: lo que hacen, dicho de uno y de varios. */
const otrosTambien = (n: number, uno: string, varios: string) => (n === 1 ? `Otro cliente también ${uno}` : `Otros ${n} clientes también ${varios}`);

/** Detrás de la misma casa hay más gente. Se dice arriba del chat donde el resumen no está a la vista (chat.tsx). */
export async function OtrosLaQuieren({ id }: { id: string }) {
  const [chat, cartera] = await Promise.all([leerChat(id), leerCartera()]);
  const cliente = cartera?.clientes.find((c) => c.id === chat?.cliente.id);
  if (!chat?.casa || !cliente?.activo || cliente.compiten.length === 0) return null;
  return (
    <EnlaceRapido href={`/panel/propiedades/${chat.casa.id}`} className="u-chat-otros">
      <IconoPersonas tamano={17} />
      <span className="u-chat-otros-texto">
        {otrosTambien(cliente.compiten.length, "quiere", "quieren")} {chat.casa.titulo}
      </span>
      <IconoFlecha tamano={16} />
    </EnlaceRapido>
  );
}

const ESTADO_CASA: Record<string, string> = { reservada: "Reservada", vendida: "Vendida", alquilada: "Alquilada", inactiva: "Pausada" };

function CasaYDinero({ chat, cliente }: { chat: Chat; cliente: Cliente | null }) {
  const { casa, oferta } = chat;
  const cerro = cliente?.etapa === "cerrado" && cliente.cierre_precio !== null;
  const comision = cerro ? (cliente.cierre_comision === null ? null : { monto: Number(cliente.cierre_comision), moneda: monedaDe(cliente.cierre_moneda) }) : cliente?.activo && cliente.comision.monto > 0 ? cliente.comision : null;
  const otros = cliente?.compiten.length ?? 0;
  return (
    <>
      {casa ? (
        <Casa
          foto={casa.foto}
          titulo={casa.titulo}
          href={`/panel/propiedades/${casa.id}`}
          detalle={[casa.precio !== null && precio(casa.precio, casa.moneda), casa.zona, ESTADO_CASA[casa.estado]].filter(Boolean).join(" · ")}
        >
          {otros > 0 && cliente?.activo && <p className="u-chat-casa-aviso">{otrosTambien(otros, "la quiere", "la quieren")}</p>}
        </Casa>
      ) : (
        <p className="u-chat-parte-nada">No tiene una casa anotada.</p>
      )}
      {(oferta || cerro || comision) && (
        <Datos columnas={2}>
          {cerro ? (
            <Dato nombre="Cerró en">{montoClaro(Number(cliente.cierre_precio), monedaDe(cliente.cierre_moneda))}</Dato>
          ) : (
            oferta && <Dato nombre="Ofreció">{montoClaro(oferta.monto, monedaDe(oferta.moneda))}</Dato>
          )}
          {comision && <Dato nombre={cerro ? "Tu comisión" : "Tu comisión sería"}>{montoClaro(comision.monto, comision.moneda)}</Dato>}
        </Datos>
      )}
    </>
  );
}

function CasasQueLeSirven({ casas, busca, persona }: { casas: CasaParaMandar[] | null; busca: Busca; persona: string }) {
  const suyas = casas?.filter((c) => c.leSirve) ?? [];
  const nuevas = suyas.filter((c) => !c.ya);
  if (casas === null) return <p className="u-chat-parte-nada">No se pudieron leer tus casas.</p>;
  if (buscaVacia(busca)) return <p className="u-chat-parte-nada">Cuando se sepa qué busca, aquí salen las que le sirven.</p>;
  if (nuevas.length === 0) return <p className="u-chat-parte-nada">{suyas.length > 0 ? "Ya conoce las tuyas que calzan con lo que busca." : "Ninguna de tus casas activas calza con lo que busca."}</p>;
  return (
    <ul className="u-chat-casas">
      {nuevas.slice(0, CUANTAS_CASAS).map(({ casa, porque }) => (
        <li key={casa.id} className="u-chat-casas-una">
          <Casa foto={casa.foto} titulo={casa.titulo} href={`/panel/propiedades/${casa.id}`} detalle={[casa.precio !== null && precio(casa.precio, casa.moneda), casa.zona, porque[0]].filter(Boolean).join(" · ")}>
            <Mandarsela casa={casa.id} titulo={casa.titulo} persona={persona} />
          </Casa>
        </li>
      ))}
    </ul>
  );
}

export async function Ficha({ id }: { id: string }) {
  const chat = await leerChat(id);
  if (!chat) return null;
  const [{ corredor }, cartera, casas] = await Promise.all([sesionConCorredor(), leerCartera(), leerCasas(chat.cliente.id)]);
  const zona = corredor.zona_horaria;
  const ahora = new Date();
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const persona = aQuien(chat.cliente);
  const cliente = cartera?.clientes.find((c) => c.id === chat.cliente.id) ?? null;

  const paso = cliente?.paso ?? null;
  const sigue = paso?.tipo === "visita" ? null : textoPaso(paso, ahora, zona);
  const visita = chat.proximaVisita;
  const deVisita = visita && textoPaso({ tipo: "visita", visita: visita.id, inicio: visita.inicio, confirmada: visita.confirmada }, ahora, zona);
  const sinAnotar = paso?.tipo === "resultado" ? cartera?.visitas.find((v) => v.id === paso.visita) : undefined;
  const casaVista = sinAnotar?.propiedad_id ? cartera?.casas.get(sinAnotar.propiedad_id) : undefined;
  const { recordatorio } = chat;
  const agendar = `/panel/agenda/nueva?${new URLSearchParams({ cliente: chat.cliente.id, ...(chat.casa && { casa: chat.casa.id }), conversacion: chat.id })}`;
  const origen = ORIGENES.find((o) => o.valor === chat.cliente.origen)?.nombre;

  return (
    <div className="u-chat-partes">
      {cartera === null && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          No se pudo leer todo el resumen. Vuelve a abrir el chat en un momento.
        </Nota>
      )}
      {sigue && (
        <Parte titulo="Qué sigue">
          <p className="u-chat-sigue" data-tono={sigue.tono}>
            <span className="u-chat-sigue-texto">{sigue.texto}</span>
            {/* Desde cuándo espera ya lo dice la lista, contado desde lo primero que quedó sin contestar. */}
            {sigue.detalle && paso?.tipo !== "contestar" && <span className="u-chat-sigue-detalle">{mayuscula(sigue.detalle)}</span>}
          </p>
          {/* Contestarle se hace abajo, en la conversación. */}
          {paso?.tipo !== "contestar" && (
            <div className="u-chat-parte-botones">
              {sinAnotar?.id && (
                <ComoTeFue
                  visita={porAnotar({ id: sinAnotar.id, inicio: sinAnotar.inicio, estado: sinAnotar.estado as EstadoCita, cliente: chat.cliente, casa: casaVista ?? null }, zona)}
                  tipo="suave"
                  chico
                />
              )}
              {paso?.tipo === "recordatorio" && <YaLoHice cliente={chat.cliente.id} />}
              {(paso?.tipo === "recordatorio" || !recordatorio) && <Recordarmelo cliente={chat.cliente.id} yaTiene={!!recordatorio} />}
            </div>
          )}
        </Parte>
      )}
      <Parte
        titulo={visita ? "Próxima visita" : "Visita"}
        accion={
          visita && (
            <Enlace href={`/panel/agenda/visita/${visita.id}`}>
              Abrirla<span className="u-oculto"> en la agenda</span>
            </Enlace>
          )
        }
      >
        {visita && deVisita ? (
          <p className="u-chat-sigue" data-tono={deVisita.tono}>
            <span className="u-chat-sigue-texto">{deVisita.texto.replace(/^Visita (.)/, (_, letra: string) => letra.toUpperCase())}</span>
            <span className="u-chat-sigue-detalle">{mayuscula([deVisita.detalle, visita.casa, visita.zona].filter(Boolean).join(" · "))}</span>
          </p>
        ) : (
          <BotonEnlace href={agendar} chico Icono={IconoAgenda}>
            Agendar una visita
          </BotonEnlace>
        )}
      </Parte>
      <Parte
        titulo="Lo que busca"
        accion={
          <Enlace href={`/panel/clientes/${chat.cliente.id}`}>
            Cambiarlo<span className="u-oculto">: lo que busca {persona}</span>
          </Enlace>
        }
      >
        {buscaVacia(chat.cliente.busca) ? <p className="u-chat-parte-nada">Todavía no se sabe.</p> : <LoQueBusca busca={chat.cliente.busca} />}
      </Parte>
      <Parte titulo="La casa y el dinero">
        <CasaYDinero chat={chat} cliente={cliente} />
      </Parte>
      <Parte titulo="Casas que le sirven" accion={!!casas?.length && <Mandarsela persona={persona} />}>
        <CasasQueLeSirven casas={casas} busca={chat.cliente.busca} persona={persona} />
      </Parte>
      <Parte titulo="Recordatorio">
        <Recordatorio cliente={chat.cliente.id} fecha={recordatorio?.fecha ?? null} nota={recordatorio?.nota ?? null} dia={recordatorio && nombreDelDia(recordatorio.fecha, hoy)} hoy={hoy} />
      </Parte>
      <Parte titulo="Tus notas">
        <Notas cliente={chat.cliente.id} notas={chat.cliente.notas ?? ""} persona={persona} />
      </Parte>
      <Parte titulo="De dónde llegó">
        <p className="u-chat-parte-dato">{[origen ?? "No se sabe", cliente && `desde el ${fechaCortaEn(cliente.created_at, zona)}`].filter(Boolean).join(" · ")}</p>
      </Parte>
      <div className="u-chat-ficha-entera">
        <BotonEnlace href={`/panel/clientes/${chat.cliente.id}`} ancho="todo">
          Abrir la ficha de {persona}
        </BotonEnlace>
      </div>
    </div>
  );
}

export function FichaCargando() {
  return (
    <div className="u-chat-partes" aria-busy>
      <span className="u-oculto" role="status">
        Cargando el resumen
      </span>
      {[88, 64, 96, 120].map((alto) => (
        <span key={alto} className="u-hueso" style={{ height: alto }} aria-hidden />
      ))}
    </div>
  );
}
