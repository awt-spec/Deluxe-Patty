"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { createContext, use, useEffect, useRef } from "react";
import { subtextoEnergia, textoEnergia, type EstadoEnergia } from "@/lib/ia/energia";
import { fraseProxima, fraseUltima } from "@/lib/panel/duenos-busqueda";
import { accionHero, avanceBusqueda, encabezadoHero, pasosHero, type AccionHero, type PasoHero } from "@/lib/panel/extension-hero";
import { dondeInstalar, estadoExtension, textoBusqueda, textoRestante, type DelServidor, type EstadoExtension, type Lugar, type OrdenBusqueda } from "@/lib/panel/extension-instalar";
import { hora } from "@/lib/panel/formato-panel";
import { IconoAlerta, IconoBateria, IconoCheck, IconoFlecha, IconoInfo, IconoReloj } from "../iconos";
import { BotonEnviar } from "../boton-enviar";
import { Formulario } from "../ui/formulario";
import { Chip, Nota, Tarjeta } from "../ui/piezas";
import { desconectarExtension } from "./acciones";
import { useBusquedaEnVivo, type BusquedaViva } from "./busqueda-en-vivo";
import { useEntorno, useExtension } from "./extension/usar-extension";

// La extensión de Chrome que busca los dueños: el botón de la cabecera y cómo va, en una línea. Se vuelve una tarjeta solo si le
// falta algo o si hay una búsqueda corriendo. Junta lo que sabe el servidor (conectada, última búsqueda) con lo que ve la página en
// este navegador (instalada, versión, si busca sola cada semana). Las reglas están en lib/panel/extension-hero.ts.

const RUTA = "/panel/duenos/extension";

/** Cuándo terminó la última búsqueda (`null`: nunca; `undefined`: no se pudo leer) y cuántos dueños trajo. */
export interface UltimaBusqueda {
  en: string | null | undefined;
  duenos: number;
}

interface Buscador {
  asistente: string;
  demo: boolean;
  /** Dónde se mira el panel; null en el primer dibujo, que hace el servidor. */
  lugar: Lugar | null;
  estado: EstadoExtension;
  accion: AccionHero;
  cabeza: ReturnType<typeof encabezadoHero>;
  pasos: PasoHero[];
  /** Conectada, aunque aquí no se vea o le falte la versión nueva. */
  conectada: boolean;
  /** No se pudo leer si está conectada y aquí no se ve (o todavía no se sabe si se ve). */
  sinLeer: boolean;
  semanal: boolean | null;
  aviso: { texto: string; error: boolean } | null;
  busqueda: BusquedaViva;
  conectar: () => void;
}

const Contexto = createContext<Buscador | null>(null);
function useBuscador(): Buscador {
  const b = use(Contexto);
  if (!b) throw new Error("useBuscador va dentro de ProveedorBuscador");
  return b;
}

