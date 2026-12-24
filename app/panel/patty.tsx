"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { accionAsistente } from "@/lib/panel/barra";
import type { Paso } from "@/lib/panel/guia-pasos";
import { useGuia } from "./guia";
import { IconoAgregar } from "./iconos";
import { abrirPatty } from "./abrir-patty";
import { useCharla, useDeCharla } from "./patty-almacen";
import { ChatPatty, type ManijaPatty } from "./patty-chat";
import { ListaConversaciones } from "./patty-lista";
import { esTelefono, useMedidas, useTelefono } from "./patty-medidas";

// Dónde vive el chat con la asistente: en cualquier pantalla del panel, a la derecha en computadora (se queda abierto mientras se
// navega) y a pantalla completa en el teléfono («Atrás» lo cierra), y en grande en /panel/patty. También corre desde aquí la guía
// que lleva a la persona por el panel, porque esto sigue en su lugar al cambiar de pantalla.

const esLaGrande = (ruta: string) => accionAsistente(ruta) === "aqui";
const seVe = (e: HTMLElement | null | undefined): e is HTMLElement => !!e?.isConnected && e.getClientRects().length > 0;
/** Lo que sigue vivo mientras el chat ocupa la pantalla del teléfono: los avisos, y lo que no se puede tocar. */
const SIGUE_VIVO = ".u-patty-panel, .u-patty-guia, .u-flotante, dialog, script, style, noscript";

