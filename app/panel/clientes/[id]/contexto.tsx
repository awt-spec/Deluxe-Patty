"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Etapa } from "@/lib/crm/perfil";
import type { Resultado } from "@/lib/panel/resultado";
import { Atendido } from "../../conversaciones/atendido";
import { MandarCasa } from "../../conversaciones/mandar-casa";
import { avisarFalla } from "../../ui/aviso-flotante";
import { Dialogo } from "../../ui/dialogo";
import { Hoja } from "../../ui/hoja";
import { useAccion } from "../../ui/usar-accion";
import { cambiarEtapa, deshacerCambio } from "../acciones";
import { Anotar } from "./anotar";
import type { Ficha } from "./armar";
import { CerrarVenta } from "./cerrar";
import { CompararCasas } from "./comparar";
import type { Vista } from "./opciones";
import type { ParaMandar } from "./para-mandar/route";
import { PerderCliente } from "./perder";
import { UnirClientes } from "./unir";
import { usePestanas } from "./usar-pestanas";
import { AnotarOferta, CorregirDatos, ElegirCasa } from "./ventanas";

// Lo que se puede hacer con el cliente desde cualquier parte de su ficha: abrir una ventana, moverlo de etapa, una acción suelta o ir a
// otra parte. Las ventanas se dibujan una sola vez, aquí.

/** "unir" deja elegir con cuál; "repetido" abre con el que se le parece. */
export type Ventana = "anotar" | "datos" | "cerrar" | "perder" | "unir" | "repetido" | "oferta" | "casa" | "comparar" | "atendido";
type Accion = (f: FormData) => Promise<Resultado>;

interface FichaViva extends Omit<ReturnType<typeof usePestanas>, "irA"> {
  /** Va a una parte de la ficha (`busca`, `historia`, `anotar`…), esté en la pestaña que esté. */
  irA: (ancla: string) => void;
  abrir: (cual: Ventana) => void;
  /** Cambiarlo de etapa. En Cerró pide en cuánto y en Perdido, por qué. */
  mover: (etapa: Etapa) => void;
  /** Una acción suelta, con su aviso y su Deshacer. El id del cliente ya va puesto. */
  hacer: (accion: Accion, datos?: Record<string, string>, opciones?: { alDeshacer?: Accion; alListo?: () => void }) => void;
  ocupado: boolean;
  /** Abre la ventana de mandarle una casa, con esa ya elegida. */
  mandar: (casa: string | null) => void;
  /** Mientras llega lo que esa ventana necesita: la casa que se tocó. */
  mandando: { casa: string | null } | null;
}

const Contexto = createContext<FichaViva | null>(null);

export function useFicha(): FichaViva {
  const ficha = use(Contexto);
  if (!ficha) throw new Error("useFicha va dentro de <FichaDeCliente>");
  return ficha;
}

/** Lo que tiene el foco al abrir una ventana. Si es una opción de un menú, el botón del menú: la opción ya no va a estar al cerrarla. */
function conElFoco(): HTMLElement | null {
  const e = document.activeElement;
  const suyo = e?.closest(".u-menu")?.querySelector("button") ?? e;
  return suyo instanceof HTMLElement ? suyo : null;
}

type DeLasVentanas = Pick<Ficha, "id" | "alias" | "nombre" | "telefono" | "telefonoBonito" | "email" | "etapa" | "chat" | "escribio" | "origen" | "asistente" | "porCancelar" | "repetido" | "perdida" | "comparables" | "recordatorio">;

