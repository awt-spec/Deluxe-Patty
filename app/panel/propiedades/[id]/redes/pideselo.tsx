"use client";

import { useEffect, useId, useRef, useState } from "react";
import { IconoAsistente, IconoEnviar, IconoMicrofono } from "@/app/panel/iconos";
import { IconoDeshacer } from "@/app/panel/redes/iconos";
import { COMPUTADORA, useMedia } from "@/app/panel/redes/navegador";
import { avisar } from "@/app/panel/ui/aviso-flotante";
import { Hoja } from "@/app/panel/ui/hoja";
import { Tarjeta } from "@/app/panel/ui/piezas";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { resumenListo } from "@/lib/panel/movil";
import { MAX_PEDIDO, type PestanaChat, type TurnoChat } from "@/lib/redes/chat";
import { guardarEnNavegador } from "@/lib/redes/guardado-estratega";
import { useNotaDeVoz } from "./nota-de-voz";

// "Pídeselo a …": el corredor dice con sus palabras (o con una nota de voz) qué cambiar, y la pestaña aplica lo que devuelve el
// servidor. En la computadora va al pie de los ajustes; en el teléfono es un botón que abre una hoja, y al hacer el cambio la hoja
// se cierra para que se vea, con «Deshacer» en el aviso. La conversación queda en este navegador, por casa y pestaña.

export interface RespuestaChat {
  texto: string;
  error?: boolean;
  /** Lo que cambió, armado por el código, y cómo volver atrás. */
  cambios?: string[];
  deshacer?: () => void;
  /** Algo que gasta (IA de imágenes): se pregunta antes. `hacer` devuelve lo que se le dice después. */
  confirmar?: { pregunta: string; detalle: string; hacer: () => Promise<RespuestaChat> };
}

type Turno = TurnoChat & { cambios?: string[]; error?: boolean };
const MAX_TURNOS = 20;

export interface PropsPideselo {
  casaId: string;
  asistente: string;
  pestana: PestanaChat;
  /** Su pestaña es la que se ve; las demás siguen armadas, pero escondidas. */
  visible: boolean;
  sugerencias: string[];
  ayuda: string;
  pedir: (pedido: string, historial: TurnoChat[]) => Promise<RespuestaChat>;
  /** Vuelve a como estaba antes del último cambio; null si no hay nada que deshacer. */
  deshacer: (() => void) | null;
  /** Por qué no se puede pedir nada ahora (se está grabando el video). */
  apagado?: string | null;
}

/** Lo guardado se revisa turno por turno: una versión vieja o una edición a mano no rompe la pantalla. */
function turnosGuardados(v: unknown): Turno[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((t) => (t?.autor === "corredor" || t?.autor === "asistente") && typeof t?.texto === "string")
    .map((t) => ({
      autor: t.autor as Turno["autor"],
      texto: t.texto as string,
      ...(Array.isArray(t.cambios) && t.cambios.every((c: unknown) => typeof c === "string") ? { cambios: t.cambios as string[] } : {}),
      ...(t.error === true ? { error: true } : {}),
    }))
    .slice(-MAX_TURNOS);
}

