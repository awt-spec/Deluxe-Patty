"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from "react";
import type { CasaParaMandar } from "@/lib/crm/propuestas";
import type { Chat, MensajeChat } from "@/lib/panel/chat";
import { aQuien } from "@/lib/panel/chat-reglas";
import { almacenLocal } from "@/lib/panel/almacen";
import { IconoAbajo, IconoCerrar, IconoChats } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { Dialogo } from "../ui/dialogo";
import { Hoja } from "../ui/hoja";
import { Vacio } from "../ui/piezas";
import { useAccion } from "../ui/usar-accion";
import { archivar, deshacerChat, escribir } from "./acciones";
import { bajarArchivo, useAdjuntos } from "./adjuntos";
import { useAhora } from "./ahora";
import { Atendido } from "./atendido";
import { conDuda } from "./boton-accion";
import { Cabecera } from "./cabecera";
import { Abajo } from "./caja";
import { sinEscritos, yaSeReenvio } from "./caja-reglas";
import { ContextoChat } from "./contexto";
import { EnlaceWhatsApp } from "./enlace-whatsapp";
import { cursorEnLaCaja } from "./escribir";
import { FichaEnPdf } from "./ficha-pdf";
import { useCorregidas, useSalieron } from "./guardados";
import { marcasDe, sumarAnteriores, unirHilo, type Cargado } from "./hilo";
import { useChatsAlDia } from "./huella-lista";
import { MandarCasa } from "./mandar-casa";
import { Mensajes } from "./mensajes";
import { verAnteriores } from "./pedir";
import { useRollo } from "./rollo";

// Una conversación: la cabecera, lo dicho, la caja y, al lado, el resumen del cliente. Se pone al día sola mientras está a la vista.

/** Desde aquí el resumen cabe al lado; el mismo corte está en chats.css. */
const ANCHA = "(min-width: 1280px)";
const oirAncho = (f: () => void) => {
  const m = window.matchMedia(ANCHA);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
};
const esAncha = () => window.matchMedia(ANCHA).matches;
/** Para abrir en un mensaje buscado se traen hasta estas tandas hacia atrás. */
const MAX_TANDAS = 10;

// ---------- El resumen, abierto o cerrado ----------

const RESUMEN = "chats-resumen";
const CAMBIO = "chats-resumen";
const oir = (f: () => void) => {
  window.addEventListener(CAMBIO, f);
  return () => window.removeEventListener(CAMBIO, f);
};
function leerResumen(): boolean {
  try {
    return almacenLocal()?.getItem(RESUMEN) !== "no";
  } catch {
    return true;
  }
}
function ponerResumen(abierto: boolean) {
  try {
    if (abierto) almacenLocal()?.removeItem(RESUMEN);
    else almacenLocal()?.setItem(RESUMEN, "no");
  } catch {
    // Sin almacén no se recuerda; el botón de todos modos avisa abajo.
  }
  window.dispatchEvent(new Event(CAMBIO));
}

// ---------- Las ventanas ----------

type Ventana = { que: "casa"; casa: string | null } | { que: "ficha" } | { que: "atendido"; sigue: "patty" | "yo" } | null;

/** Las casas llegan después que el chat, que no las espera para abrirse. */
function VentanasDeCasas({
  chat,
  casas: promesa,
  ventana,
  alCerrar,
  alMandar,
  alTener,
}: {
  chat: Chat;
  casas: Promise<CasaParaMandar[] | null>;
  ventana: Ventana;
  alCerrar: () => void;
  alMandar: () => void;
  alTener: (ficha: File) => void;
}) {
  const casas = use(promesa);
  return (
    <>
      <MandarCasa
        abierto={ventana?.que === "casa"}
        alCerrar={alCerrar}
        casas={casas}
        cliente={chat.cliente}
        ventana={chat.ventana}
        casa={ventana?.que === "casa" ? ventana.casa : null}
        conversacion={chat.id}
        alMandar={alMandar}
      />
      <FichaEnPdf abierto={ventana?.que === "ficha"} alCerrar={alCerrar} casas={casas} casa={chat.casa?.id} alTener={alTener} />
    </>
  );
}

