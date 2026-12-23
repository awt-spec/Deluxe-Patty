"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { almacenSesion, esObjeto, esTexto, leerAlmacen } from "@/lib/panel/almacen";
import { nombreEtapa, type EtapaDueno } from "@/lib/panel/duenos";
import { aQuien, DIAS_SIN_MOVIMIENTO, seLePregunta, SIN_TITULO, type DuenoVista } from "@/lib/panel/duenos-lista";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { avisar } from "../ui/aviso-flotante";
import { Dialogo } from "../ui/dialogo";
import { descartarDueno, deshacerDueno, esCorredor, moverDueno, pasarAMisCasas } from "./acciones";
import { Descartar } from "./descartar";
import { escribirOtraVez } from "./ficha-acciones";
import type { MarcaTarjeta } from "./fotos";

// Lo que se puede hacer con un dueño, igual desde la lista, el tablero, «A quién hablarle hoy» y su ficha: el cambio se ve al
// momento, la pantalla no se mueve y todo se puede deshacer. Cada acción manda la etapa que se está viendo, para no pisar lo
// que se hizo en otra pestaña.

type Accion = (f: FormData) => Promise<Resultado>;
interface Pedido {
  d: DuenoVista;
  accion: Accion;
  datos?: Record<string, string>;
  /** La etapa en que va a quedar: se ve ya, sin esperar al servidor. */
  queda?: DuenoVista["estado"];
  alListo?: () => void;
}

export interface ContextoDuenos {
  duenos: DuenoVista[];
  /** Cuándo se armó la pantalla en el servidor: los «hace 3 días» se cuentan desde ahí. */
  ahora: number;
  zona: string;
  asistente: string;
  marca: MarcaTarjeta;
  /** De quiénes se está guardando algo: solo sus botones esperan. */
  guardando: readonly string[];
  abrir: (id: string) => void;
  mover: (d: DuenoVista, estado: EtapaDueno) => void;
  pasar: (d: DuenoVista) => void;
  corredor: (d: DuenoVista) => void;
  descartar: (d: DuenoVista) => void;
  /** Se tocó un enlace para escribirle: al volver se pregunta si le escribió. */
  salioAEscribir: (d: DuenoVista) => void;
}

const Contexto = createContext<ContextoDuenos | null>(null);

export function useDuenos(): ContextoDuenos {
  const c = use(Contexto);
  if (!c) throw new Error("useDuenos va dentro de ProveedorDuenos");
  return c;
}

const NADIE: readonly string[] = [];
/** Quedan pendientes 2 horas y solo en esta pestaña: el teléfono puede recargar la página al volver de WhatsApp. */
const CLAVE = "duenos:escribiendo";
const VIGE_MS = 2 * 60 * 60_000;
type Pendiente = { id: string; estado: string; en: number };
const leerPendiente = () =>
  leerAlmacen<Pendiente>(almacenSesion(), CLAVE, (v) =>
    esObjeto(v) && esTexto(v.id) && esTexto(v.estado) && typeof v.en === "number" && Date.now() - v.en < VIGE_MS ? { id: v.id, estado: v.estado, en: v.en } : null,
  );
function guardarPendiente(p: Pendiente | null) {
  try {
    if (p) almacenSesion()?.setItem(CLAVE, JSON.stringify(p));
    else almacenSesion()?.removeItem(CLAVE);
  } catch {
    // Sin almacén (modo privado, lleno) solo se pierde la pregunta al recargar.
  }
}