export function PideseloAPatty(p: PropsPideselo) {
  const clave = `redes-chat:${p.casaId}:${p.pestana}`;
  const pc = useMedia(COMPUTADORA);
  const [turnos, setTurnos] = useState<Turno[]>(() => leerAlmacen(almacenLocal(), clave, turnosGuardados) ?? []);
  const [texto, setTexto] = useState("");
  const [abierta, setAbierta] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [confirmar, setConfirmar] = useState<RespuestaChat["confirmar"] | null>(null);
  const vivos = useRef(turnos);
  const lista = useRef<HTMLOListElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const idCaja = useId();
  const titulo = `Pídeselo a ${p.asistente}`;

  const agregar = (...nuevos: Turno[]) => {
    vivos.current = [...vivos.current, ...nuevos].slice(-MAX_TURNOS);
    guardarEnNavegador(almacenLocal(), clave, vivos.current);
    setTurnos(vivos.current);
  };
  const voz = useNotaDeVoz(
    (dicho) => setTexto((t) => (t.trim() ? `${t.trim()} ${dicho}` : dicho).slice(0, MAX_PEDIDO)),
    (motivo) => agregar({ autor: "asistente", texto: motivo, error: true }),
  );
  const aLaVista = p.visible && (pc || abierta);
  // Al cambiar de pestaña o cerrar la hoja se suelta el micrófono: nunca graba sin que se vea.
  const { cancelar } = voz;
  useEffect(() => {
    if (!aLaVista) cancelar();
  }, [aLaVista, cancelar]);
  // Mientras la voz se pasa a texto la caja está apagada: al terminar, el cursor vuelve a ella.
  const vozAntes = useRef(voz.estado);
  useEffect(() => {
    if (vozAntes.current === "transcribiendo" && voz.estado === "libre" && aLaVista) caja.current?.focus();
    vozAntes.current = voz.estado;
  }, [voz.estado, aLaVista]);

  // Lo último dicho queda a la vista, moviendo solo la conversación y nunca la página.
  useEffect(() => {
    const ol = lista.current;
    const hoja = ol?.closest(".u-hoja-cuerpo") ?? ol;
    if (hoja) hoja.scrollTop = hoja.scrollHeight;
  }, [turnos, confirmar, pensando, abierta]);

  const responder = (r: RespuestaChat) => {
    agregar({ autor: "asistente", texto: r.texto, ...(r.cambios?.length ? { cambios: r.cambios } : {}), ...(r.error ? { error: true } : {}) });
    setConfirmar(r.confirmar ?? null);
    if (pc || r.error || r.confirmar || !r.cambios?.length) return;
    // Cambio hecho en el teléfono: se cierra la hoja para verlo.
    setAbierta(false);
    const { deshacer } = r;
    avisar({ texto: resumenListo(r.texto, r.cambios, 90), ...(deshacer ? { deshacer: async () => deshacer() } : {}) });
  };

  const trabajar = async (dicho: string, hacer: () => Promise<RespuestaChat>) => {
    setConfirmar(null);
    agregar({ autor: "corredor", texto: dicho });
    setPensando(true);
    try {
      responder(await hacer());
    } catch (e) {
      responder({ texto: mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "hacerlo"), error: true });
    } finally {
      setPensando(false);
    }
  };

  const ocupado = pensando || !!p.apagado;
  /** Mientras se graba o se pasa a texto no se pide otra cosa: lo único que se toca es el micrófono, para terminar. */
  const conVoz = voz.estado !== "libre";
  const enviar = (pedido: string) => {
    const limpio = pedido.trim().slice(0, MAX_PEDIDO);
    if (!limpio || ocupado) return;
    const historial = vivos.current.filter((t) => !t.error).map(({ autor, texto: dicho }) => ({ autor, texto: dicho }));
    setTexto("");
    void trabajar(limpio, () => p.pedir(limpio, historial));
  };

  const botonDeshacer = p.deshacer && (
    <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={p.deshacer} disabled={ocupado || conVoz} data-patty="redes-chat-deshacer">
      <IconoDeshacer tamano={16} />
      Deshacer
    </button>
  );

  const cuerpo = (
    <div className="u-estudio-chat">
      <ol className="u-estudio-chat-turnos" ref={lista} aria-live="polite" aria-label="Conversación" tabIndex={turnos.length ? 0 : undefined}>
        {turnos.length === 0 && <li className="u-suave u-chico">{p.ayuda}</li>}
        {turnos.map((t, i) => (
          <li key={i} className="u-estudio-chat-turno" data-autor={t.autor} data-error={t.error ? "si" : undefined}>
            {t.texto}
            {t.cambios && t.cambios.length > 0 && (
              <ul className="u-estudio-chat-cambios">
                {t.cambios.map((c, j) => (
                  <li key={j} className="u-estudio-chat-cambio">
                    {c}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {pensando && (
          <li className="u-estudio-chat-turno" data-autor="asistente">
            Haciéndolo…
          </li>
        )}
      </ol>
      {confirmar && !pensando && (
        <div className="u-nota" data-tono="ambar" role="group" aria-label="Confirmar antes de gastar">
          <div className="u-nota-texto">
            <strong className="u-estudio-chat-pregunta">{confirmar.pregunta}</strong>
            <span className="u-estudio-chat-detalle">{confirmar.detalle}</span>
            <span className="u-campos-pie">
              <button type="button" className="u-boton" data-tipo="primario" data-tamano="chico" onClick={() => void trabajar("Sí, hazlo", confirmar.hacer)} disabled={conVoz} data-patty="redes-chat-si">
                Sí, hacerla
              </button>
              <button
                type="button"
                className="u-boton"
                data-tamano="chico"
                disabled={conVoz}
                onClick={() => {
                  setConfirmar(null);
                  agregar({ autor: "corredor", texto: "No, mejor no" }, { autor: "asistente", texto: "Está bien, no la hice. No se gastó nada." });
                }}
              >
                No
              </button>
            </span>
          </div>
        </div>
      )}
      <div className="u-estudio-chat-pie">
        {!pensando && !confirmar && p.sugerencias.length > 0 && (
          <div className="u-estudio-chat-ideas" role="group" aria-label="Ideas para pedir">
            {p.sugerencias.map((s) => (
              <button key={s} type="button" className="u-boton" data-tamano="chico" onClick={() => enviar(s)} disabled={ocupado || conVoz}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="u-estudio-chat-caja"
          onSubmit={(e) => {
            e.preventDefault();
            enviar(texto);
          }}
        >
          <label className="u-oculto" htmlFor={idCaja}>
            Qué quieres cambiar
          </label>
          <textarea
            ref={caja}
            id={idCaja}
            className="u-entrada u-estudio-chat-entrada"
            value={texto}
            maxLength={MAX_PEDIDO}
            rows={1}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              enviar(texto);
            }}
            placeholder={voz.estado === "transcribiendo" ? "Pasando el audio a texto…" : voz.estado === "grabando" ? "Grabando… toca de nuevo para terminar" : "Dime qué cambio…"}
            disabled={ocupado || conVoz}
            data-patty="redes-chat-caja"
          />
          <button
            type="button"
            className="u-boton-icono"
            data-grabando={voz.estado === "grabando" ? "si" : undefined}
            onClick={() => (voz.estado === "grabando" ? voz.terminar() : void voz.empezar())}
            disabled={voz.estado !== "grabando" && (ocupado || conVoz)}
            aria-label={voz.estado === "grabando" ? "Terminar la nota de voz" : "Decirlo con una nota de voz"}
          >
            {voz.estado === "grabando" ? <span className="u-estudio-chat-parar" aria-hidden /> : <IconoMicrofono tamano={20} />}
          </button>
          <button type="submit" className="u-boton u-estudio-chat-enviar" data-tipo="primario" disabled={ocupado || conVoz || !texto.trim()} aria-label="Pedirlo" data-patty="redes-chat-enviar">
            <IconoEnviar tamano={18} />
          </button>
        </form>
        {p.apagado && <p className="u-campo-ayuda">{p.apagado}</p>}
      </div>
    </div>
  );

  if (pc)
    return (
      <Tarjeta titulo={titulo} accion={botonDeshacer || undefined} dataPatty="redes-chat-abrir">
        {cuerpo}
      </Tarjeta>
    );
  return (
    <>
      <button type="button" className="u-boton" data-tipo="suave" data-ancho="todo" onClick={() => setAbierta(true)} data-patty="redes-chat-abrir">
        <IconoAsistente tamano={19} />
        {titulo}
      </button>
      <Hoja abierta={aLaVista} alCerrar={() => setAbierta(false)} titulo={titulo} acciones={botonDeshacer || undefined}>
        {cuerpo}
      </Hoja>
    </>
  );
}