// ---------- Volver a mandar ----------

type Duda = { texto: string; seguir: string; alSeguir: () => void } | null;

function OtraVez({ m, chat, alDudar, alPoner }: { m: MensajeChat; chat: Chat; alDudar: (d: Duda) => void; /** Un archivo vuelve a la bandeja. */ alPoner: (archivo: File) => void }) {
  const [trayendo, setTrayendo] = useState(false);
  const { ocupado: mandando, hacer } = useAccion();
  /** Siempre el mismo: si no se supo si salió y se vuelve a tocar, no le llega dos veces. */
  const envio = useRef<string | null>(null);
  const c = m.cuerpo;
  const texto = c.tipo === "texto" ? c.texto : c.tipo === "foto" || c.tipo === "pdf" ? (c.pie ?? "") : "";
  const archivo = (c.tipo === "foto" || c.tipo === "pdf") && c.url ? { url: c.url, nombre: (c.tipo === "pdf" && c.nombre) || (c.tipo === "pdf" ? "documento.pdf" : "foto.jpg") } : null;
  const mandar = (extra = {}) => {
    envio.current ??= crypto.randomUUID();
    hacer(
      conDuda(escribir, (d) => alDudar({ ...d, alSeguir: () => mandar({ seguro: "si" }) })),
      { conversacion: chat.id, texto, envio: envio.current, ...extra },
    );
  };
  // De una nota de voz no queda copia.
  if (c.tipo === "voz") return <span className="u-chat-fallo-dice">{chat.ventana.abierta ? "Grábala otra vez con el micrófono." : "Mándasela desde tu WhatsApp."}</span>;
  if (!archivo && c.tipo !== "texto") return null;
  if (!chat.ventana.abierta)
    return archivo ? null : (
      <EnlaceWhatsApp telefono={chat.cliente.telefono} texto={texto} className="u-enlace">
        Mandarlo desde tu WhatsApp
      </EnlaceWhatsApp>
    );
  const ocupado = mandando || trayendo;
  return (
    <button
      type="button"
      className="u-enlace"
      disabled={ocupado}
      onClick={async () => {
        if (!archivo) return mandar();
        setTrayendo(true);
        const f = await bajarArchivo(archivo.url, archivo.nombre);
        setTrayendo(false);
        if (f) alPoner(f);
        else avisar({ texto: "No se pudo traer el archivo. Elígelo otra vez con «+».", tono: "mal" });
      }}
    >
      {ocupado ? "Un momento…" : "Volver a mandar"}
    </button>
  );
}

// ---------- El chat ----------

