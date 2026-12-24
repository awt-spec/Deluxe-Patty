"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import {
  CONTENTA_MS,
  GLOBO_MS,
  MARGEN_MASCOTA,
  QUIETA_MS,
  TAM_MASCOTA,
  acotar,
  aPixeles,
  anchoRecogida,
  avisadoHoy,
  cabeElGlobo,
  cajaEntera,
  cajaGlobo,
  conAnimacion,
  desdePixeles,
  descarteTrasCambio,
  esDeNoche,
  estadoMascota,
  globoArriba,
  hayAviso,
  limitesMascota,
  moverConTecla,
  pegarAlBorde,
  puestoDe,
  textoAviso,
  umbralSueno,
  yaVeQuienEspera,
  type Limites,
  type Puesto,
} from "@/lib/panel/mascota";
import { abrirPatty } from "./abrir-patty";
import { guardarMascota, leerMascota, useMascota } from "./mascota-almacen";
import { PattyDibujo } from "./patty-dibujo";
import "./patty-mascota.css";

type Props = { nombre: string; teNecesitan: number | null; zona: string };

const UMBRAL_ARRASTRE = 5;

/** Los límites de hoy: la ventana menos el menú de la izquierda y la barra de arriba, que nunca tapa. */
function limitesAhora(): Limites {
  const menu = document.querySelector<HTMLElement>(".lateral");
  const lateral = menu && menu.getClientRects().length ? menu.getBoundingClientRect().right : 0;
  const arriba = document.querySelector(".u-barra")?.getBoundingClientRect().bottom ?? 0;
  return limitesMascota(document.documentElement.clientWidth, window.innerHeight, lateral, { arriba });
}

/** Dónde termina la pantalla (sin la barra de desplazamiento). */
const orillaDerecha = (l: Limites) => l.maxX + TAM_MASCOTA + MARGEN_MASCOTA;

type Caja = { x: number; y: number; ancho: number; alto: number };
const UTIL = "a, button, input, select, textarea, label, summary, [role=button], [role=tab], img, video, canvas, svg";

/** Dónde se mira: cada 9 px y también en la orilla del final, que puede pisar un botón por unos pocos. */
const puntos = (desde: number, largo: number) => [...Array.from({ length: Math.ceil(largo / 9) }, (_, i) => desde + 1 + i * 9).filter((p) => p < desde + largo - 1), desde + largo - 1];

/** ¿Hay debajo un botón, un enlace, una foto o un renglón de texto? El fondo de una tarjeta no cuenta. */
function tapaAlgo(c: Caja, propio: Element | null): boolean {
  const vistos = new Set<Element>();
  for (const x of puntos(c.x, c.ancho)) {
    for (const y of puntos(c.y, c.alto)) {
      const debajo = document.elementsFromPoint(x, y).find((e) => !propio?.contains(e));
      if (!debajo || vistos.has(debajo)) continue;
      vistos.add(debajo);
      if (debajo.closest(UTIL)) return true;
      for (const nodo of debajo.childNodes) {
        if (nodo.nodeType !== Node.TEXT_NODE || !nodo.textContent?.trim()) continue;
        const rango = document.createRange();
        rango.selectNodeContents(nodo);
        for (const r of rango.getClientRects()) if (r.left < c.x + c.ancho && r.right > c.x && r.top < c.y + c.alto && r.bottom > c.y) return true;
      }
    }
  }
  return false;
}

/**
 * Patty flotante (solo computadora): avisa cuando hay clientes esperando, se duerme sola, se arrastra (o se mueve con las
 * flechas) a cualquier borde y al tocarla abre el chat. Nunca se queda encima de un botón o de un texto: si su lugar está
 * ocupado, se recoge en una pestaña junto al borde y al acercarse sale entera. Las reglas están en lib/panel/mascota.ts.
 */
