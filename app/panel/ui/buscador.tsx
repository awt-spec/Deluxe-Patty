"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { ACCIONES, buscarEnPanel, FICHAS_A_LA_VISTA, fichasGuardadas, pantallas, sumarFicha, ultimasFichas, type Entrada, type TipoHallazgo } from "@/lib/panel/buscador";
import { abrirPatty } from "../abrir-patty";
import { indiceDelPanel } from "../buscador-acciones";
import {
  IconoAgenda,
  IconoAgregar,
  IconoAjustes,
  IconoAnuncio,
  IconoAsistente,
  IconoBuscar,
  IconoCasa,
  IconoCerrar,
  IconoChats,
  IconoFlecha,
  IconoIdea,
  IconoInicio,
  IconoLlave,
  IconoMegafono,
  IconoPersonas,
  IconoProbar,
  IconoResumen,
} from "../iconos";
import { CajaIcono, Tecla, type Icono, type Tono } from "./piezas";

const ICONO: Record<Exclude<TipoHallazgo, "pantalla">, { Icono: Icono; tono: Tono }> = {
  accion: { Icono: IconoAgregar, tono: "verde" },
  cliente: { Icono: IconoPersonas, tono: "azul" },
  casa: { Icono: IconoCasa, tono: "verde" },
  visita: { Icono: IconoAgenda, tono: "morado" },
  dueno: { Icono: IconoLlave, tono: "ambar" },
};

/** Cada pantalla con el ícono de su sección en el menú (gana el primero que coincide). */
const ICONO_PANTALLA: [string, Icono][] = [
  ["/panel/revisar?ver=casas", IconoCasa],
  ["/panel/revisar", IconoChats],
  ["/panel/conversaciones", IconoChats],
  ["/panel/agenda", IconoAgenda],
  ["/panel/clientes", IconoPersonas],
  ["/panel/propiedades", IconoCasa],
  ["/panel/duenos", IconoLlave],
  ["/panel/anuncios", IconoAnuncio],
  ["/panel/redes", IconoMegafono],
  ["/panel/negocio", IconoResumen],
  ["/panel/cerebro", IconoIdea],
  ["/panel/probar", IconoProbar],
  ["/panel/patty", IconoAsistente],
  ["/panel/ajustes", IconoAjustes],
  ["/panel/empezar", IconoAjustes],
];
const iconoDe = (e: Entrada): { Icono: Icono; tono: Tono } =>
  e.tipo === "pantalla" ? { Icono: ICONO_PANTALLA.find(([r]) => e.href.startsWith(r))?.[1] ?? IconoInicio, tono: "gris" } : ICONO[e.tipo];

/** Lo que trajo el servidor se usa de una vez y se refresca por detrás si ya tiene medio minuto. */
let guardado: { corredor: string; en: number; entradas: Entrada[] } | null = null;
const FRESCO_MS = 30_000;

const claveDe = (e: Entrada) => `${e.tipo}-${e.id}`;
const PREGUNTAR = "preguntar";

/** Las fichas que se abrieron en este aparato, por corredor. */
const claveFichas = (corredor: string) => `panel-ultimas:${corredor}`;
const leerFichas = (corredor: string) => leerAlmacen(almacenLocal(), claveFichas(corredor), fichasGuardadas) ?? [];