export function ProveedorBuscador({
  servidor,
  version,
  demo,
  corredor,
  asistente,
  children,
}: {
  servidor: DelServidor;
  version: string;
  demo: boolean;
  corredor: string;
  asistente: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const entorno = useEntorno();
  const lugar = entorno ? dondeInstalar(entorno) : null;
  // Chrome mete la extensión al cargar la página: si se llegó navegando con la orden de buscar, se carga otra vez para que entre.
  const pideBuscar = useSearchParams().get("buscar") === "1";
  const ext = useExtension({ servidor, version, demo, corredor, autoconectar: false, recargarSiNoSeVe: pideBuscar && !demo && (lugar === null || lugar === "aqui") });
  // En el teléfono, en otro navegador o en el primer dibujo no hay extensión que mirar: vale lo del servidor.
  const aqui = lugar === "aqui" ? ext : null;
  const estado = aqui ? aqui.estado : estadoExtension({ estado: "no_se_sabe" }, servidor, version);
  const conectando = aqui?.conexion.fase === "conectando";
  const vista = !!aqui?.vista;
  const busqueda = useBusquedaEnVivo(!demo && vista && estado.tipo === "conectada");
  const enCurso = busqueda.enCurso && !!busqueda.estado;
  const accion = accionHero({ demo, lugar, estado, conectando, enCurso, version, vista });

  // «Buscar dueños ahora» desde el chat de Patty llega como ?buscar=1: en cuanto la extensión está lista, arranca una sola vez
  // (igual que tocar el botón) y el parámetro se quita para que «Atrás» o recargar no la repitan.
  const pedidaDesdePatty = useRef(false);
  useEffect(() => {
    if (pedidaDesdePatty.current || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("buscar") !== "1") return;
    if (accion.tipo !== "buscar" || busqueda.ocupado) return;
    pedidaDesdePatty.current = true;
    url.searchParams.delete("buscar");
    window.history.replaceState(null, "", url.toString());
    void busqueda.ordenar("buscar");
  }, [accion.tipo, busqueda]);

  // Al terminar una búsqueda, los dueños nuevos salen solos en la lista.
  const corria = useRef(false);
  useEffect(() => {
    if (corria.current && !enCurso) router.refresh();
    corria.current = enCurso;
  }, [enCurso, router]);

  const semanal = aqui?.semanal ?? null;
  const mensaje = aqui?.conexion.fase === "error" ? aqui.conexion.mensaje : null;
  const valor: Buscador = {
    asistente,
    demo,
    lugar,
    estado,
    accion,
    cabeza: encabezadoHero({ estado, demo, conectando, enCurso, lugar, asistente, version }),
    // Sin instalar no hay versión que revisar: instalarla ya trae la última.
    pasos: pasosHero({ estado, version, semanal, vista }).filter((x) => x.clave !== "al_dia" || estado.tipo !== "no_instalada"),
    conectada: estado.tipo === "conectada" || estado.tipo === "vieja" || (estado.tipo === "nueva_version" && estado.conectada) || (estado.tipo === "buscando" && servidor.conectada === true),
    sinLeer: !demo && (estado.tipo === "sin_leer" || (estado.tipo === "buscando" && servidor.conectada === undefined)),
    semanal,
    aviso: mensaje ? { texto: mensaje, error: true } : busqueda.resultado,
    busqueda,
    conectar: () => void ext.conectar(),
  };
  return <Contexto value={valor}>{children}</Contexto>;
}

/** LA acción que sigue con la extensión: instalarla, actualizarla, conectarla o buscar. */
export function BotonBuscador({ tipo = "primario" }: { tipo?: "primario" | "suave" }) {
  const { accion, estado, conectada, sinLeer, busqueda, conectar } = useBuscador();
  const forma = { className: "u-boton", "data-tipo": tipo };
  switch (accion.tipo) {
    case "ninguna":
      // Mientras se mira si la extensión está en este Chrome, el botón guarda su lugar.
      return estado.tipo === "buscando" ? (
        <button type="button" {...forma} disabled>
          {conectada || sinLeer ? "Buscar dueños ahora" : "Instalar la extensión"}
        </button>
      ) : null;
    case "conectar":
      return (
        <button type="button" {...forma} onClick={conectar} data-patty="duenos-extension">
          {accion.texto}
        </button>
      );
    case "buscar":
      return (
        <button type="button" {...forma} onClick={() => void busqueda.ordenar("buscar")} disabled={!!busqueda.ocupado} data-patty="duenos-buscar-ahora">
          {busqueda.ocupado ? "Abriendo Encuentra24…" : accion.texto}
        </button>
      );
    case "reintentar":
      // La página entera, no solo sus datos: así también vuelve a mirar si la extensión está en este Chrome.
      return (
        <button type="button" className="u-boton" onClick={() => window.location.reload()} data-patty="duenos-extension">
          {accion.texto}
        </button>
      );
    case "abrir_e24":
      // Conectada, pero se llegó aquí navegando y Chrome no la metió en esta página: cargarla entera la mete y arranca la búsqueda.
      return (
        <a {...forma} href="/panel/duenos?buscar=1" data-patty="duenos-buscar-ahora">
          Buscar dueños ahora
        </a>
      );
    default:
      // Enlace normal, no de Next: la pantalla de instalación también tiene que cargarse entera.
      return (
        <a {...forma} href={RUTA} data-patty="duenos-extension">
          {accion.texto}
        </a>
      );
  }
}

/** Cómo va la búsqueda. En el primer dibujo no se sabe dónde se mira: la tarjeta es para la computadora y la línea para el teléfono. */
export function EstadoBuscador({ ultima, energia, ahora, zona }: { ultima: UltimaBusqueda; energia: EstadoEnergia | null; ahora: number; zona: string }) {
  const { demo, lugar, estado, busqueda, conectada, sinLeer } = useBuscador();
  if (busqueda.enCurso && busqueda.estado) return <EnVivo zona={zona} />;
  const lista = demo || sinLeer || estado.tipo === "conectada" || (estado.tipo === "buscando" && conectada);
  const linea = <Linea ultima={ultima} energia={energia} ahora={ahora} zona={zona} />;
  if (lista || (lugar !== null && lugar !== "aqui")) return linea;
  return lugar === "aqui" ? (
    <Falta />
  ) : (
    <>
      <Falta className="u-solo-pc" />
      <div className="u-solo-tel">{linea}</div>
    </>
  );
}

function Linea({ ultima, energia, ahora, zona }: { ultima: UltimaBusqueda; energia: EstadoEnergia | null; ahora: number; zona: string }) {
  const { demo, conectada, sinLeer, semanal, cabeza, asistente, aviso, accion } = useBuscador();
  const partes = [
    ...(conectada || demo || ultima.en ? [fraseUltima(ultima.en, ultima.duenos, ahora, zona)] : []),
    demo
      ? "en la demo no se conecta de verdad"
      : conectada
        ? fraseProxima({ ultima: ultima.en, ahora, conectada, semanal, zona })
        : sinLeer
          ? "si ya tenías la extensión, sigue instalada"
          : `se instala en Chrome de tu computadora, y ${asistente} busca sola cada semana`,
  ];
  return (
    <section className="u-duenos-linea" aria-label="Cómo va la búsqueda de dueños" data-patty="extension-estado">
      <p className="u-duenos-linea-texto">
        <Chip tono={conectada && !demo ? "verde" : "gris"} punto>
          {demo || !conectada ? cabeza.palabra : "Conectada"}
        </Chip>
        <span>{partes.join(" · ")}</span>
      </p>
      {!demo && energia && energia.nivel !== "sin_tope" && (
        <span className="u-duenos-energia" data-nivel={energia.nivel}>
          <IconoBateria pct={energia.nivel === "agotado" ? 0 : energia.restante} tamano={22} />
          {energia.nivel === "bien" ? textoEnergia(energia, asistente) : subtextoEnergia(energia, asistente)}
        </span>
      )}
      <span className="u-duenos-linea-botones">
        {accion.tipo !== "ninguna" && (
          <span className="u-solo-tel">
            <BotonBuscador tipo="suave" />
          </span>
        )}
        {(conectada || sinLeer) && !demo && (
          <a href={RUTA} className="u-enlace" data-patty="duenos-extension">
            Ver la instalación
          </a>
        )}
        {conectada && !demo && <Desconectar />}
      </span>
      {aviso && <Aviso />}
    </section>
  );
}

function Desconectar() {
  return (
    <Formulario
      accion={desconectarExtension}
      confirmar={{
        titulo: "¿Desconectar la extensión?",
        texto: "Deja de buscar dueños hasta que la conectes otra vez. Los que ya encontró se quedan.",
        boton: "Desconectar",
        tono: "peligro",
      }}
    >
      <BotonEnviar texto="Desconectar" pendiente="Desconectando…" tipo="liso" chico dataPatty="duenos-desconectar" />
    </Formulario>
  );
}

function Aviso() {
  const { aviso } = useBuscador();
  return (
    aviso && (
      <div className="u-duenos-buscador-aviso">
        <Nota tono={aviso.error ? "rojo" : "verde"} Icono={aviso.error ? IconoAlerta : IconoCheck} rol="status">
          {aviso.texto}
        </Nota>
      </div>
    )
  );
}

/** Le falta algo: qué es y cuáles pasos ya están. El botón que lo resuelve está arriba, en la cabecera. */
function Falta({ className }: { className?: string }) {
  const { cabeza, pasos, accion, aviso, conectada } = useBuscador();
  return (
    <Tarjeta
      className={className}
      titulo={cabeza.titulo}
      apoyo={cabeza.detalle}
      dataPatty="extension-estado"
      accion={
        <span className="u-duenos-linea-botones">
          {(accion.tipo === "conectar" || accion.tipo === "ninguna") && (
            <a href={RUTA} className="u-enlace">
              Hazlo paso a paso <IconoFlecha tamano={15} />
            </a>
          )}
          {conectada && <Desconectar />}
        </span>
      }
    >
      <ul className="u-duenos-pasos" aria-label="Cómo está la extensión">
        {pasos.map((x) => (
          <li key={x.clave} className="u-duenos-paso" data-marca={x.marca}>
            {x.marca === "ok" ? <IconoCheck tamano={16} /> : x.marca === "falta" ? <IconoAlerta tamano={16} /> : <IconoInfo tamano={16} />}
            {x.texto}
          </li>
        ))}
      </ul>
      {aviso && <Aviso />}
    </Tarjeta>
  );
}

// --- La búsqueda en vivo ----------------------------------------------------------------------------------------------

const FASE = { buscando: "Buscando", pausada: "En pausa", verificacion: "Te necesita", revisando: "Revisando" } as const;
const TONO_FASE = { buscando: "verde", pausada: "gris", verificacion: "ambar", revisando: "verde" } as const;
const PASOS_A_LA_VISTA = 3;

function EnVivo({ zona }: { zona: string }) {
  const { busqueda, asistente } = useBuscador();
  const { estado, pasos, ocupado } = busqueda;
  if (!estado) return null;
  const fase = estado.fase in FASE ? (estado.fase as keyof typeof FASE) : "buscando";
  const t = textoBusqueda(estado);
  const quedan = fase === "buscando" && estado.restanteMs > 0 ? textoRestante(estado.restanteMs) : null;
  const detalle = fase === "buscando" ? estado.haciendo : t.detalle;
  // Lo que está haciendo ya se lee arriba: aquí va lo que ya hizo.
  const hechos = pasos.slice(pasos[0]?.texto === detalle ? 1 : 0).slice(0, PASOS_A_LA_VISTA);
  const boton = (orden: OrdenBusqueda, texto: string, haciendo: string, Icono: () => React.ReactNode, tipo?: "primario") => (
    <button type="button" className="u-boton" data-tipo={tipo} onClick={() => void busqueda.ordenar(orden)} disabled={!!ocupado} data-patty={`duenos-${orden}`}>
      <Icono />
      {ocupado === orden ? haciendo : texto}
    </button>
  );
  return (
    <section className="u-tarjeta u-duenos-vivo" aria-label={`${asistente} está buscando dueños`} data-patty="duenos-busqueda">
      <div className="u-duenos-vivo-ahora" role="status">
        <Anillo pagina={estado.pagina} total={estado.total} fase={fase} />
        <div className="u-duenos-vivo-texto">
          <Chip tono={TONO_FASE[fase]} punto>
            {FASE[fase]}
            {estado.automatica ? " · la semanal" : ""}
          </Chip>
          <h2 className="u-duenos-vivo-titulo">{t.titulo}</h2>
          {detalle && <p className="u-suave">{detalle}</p>}
          {quedan && (
            <p className="u-duenos-vivo-tiempo">
              <IconoReloj tamano={16} />
              {quedan.replace(/^q/, "Q")}
            </p>
          )}
        </div>
      </div>
      <div className="u-duenos-vivo-botones">
        {fase === "buscando" && boton("pausar", "Pausar", "Pausando…", IconoPausa)}
        {(fase === "pausada" || fase === "verificacion") && boton("seguir", "Seguir", "Siguiendo…", IconoSeguir, "primario")}
        {fase !== "revisando" && boton("detener", "Detener", "Deteniendo…", IconoParar)}
      </div>
      {/* Su lugar está desde el principio: la página no se mueve con cada paso. */}
      <div className="u-duenos-vivo-pasos">
        {hechos.length > 0 && (
          <ol aria-label="Lo último que hizo">
            {hechos.map((p, i) => (
              <li key={`${p.en}-${i}`} className="u-duenos-vivo-paso">
                <span className="u-corto">{p.texto}</span>
                <time className="u-num">{hora(new Date(p.en), zona)}</time>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

/** El avance: "3/12" al centro; sin total, gira despacio. */
function Anillo({ pagina, total, fase }: { pagina: number; total: number; fase: string }) {
  const a = avanceBusqueda({ pagina, total });
  const r = 34;
  const largo = 2 * Math.PI * r;
  return (
    <div className="u-duenos-anillo" data-fase={fase} data-gira={a ? undefined : "si"} role="img" aria-label={a ? `Página ${a.texto.replace("/", " de ")}` : "Trabajando"}>
      <svg viewBox="0 0 80 80" aria-hidden>
        <circle className="u-duenos-anillo-pista" cx="40" cy="40" r={r} />
        <circle className="u-duenos-anillo-valor" cx="40" cy="40" r={r} strokeDasharray={largo} strokeDashoffset={a ? largo * (1 - a.pct / 100) : largo * 0.72} />
      </svg>
      <span aria-hidden>{a ? a.texto : "…"}</span>
    </div>
  );
}

function Signo({ children }: { children: React.ReactNode }) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {children}
    </svg>
  );
}
const IconoPausa = () => (
  <Signo>
    <path d="M9 6v12M15 6v12" strokeWidth={2.4} />
  </Signo>
);
const IconoSeguir = () => (
  <Signo>
    <path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" />
  </Signo>
);
const IconoParar = () => (
  <Signo>
    <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />
  </Signo>
);