export default function PattyMascota({ nombre, teNecesitan, zona }: Props) {
  const ruta = usePathname();
  const router = useRouter();
  const pref = useMascota();
  const [limites, setLimites] = useState<Limites | null>(null);
  const [puesto, setPuesto] = useState<Puesto>("aparte");
  const [cabeGlobo, setCabeGlobo] = useState(false);
  const [arrastre, setArrastre] = useState<{ x: number; y: number } | null>(null);
  const [pensando, setPensando] = useState(false);
  const [contenta, setContenta] = useState(false);
  const [chatAbierto, setChatAbierto] = useState(false);
  const [dormida, setDormida] = useState(false);
  const [reducido, setReducido] = useState(false);
  const [visible, setVisible] = useState(true);
  const nodo = useRef<HTMLElement>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gesto = useRef<{ id: number; dx: number; dy: number; x0: number; y0: number; movio: boolean } | null>(null);
  const ignorarClic = useRef(false);
  const enElNumero = useRef(false);
  /** Cuándo cambió por última vez lo que hay en la pantalla. */
  const cambio = useRef(0);

  const hoy = () => fechaIso(fechaLocal(new Date(), zona));
  const descartadoEn = limites ? avisadoHoy(pref, hoy()) : 0;
  const pendientes = teNecesitan ?? 0;
  const aviso = hayAviso(pendientes, descartadoEn);

  // Su lugar: los límites de ahora y si ahí tapa algo. Se revisa cuando la pantalla se queda quieta, no mientras se mueve.
  const revisar = useCallback(() => {
    const yo = nodo.current;
    const l = limitesAhora();
    setLimites((antes) => (antes && antes.minX === l.minX && antes.maxX === l.maxX && antes.minY === l.minY && antes.maxY === l.maxY ? antes : l));
    // Con una ventana abierta no se puede medir: lo de atrás no responde y todo parece libre. Se queda como estaba, sin globo.
    if (document.querySelector("dialog[open]")) return setCabeGlobo(false);
    // Con el ratón encima o el teclado en ella está entera porque la están usando. Recién soltada también tiene el foco, pero ya no.
    if (gesto.current || yo?.matches(":hover, :has(:focus-visible)")) return;
    const { posicion } = leerMascota();
    const p = aPixeles(posicion, l);
    const orilla = anchoRecogida(orillaDerecha(l));
    setPuesto(
      puestoDe({
        entera: () => tapaAlgo(cajaEntera(p, posicion.lado), yo),
        recogida: () => tapaAlgo({ x: posicion.lado === "der" ? orillaDerecha(l) - orilla : l.minX - MARGEN_MASCOTA, y: p.y, ancho: orilla, alto: TAM_MASCOTA }, yo),
      }),
    );
    const mide = { tapa: tapaAlgo(cajaGlobo(p, posicion.lado, l.minY), yo), cargando: !!document.querySelector("main .u-hueso"), quietaMs: Date.now() - cambio.current };
    setCabeGlobo((abierto) => cabeElGlobo({ abierto, ...mide }));
  }, []);

  useEffect(() => {
    let esperas: ReturnType<typeof setTimeout>[] = [];
    const luego =
      (...cuanto: number[]) =>
      () => {
        esperas.forEach(clearTimeout);
        esperas = cuanto.map((ms) => setTimeout(revisar, ms));
      };
    const quieta = luego(220);
    const trasTocar = luego(350);
    const pronto = luego(220, QUIETA_MS + 50);
    // Lo que llega o cambia de tamaño en la pantalla: se mira pronto, para no quedarle encima, y otra vez ya quieta, para el globo.
    const alCambiar = () => {
      cambio.current = Date.now();
      pronto();
    };
    window.addEventListener("resize", quieta);
    window.addEventListener("scroll", quieta, { passive: true, capture: true });
    window.addEventListener("click", trasTocar, { capture: true });
    const menu = document.querySelector(".lateral");
    const medidas = new ResizeObserver(quieta);
    if (menu) medidas.observe(menu);
    const pantalla = document.querySelector("main");
    const alto = new ResizeObserver(alCambiar);
    const piezas = new MutationObserver(alCambiar);
    if (pantalla) {
      alto.observe(pantalla);
      piezas.observe(pantalla, { childList: true, subtree: true });
    }
    // Lo que se mueve sin que cambie nada de eso (algo que se despliega adentro) se nota en la próxima vuelta.
    const reloj = setInterval(revisar, 3000);
    return () => {
      esperas.forEach(clearTimeout);
      window.removeEventListener("resize", quieta);
      window.removeEventListener("scroll", quieta, { capture: true });
      window.removeEventListener("click", trasTocar, { capture: true });
      for (const o of [medidas, alto, piezas]) o.disconnect();
      clearInterval(reloj);
    };
  }, [revisar]);

  // Al llegar a otra pantalla, una vez dibujada; y otra vez cuando ya cargó lo suyo.
  useEffect(() => {
    cambio.current = Date.now();
    const vueltas = [250, 1200].map((ms) => setTimeout(revisar, ms));
    return () => vueltas.forEach(clearTimeout);
  }, [ruta, pref.oculta, chatAbierto, revisar]);

  // Menos movimiento y pestaña a la vista.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const leer = () => setReducido(mq.matches);
    leer();
    mq.addEventListener("change", leer);
    const vis = () => setVisible(document.visibilityState !== "hidden");
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => {
      mq.removeEventListener("change", leer);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  // Se duerme si nadie toca nada (de noche, antes) y se despierta con el ratón. De noche arranca dormida.
  useEffect(() => {
    let ultima = esDeNoche(new Date(), zona) ? 0 : Date.now();
    const mirar = () => setDormida(Date.now() - ultima >= umbralSueno(esDeNoche(new Date(), zona)));
    const actividad = () => {
      ultima = Date.now();
      setDormida(false);
    };
    const eventos = ["mousemove", "mousedown", "keydown", "wheel", "scroll", "touchstart"] as const;
    for (const e of eventos) window.addEventListener(e, actividad, { passive: true, capture: true });
    const arranque = setTimeout(mirar, 0);
    const reloj = setInterval(mirar, 4000);
    return () => {
      for (const e of eventos) window.removeEventListener(e, actividad, { capture: true });
      clearTimeout(arranque);
      clearInterval(reloj);
    };
  }, [zona]);

  const alegrar = useCallback(() => {
    setContenta(true);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setContenta(false), CONTENTA_MS);
  }, []);
  useEffect(
    () => () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    },
    [],
  );

  // El chat avisa cuándo espera la respuesta y cuándo está abierto (eventos de patty.tsx).
  useEffect(() => {
    let esperando = false;
    const alPensar = (e: Event) => {
      const ahora = (e as CustomEvent<boolean>).detail === true;
      setPensando(ahora);
      if (esperando && !ahora) alegrar();
      esperando = ahora;
    };
    const alAbrir = (e: Event) => setChatAbierto((e as CustomEvent<boolean>).detail === true);
    window.addEventListener("patty-pensando", alPensar);
    window.addEventListener("patty-panel", alAbrir);
    return () => {
      window.removeEventListener("patty-pensando", alPensar);
      window.removeEventListener("patty-panel", alAbrir);
    };
  }, [alegrar]);

  const yaAvise = useCallback(
    (n: number) => guardarMascota({ ...leerMascota(), avisado: { n, dia: fechaIso(fechaLocal(new Date(), zona)) } }),
    [zona],
  );
  // En su propia pantalla el chat ya está a la vista, y abierto a la derecha ocupa su lugar: se aparta.
  const fuera = pref.oculta || chatAbierto || !limites || ruta.startsWith("/panel/patty");
  const losVe = yaVeQuienEspera(ruta);
  const enterandose = aviso && !fuera && !arrastre && (losVe || (puesto === "entera" && cabeGlobo));
  const globo = enterandose && !losVe;
  // El globo sale unos segundos y queda solo el número. Cuentan los que de verdad se vio: donde no cabe o detrás de una ventana no se
  // gastan. Se recuerda: después no vuelve a salir al recargar ni al cambiar de pantalla.
  const visto = useRef(0);
  useEffect(() => {
    if (!aviso) visto.current = 0;
    if (!enterandose || !visible) return;
    const desde = Date.now();
    const fin = setTimeout(() => yaAvise(pendientes), GLOBO_MS - visto.current);
    return () => {
      clearTimeout(fin);
      visto.current += Date.now() - desde;
    };
  }, [aviso, enterandose, visible, pendientes, yaAvise]);
  // Si los clientes que esperan bajan, el próximo que llegue sí se avisa. Sin número (no se pudo leer), se deja como estaba.
  useEffect(() => {
    if (teNecesitan === null || !limites) return;
    const nuevo = descarteTrasCambio(teNecesitan, descartadoEn);
    if (nuevo !== descartadoEn) yaAvise(nuevo);
  }, [teNecesitan, limites, descartadoEn, yaAvise]);

  const alSoltar = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = gesto.current;
    gesto.current = null;
    if (!g || g.id !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ya se había soltado (el navegador cancela la captura al cambiar de ventana): no pasa nada.
    }
    if (!g.movio) return;
    ignorarClic.current = true;
    const l = limitesAhora();
    const p = acotar(e.clientX - g.dx, e.clientY - g.dy, l);
    setArrastre(null);
    guardarMascota({ ...leerMascota(), posicion: desdePixeles(p.x, p.y, l) });
  };

  const alMover = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.movio && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < UMBRAL_ARRASTRE) return;
    g.movio = true;
    setArrastre(acotar(e.clientX - g.dx, e.clientY - g.dy, limitesAhora()));
  };

  if (fuera) return null;

  const estado = estadoMascota({ pendientes, descartadoEn, pensando, contenta, inactivoMs: dormida ? Number.MAX_SAFE_INTEGER : 0, noche: false });
  const px = arrastre ?? aPixeles(pref.posicion, limites);
  const lado = arrastre ? pegarAlBorde(arrastre.x, limites) : pref.posicion.lado;

  return (
    <aside
      ref={nodo}
      className="u-mascota"
      aria-label={`${nombre} flotante`}
      onPointerLeave={() => setTimeout(revisar, 220)}
      data-patty="mascota"
      data-lado={lado}
      data-puesto={arrastre ? "entera" : puesto}
      data-arrastra={arrastre ? "si" : undefined}
      data-anima={conAnimacion(reducido, visible) ? "si" : undefined}
      data-estado={estado}
      data-globo={globoArriba(px.y, limites.minY) ? "arriba" : "abajo"}
      style={{ "--x": `${px.x}px`, "--y": `${px.y}px`, "--recogida": `${anchoRecogida(orillaDerecha(limites))}px` } as React.CSSProperties}
    >
      {globo && (
        <div className="u-mascota-globo">
          <Link href="/panel/revisar" className="u-mascota-globo-texto">
            {textoAviso(pendientes)}
          </Link>
          <button
            type="button"
            className="u-mascota-globo-cerrar"
            aria-label="Cerrar el aviso"
            onClick={() => {
              yaAvise(pendientes);
              alegrar();
            }}
          >
            ×
          </button>
        </div>
      )}
      <button
        type="button"
        className="u-mascota-boton"
        aria-label={`Abrir el chat con ${nombre}${pendientes ? `. ${textoAviso(pendientes)}` : ""}`}
        aria-describedby="mascota-ayuda"
        aria-haspopup="dialog"
        onClick={() => {
          const alNumero = enElNumero.current;
          enElNumero.current = false;
          if (ignorarClic.current) {
            ignorarClic.current = false;
            return;
          }
          // El número son los clientes que esperan: lleva a contestarles, como el globo.
          if (alNumero) router.push("/panel/revisar");
          else abrirPatty();
        }}
        onKeyDown={(e) => {
          const nueva = moverConTecla(pref.posicion, e.key);
          if (!nueva) return;
          e.preventDefault();
          guardarMascota({ ...leerMascota(), posicion: nueva });
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          enElNumero.current = e.target instanceof Element && e.target.closest(".u-mascota-numero") !== null;
          const r = e.currentTarget.getBoundingClientRect();
          gesto.current = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, movio: false };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Sin captura el arrastre igual funciona mientras el puntero siga encima.
          }
        }}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
      >
        <span className="u-mascota-cuerpo">
          <PattyDibujo estado={estado} />
        </span>
        {pendientes > 0 && (
          <span className="u-mascota-numero" title={textoAviso(pendientes)} aria-hidden>
            {pendientes > 9 ? "9+" : pendientes}
          </span>
        )}
      </button>
      <span className="u-oculto" id="mascota-ayuda">
        Con las flechas del teclado la cambias de lugar.
      </span>
      <button
        type="button"
        className="u-mascota-esconder"
        aria-label={`Esconder a ${nombre}`}
        title={`Esconder a ${nombre}`}
        onClick={() => guardarMascota({ ...leerMascota(), oculta: true })}
      >
        ×
      </button>
    </aside>
  );
}
