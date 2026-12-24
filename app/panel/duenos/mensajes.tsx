"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { enlaceParaDueno } from "@/lib/panel/duenos";
import { porDueno, validarPreparados, type Preparados } from "@/lib/panel/duenos-guardado";
import { aQuien, type DuenoVista } from "@/lib/panel/duenos-lista";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { CANALES_MENSAJE, MAX_MENSAJE_DUENO, type CanalMensaje, type MensajeDueno } from "@/lib/panel/mensaje-dueno";
import { IconoAlerta, IconoAsistente } from "../iconos";
import { Nota } from "../ui/piezas";
import { crearMensajesDueno } from "./acciones";
import { useDuenos } from "./contexto";

// Los tres mensajes que Patty prepara para un dueño. El corredor los revisa, los cambia si quiere y los manda él: aquí solo se copian o
// se abre WhatsApp o el anuncio. Nada se envía solo ni se guarda en la base.

const CORTO: Record<CanalMensaje, string> = { whatsapp: "WhatsApp", formulario: "Encuentra24", seguimiento: "Otra vez" };

/** Lo preparado se queda: cerrar la ficha o recargar la página no pierde lo escrito ni gasta otra vez. */
const GUARDADOS = porDueno("mensajes", validarPreparados);
/** Los que Patty está preparando: cerrar la ficha y volver a abrirla los sigue esperando, sin pedirlos (ni gastar) otra vez. */
const EN_CAMINO = new Map<string, Promise<string | null>>();

/** Los pide y los guarda. Devuelve el motivo si no se pudo. */
function preparar(id: string): Promise<string | null> {
  const ya = EN_CAMINO.get(id);
  if (ya) return ya;
  const pedido = crearMensajesDueno(id)
    .then((r) => {
      if (!r.ok) return r.motivo;
      // Lo escrito mientras tanto también cuenta: se lee de lo guardado, no de cuando se tocó el botón.
      GUARDADOS.guardar(id, { mensajes: r.mensajes, antes: GUARDADOS.leer(id)?.mensajes ?? null, aviso: r.aviso });
      return null;
    })
    .finally(() => EN_CAMINO.delete(id));
  EN_CAMINO.set(id, pedido);
  return pedido;
}