export function Patty({ nombre, corredor }: { nombre: string; corredor: string }) {
  const ruta = usePathname();
  const telefono = useTelefono();
  const charla = useCharla(corredor);
  const [abierto, setAbierto] = useState(false);
  // Se arma al abrirlo la primera vez y después solo se esconde: una tarjeta a medias no pierde su paso.
  const [armado, setArmado] = useState(false);
  const aLaVista = abierto && !esLaGrande(ruta);
  const panel = useRef<HTMLDivElement>(null);
  const manija = useRef<ManijaPatty>(null);
  /** Quién lo abrió: al cerrar, el foco vuelve ahí. */
  const abridor = useRef<HTMLElement | null>(null);
  const foco = useRef<"abrir" | "cerrar" | null>(null);
  /** En el teléfono, la entrada del historial que hace que «Atrás» lo cierre: la dirección donde se puso. */
  const empujada = useRef<string | null>(null);
  useMedidas(aLaVista, ruta);

  const mostrar = useCallback(() => {
    foco.current = "abrir";
    setArmado(true);
    setAbierto(true);
  }, []);

  const abrir = useCallback(() => {
    if (seVe(panel.current)) return manija.current?.enfocar();
    const activo = document.activeElement;
    abridor.current = activo instanceof HTMLElement && activo !== document.body ? activo : null;
    charla.alAbrir();
    if (esTelefono()) {
      // Si se recargó con el chat abierto, esa entrada ya está: con otra, «Atrás» tendría que tocarse dos veces.
      if (!window.history.state?.patty) window.history.pushState({ ...window.history.state, patty: true }, "");
      empujada.current = window.location.href;
    }
    mostrar();
  }, [charla, mostrar]);

  /** Lo esconde sin tocar el historial: se va a otra pantalla. */
  const esconder = useCallback(() => {
    empujada.current = null;
    setAbierto(false);
  }, []);

  const cerrar = useCallback(() => {
    const nuestra = empujada.current === window.location.href;
    foco.current = "cerrar";
    esconder();
    if (nuestra) window.history.back();
  }, [esconder]);

  // ---- La guía ----

  const alEmpezar = useCallback(
    (pasos: Paso[]) => {
      const cambia = pasos.some((p) => p.tipo === "ir");
      if (esLaGrande(window.location.pathname)) {
        if (!cambia) return false;
        // Sale de la pantalla grande: en computadora la conversación sigue al lado.
        if (!esTelefono()) {
          setArmado(true);
          setAbierto(true);
        }
        return esTelefono();
      }
      if (!seVe(panel.current)) return true;
      if (!esTelefono()) return false;
      if (cambia) esconder();
      else cerrar();
      return true;
    },
    [cerrar, esconder],
  );
  const apartar = useCallback(
    (e: HTMLElement) => {
      if (!seVe(panel.current)) return false;
      const [a, b] = [panel.current.getBoundingClientRect(), e.getBoundingClientRect()];
      if (b.right <= a.left || b.left >= a.right || b.bottom <= a.top) return false;
      esconder();
      return true;
    },
    [esconder],
  );
  const { guiar, terminar, quitarGlobo, capa } = useGuia({ nombre, alEmpezar, apartar, alVerChat: abrirPatty });
  /** El chat vuelve a verse: la respuesta ya está ahí, y en el teléfono tapa lo que se estaba señalando. */
  const alVolverAlChat = useCallback(() => (esTelefono() ? terminar() : quitarGlobo()), [terminar, quitarGlobo]);

  // ---- Lo que piden las demás pantallas ----

  useEffect(() => {
    const alAbrir = (e: Event) => {
      // En la pantalla grande contesta ella misma.
      if (esLaGrande(window.location.pathname)) return;
      const pregunta = (e as CustomEvent<string | null>).detail;
      alVolverAlChat();
      abrir();
      if (pregunta) charla.enviar(pregunta, { paraPatty: true });
    };
    const alGuiar = (e: Event) => {
      const pedido = (e as CustomEvent<{ pasos: Paso[]; respuesta: string } | null>).detail;
      if (pedido) void guiar(pedido.pasos, pedido.respuesta);
      else terminar();
    };
    window.addEventListener("abrir-patty", alAbrir);
    window.addEventListener("guiar-patty", alGuiar);
    return () => {
      window.removeEventListener("abrir-patty", alAbrir);
      window.removeEventListener("guiar-patty", alGuiar);
    };
  }, [abrir, alVolverAlChat, charla, guiar, terminar]);

  // «Atrás» en el teléfono lo cierra; volver a la entrada donde estaba abierto lo abre otra vez.
  useEffect(() => {
    const alVolver = () => {
      if (!esTelefono()) return;
      if (window.history.state?.patty) {
        empujada.current = window.location.href;
        alVolverAlChat();
        mostrar();
      } else {
        foco.current = "cerrar";
        esconder();
      }
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [mostrar, esconder, alVolverAlChat]);

  /** En el teléfono, tocar un enlace del chat lleva a esa pantalla: el chat se quita. «Atrás» vuelve a él. */
  function alTocarEnlace(e: MouseEvent) {
    const enlace = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!telefono || !enlace || enlace.target === "_blank" || enlace.hasAttribute("download") || enlace.origin !== window.location.origin) return;
    if (enlace.href !== window.location.href) return esconder();
    // Es la pantalla que está detrás.
    e.preventDefault();
    cerrar();
  }

  // ---- Lo que cambia fuera del chat ----

  useEffect(() => {
    // La mascota se aparta mientras el chat está a la vista.
    window.dispatchEvent(new CustomEvent("patty-panel", { detail: aLaVista }));
    if (!aLaVista) return;
    document.documentElement.dataset.chat = "abierto";
    return () => void delete document.documentElement.dataset.chat;
  }, [aLaVista]);

  useEffect(() => {
    const marco = panel.current?.parentElement;
    if (!aLaVista || !telefono || !marco) return;
    // Lo de atrás no se puede tocar ni leer mientras el chat ocupa toda la pantalla.
    const detras = [...marco.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.matches(SIGUE_VIVO) && !e.inert);
    for (const e of detras) e.inert = true;
    return () => {
      for (const e of detras) e.inert = false;
    };
  }, [aLaVista, telefono]);

  useEffect(() => {
    if (foco.current !== (aLaVista ? "abrir" : "cerrar")) return;
    foco.current = null;
    if (aLaVista) manija.current?.enfocar();
    else {
      const boton = seVe(abridor.current) ? abridor.current : [...document.querySelectorAll<HTMLElement>('[data-patty="nav-preguntar"]')].find(seVe);
      boton?.focus({ preventScroll: true });
    }
  }, [aLaVista]);

  return (
    <>
      {armado && !esLaGrande(ruta) && (
        <div
          ref={panel}
          className="u-patty-panel"
          hidden={!abierto}
          role={telefono ? "dialog" : "complementary"}
          aria-modal={telefono || undefined}
          aria-label={`Chat con ${nombre}`}
          onClickCapture={alTocarEnlace}
        >
          <ChatPatty nombre={nombre} corredor={corredor} visible={abierto} manija={manija} alCerrar={cerrar} />
        </div>
      )}
      {capa}
    </>
  );
}

/** /panel/patty: lo mismo en grande, con las conversaciones a la izquierda en computadora. */
export function PattyPagina({ nombre, corredor }: { nombre: string; corredor: string }) {
  const ruta = usePathname();
  const charla = useCharla(corredor);
  const lista = useDeCharla(charla, (e) => e.lista);
  const actual = useDeCharla(charla, (e) => e.actual);
  const trabajando = useDeCharla(charla, (e) => e.ocupada?.conversacion ?? null);
  const manija = useRef<ManijaPatty>(null);
  useMedidas(true, ruta);

  useEffect(() => {
    charla.alAbrir();
    const alAbrir = (e: Event) => {
      const pregunta = (e as CustomEvent<string | null>).detail;
      if (pregunta) charla.enviar(pregunta, { paraPatty: true });
      manija.current?.enfocar(!pregunta);
    };
    window.addEventListener("abrir-patty", alAbrir);
    return () => window.removeEventListener("abrir-patty", alAbrir);
  }, [charla]);

  const abrir = (id: string | null) => {
    charla.abrir(id);
    manija.current?.enfocar();
  };
  return (
    <div className="u-lienzo u-patty-pantalla">
      <div className="u-patty-lado">
        <div className="u-patty-lado-cabeza">
          <h2 className="u-patty-lado-titulo">Conversaciones</h2>
          <button type="button" className="u-boton" data-tipo="suave" data-tamano="chico" aria-label="Conversación nueva" onClick={() => abrir(null)}>
            <IconoAgregar tamano={16} /> Nueva
          </button>
        </div>
        <ListaConversaciones lista={lista} actual={actual} trabajando={trabajando} alAbrir={abrir} alBorrar={charla.borrar} />
      </div>
      <ChatPatty nombre={nombre} corredor={corredor} grande manija={manija} />
    </div>
  );
}
