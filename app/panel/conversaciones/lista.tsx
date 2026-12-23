"use client";

import { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NOMBRE_ETAPA, telefonoBonito } from "@/lib/crm/perfil";
import { almacenSesion } from "@/lib/panel/almacen";
import { haceRato } from "@/lib/panel/atencion-reglas";
import type { ChatEncontrado } from "@/lib/panel/bandeja";
import { esperaAlgo, LETRAS_NOMBRE, pasaFiltro, repartirChats, type ChatEnLista, type FiltroChat, type Trozo } from "@/lib/panel/bandeja-reglas";
import { hora, paraBuscar } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { IconoAlerta, IconoBuscar, IconoCerrar, IconoChats, IconoCheck, IconoDobleCheck } from "../iconos";
import { ChipChat } from "../ui/chats";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { BotonEnlace, Enlace, FotoRedonda, Nota, Numero, Vacio } from "../ui/piezas";
import { useAhora } from "./ahora";
import { useHuellaDeLaLista } from "./huella-lista";
import { chatAbierto, cuantosPorFiltro, direccionDeChat, direccionDeLista, enUnaFila, filtroDe, filtrosALaVista, hallarAqui, juntarHallados, quienLoDijo, resumenDeChats, type Hallado } from "./lista-reglas";
import { buscarEnChats } from "./pedir";
import "./chats.css";

// La lista de chats. Vive en el layout de la sección: al pasar de un chat a otro no se vuelve a pedir ni pierde su lugar, su filtro o lo
// que se estaba buscando.

const TELEFONO = "(max-width: 899px)";
/** Dónde iba la lista en el teléfono cuando se abrió un chat: ahí la página entera se desplaza y al volver empezaría arriba. */
const LUGAR = "chats-lugar";

const VACIO: Record<Exclude<FiltroChat, "todos">, { titulo: string; texto: string }> = {
  esperan: { titulo: "Nadie te espera", texto: "Cuando alguien pida hablar contigo, o haya una respuesta por revisar, sale aquí." },
  tuyos: { titulo: "No llevas ninguno tú", texto: "Los chats que tomas para contestar tú se juntan aquí." },
  callados: { titulo: "Todos te han contestado", texto: "Aquí salen los que llevan tres días o más sin contestar lo último que se les escribió." },
  cerrados: { titulo: "No has archivado ninguno", texto: "Los que archives quedan aquí, por si los necesitas." },
};

const ENTREGA = {
  enviado: { Icono: IconoCheck, dice: "Enviado" },
  entregado: { Icono: IconoDobleCheck, dice: "Le llegó" },
  leido: { Icono: IconoDobleCheck, dice: "Lo leyó" },
  fallido: { Icono: IconoAlerta, dice: "No le llegó" },
} as const;

/** Mientras se abre el chat tocado: el servidor puede tardar un momento. */
function Abriendo() {
  const { pending } = useLinkStatus();
  return <span className="u-chat-item-abriendo" data-ya={pending ? "si" : undefined} aria-hidden />;
}

function Resaltado({ trozo }: { trozo: Trozo }) {
  return (
    <>
      {trozo.antes}
      <mark className="u-chat-hallado">{trozo.igual}</mark>
      {trozo.despues}
    </>
  );
}