export function ProveedorDuenos({
  duenos: delServidor,
  ahora,
  zona,
  asistente,
  marca,
  abrir,
  cerrar,
  children,
}: {
  duenos: DuenoVista[];
  ahora: number;
  zona: string;
  asistente: string;
  marca: MarcaTarjeta;
  abrir: (id: string) => void;
  /** Cierra la ficha si está abierta. */
  cerrar: () => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [duenos, adelantar] = useOptimistic(delServidor, (lista, cambio: { id: string; estado: DuenoVista["estado"] }) =>
    lista.map((d) => (d.id === cambio.id ? { ...d, estado: cambio.estado, estadoAt: new Date().toISOString() } : d)),
  );
  const [guardando, marcar] = useOptimistic(NADIE, (lista, id: string) => [...lista, id]);
  const [, empezar] = useTransition();
  const corriendo = useRef(new Set<string>());
  const [duda, setDuda] = useState<{ texto: string; boton: string; igual: Pedido } | null>(null);
  const [descartando, setDescartando] = useState<DuenoVista | null>(null);
  const [pregunta, setPregunta] = useState<DuenoVista | null>(null);

  const hacer = useCallback(
    (pedido: Pedido) => {
      const { d, accion, datos = {}, queda, alListo } = pedido;
      if (corriendo.current.has(d.id)) return;
      if (navigator.onLine === false) return avisar({ texto: "No hay conexión. Vuelve a intentarlo.", tono: "mal" });
      corriendo.current.add(d.id);
      empezar(async () => {
        marcar(d.id);
        if (queda) adelantar({ id: d.id, estado: queda });
        try {
          const r = await accion(aFormulario({ lead: d.id, desde: d.estado, ...datos }));
          if (!r.ok) {
            // Una duda se contesta; un error solo se dice.
            if (r.seguir) setDuda({ texto: r.error, boton: r.seguir, igual: { ...pedido, datos: { ...datos, seguro: "si" } } });
            else avisar({ texto: r.error, tono: "mal" });
            return;
          }
          alListo?.();
          const vuelta = r.deshacer;
          if (r.aviso) avisar({ texto: r.aviso, deshacer: vuelta && (() => deshacerDueno(aFormulario(vuelta))) });
          if (r.ir) router.push(r.ir);
        } catch (e) {
          // Una redirección o la sesión vencida siguen su camino.
          unstable_rethrow(e);
          avisar({ texto: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.", tono: "mal" });
        } finally {
          corriendo.current.delete(d.id);
        }
      });
    },
    [adelantar, marcar, router],
  );

  const mover = useCallback((d: DuenoVista, estado: EtapaDueno) => hacer({ d, accion: moverDueno, datos: { estado }, queda: estado }), [hacer]);
  const pasar = useCallback((d: DuenoVista) => hacer({ d, accion: pasarAMisCasas }), [hacer]);
  const corredor = useCallback((d: DuenoVista) => hacer({ d, accion: esCorredor, queda: "descartado", alListo: cerrar }), [hacer, cerrar]);

  // «¿Le escribiste?»: al volver a esta pestaña después de abrir WhatsApp o el anuncio, y solo donde cambia algo.
  const lista = useRef(duenos);
  useEffect(() => {
    lista.current = duenos;
  }, [duenos]);
  const salioAEscribir = useCallback((d: DuenoVista) => {
    if (seLePregunta(d.estado)) guardarPendiente({ id: d.id, estado: d.estado, en: Date.now() });
  }, []);
  useEffect(() => {
    // Al cargar también: el teléfono pudo haber cerrado la página mientras estaba en WhatsApp.
    let salio = true;
    const alVolver = () => {
      if (document.visibilityState !== "visible") {
        salio = true;
        return;
      }
      if (!salio) return;
      salio = false;
      const p = leerPendiente();
      if (!p) return;
      guardarPendiente(null);
      const d = lista.current.find((x) => x.id === p.id);
      if (d && d.estado === p.estado) setPregunta(d);
    };
    const alSalir = () => {
      salio = true;
    };
    const primera = setTimeout(alVolver, 0);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    window.addEventListener("blur", alSalir);
    return () => {
      clearTimeout(primera);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("blur", alSalir);
    };
  }, []);
  const yaLeEscribi = (d: DuenoVista) => {
    setPregunta(null);
    if (d.estado === "contactado") hacer({ d, accion: escribirOtraVez, queda: "contactado" });
    else mover(d, "contactado");
  };

  return (
    <Contexto value={{ duenos, ahora, zona, asistente, marca, guardando, abrir, mover, pasar, corredor, descartar: setDescartando, salioAEscribir }}>
      {children}

      <Dialogo abierto={!!pregunta} alCerrar={() => setPregunta(null)} titulo={pregunta ? `¿Le escribiste ${aQuien(pregunta)}?` : ""}>
        <p className="u-dialogo-texto">
          {pregunta?.estado === "contactado"
            ? "Los días sin respuesta se cuentan otra vez desde hoy."
            : `Pasa a «${nombreEtapa("contactado")}» y, si en ${DIAS_SIN_MOVIMIENTO} días no contesta, vuelve a salir en «A quién hablarle hoy».`}
        </p>
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={() => setPregunta(null)}>
            Todavía no
          </button>
          <button type="button" className="u-boton" data-tipo="primario" onClick={() => pregunta && yaLeEscribi(pregunta)}>
            Sí, ya le escribí
          </button>
        </div>
      </Dialogo>

      <Dialogo abierto={!!duda} alCerrar={() => setDuda(null)} titulo={duda ? duda.igual.d.titulo?.trim() || SIN_TITULO : ""}>
        <p className="u-dialogo-texto">{duda?.texto}</p>
        <div className="u-dialogo-botones">
          <button
            type="button"
            className="u-boton"
            onClick={() => {
              setDuda(null);
              if (duda) hacer(duda.igual);
            }}
          >
            {duda?.boton}
          </button>
          {duda && !duda.igual.d.propiedadId && (
            <button
              type="button"
              className="u-boton"
              data-tipo="primario"
              onClick={() => {
                setDuda(null);
                pasar(duda.igual.d);
              }}
            >
              Pasarla a Mis casas
            </button>
          )}
        </div>
      </Dialogo>

      <Dialogo abierto={!!descartando} alCerrar={() => setDescartando(null)} titulo="¿Por qué no es para ti?">
        {descartando && (
          <Descartar
            d={descartando}
            accion={descartarDueno}
            alDeshacer={deshacerDueno}
            alListo={() => {
              setDescartando(null);
              cerrar();
            }}
          />
        )}
      </Dialogo>
    </Contexto>
  );
}