export function MensajesDueno({ d, deUna }: { d: DuenoVista; /** Se pidió desde la lista: empieza sin otro toque. */ deUna: boolean }) {
  const { asistente } = useDuenos();
  const [p, setP] = useState<Preparados | null>(() => GUARDADOS.leer(d.id));
  const [canal, setCanal] = useState<CanalMensaje>(d.estado === "contactado" ? "seguimiento" : d.telefono ? "whatsapp" : "formulario");
  const [error, setError] = useState<{ texto: string; vieja?: boolean } | null>(null);
  const [ocupado, empezar] = useTransition();

  const guardar = (x: Preparados) => {
    GUARDADOS.guardar(d.id, x);
    setP(x);
  };
  const crear = () => {
    setError(null);
    empezar(async () => {
      try {
        const motivo = await preparar(d.id);
        if (motivo) setError({ texto: motivo });
        else setP(GUARDADOS.leer(d.id));
      } catch (e) {
        unstable_rethrow(e);
        setError(clasificarFalla(e) === "vieja" ? { texto: mensajeDeFalla("vieja"), vieja: true } : { texto: "No pude preparar los mensajes. Revisa tu conexión y vuelve a intentarlo." });
      }
    });
  };
  const pedido = useRef(false);
  useEffect(() => {
    if (pedido.current || !(EN_CAMINO.has(d.id) || (deUna && !GUARDADOS.leer(d.id)))) return;
    pedido.current = true;
    crear();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez, al abrir la ficha desde «que prepare el mensaje» o mientras se preparan.
  }, []);

  const mensaje = p?.mensajes.find((m) => m.canal === canal);
  return (
    <div className="u-duenos-mensajes" aria-busy={ocupado}>
      {!p && !ocupado && (
        <p className="u-suave">
          {asistente} prepara tres: para WhatsApp, para el formulario del anuncio y para escribirle otra vez. Los revisas y los mandas tú.
        </p>
      )}
      {ocupado && (
        <p className="u-suave" role="status">
          {asistente} está preparando los tres mensajes…
        </p>
      )}
      {error && (
        <Nota tono="ambar" Icono={IconoAlerta} rol="alert">
          {error.texto}
          {error.vieja && (
            <>
              {" "}
              <button type="button" className="u-enlace" onClick={() => window.location.reload()}>
                Recargar la página
              </button>
            </>
          )}
        </Nota>
      )}
      {p && (
        <>
          <div className="u-segmento" role="group" aria-label="Qué mensaje ver">
            {CANALES_MENSAJE.map((c) => (
              <button key={c.clave} type="button" className="u-segmento-opcion" aria-pressed={canal === c.clave} onClick={() => setCanal(c.clave)}>
                {CORTO[c.clave]}
              </button>
            ))}
          </div>
          {mensaje && (
            <Mensaje
              key={canal}
              d={d}
              m={mensaje}
              alCambiar={(texto) => guardar({ ...p, mensajes: p.mensajes.map((x) => (x.canal === canal ? { ...x, texto } : x)) })}
            />
          )}
          {p.aviso && <p className="u-suave u-chico">{p.aviso}</p>}
        </>
      )}
      <div className="u-duenos-mensajes-pie">
        <button type="button" className="u-boton" data-tipo={p ? undefined : "suave"} onClick={crear} disabled={ocupado} data-patty="duenos-mensaje">
          <IconoAsistente tamano={18} />
          {ocupado ? "Un momento…" : p ? "Otra versión" : `Crear mensaje con ${asistente}`}
        </button>
        {p?.antes && !ocupado && (
          <button type="button" className="u-enlace" onClick={() => guardar({ ...p, mensajes: p.antes!, antes: p.mensajes })}>
            Volver a la de antes
          </button>
        )}
      </div>
    </div>
  );
}

function Mensaje({ d, m, alCambiar }: { d: DuenoVista; m: MensajeDueno; alCambiar: (texto: string) => void }) {
  const { salioAEscribir } = useDuenos();
  const id = useId();
  const [copiado, setCopiado] = useState<"si" | "no" | null>(null);
  const canal = CANALES_MENSAJE.find((c) => c.clave === m.canal)!;
  const whatsapp = m.canal === "formulario" ? null : enlaceParaDueno(d.telefono, m.texto);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(m.texto);
      setCopiado("si");
    } catch {
      setCopiado("no");
    }
  };
  return (
    <div className="u-campo">
      <label htmlFor={id} className="u-campo-nombre">
        {canal.titulo}
      </label>
      <textarea
        id={id}
        className="u-entrada"
        rows={6}
        maxLength={MAX_MENSAJE_DUENO}
        value={m.texto}
        aria-describedby={`${id}-ayuda`}
        onChange={(e) => {
          setCopiado(null);
          alCambiar(e.target.value);
        }}
      />
      <p className="u-campo-ayuda" id={`${id}-ayuda`}>
        {canal.ayuda} Cámbialo como quieras: no se manda solo.
      </p>
      <div className="u-duenos-mensajes-pie">
        {whatsapp ? (
          <a className="u-boton" data-tipo="primario" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => salioAEscribir(d)}>
            Abrir WhatsApp
            <span className="u-oculto"> para escribirle {aQuien(d)}</span>
          </a>
        ) : (
          // Se copia y el enlace se abre solo: así ningún navegador lo toma por una ventana sin permiso.
          <a
            className="u-boton"
            data-tipo="primario"
            href={d.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              void copiar();
              salioAEscribir(d);
            }}
          >
            Copiar y abrir el anuncio
          </a>
        )}
        <button type="button" className="u-boton" onClick={() => void copiar()}>
          {copiado === "si" ? "Copiado" : "Copiar"}
        </button>
        <span className="u-suave u-chico" role="status">
          {copiado === "no" ? "No pude copiarlo: selecciónalo y cópialo a mano." : copiado === "si" ? <span className="u-oculto">Mensaje copiado</span> : ""}
        </span>
      </div>
    </div>
  );
}