function Renglon({
  chat,
  hallado,
  actual,
  ver,
  ahora,
  zona,
  asistente,
  alAbrir,
}: {
  chat: ChatEnLista;
  /** Si sale por algo que se dijo: ese pedazo, en vez de lo último. */
  hallado?: Hallado;
  actual: boolean;
  ver: FiltroChat;
  ahora: Date;
  zona: string;
  asistente: string;
  alAbrir: () => void;
}) {
  const { contacto, ultimo, sinContestar } = chat;
  const urge = esperaAlgo(chat);
  const dicho = hallado?.trozo ? enUnaFila(hallado.trozo) : null;
  const quien = dicho ? null : quienLoDijo(ultimo, asistente);
  const entrega = !dicho && ultimo?.direccion === "saliente" && ultimo.estado_entrega ? ENTREGA[ultimo.estado_entrega] : null;
  const cuando = hallado?.cuando ?? chat.cuando;
  return (
    <li className="u-chat-item-caja">
      <EnlaceRapido
        href={direccionDeChat(chat.id, { ver, mensaje: hallado?.mensaje })}
        className="u-chat-item"
        aria-current={actual ? "page" : undefined}
        // La página no salta: el chat se abre solo en lo último, y la lista guarda su lugar.
        scroll={false}
        onClick={alAbrir}
      >
        <FotoRedonda nombre={contacto.nombre} telefono={contacto.telefono} />
        <span className="u-chat-item-cuerpo">
          <span className="u-chat-item-linea">
            <span className="u-chat-item-nombre">{contacto.nombre ?? telefonoBonito(contacto.telefono)}</span>
            <span className="u-chat-item-hora" data-urge={urge && !dicho ? "si" : undefined}>
              {urge && !dicho ? haceRato(sinContestar?.desde ?? cuando, ahora, zona) : cuandoCorto(cuando, ahora, zona, (d) => hora(d, zona))}
            </span>
          </span>
          <span className="u-chat-item-linea">
            <span className="u-chat-item-dicho">
              {entrega && (
                <span className="u-chat-entrega u-chat-item-entrega" data-entrega={ultimo!.estado_entrega} role="img" aria-label={entrega.dice}>
                  <entrega.Icono tamano={16} />
                </span>
              )}
              {quien && <span className="u-chat-item-quien">{quien}: </span>}
              {dicho ? <Resaltado trozo={dicho} /> : chat.vista}
            </span>
            {sinContestar && (
              <span className="u-chat-item-cuenta">
                {sinContestar.cuantos}
                <span className="u-oculto"> sin contestar</span>
              </span>
            )}
          </span>
          <span className="u-chat-item-linea">
            <span className="u-chat-item-abajo">
              <ChipChat estado={chat.estado} />
              <span className="u-chat-item-etapa">{[NOMBRE_ETAPA[contacto.etapa], chat.casa?.titulo].filter(Boolean).join(" · ")}</span>
            </span>
          </span>
        </span>
        <Abriendo />
      </EnlaceRapido>
    </li>
  );
}

function Grupo({ titulo, numero, nivel: Titulo, accion, children }: { titulo: string; numero: number; nivel: "h2" | "h3"; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="u-chat-grupo" aria-label={titulo}>
      <div className="u-chat-grupo-cabeza">
        <Titulo className="u-chat-grupo-titulo">
          {titulo} <Numero>{numero}</Numero>
        </Titulo>
        {accion}
      </div>
      {children}
    </section>
  );
}

type DelServidor = { q: string; chats: ChatEncontrado[]; hayMas: boolean } | { q: string; chats: null };

