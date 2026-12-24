"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { accionAsistente } from "@/lib/panel/barra";
import { acomodar, enTodo, esAlta, hayQueIr, quienLoAbre, resumenParaGlobo, type Caja, type Paso } from "@/lib/panel/guia-pasos";
import { finDeArriba } from "./patty-medidas";
import { SECCIONES } from "./ui/secciones";
import "./guia.css";

export { resumenParaGlobo, separarPasos, type Paso } from "@/lib/panel/guia-pasos";

// La asistente lleva a la persona de la mano: abre pantallas, mueve un cursor hasta el botón o el campo, lo resalta con un texto,
// abre secciones y deja texto escrito en un campo. Nunca guarda, envía ni borra: solo toca lo que lleva a otra pantalla o abre algo.

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seVe = (e: HTMLElement) => e.getClientRects().length > 0;
const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** La persona mueve la página o la usa. */
const LA_MUEVE = ["wheel", "touchmove", "pointerdown", "keydown"];
const deLugar = (lugar: string) => [...document.querySelectorAll<HTMLElement>(`[data-patty="${lugar}"]`)];

/** El elemento a la vista con ese lugar (en el teléfono la barra de abajo y en computadora el menú de la izquierda). */
function buscar(lugar: string): HTMLElement | null {
  const todos = deLugar(lugar);
  // Si está dentro de una sección plegada (en el teléfono varias lo están), se abre para poder señalarlo.
  for (const e of todos) {
    for (let d = e.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])") ?? null) d.setAttribute("open", "");
  }
  return todos.find(seVe) ?? null;
}

/** Espera a que salga ese lugar. Si está dentro de algo cerrado y no se puede ver sin abrirlo, da el botón que lo abre. */
async function esperarElemento(lugar: string, seguir: () => boolean, ms = 6000): Promise<HTMLElement | null> {
  let fin = Date.now() + ms;
  const quien = quienLoAbre(lugar);
  let puerta: HTMLElement | null = null;
  while (Date.now() < fin && seguir()) {
    const e = buscar(lugar);
    if (e) return e;
    if (quien && !puerta) {
      puerta = buscar(quien);
      if (puerta) {
        // Un menú se abre en la misma pantalla. Una hoja taparía el cursor: se señala su botón y la abre la persona.
        if (puerta.tagName === "BUTTON" && puerta.getAttribute("aria-expanded") === "false") puerta.click();
        fin = Math.min(fin, Date.now() + 1000);
      }
    }
    await esperar(150);
  }
  return puerta;
}

/**
 * Enlaces del panel, pestañas, secciones plegables y botones que solo abren algo: nunca los que guardan, envían o borran, ni un enlace que
 * sale a otra parte (a WhatsApp con un mensaje escrito, a Encuentra24) o descarga algo.
 */
function sePuedeTocar(e: HTMLElement): boolean {
  if (e instanceof HTMLAnchorElement) return e.origin === window.location.origin && !e.target && !e.hasAttribute("download");
  if (e.tagName === "SUMMARY") return true;
  if (e.closest("form")) return false;
  return e.getAttribute("role") === "tab" || (e.tagName === "BUTTON" && (e.hasAttribute("aria-haspopup") || e.hasAttribute("aria-expanded")));
}

type Campo = HTMLInputElement | HTMLTextAreaElement;

/** El campo de escribir de ese lugar. Una lista, una llave o un botón no lo son. */
function campoDe(e: HTMLElement): Campo | null {
  const campo = e.matches("input, textarea") ? (e as Campo) : e.querySelector<Campo>("input, textarea");
  return campo && !campo.disabled && !campo.readOnly && !["checkbox", "radio", "submit", "button", "hidden", "file"].includes(campo.type) ? campo : null;
}

function escribirEn(e: Campo, texto: string) {
  // El valor se pone con el setter nativo para que React y el formulario lo vean como escrito.
  const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(e, texto);
  e.dispatchEvent(new Event("input", { bubbles: true }));
  e.dispatchEvent(new Event("change", { bubbles: true }));
  e.focus({ preventScroll: true });
}

type Marca = { x: number; y: number; caja: Caja | null; texto: string | null; clic: boolean };