export function FichaDeCliente({ f, ver, children }: { f: DeLasVentanas; ver: Vista; children: React.ReactNode }) {
  const { id, alias, etapa } = f;
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [duda, setDuda] = useState<{ texto: string; seguir: string; hacer: () => void } | null>(null);
  const desde = useRef<HTMLElement | null>(null);
  const abrir = useCallback((cual: Ventana) => {
    desde.current = conElFoco();
    setVentana(cual);
  }, []);
  const cerrar = useCallback(() => setVentana(null), []);
  const anotar = useCallback(() => abrir("anotar"), [abrir]);
  const pestanas = usePestanas(ver, anotar);

  const { hacer: correr, ocupado } = useAccion();
  const hacer = useCallback<FichaViva["hacer"]>((accion, datos, opciones) => correr(accion, { cliente: id, ...datos }, { alDeshacer: deshacerCambio, ...opciones }), [correr, id]);
  const pasar = useCallback(
    function pasar(a: Etapa, seguro = false) {
      hacer(
        async (datos) => {
          const r = await cambiarEtapa(datos);
          if (r.ok || !r.seguir) return r;
          // Regresarlo con una oferta puesta, o sacarlo de Cerró: primero se dice qué se pierde.
          setDuda({ texto: r.error, seguir: r.seguir, hacer: () => pasar(a, true) });
          return { ok: true };
        },
        { etapa: a, ...(seguro ? { seguro: "si" } : {}) },
      );
    },
    [hacer],
  );

  const [envio, setEnvio] = useState<{ datos: ParaMandar; casa: string | null; abierto: boolean } | null>(null);
  const [mandando, setMandando] = useState<FichaViva["mandando"]>(null);
  const pidiendo = useRef(false);
  const mandar = useCallback(
    async (casa: string | null) => {
      if (pidiendo.current) return;
      pidiendo.current = true;
      desde.current = conElFoco();
      setMandando({ casa });
      try {
        const r = await fetch(`/panel/clientes/${encodeURIComponent(id)}/para-mandar`, { cache: "no-store" });
        // Con la sesión vencida el servidor manda a la entrada: eso llega bien, pero no es lo que se pidió.
        if (!r.ok || r.redirected) throw new Error(String(r.status));
        setEnvio({ datos: (await r.json()) as ParaMandar, casa, abierto: true });
      } catch (e) {
        avisarFalla(e, "No pude traer tus casas. Revisa tu conexión y vuelve a intentarlo.");
      } finally {
        pidiendo.current = false;
        setMandando(null);
      }
    },
    [id],
  );

  const algoAbierto = !!ventana || !!duda || !!envio?.abierto;
  useEffect(() => {
    // Al cerrarse, una ventana devuelve el foco sola. Si salió de un menú o de un botón que se apagó, no tiene a dónde: se le dice.
    const foco = document.activeElement;
    if (!algoAbierto && (!foco || foco === document.body || foco.closest("dialog:not([open])"))) desde.current?.focus({ preventScroll: true });
  }, [algoAbierto]);

  const { ver: pestana, tel, cambiar, irA } = pestanas;
  const ficha = useMemo<FichaViva>(
    () => ({
      ver: pestana,
      tel,
      cambiar,
      irA,
      abrir,
      mover: (a) => {
        if (a === "cerrado" || a === "perdido") return abrir(a === "cerrado" ? "cerrar" : "perder");
        desde.current = conElFoco();
        if (a !== etapa) pasar(a);
      },
      hacer,
      ocupado,
      mandar,
      mandando,
    }),
    [pestana, tel, cambiar, irA, abrir, etapa, pasar, hacer, ocupado, mandar, mandando],
  );

  return (
    <Contexto value={ficha}>
      {children}

      <div className="u-cliente-ventanas">
        <Hoja abierta={ventana === "anotar"} alCerrar={cerrar} titulo={`¿Qué pasó con ${alias}?`}>
          <Anotar cliente={id} recordatorio={f.recordatorio} enHoja alListo={cerrar} />
        </Hoja>
        <CorregirDatos abierta={ventana === "datos"} alCerrar={cerrar} f={f} />
        <AnotarOferta abierta={ventana === "oferta"} alCerrar={cerrar} cliente={id} nombre={alias} />
        <ElegirCasa abierta={ventana === "casa"} alCerrar={cerrar} cliente={id} nombre={alias} />
        <CerrarVenta abierta={ventana === "cerrar"} alCerrar={cerrar} cliente={id} nombre={alias} despues={etapa === "cerrado" ? undefined : () => pasar("cerrado")} />
        <PerderCliente abierta={ventana === "perder"} alCerrar={cerrar} cliente={id} nombre={alias} perdido={f.perdida ? { motivo: f.perdida.motivo } : undefined} visitas={f.porCancelar} />
        <UnirClientes abierta={ventana === "unir" || ventana === "repetido"} alCerrar={cerrar} cliente={id} nombre={alias} otro={ventana === "repetido" ? f.repetido?.id : undefined} />
        <CompararCasas abierta={ventana === "comparar"} alCerrar={cerrar} casas={f.comparables} />
        {f.chat && <Atendido abierto={ventana === "atendido"} alCerrar={cerrar} conversacion={f.chat} cliente={{ nombre: f.nombre, telefono: f.telefono }} asistente={f.asistente} sigue="patty" />}
        {envio && (
          <MandarCasa
            abierto={envio.abierto}
            alCerrar={() => setEnvio((e) => e && { ...e, abierto: false })}
            casas={envio.datos.casas}
            ventana={envio.datos.ventana}
            cliente={{ id, nombre: f.nombre, telefono: f.telefono }}
            casa={envio.casa}
          />
        )}

        <Dialogo abierto={!!duda} alCerrar={() => setDuda(null)} titulo="Antes de cambiar la etapa">
          <p className="u-dialogo-texto">{duda?.texto}</p>
          <div className="u-dialogo-botones">
            <button type="button" className="u-boton" onClick={() => setDuda(null)}>
              Dejarlo como está
            </button>
            <button
              type="button"
              className="u-boton"
              data-tipo="primario"
              onClick={() => {
                duda?.hacer();
                setDuda(null);
              }}
            >
              {duda?.seguir}
            </button>
          </div>
        </Dialogo>
      </div>
    </Contexto>
  );
}