/** Buscador general: se abre con la barra de arriba, la lupa del teléfono o Ctrl/⌘+K (evento "abrir-buscador"). */
export function Buscador({ asistente, corredor }: { asistente: string; corredor: string }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const ruta = usePathname();
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [indice, setIndice] = useState<Entrada[] | null>(null);
  const [falla, setFalla] = useState(false);
  /** La elegida con las flechas o el cursor; sin elegir, la primera. Por su clave: la lista crece al llegar los clientes. */
  const [activa, setActiva] = useState<string | null>(null);
  const [fichas, setFichas] = useState<string[]>([]);

  useEffect(() => {
    const antes = leerFichas(corredor);
    const ahora = sumarFicha(antes, ruta);
    if (ahora === antes) return;
    try {
      almacenLocal()?.setItem(claveFichas(corredor), JSON.stringify(ahora));
    } catch {
      // Almacén lleno o bloqueado: el buscador abre sin lo último, y ya.
    }
  }, [corredor, ruta]);

  const cargar = useCallback(async () => {
    const util = guardado?.corredor === corredor ? guardado : null;
    if (util) setIndice(util.entradas);
    if (util && Date.now() - util.en < FRESCO_MS) return;
    setFalla(false);
    try {
      const r = await indiceDelPanel();
      if (!r.ok) return setFalla(!util);
      guardado = { corredor, en: Date.now(), entradas: r.entradas };
      setIndice(r.entradas);
    } catch {
      // Sin conexión: se busca con lo que ya había; si no había nada, se dice.
      setFalla(!util);
    }
  }, [corredor]);

  useEffect(() => {
    const abrir = (e: Event) => {
      setQ(typeof (e as CustomEvent).detail === "string" ? ((e as CustomEvent).detail as string) : "");
      setActiva(null);
      setFichas(leerFichas(corredor));
      setAbierto(true);
      void cargar();
    };
    window.addEventListener("abrir-buscador", abrir);
    return () => window.removeEventListener("abrir-buscador", abrir);
  }, [cargar, corredor]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const fijas = useMemo(() => pantallas(asistente), [asistente]);
  const grupos = useMemo(() => {
    if (q.trim()) return buscarEnPanel([...(indice ?? []), ...ACCIONES, ...fijas], q);
    const ultimas = ultimasFichas(fichas, indice ?? [], ruta);
    return [
      ...(ultimas.length ? [{ tipo: "ultimas" as const, nombre: "Lo último que abriste", total: ultimas.length, entradas: ultimas }] : []),
      { tipo: "accion" as const, nombre: "Hacer", total: ACCIONES.length, entradas: ACCIONES },
      { tipo: "pantalla" as const, nombre: "Ir a", total: fijas.length, entradas: fijas },
    ];
  }, [q, indice, fijas, fichas, ruta]);
  const planas = useMemo(() => grupos.flatMap((g) => g.entradas), [grupos]);
  /** Todavía no llega la lista: lo que hay a la vista son solo pantallas, y Enter abriría otra cosa. */
  const buscando = !!q.trim() && !indice && !falla;
  const pregunta = q.trim().length >= 2 ? q.trim() : null;
  const claves = [...planas.map(claveDe), ...(pregunta ? [PREGUNTAR] : [])];
  const total = claves.length;
  const cual = Math.max(0, activa === null ? 0 : claves.indexOf(activa));
  /** Lo último que se abrió necesita la lista: mientras llega se le guarda el lugar, para que nada se corra al tocarlo. */
  const porLlegar = q.trim() || indice || falla ? 0 : Math.min(FICHAS_A_LA_VISTA, fichas.filter((f) => f !== ruta).length);

  const cerrar = () => setAbierto(false);
  const preguntar = () => {
    cerrar();
    abrirPatty(pregunta ?? undefined);
  };
  const mover = (a: number) => {
    const n = (a + total) % Math.max(1, total);
    setActiva(claves[n] ?? null);
    lista.current?.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <dialog
      ref={dialogo}
      className="u-buscador"
      aria-label="Buscar en el panel"
      onClose={cerrar}
      onClick={(e) => {
        if (e.target === dialogo.current) cerrar();
      }}
    >
      <div className="u-buscador-cabeza">
        <IconoBuscar tamano={20} />
        <input
          className="u-buscador-campo"
          type="search"
          role="combobox"
          aria-expanded
          aria-controls={`${id}-lista`}
          aria-activedescendant={total ? `${id}-${cual}` : undefined}
          aria-label="Buscar clientes, casas, visitas o pantallas"
          placeholder="Un cliente, una casa, una visita…"
          autoComplete="off"
          autoFocus
          maxLength={120}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActiva(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              // Un campo de búsqueda usa el primer Escape para borrar lo escrito: aquí cierra a la primera.
              e.preventDefault();
              cerrar();
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              mover(cual + (e.key === "ArrowDown" ? 1 : -1));
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              const elegida = planas[cual];
              if (buscando) return;
              if (elegida) {
                cerrar();
                router.push(elegida.href);
              } else if (pregunta) preguntar();
            }
          }}
        />
        <button type="button" className="u-boton-icono" onClick={cerrar} aria-label="Cerrar el buscador">
          <IconoCerrar tamano={20} />
        </button>
      </div>
      <div className="u-buscador-lista" id={`${id}-lista`} role="listbox" aria-label="Resultados" ref={lista}>
        {falla && <p className="u-buscador-aviso">No pude traer tus clientes y casas. Revisa tu conexión y vuelve a abrir el buscador.</p>}
        {buscando && <p className="u-buscador-aviso">Buscando…</p>}
        {!!q.trim() && indice && planas.length === 0 && <p className="u-buscador-aviso">No encontré nada con «{q.trim()}».</p>}
        {porLlegar > 0 && (
          <div className="u-buscador-grupo" aria-hidden>
            <p className="u-buscador-titulo">Lo último que abriste</p>
            {Array.from({ length: porLlegar }, (_, i) => (
              <span key={i} className="u-buscador-opcion">
                <span className="u-hueso u-buscador-hueso" />
              </span>
            ))}
          </div>
        )}
        {grupos.map((g) => (
          <div key={g.tipo} className="u-buscador-grupo" role="group" aria-label={g.nombre}>
            <p className="u-buscador-titulo" aria-hidden>
              {g.nombre}
              {g.total > g.entradas.length && !!q.trim() && <span className="u-suave"> {g.entradas.length} de {g.total}</span>}
            </p>
            {g.entradas.map((e) => {
              const n = planas.indexOf(e);
              const { Icono, tono } = iconoDe(e);
              return (
                <Link
                  key={claveDe(e)}
                  id={`${id}-${n}`}
                  href={e.href}
                  role="option"
                  aria-selected={n === cual}
                  data-n={n}
                  tabIndex={-1}
                  className="u-buscador-opcion"
                  onClick={cerrar}
                  onPointerMove={() => n !== cual && setActiva(claveDe(e))}
                >
                  <CajaIcono Icono={Icono} tono={tono} />
                  <span className="u-fila-texto">
                    <span className="u-fila-titulo">{e.titulo}</span>
                    {e.detalle && <span className="u-fila-detalle">{e.detalle}</span>}
                  </span>
                  <IconoFlecha tamano={16} />
                </Link>
              );
            })}
          </div>
        ))}
        {pregunta && (
          <button
            type="button"
            id={`${id}-${planas.length}`}
            role="option"
            aria-selected={cual === planas.length}
            data-n={planas.length}
            tabIndex={-1}
            className="u-buscador-opcion"
            onClick={preguntar}
            onPointerMove={() => cual !== planas.length && setActiva(PREGUNTAR)}
          >
            <CajaIcono Icono={IconoAsistente} tono="verde" />
            <span className="u-fila-texto">
              <span className="u-fila-titulo">Preguntarle a {asistente}</span>
              <span className="u-fila-detalle">«{pregunta}»</span>
            </span>
            <IconoFlecha tamano={16} />
          </button>
        )}
      </div>
      <p className="u-buscador-pie">
        <span className="u-buscador-tecla">
          <Tecla>↑</Tecla> <Tecla>↓</Tecla> moverte
        </span>
        <span className="u-buscador-tecla">
          <Tecla>Enter</Tecla> abrir
        </span>
        <span className="u-buscador-tecla">
          <Tecla>Esc</Tecla> cerrar
        </span>
      </p>
    </dialog>
  );
}