/** Dónde queda el cursor sobre algo, y el recuadro que lo resalta. */
function sobre(e: HTMLElement): { x: number; y: number; caja: Caja } {
  const { top, left, width, height } = e.getBoundingClientRect();
  const { punto } = acomodar({ top, left, width, height }, window.innerHeight);
  return { x: left + Math.min(width / 2, 60), y: top + punto.height / 2, caja: { top, left, width, height } };
}

/** Mueve la página hasta dejarlo al centro; lo muy alto, desde su título. */
function centrar(e: HTMLElement, behavior: ScrollBehavior) {
  const alta = esAlta(e.offsetHeight, window.innerHeight);
  const { scrollMarginTop: margen } = e.style;
  // Las secciones que ya dejan lugar para lo que va fijo arriba saben cuánto necesitan.
  if (alta && getComputedStyle(e).scrollMarginTop === "0px") e.style.scrollMarginTop = `${finDeArriba() + 16}px`;
  e.scrollIntoView({ block: alta ? "start" : "center", behavior });
  e.style.scrollMarginTop = margen;
}

/** Donde va el cursor se ve eso, y no la orilla de la ventana ni una barra que se queda fija encima. */
function aLaVista(e: HTMLElement): boolean {
  const { x, y } = sobre(e);
  const ahi = document.elementsFromPoint(x, y).find((o) => !o.closest(".u-patty-guia"));
  return !!ahi && ((e.parentElement ?? e).contains(ahi) || ahi.contains(e));
}

/** Lo trae a la vista y espera a que la página termine de moverse. */
async function traer(e: HTMLElement) {
  centrar(e, sinMovimiento() ? "auto" : "smooth");
  for (let i = 0, antes = NaN; i < 12; i++) {
    await esperar(100);
    const { top } = e.getBoundingClientRect();
    if (Math.abs(top - antes) < 1) return;
    antes = top;
  }
}

/** De dónde sale el cursor: de donde vive la asistente (la barra de abajo o el menú); si no está, de la esquina. */
function deDondeSale(): { x: number; y: number } {
  const r = deLugar("nav-preguntar").find(seVe)?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth - 60, y: window.innerHeight - 60 };
}

type Opciones = {
  nombre: string;
  /** Arranca una guía: el chat se aparta si estorba. Dice si quedó fuera de la vista. */
  alEmpezar: (pasos: Paso[]) => boolean;
  /** Si el chat tapa lo que se va a señalar, lo aparta y lo dice. */
  apartar: (e: HTMLElement) => boolean;
  alVerChat: () => void;
};

/**
 * La guía. Cuando el chat no se ve (en el teléfono se cierra para dejar ver la pantalla) la respuesta va en un globo aparte, con
 * «Ver en el chat», para que no se pierda.
 */