export function ListaDeChats({
  chats,
  huella,
  tope,
  ahora: iso,
  zona,
  asistente,
}: {
  chats: ChatEnLista[];
  /** Con cuál se leyó, para saber si ya cambió. */
  huella: string;
  /** Cuántos se leen: si vienen todos esos, puede haber más. */
  tope: number;
  ahora: string;
  zona: string;
  asistente: string;
}) {
  useHuellaDeLaLista(huella);
  const ruta = usePathname();
  const abierto = chatAbierto(ruta);
  const sola = abierto === null;
  const parametros = useSearchParams();
  const ahora = new Date(useAhora(iso));

  // El filtro sale de la dirección. Un enlace a un chat que no lo trae (desde Inicio, desde un aviso) no lo quita.
  const pedido = sola || parametros.has("ver") ? filtroDe(parametros.get("ver")) : null;
  const [ver, setVer] = useState<FiltroChat>(pedido ?? "todos");
  // Solo cuando la dirección cambia: al tocar un filtro, ella se entera un momento después, y con la de antes la lista volvería atrás.
  const [leido, setLeido] = useState(pedido);
  if (pedido !== leido) {
    setLeido(pedido);
    if (pedido) setVer(pedido);
  }

  // Lo buscado puede entrar en la dirección (un enlace), pero no se queda en ella: suele ser un nombre o un teléfono, y las direcciones
  // quedan en los registros del servidor.
  const enLaRuta = (sola && parametros.get("q")) || "";
  const [q, setQ] = useState(enLaRuta);
  const [llego, setLlego] = useState(enLaRuta);
  if (enLaRuta !== llego) {
    setLlego(enLaRuta);
    if (enLaRuta) setQ(enLaRuta);
  }
  useEffect(() => {
    if (enLaRuta) window.history.replaceState(null, "", direccionDeLista(ver));
  }, [enLaRuta, ver]);

  const [servidor, setServidor] = useState<DelServidor | null>(null);
  const [intento, setIntento] = useState(0);
  const buscando = paraBuscar(q).length > 0;
  useEffect(() => {
    if (paraBuscar(q).length < LETRAS_NOMBRE) return;
    const corte = new AbortController();
    const reloj = setTimeout(() => {
      buscarEnChats(q, corte.signal).then(
        (r) => setServidor({ q, ...r }),
        () => {
          if (!corte.signal.aborted) setServidor({ q, chats: null });
        },
      );
    }, 300);
    return () => {
      clearTimeout(reloj);
      corte.abort();
    };
  }, [q, intento]);

  const elegir = (nuevo: FiltroChat) => {
    setVer(nuevo);
    window.history.replaceState(null, "", sola ? direccionDeLista(nuevo) : direccionDeChat(abierto, { ver: nuevo }));
  };

  // En el teléfono se guarda el lugar al abrir un chat y se recupera al volver.
  const alAbrir = () => {
    if (!window.matchMedia(TELEFONO).matches) return;
    try {
      almacenSesion()?.setItem(LUGAR, String(Math.round(window.scrollY)));
    } catch {
      // Sin almacén, la lista abre arriba.
    }
  };
  useLayoutEffect(() => {
    if (!sola || !window.matchMedia(TELEFONO).matches) return;
    const almacen = almacenSesion();
    const y = Number(almacen?.getItem(LUGAR) ?? NaN);
    if (!Number.isFinite(y)) return;
    almacen?.removeItem(LUGAR);
    const ir = () => window.scrollTo({ top: y, behavior: "instant" });
    ir();
    // Al ir «Atrás», el navegador pone después el suyo.
    const otra = requestAnimationFrame(ir);
    return () => cancelAnimationFrame(otra);
  }, [sola]);

  // En la computadora, el chat abierto queda a la vista en la lista aunque se haya llegado a él por otro lado.
  const rollo = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (abierto && !window.matchMedia(TELEFONO).matches) rollo.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [abierto]);

  const cuantos = useMemo(() => cuantosPorFiltro(chats), [chats]);
  const consulta = useDeferredValue(q);
  const deAhora = servidor?.q === q ? servidor : null;
  const hallados = useMemo(() => (paraBuscar(consulta) ? juntarHallados(hallarAqui(chats, consulta), deAhora?.chats ?? []) : null), [chats, consulta, deAhora]);
  const vistos = chats.filter((c) => pasaFiltro(c, ver));
  const { esperan, resto } = repartirChats(vistos);

  const renglones = (lista: ChatEnLista[]) => (
    <ul className="u-chat-items">
      {lista.map((c) => (
        <Renglon key={c.id} chat={c} actual={c.id === abierto} ver={ver} ahora={ahora} zona={zona} asistente={asistente} alAbrir={alAbrir} />
      ))}
    </ul>
  );
  const deBusqueda = (lista: Hallado[]) => (
    <ul className="u-chat-items">
      {lista.map((h) => (
        <Renglon key={h.chat.id} chat={h.chat} hallado={h} actual={h.chat.id === abierto} ver={ver} ahora={ahora} zona={zona} asistente={asistente} alAbrir={alAbrir} />
      ))}
    </ul>
  );

  const vacio = ver === "todos" ? null : VACIO[ver];
  const total = hallados ? hallados.clientes.length + hallados.dichos.length : 0;
  const esperaServidor = buscando && !deAhora && paraBuscar(q).length >= LETRAS_NOMBRE;
  const Titulo = sola ? "h1" : "h2";
  const nivel = sola ? "h2" : "h3";
  const quitarBusqueda = () => {
    setQ("");
    campo.current?.focus();
  };

  return (
    <section className="u-chat-lista" data-sola={sola ? "si" : undefined} aria-label="Lista de chats">
      <div className="u-chat-lista-cabeza">
        <div className="u-chat-lista-titulos">
          <Titulo className="u-chat-lista-titulo">Chats</Titulo>
          <p className="u-chat-lista-apoyo">{resumenDeChats(chats)}</p>
        </div>
        <div className="u-chat-buscar">
          <IconoBuscar tamano={18} />
          <input
            ref={campo}
            type="search"
            className="u-chat-buscar-campo"
            aria-label="Buscar en los chats"
            placeholder="Nombre, teléfono, casa o algo que se dijo"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={80}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && q) {
                e.preventDefault();
                quitarBusqueda();
              }
            }}
          />
          {q && (
            <button type="button" className="u-boton-icono u-chat-buscar-quitar" aria-label="Quitar la búsqueda" onClick={quitarBusqueda}>
              <IconoCerrar tamano={16} />
            </button>
          )}
        </div>
        {!buscando && (
          // `data-desliza` lo pone tiras.tsx por fuera de React, a veces antes de que esta parte termine de cargar.
          <div className="u-chat-filtros tira-desliza" role="group" aria-label="Cuáles se ven" suppressHydrationWarning>
            {filtrosALaVista(cuantos, ver).map((f) => (
              <button key={f.valor} type="button" className="u-chat-filtro" aria-pressed={f.valor === ver} onClick={() => elegir(f.valor)}>
                {f.nombre}
                <span className="u-chat-filtro-numero">{cuantos[f.valor]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="u-chat-lista-rollo" ref={rollo}>
        {hallados ? (
          <>
            <p className="u-oculto" role="status">
              {esperaServidor ? "Buscando" : total === 1 ? "1 chat" : `${total} chats`}
            </p>
            {hallados.clientes.length > 0 && (
              <Grupo nivel={nivel} titulo="Clientes" numero={hallados.clientes.length}>
                {deBusqueda(hallados.clientes)}
              </Grupo>
            )}
            {hallados.dichos.length > 0 && (
              <Grupo nivel={nivel} titulo="En lo que se dijo" numero={hallados.dichos.length}>
                {deBusqueda(hallados.dichos)}
              </Grupo>
            )}
            {esperaServidor && <p className="u-chat-lista-nota">Buscando en todo lo que se dijo…</p>}
            {deAhora && deAhora.chats === null && (
              <div className="u-chat-lista-nota">
                <Nota tono="ambar" Icono={IconoAlerta}>
                  <span className="u-chat-caja-nota">
                    No se pudo buscar en los mensajes viejos. Esto es lo que hay a la vista.
                    <button type="button" className="u-enlace" onClick={() => setIntento((n) => n + 1)}>
                      Volver a buscar
                    </button>
                  </span>
                </Nota>
              </div>
            )}
            {deAhora?.chats && deAhora.hayMas && <p className="u-chat-lista-nota">Hay más. Escribe otra palabra para acercarte.</p>}
            {total === 0 && !esperaServidor && (
              <Vacio
                Icono={IconoBuscar}
                titulo={`No encontré «${q.trim()}»`}
                accion={
                  <button type="button" className="u-boton" onClick={quitarBusqueda}>
                    Quitar la búsqueda
                  </button>
                }
              >
                Prueba con otra palabra, o con los últimos números del teléfono.
              </Vacio>
            )}
          </>
        ) : chats.length === 0 ? (
          <Vacio
            Icono={IconoChats}
            titulo="Todavía no hay chats"
            accion={
              <BotonEnlace href="/panel/probar" tipo="suave">
                Probar cómo contesta {asistente}
              </BotonEnlace>
            }
          >
            Cuando un cliente le escriba a {asistente} por WhatsApp, sale aquí.
          </Vacio>
        ) : vistos.length === 0 && vacio ? (
          <Vacio
            Icono={IconoCheck}
            titulo={vacio.titulo}
            accion={
              <button type="button" className="u-boton" onClick={() => elegir("todos")}>
                Ver todos
              </button>
            }
          >
            {vacio.texto}
          </Vacio>
        ) : ver === "todos" && esperan.length > 0 ? (
          <>
            <Grupo nivel={nivel} titulo="Te esperan" numero={esperan.length} accion={esperan.length > 1 && <Enlace href="/panel/revisar">Verlos de uno en uno</Enlace>}>
              {renglones(esperan)}
            </Grupo>
            {resto.length > 0 && (
              <Grupo nivel={nivel} titulo="Los demás" numero={resto.length}>
                {renglones(resto)}
              </Grupo>
            )}
          </>
        ) : (
          renglones(ver === "esperan" ? esperan : ver === "todos" ? resto : [...vistos].sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando)))
        )}
        {!hallados && chats.length >= tope && <p className="u-chat-lista-nota">Estos son los {tope} con movimiento más reciente. Los de antes salen al buscarlos.</p>}
      </div>
    </section>
  );
}