export function ChatAbierto({
  chat,
  lista,
  ahora: iso,
  zona,
  asistente,
  casas,
  otros,
  ficha,
}: {
  chat: Chat;
  /** La huella de la lista de al lado (`leerHuella`): también se pone al día. */
  lista: string;
  ahora: string;
  zona: string;
  asistente: string;
  casas: Promise<CasaParaMandar[] | null>;
  /** Que otros clientes quieren la misma casa. Con el resumen al lado sobra: ya lo dice. */
  otros: ReactNode;
  /** El resumen del cliente, ya dibujado. */
  ficha: ReactNode;
}) {
  const { id, cliente } = chat;
  const persona = aQuien(cliente);
  const ahora = useAhora(iso);
  useChatsAlDia(chat, lista);

  // Lo que llega se suma a lo que ya se había traído con «Ver anteriores».
  const [estado, setEstado] = useState<{ visto: Chat; hilo: Cargado }>({ visto: chat, hilo: chat });
  if (estado.visto !== chat) setEstado({ visto: chat, hilo: unirHilo(estado.hilo, chat) });
  const { hilo } = estado;
  const [mensajes, alProvisional] = useOptimistic(hilo.mensajes, (todos: MensajeChat[], nuevo: MensajeChat) => [...todos, nuevo]);
  const marcas = useMemo(() => marcasDe(chat, zona), [chat, zona]);
  const ids = useMemo(() => mensajes.map((m) => m.id), [mensajes]);
  const { caja, alMover, alFinal, irA, lejos, nuevos } = useRollo(ids);

  const [trayendo, setTrayendo] = useState<"si" | "mal" | null>(null);
  const { antes, hayMas } = hilo;
  const traer = useCallback(async () => {
    if (!antes) return;
    setTrayendo("si");
    try {
      const tanda = await verAnteriores(id, antes);
      // Si mientras tanto se empezó de nuevo, esta tanda ya no pega con lo que hay.
      setEstado((e) => (e.hilo.antes === antes ? { ...e, hilo: sumarAnteriores(e.hilo, tanda) } : e));
      setTrayendo(null);
    } catch {
      setTrayendo("mal");
    }
  }, [id, antes]);

  // Desde la búsqueda se abre en el mensaje encontrado: si es de más atrás, se va trayendo hasta dar con él.
  const buscado = useSearchParams().get("mensaje");
  const busqueda = useRef<{ mensaje: string | null; tandas: number; listo: boolean }>({ mensaje: null, tandas: 0, listo: true });
  useEffect(() => {
    if (busqueda.current.mensaje !== buscado) busqueda.current = { mensaje: buscado, tandas: 0, listo: !buscado };
    const b = busqueda.current;
    if (b.listo || !b.mensaje) return;
    if (ids.includes(b.mensaje)) {
      b.listo = true;
      irA(b.mensaje);
    } else if (!hayMas || ++b.tandas > MAX_TANDAS) b.listo = true;
    else void traer();
  }, [buscado, ids, hayMas, irA, traer]);

  const adjuntos = useAdjuntos(id);
  const [, setSalieron] = useSalieron();
  const [, setCorregidas] = useCorregidas();
  const [ventana, setVentana] = useState<Ventana>(null);
  const [duda, setDuda] = useState<Duda>(null);
  const cerrar = useCallback(() => setVentana(null), []);
  /** Salió la casa o quedó puesta la ficha: al cerrarse esa ventana se sigue escribiendo. (Antes no se puede: tapa la caja.) */
  const aLaCaja = useRef(false);
  useEffect(() => {
    if (ventana || !aLaCaja.current) return;
    aLaCaja.current = false;
    cursorEnLaCaja();
  }, [ventana]);
  const contexto = useMemo(() => ({ mandarCasa: (casa: string | null) => setVentana({ que: "casa", casa }) }), []);

  // El resumen: una columna donde cabe; donde no, una hoja.
  const columna = useSyncExternalStore(oir, leerResumen, () => true);
  const ancha = useSyncExternalStore(oirAncho, esAncha, () => true);
  const [hoja, setHoja] = useState(false);
  const cerrarHoja = useCallback(() => setHoja(false), []);
  if (hoja && ancha) setHoja(false);

  const archivarlo = useAccion();
  const atender = (sigue: "patty" | "yo") => setVentana({ que: "atendido", sigue });

  const soltar = (e: DragEvent) => {
    if (e.dataTransfer.files.length === 0) return;
    // Aunque no se le pueda mandar: si no, el navegador abre el archivo y se sale del panel.
    e.preventDefault();
    if (chat.ventana.abierta) adjuntos.elegir(e.dataTransfer.files);
    else avisar({ texto: chat.ventana.dice, tono: "mal" });
  };

  return (
    <ContextoChat value={contexto}>
      <div id="chat-abierto" tabIndex={-1} className="u-chat-abierto" onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()} onDrop={soltar}>
        <Cabecera
          chat={chat}
          asistente={asistente}
          resumen={ancha ? columna : null}
          alResumen={() => (ancha ? ponerResumen(!columna) : setHoja(true))}
          atender={() => atender("patty")}
          alDudar={(d) => setDuda({ ...d, alSeguir: () => archivarlo.hacer(archivar, { conversacion: id, seguro: "si" }, { alDeshacer: deshacerChat }) })}
        />
        {!(columna && ancha) && otros}
        <div className="u-chat-medio">
          <div ref={caja} className="u-chat-rollo" role="region" aria-label={`Lo dicho con ${persona}`} tabIndex={0} onScroll={alMover}>
            <div className="u-chat-rollo-dentro">
              {hayMas && (
                <div className="u-chat-anteriores">
                  {trayendo === "mal" && <p className="u-chat-anteriores-falla">No se pudieron traer. Revisa la conexión.</p>}
                  <button type="button" className="u-boton" data-tamano="chico" onClick={traer} disabled={trayendo === "si"} aria-busy={trayendo === "si"}>
                    {trayendo === "si" ? "Trayendo…" : trayendo === "mal" ? "Volver a intentar" : "Ver anteriores"}
                  </button>
                </div>
              )}
              {mensajes.length > 0 ? (
                <Mensajes
                  mensajes={mensajes}
                  cliente={cliente}
                  asistente={asistente}
                  zona={zona}
                  ahora={ahora}
                  marcas={marcas}
                  resaltado={buscado}
                  enSilencio={trayendo === "si"}
                  siFalla={(m) =>
                    yaSeReenvio(m, mensajes) ? (
                      <span className="u-chat-fallo-dice">Ya se lo volviste a mandar.</span>
                    ) : (
                      <OtraVez m={m} chat={chat} alDudar={setDuda} alPoner={(archivo) => adjuntos.elegir([archivo])} />
                    )
                  }
                />
              ) : (
                <Vacio Icono={IconoChats} titulo="Todavía no hay mensajes">
                  Cuando {persona} escriba, sale aquí.
                </Vacio>
              )}
            </div>
          </div>
          {lejos && (
            <button type="button" className="u-chat-bajar" onClick={alFinal}>
              <IconoAbajo tamano={18} />
              Ir a lo último
              {nuevos > 0 && <span className="u-chat-bajar-numero">{nuevos === 1 ? "1 nuevo" : `${nuevos} nuevos`}</span>}
            </button>
          )}
        </div>
        <Abajo
          chat={chat}
          asistente={asistente}
          adjuntos={adjuntos}
          alProvisional={alProvisional}
          alFinal={alFinal}
          abrirCasa={() => setVentana({ que: "casa", casa: null })}
          abrirFicha={() => setVentana({ que: "ficha" })}
          atender={() => atender("yo")}
        />
      </div>

      {columna && ancha && (
        <aside className="u-chat-resumen" aria-label={`Resumen de ${persona}`}>
          <div className="u-chat-resumen-cabeza">
            <h2 className="u-chat-resumen-titulo">Resumen de {persona}</h2>
            <button type="button" className="u-boton-icono" aria-label="Esconder el resumen" title="Esconder el resumen" onClick={() => ponerResumen(false)}>
              <IconoCerrar tamano={18} />
            </button>
          </div>
          {ficha}
        </aside>
      )}
      <Hoja abierta={hoja} alCerrar={cerrarHoja} titulo={`Resumen de ${persona}`}>
        {ficha}
      </Hoja>

      <Suspense fallback={null}>
        <VentanasDeCasas
          chat={chat}
          casas={casas}
          ventana={ventana}
          alCerrar={cerrar}
          alMandar={() => {
            aLaCaja.current = true;
          }}
          alTener={(archivo) => {
            aLaCaja.current = true;
            adjuntos.elegir([archivo]);
          }}
        />
      </Suspense>
      <Atendido
        abierto={ventana?.que === "atendido"}
        alCerrar={cerrar}
        alListo={() => {
          setSalieron((s) => s.filter((x) => x !== id));
          // Ya le contestó por otro lado: lo que le había cambiado a la respuesta no pasa a la caja (caja.tsx).
          setCorregidas((c) => sinEscritos(c, [id]));
        }}
        conversacion={id}
        cliente={cliente}
        asistente={asistente}
        sigue={ventana?.que === "atendido" ? ventana.sigue : "patty"}
      />
      <Dialogo abierto={duda !== null} alCerrar={() => setDuda(null)} titulo="Antes de seguir">
        <p className="u-dialogo-texto">{duda?.texto}</p>
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={() => setDuda(null)}>
            Mejor no
          </button>
          <button
            type="button"
            className="u-boton"
            data-tipo="primario"
            onClick={() => {
              setDuda(null);
              duda?.alSeguir();
            }}
          >
            {duda?.seguir}
          </button>
        </div>
      </Dialogo>
    </ContextoChat>
  );
}
