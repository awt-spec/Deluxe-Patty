"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type Ref } from "react";
import { diaConAnio } from "@/lib/agenda/formato";
import { MAX_FOTOS_POR_CASA } from "@/lib/panel/patty-charla-casa";
import { nombreArchivo } from "@/lib/panel/nombre-archivo";
import { tituloDelDocumento, type TurnoPatty } from "@/lib/panel/patty-conversaciones";
import { IconoAgregar, IconoAtras, IconoCerrar, IconoReloj } from "./iconos";
import { marcaParaLamina, pdfDePatty } from "./patty-acciones";
import { useCharla, useDeCharla } from "./patty-almacen";
import { ACEPTA, archivosDe, prepararArchivos, prepararFotos } from "./patty-archivos";
import { CajaPatty } from "./patty-caja";
import { AvisoCasa } from "./patty-casa-curso";
import { diagramasComoPng, laminaPng, type MarcaLamina } from "./patty-contenido";
import { PattyDibujo } from "./patty-dibujo";
import { BienvenidaPatty } from "./patty-hoy";
import { IconoAmpliar } from "./patty-iconos";
import { ListaConversaciones } from "./patty-lista";
import { LoQueFallo, MensajesPatty, Pensando, type TipoDocumento } from "./patty-mensajes";
import { HerramientasPatty, type AccionMenu } from "./patty-menu";
import { esTelefono, useTelefono } from "./patty-medidas";
import { MAX_FOTOS_SITIO } from "./patty-sitio";
import { VisorPatty, type Documento } from "./patty-visor";
import { avisar, avisarFalla } from "./ui/aviso-flotante";
import "./patty.css";

// El chat con la asistente: el mismo en el panel de la derecha y en /panel/patty. Aquí se juntan las piezas y vive lo que es solo
// de la pantalla (qué se ve, a dónde se desplaza, el foco); lo que se conversa está en lib/panel/patty-charla.ts.

export type ManijaPatty = {
  /** Pone el cursor en la caja; en el teléfono solo si se pide (abriría el teclado). */
  enfocar: (escribir?: boolean) => void;
};

const archivoDe = (base64: string, nombre: string, tipo: string) => new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], nombre, { type: tipo });