export function useGuia({ nombre, alEmpezar, apartar, alVerChat }: Opciones) {
  const router = useRouter();
  const ruta = usePathname();
  const [marca, setMarca] = useState<Marca | null>(null);
  const [activa, setActiva] = useState(false);
  const [nota, setNota] = useState<string | null>(null);
  /** En qué mitad va el globo. Se decide al señalar: si cambiara al mover la página, saltaría. */
  const [lado, setLado] = useState<"arriba" | "abajo">("arriba");
  const vuelta = useRef(0);
  const objetivo = useRef<HTMLElement | null>(null);
  /** Lo señalado se mantiene a la vista hasta que la persona mueva la página: desde ahí manda ella. */
  const cuidar = useRef(false);

  // Terminó y la persona se fue a otra pantalla: lo que señalaba ya no está. Y en la pantalla grande del chat la respuesta se ve ahí.
  const [rutaVista, setRutaVista] = useState(ruta);
  if (ruta !== rutaVista) {
    setRutaVista(ruta);
    if (!activa) setMarca(null);
    if (accionAsistente(ruta) === "aqui") setNota(null);
  }

  /** Para el cursor y el resalte; el globo con la respuesta queda. */
  const soltar = useCallback(() => {
    vuelta.current++;
    objetivo.current = null;
    setActiva(false);
    setMarca(null);
  }, []);
  const quitarGlobo = useCallback(() => setNota(null), []);
  const terminar = useCallback(() => {
    soltar();
    quitarGlobo();
  }, [soltar, quitarGlobo]);

  // Ya llegó: al usar la pantalla el globo se quita solo, para no taparla. La respuesta sigue en el chat.
  const globoSuelto = nota !== null && !activa;
  useEffect(() => {
    if (!globoSuelto) return;
    const alTocar = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".u-patty-guia")) quitarGlobo();
    };
    document.addEventListener("pointerdown", alTocar);
    return () => document.removeEventListener("pointerdown", alTocar);
  }, [globoSuelto, quitarGlobo]);

  // El resalte sigue a lo que señala si la página se mueve, y se va si eso desaparece.
  const senalando = marca?.caja != null;
  useEffect(() => {
    if (!senalando) return;
    const seguir = () => {
      const e = objetivo.current;
      if (!e) return;
      if (e.isConnected && seVe(e)) setMarca((m) => (m?.caja ? { ...m, ...sobre(e) } : m));
      else if (!activa) soltar();
    };
    const reloj = setInterval(() => {
      const e = objetivo.current;
      // Algo de más arriba terminó de cargar (las imágenes de una casa) y lo corrió.
      if (cuidar.current && e?.isConnected && seVe(e) && !aLaVista(e)) centrar(e, "instant");
      seguir();
    }, 400);
    const dejar = () => {
      cuidar.current = false;
    };
    window.addEventListener("scroll", seguir, true);
    window.addEventListener("resize", seguir);
    for (const t of LA_MUEVE) window.addEventListener(t, dejar, { passive: true });
    return () => {
      clearInterval(reloj);
      window.removeEventListener("scroll", seguir, true);
      window.removeEventListener("resize", seguir);
      for (const t of LA_MUEVE) window.removeEventListener(t, dejar);
    };
  }, [senalando, activa, soltar]);

  const hayMarca = marca !== null;
  useEffect(() => {
    if (!hayMarca) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") soltar();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [hayMarca, soltar]);

  const guiar = useCallback(
    async (pasos: Paso[], respuesta: string) => {
      if (!pasos.length) return;
      const yo = ++vuelta.current;
      const sigue = () => yo === vuelta.current;
      objetivo.current = null;
      setActiva(true);
      setNota(alEmpezar(pasos) ? resumenParaGlobo(respuesta) : null);
      setMarca({ ...deDondeSale(), caja: null, texto: null, clic: false });

      const apuntar = async (e: HTMLElement, texto: string | null) => {
        cuidar.current = false;
        await traer(e);
        if (!sigue()) return;
        if (apartar(e)) {
          setNota(resumenParaGlobo(respuesta));
          // El contenido puede volver a su ancho al apartarse el chat.
          await esperar(200);
          if (!sigue()) return;
        }
        objetivo.current = e;
        cuidar.current = true;
        const donde = sobre(e);
        setLado(acomodar(donde.caja, window.innerHeight).lado);
        setMarca({ ...donde, texto, clic: false });
        await esperar(800);
      };

      /** En el teléfono no todo el menú está a la vista: se dice dónde está, o se va directo. */
      const sinLugar = async (p: Exclude<Paso, { tipo: "ir" }>) => {
        const escondido = deLugar(p.lugar)[0];
        const donde = enTodo(p.lugar, SECCIONES);
        if (!escondido || !donde) return;
        if (p.tipo === "tocar") {
          if (escondido instanceof HTMLAnchorElement) router.push(escondido.pathname + escondido.search);
          return void (await esperar(700));
        }
        const todo = buscar("nav-mas");
        if (todo) await apuntar(todo, donde);
      };

      await esperar(200);
      for (const [i, p] of pasos.entries()) {
        if (!sigue()) return;
        if (p.tipo === "ir") {
          const despues = pasos[i + 1];
          const { pathname, search } = window.location;
          if (!hayQueIr(p.ruta, pathname + search, !!despues && despues.tipo !== "ir" && !!buscar(despues.lugar))) continue;
          const destino = p.ruta.split("?")[0];
          router.push(p.ruta);
          const fin = Date.now() + 8000;
          while (sigue() && window.location.pathname !== destino && Date.now() < fin) await esperar(150);
          await esperar(500);
          continue;
        }
        const e = await esperarElemento(p.lugar, sigue);
        if (!sigue()) return;
        if (!e) {
          await sinLugar(p);
          continue;
        }
        const dice = p.tipo === "tocar" ? "" : p.tipo === "escribir" ? `Aquí va: ${p.texto}` : p.texto;
        // El botón que trae ese lugar adentro solo se señala: si ya abrió su menú, tocarlo otra vez lo cerraría.
        const adentro = e.dataset.patty !== p.lugar;
        if (p.tipo === "señalar" || adentro) {
          await apuntar(e, dice || (adentro ? "Está aquí adentro" : null));
          await esperar(1200);
        } else if (p.tipo === "tocar") {
          const puede = sePuedeTocar(e);
          await apuntar(e, puede ? null : "Este lo tocas tú");
          if (!sigue()) return;
          if (!puede) {
            await esperar(1200);
            continue;
          }
          setMarca((m) => m && { ...m, clic: true });
          await esperar(250);
          if (!sigue()) return;
          e.click();
          setMarca((m) => m && { ...m, clic: false });
          await esperar(900);
        } else {
          const campo = campoDe(e);
          await apuntar(campo ?? e, campo ? "Lo dejé escrito: revísalo" : dice);
          if (!sigue()) return;
          if (campo) escribirEn(campo, p.texto);
          await esperar(1000);
        }
      }
      if (!sigue()) return;
      setActiva(false);
      // Si lo último fue abrir una pantalla o tocar algo, no queda nada que señalar.
      setMarca((m) => (m?.texto ? m : null));
    },
    [alEmpezar, apartar, router],
  );

  const caja = marca?.caja;
  const orilla = marca && [marca.x > window.innerWidth - 110 && "derecha", marca.y > window.innerHeight - 56 && "abajo"].filter(Boolean).join(" ");
  const capa =
    marca || nota ? (
      <div className="u-patty-guia">
        {caja && <span className="u-patty-guia-resalte" style={{ top: caja.top - 6, left: caja.left - 6, width: caja.width + 12, height: caja.height + 12 }} />}
        {marca && (
          <span
            className="u-patty-guia-cursor"
            data-clic={marca.clic ? "si" : undefined}
            data-orilla={orilla || undefined}
            style={{ transform: `translate(${marca.x}px, ${marca.y}px)` }}
            aria-hidden
          >
            <svg width="28" height="28" viewBox="0 0 24 24">
              <path d="M4 2l16 9-7 2-3 7z" fill="#111b21" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            <span className="u-patty-guia-nombre">{nombre}</span>
          </span>
        )}
        <div className="u-patty-guia-lado" data-lado={lado}>
          {/* Solo lo que dice se lee en voz alta: el cursor y sus botones cambian a cada paso. */}
          <div role="status">
            {marca?.texto && caja && (
              // En computadora va junto a lo que señala; en el teléfono, con el globo (lo decide el CSS).
              <div className="u-patty-guia-dice" style={{ ...acomodar(caja, window.innerHeight).nota, left: Math.max(12, Math.min(window.innerWidth - 332, caja.left)) }}>
                {marca.texto}
                <button type="button" className="u-patty-guia-dice-boton" onClick={soltar}>
                  Entendido
                </button>
              </div>
            )}
          </div>
          {activa && !marca?.texto && (
            <button type="button" className="u-boton u-patty-guia-parar" onClick={soltar}>
              Parar
            </button>
          )}
          {nota && (
            <section className="u-patty-guia-globo" aria-label={`Lo que contestó ${nombre}`}>
              <strong className="u-patty-guia-globo-nombre">{nombre}</strong>
              <p className="u-patty-guia-globo-texto">{nota}</p>
              <div className="u-patty-guia-globo-botones">
                <button
                  type="button"
                  className="u-boton"
                  data-tipo="primario"
                  data-tamano="chico"
                  onClick={() => {
                    terminar();
                    alVerChat();
                  }}
                >
                  Ver en el chat
                </button>
                <button type="button" className="u-boton" data-tamano="chico" onClick={quitarGlobo}>
                  Cerrar
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    ) : null;

  return { guiar, terminar, quitarGlobo, capa };
}