export function ChatPatty({
  nombre,
  corredor,
  grande = false,
  visible = true,
  manija,
  alCerrar,
}: {
  nombre: string;
  corredor: string;
  /** En /panel/patty: su propia pantalla, con la lista de conversaciones a la izquierda en computadora. */
  grande?: boolean;
  visible?: boolean;
  manija?: Ref<ManijaPatty>;
  alCerrar?: () => void;
}) {
  const charla = useCharla(corredor);
  const estado = useDeCharla(charla, (e) => e);
  const { listo, lista, actual, turnos, vivas, casa, ocupada, falla } = estado;
  const telefono = useTelefono();
  const raiz = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const rollo = useRef<HTMLDivElement>(null);
  const hilo = useRef<HTMLDivElement>(null);
  const [verLista, setVerLista] = useState(false);
  const [menu, setMenu] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(0);
  const [soltando, setSoltando] = useState(false);
  const idMenu = useId();

  const conMensajes = turnos.length > 0;
  const activa = charla.casa.activa();
  const enLista = verLista && listo;

  const enfocar = useCallback((escribir = false) => {
    const donde = escribir || !esTelefono() ? caja.current : null;
    (donde ?? raiz.current)?.focus({ preventScroll: true });
  }, []);
  useImperativeHandle(manija, () => ({ enfocar }), [enfocar]);

  /** Lo que cambia de vista: cierra lo que esté abierto encima. */
  function abrirConversacion(id: string | null) {
    charla.abrir(id);
    setVerLista(false);
    setMenu(false);
    setAviso(null);
    enfocar();
  }

  // ---- Herramientas ----

  function elegir(accion: AccionMenu) {
    setMenu(false);
    setAviso(null);
    if (accion.que === "casa") charla.casaNueva();
    else if (accion.que === "sitio") elegirArchivos("sitio");
    else if (accion.que === "abrir") charla.usarHerramienta(accion.tipo);
    else if (accion.que === "preguntar") charla.enviar(accion.texto, { paraPatty: true });
    else {
      charla.escribir(accion.texto);
      enfocar(true);
    }
  }

  // Se cierra al tocar fuera (el botón que lo abre ya lo cierra).
  useEffect(() => {
    if (!menu) return;
    const alTocar = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!document.getElementById(idMenu)?.contains(t) && !t.closest(`[aria-controls="${idMenu}"]`)) setMenu(false);
    };
    document.addEventListener("pointerdown", alTocar);
    return () => document.removeEventListener("pointerdown", alTocar);
  }, [menu, idMenu]);

  // ---- Archivos ----

  /** Para qué son los que se eligen: mandárselos a la asistente, subirlos al sitio o ponérselos a la casa que se carga. */
  const paraQue = useRef<"caja" | "sitio" | "casa">("caja");
  const selector = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const camara = useRef<HTMLInputElement>(null);

  function elegirArchivos(que: "caja" | "sitio" | "casa") {
    paraQue.current = que;
    (que === "caja" ? selector : galeria).current?.click();
  }

  async function recibir(elegidos: File[], que: "caja" | "sitio" | "casa") {
    if (!elegidos.length) return;
    setAviso(null);
    setPreparando((n) => n + 1);
    try {
      if (que === "caja") {
        const { listos, aviso: dicho } = await prepararArchivos(elegidos, charla.estado().archivos);
        charla.ponerArchivos([...charla.estado().archivos, ...listos]);
        setAviso(dicho);
      } else {
        const { listos, aviso: dicho } = await prepararFotos(elegidos, que === "sitio" ? MAX_FOTOS_SITIO : MAX_FOTOS_POR_CASA);
        if (listos.length) {
          if (que === "sitio") charla.subirAlSitio(listos);
          else charla.enviar("", { archivos: listos });
        }
        setAviso(dicho);
      }
    } finally {
      setPreparando((n) => n - 1);
    }
  }

  const entrada = (ref: React.RefObject<HTMLInputElement | null>, resto: { accept: string; multiple?: boolean; capture?: "environment" }) => (
    <input
      ref={ref}
      type="file"
      hidden
      tabIndex={-1}
      aria-hidden
      {...resto}
      onChange={(e) => {
        const elegidos = [...(e.target.files ?? [])];
        // Vacío, para poder elegir el mismo archivo otra vez.
        e.target.value = "";
        void recibir(elegidos, ref === camara ? "caja" : paraQue.current);
      }}
    />
  );

  const conArchivos = (e: DragEvent) => e.dataTransfer.types.includes("Files");

  // ---- El PDF y la imagen de una respuesta ----

  const [armando, setArmando] = useState<{ turno: string; que: TipoDocumento } | null>(null);
  const [documento, setDocumento] = useState<Documento | null>(null);
  const armandoYa = useRef(false);
  const marca = useRef<MarcaLamina | null>(null);

  const verDocumento = useCallback(async (que: TipoDocumento, turno: TurnoPatty, mensaje: HTMLElement | null) => {
    if (armandoYa.current) return;
    armandoYa.current = true;
    setArmando({ turno: turno.id, que });
    const falla = que === "pdf" ? "No pude armar el PDF. Inténtalo de nuevo." : "No pude armar la imagen. Inténtalo de nuevo.";
    try {
      const titulo = (que === "pdf" ? turno.pdf : turno.png) ?? tituloDelDocumento(charla.estado().turnos, turno.id);
      const mostrar = (archivo: File) => setDocumento({ url: URL.createObjectURL(archivo), archivo, tipo: que });
      if (que === "pdf") {
        const diagramas = await diagramasComoPng(mensaje);
        const r = await pdfDePatty(titulo, turno.texto, diagramas);
        const faltan = diagramas.filter((d) => !d).length;
        if (!r.ok) avisar({ texto: r.motivo, tono: "mal" });
        else {
          mostrar(archivoDe(r.datos, r.nombre, "application/pdf"));
          if (faltan) avisar({ texto: faltan === 1 ? "El PDF va sin un diagrama: no se pudo pasar a imagen." : `El PDF va sin ${faltan} diagramas: no se pudieron pasar a imagen.`, tono: "mal" });
        }
      } else {
        const contenido = mensaje?.querySelector<HTMLElement>(".u-patty-contenido");
        if (!contenido) throw new Error("sin contenido");
        marca.current ??= await marcaParaLamina();
        const png = await laminaPng(contenido, titulo, marca.current, diaConAnio(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone));
        mostrar(archivoDe(png.slice(png.indexOf(",") + 1), nombreArchivo(titulo, "png", "Imagen"), "image/png"));
      }
    } catch (e) {
      avisarFalla(e, falla);
    }
    armandoYa.current = false;
    setArmando(null);
  }, [charla]);

  function cerrarDocumento() {
    const url = documento?.url;
    setDocumento(null);
    // «Abrir aparte» lo dejó en otra pestaña, que puede estar terminando de leerlo.
    if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // ---- A dónde se desplaza ----

  /** Pegado al final: lo que crece después (un diagrama, una foto que carga) no lo mueve de ahí. */
  const pegado = useRef(true);
  const altura = useRef(0);
  const visto = useRef<{ conversacion: string | null; turno: string | undefined }>({ conversacion: null, turno: undefined });
  const ultimo = turnos.at(-1);
  const enChat = visible && listo && conMensajes && !enLista;

  useLayoutEffect(() => {
    const r = rollo.current;
    if (!enChat || !r) return;
    // Otra conversación, o se volvió a ver: donde estaba, o el final.
    r.scrollTop = pegado.current ? r.scrollHeight : altura.current;
  }, [enChat, actual]);

  useLayoutEffect(() => {
    const r = rollo.current;
    const antes = visto.current;
    visto.current = { conversacion: actual, turno: ultimo?.id };
    if (!r || !enChat || !ultimo) return;
    if (antes.conversacion !== actual) {
      pegado.current = true;
      r.scrollTop = r.scrollHeight;
      return;
    }
    if (antes.turno === ultimo.id) return;
    const suave: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const mensaje = r.querySelector<HTMLElement>(`[data-turno="${ultimo.id}"]`);
    // Una respuesta más alta que la pantalla se lee desde el comienzo.
    const desdeElComienzo = ultimo.autor === "asistente" && mensaje !== null && mensaje.offsetHeight > r.clientHeight - 60;
    pegado.current = !desdeElComienzo;
    const top = desdeElComienzo ? r.scrollTop + mensaje.getBoundingClientRect().top - r.getBoundingClientRect().top - 14 : r.scrollHeight;
    // Sin devolverlo: en los navegadores nuevos es una promesa, y un efecto solo puede devolver cómo se deshace.
    void r.scrollTo({ top, behavior: suave });
  }, [actual, enChat, ultimo]);

  useEffect(() => {
    const [r, h] = [rollo.current, hilo.current];
    if (!enChat || !r || !h) return;
    const crece = new ResizeObserver(() => {
      if (pegado.current) r.scrollTop = r.scrollHeight;
    });
    crece.observe(h);
    crece.observe(r);
    return () => crece.disconnect();
  }, [enChat]);

  // ---- Teclado y foco ----

  function alTeclear(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
    // En un buscador con algo escrito, Escape lo borra.
    if (e.target instanceof HTMLInputElement && e.target.type === "search" && e.target.value) return;
    if (menu) {
      setMenu(false);
      caja.current?.focus();
    } else if (enLista) {
      setVerLista(false);
      enfocar();
    } else if (alCerrar) alCerrar();
    else return;
    e.preventDefault();
  }

  // Al quitar lo que tenía el foco (una tarjeta que se cierra, un botón que ya no va) el foco se perdería fuera del chat.
  const adentro = useRef(false);
  useEffect(() => {
    const mirar = (e: Event) => {
      adentro.current = raiz.current?.contains(e.target as Node) ?? false;
    };
    document.addEventListener("focusin", mirar);
    document.addEventListener("pointerdown", mirar);
    return () => {
      document.removeEventListener("focusin", mirar);
      document.removeEventListener("pointerdown", mirar);
    };
  }, []);
  useEffect(() => {
    if (visible && adentro.current && document.activeElement === document.body) enfocar();
  });

  const lugar = lista.find((c) => c.id === actual)?.titulo ?? "Tu asistente";
  const Titulo = grande ? "h1" : "h2";
  // En otra conversación se ve en cuál está contestando.
  const enOtra = ocupada && ocupada.conversacion !== actual ? lista.find((c) => c.id === ocupada.conversacion) : null;

  return (
    <div
      ref={raiz}
      className="u-patty"
      tabIndex={-1}
      onKeyDown={alTeclear}
      onDragOver={(e) => {
        if (!conArchivos(e)) return;
        e.preventDefault();
        setSoltando(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltando(false);
      }}
      onDrop={(e) => {
        if (!conArchivos(e)) return;
        e.preventDefault();
        setSoltando(false);
        void recibir(archivosDe(e.dataTransfer), "caja");
      }}
    >
      <div className="u-patty-cabeza">
        {grande && (
          <Link href="/panel" className="u-boton-icono u-patty-volver u-solo-tel" aria-label="Volver al inicio">
            <IconoAtras tamano={20} />
          </Link>
        )}
        <span className="u-patty-retrato" aria-hidden>
          <PattyDibujo estado={ocupada ? "pensando" : "quieta"} />
        </span>
        <div className="u-patty-cabeza-texto">
          <Titulo className="u-patty-nombre">{nombre}</Titulo>
          <p className="u-patty-cabeza-detalle">{enLista ? "Conversaciones" : lugar}</p>
        </div>
        <div className="u-patty-cabeza-botones">
          <button
            type="button"
            className={grande ? "u-boton-icono u-solo-tel" : "u-boton-icono"}
            aria-label={enLista ? "Volver a la conversación" : "Conversaciones anteriores"}
            title="Conversaciones anteriores"
            onClick={() => setVerLista(!enLista)}
          >
            <IconoReloj tamano={19} />
          </button>
          {conMensajes && (
            <button type="button" className={grande ? "u-boton-icono u-solo-tel" : "u-boton-icono"} aria-label="Conversación nueva" title="Conversación nueva" onClick={() => abrirConversacion(null)}>
              <IconoAgregar tamano={20} />
            </button>
          )}
          {!grande && (
            <Link href="/panel/patty" className="u-boton-icono u-solo-pc" aria-label="Abrir en grande" title="Abrir en grande">
              <IconoAmpliar tamano={18} />
            </Link>
          )}
          {alCerrar && (
            <button type="button" className="u-boton-icono" aria-label={`Cerrar el chat con ${nombre}`} title="Cerrar (Esc)" onClick={alCerrar}>
              <IconoCerrar tamano={20} />
            </button>
          )}
        </div>
      </div>

      {enLista ? (
        <ListaConversaciones lista={lista} actual={actual} trabajando={ocupada?.conversacion ?? null} alAbrir={abrirConversacion} alBorrar={charla.borrar} />
      ) : (
        <>
          <div
            ref={rollo}
            className="u-patty-rollo"
            onScroll={(e) => {
              const r = e.currentTarget;
              altura.current = r.scrollTop;
              pegado.current = r.scrollHeight - r.scrollTop - r.clientHeight < 48;
            }}
          >
            <div ref={hilo} className="u-patty-todo">
              {!listo && <Esperando />}
              {listo && !conMensajes && (
                <BienvenidaPatty
                  lista={lista}
                  visible={visible}
                  apagadas={ocupada !== null}
                  alPreguntar={(texto) => charla.enviar(texto, { paraPatty: true })}
                  alElegir={elegir}
                  alAbrir={abrirConversacion}
                  alVerLista={grande && !telefono ? undefined : () => setVerLista(true)}
                />
              )}
              {listo && conMensajes && (
                <MensajesPatty
                  key={actual ?? "nueva"}
                  turnos={turnos}
                  vivas={vivas}
                  nombre={nombre}
                  charla={charla}
                  confirmar={activa?.tarjeta ? { turno: activa.tarjeta, sitio: activa.conTexto?.sitio === true } : null}
                  ocupada={ocupada}
                  armando={armando}
                  alVer={verDocumento}
                />
              )}
              <div role="status">
                {ocupada && !enOtra && <Pensando ocupada={ocupada} />}
                {enOtra && (
                  <p className="u-patty-espera u-patty-ancho">
                    Estoy contestando en «{enOtra.titulo}».
                    <button type="button" className="u-enlace" onClick={() => abrirConversacion(enOtra.id)}>
                      Ver
                    </button>
                  </p>
                )}
              </div>
              {falla && falla.conversacion === actual && <LoQueFallo falla={falla} />}
            </div>
          </div>

          <div className="u-patty-pie">
            <div className="u-patty-ancho u-patty-pie-dentro">
              {menu && conMensajes && (
                <div id={idMenu} className="u-patty-cajon" role="region" aria-label="Herramientas">
                  <HerramientasPatty alElegir={elegir} apagadas={ocupada !== null} />
                </div>
              )}
              <div role="status">
                {aviso && (
                  <div className="u-patty-aviso">
                    <span className="u-patty-aviso-texto">{aviso}</span>
                    <button type="button" className="u-boton-icono" aria-label="Quitar el aviso" onClick={() => setAviso(null)}>
                      <IconoCerrar tamano={15} />
                    </button>
                  </div>
                )}
              </div>
              {listo && casa && (
                <AvisoCasa
                  casa={casa}
                  activa={activa !== null}
                  ocupada={ocupada !== null}
                  fotosPerdidas={estado.fotosPerdidas}
                  alElegirModo={charla.casa.elegirModo}
                  alVerComoQuedo={charla.casa.verComoQuedo}
                  alAgregarFotos={() => elegirArchivos("casa")}
                  alPausar={charla.casa.pausar}
                  alSeguir={charla.casa.retomar}
                  alDejar={charla.casa.dejar}
                />
              )}
              <CajaPatty
                cajaRef={caja}
                nombre={nombre}
                texto={estado.texto}
                archivos={estado.archivos}
                casa={activa}
                ocupada={ocupada}
                preparando={preparando > 0}
                visible={visible}
                herramientas={conMensajes ? { abiertas: menu, id: idMenu, alTocar: () => setMenu(!menu) } : null}
                alEscribir={(texto) => {
                  setAviso(null);
                  charla.escribir(texto);
                }}
                alEnviar={() => {
                  setMenu(false);
                  setAviso(null);
                  charla.enviar();
                }}
                alDetener={charla.detener}
                alQuitar={(ids) => charla.ponerArchivos(charla.estado().archivos.filter((a) => !ids.includes(a.id)))}
                alAdjuntar={() => elegirArchivos("caja")}
                alCamara={() => camara.current?.click()}
                alRecibir={(archivos) => void recibir(archivos, "caja")}
                alFallar={setAviso}
                enfocar={enfocar}
              />
            </div>
          </div>
        </>
      )}

      {entrada(selector, { accept: ACEPTA, multiple: true })}
      {entrada(galeria, { accept: "image/*", multiple: true })}
      {entrada(camara, { accept: "image/*", capture: "environment" })}
      {soltando && <div className="u-patty-soltar">Suéltalos aquí</div>}
      {documento && <VisorPatty documento={documento} alCerrar={cerrarDocumento} />}
    </div>
  );
}

/** La forma de la bienvenida, mientras se lee lo guardado en el navegador. */
function Esperando() {
  return (
    <div className="u-patty-bienvenida u-patty-ancho" role="status" aria-label="Abriendo el chat">
      <span className="u-hueso" style={{ width: 190, height: 26 }} />
      <span className="u-hueso" style={{ height: 34 }} />
      <span className="u-hueso" style={{ height: 128 }} />
      <span className="u-hueso" style={{ height: 190 }} />
    </div>
  );
}
