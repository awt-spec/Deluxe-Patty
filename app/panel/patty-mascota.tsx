"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CONTENTA_MS,
  POSICION_INICIAL,
  acotar,
  aPixeles,
  conAnimacion,
  desdePixeles,
  descarteTrasCambio,
  esDeNoche,
  estadoMascota,
  hayAviso,
  limitesMascota,
  pegarAlBorde,
  textoAviso,
  type Limites,
  type PosicionMascota,
} from "@/lib/panel/mascota";
import { abrirPatty } from "./abrir-patty";
import { EVENTO_MASCOTA, guardarMascota, leerMascota } from "./mascota-almacen";
import { PattyDibujo } from "./patty-dibujo";
import "./patty-mascota.css";

type Props = { nombre: string; teNecesitan: number; zona: string };

const UMBRAL_ARRASTRE = 5;

/** Los límites de hoy: la ventana menos el menú de la izquierda (que Patty nunca tapa). */
function limitesAhora(): Limites {
  const menu = document.querySelector<HTMLElement>(".lateral");
  const ancho = menu && menu.offsetParent !== null ? menu.getBoundingClientRect().width : 0;
  return limitesMascota(window.innerWidth, window.innerHeight, ancho);
}

/**
 * Patty flotante (solo computadora): una mascota que se queda sobre el panel. Avisa cuando hay clientes esperando,
 * se duerme sola, se arrastra a cualquier borde y al tocarla abre el chat. Las reglas están en lib/panel/mascota.ts.
 */
export default function PattyMascota({ nombre, teNecesitan, zona }: Props) {
  const ruta = usePathname();
  const [oculta, setOculta] = useState(false);
  const [posicion, setPosicion] = useState<PosicionMascota>(POSICION_INICIAL);
  const [limites, setLimites] = useState<Limites | null>(null);
  const [arrastre, setArrastre] = useState<{ x: number; y: number } | null>(null);
  const [descartadoEn, setDescartadoEn] = useState(0);
  const [pensando, setPensando] = useState(false);
  const [contenta, setContenta] = useState(false);
  const [chatAbierto, setChatAbierto] = useState(false);
  const [inactivoMs, setInactivoMs] = useState(0);
  const [noche, setNoche] = useState(false);
  const [reducido, setReducido] = useState(false);
  const [visible, setVisible] = useState(true);
  const ultima = useRef(0);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gesto = useRef<{ id: number; dx: number; dy: number; x0: number; y0: number; movio: boolean } | null>(null);
  const ignorarClic = useRef(false);

  // Lo recordado en este navegador.
  useEffect(() => {
    const p = leerMascota();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador: se lee al montar para no romper la hidratación.
    setOculta(p.oculta);
    setPosicion(p.posicion);
    const cambio = (e: Event) => {
      const d = (e as CustomEvent<{ oculta: boolean; posicion: PosicionMascota }>).detail;
      if (!d) return;
      setOculta(d.oculta);
      setPosicion(d.posicion);
    };
    window.addEventListener(EVENTO_MASCOTA, cambio);
    return () => window.removeEventListener(EVENTO_MASCOTA, cambio);
  }, []);

  // Límites: al cambiar la ventana o el ancho del menú (contraído o abierto) Patty se queda dentro.
  useEffect(() => {
    const medir = () => setLimites(limitesAhora());
    medir();
    window.addEventListener("resize", medir);
    const menu = document.querySelector(".lateral");
    const observador = menu && typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    if (menu) observador?.observe(menu);
    return () => {
      window.removeEventListener("resize", medir);
      observador?.disconnect();
    };
  }, []);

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

  // Actividad del corredor (para dormirse) y hora de la zona (de noche duerme sola hasta que mueva el ratón).
  useEffect(() => {
    const de_noche = () => esDeNoche(new Date(), zona);
    const arranque = de_noche();
    // De noche arranca dormida (sin actividad); de día, despierta.
    ultima.current = arranque ? 0 : Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la hora y la actividad vienen del navegador: se leen al montar para no romper la hidratación.
    setNoche(arranque);
    setInactivoMs(arranque ? Number.MAX_SAFE_INTEGER : 0);
    const actividad = () => {
      ultima.current = Date.now();
      setInactivoMs((x) => (x === 0 ? x : 0));
    };
    const revisar = () => {
      setNoche(de_noche());
      setInactivoMs(ultima.current === 0 ? Number.MAX_SAFE_INTEGER : Date.now() - ultima.current);
    };
    const eventos = ["mousemove", "mousedown", "keydown", "wheel", "scroll", "touchstart"] as const;
    for (const e of eventos) window.addEventListener(e, actividad, { passive: true, capture: true });
    const reloj = setInterval(revisar, 4000);
    return () => {
      for (const e of eventos) window.removeEventListener(e, actividad, { capture: true });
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

  // Si los clientes que esperan bajan, el globo cerrado se reinicia (el próximo aviso sí se ve).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- derivado de un valor que viene del servidor: se reajusta al cambiar el número.
    setDescartadoEn((d) => descarteTrasCambio(teNecesitan, d));
  }, [teNecesitan]);

  const esconder = () => {
    guardarMascota({ oculta: true, posicion });
  };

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
    const nueva = desdePixeles(p.x, p.y, l);
    setPosicion(nueva);
    guardarMascota({ oculta: false, posicion: nueva });
  };

  const alMover = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.movio && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < UMBRAL_ARRASTRE) return;
    g.movio = true;
    setArrastre(acotar(e.clientX - g.dx, e.clientY - g.dy, limitesAhora()));
  };

  // En su propia pantalla el chat ya está a la vista y el flotante abierto se la come: Patty se aparta.
  const aparte = chatAbierto || ruta.startsWith("/panel/patty");
  if (oculta || aparte) return null;

  const estado = estadoMascota({ pendientes: teNecesitan, descartadoEn, pensando, contenta, inactivoMs, noche });
  const anima = conAnimacion(reducido, visible);
  const l = limites;
  const px = arrastre ?? (l ? aPixeles(posicion, l) : { x: 0, y: 0 });
  const lado = l ? (arrastre ? pegarAlBorde(arrastre.x, l) : posicion.lado) : posicion.lado;
  const abajo = px.y < 120;
  const aviso = hayAviso(teNecesitan, descartadoEn) && !arrastre;

  return (
    <div
      className={`mascota lado-${lado}${abajo ? " abajo" : ""}${arrastre ? " arrastrando" : ""}${l ? "" : " sin-medir"}${anima ? " anima" : ""} estado-${estado}`}
      style={{ transform: `translate(${px.x}px, ${px.y}px)` }}
      data-patty="mascota"
    >
      {aviso && (
        <div className="mascota-globo">
          <Link href="/panel/revisar">{textoAviso(teNecesitan)}</Link>
          <button
            type="button"
            aria-label="Cerrar el aviso"
            onClick={() => {
              setDescartadoEn(teNecesitan);
              alegrar();
            }}
          >
            ×
          </button>
        </div>
      )}
      <button
        type="button"
        className="mascota-boton"
        aria-label={`Abrir el chat con ${nombre}`}
        onClick={() => {
          if (ignorarClic.current) {
            ignorarClic.current = false;
            return;
          }
          abrirPatty();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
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
        <span className="mascota-cuerpo">
          <PattyDibujo estado={estado} />
        </span>
      </button>
      <button type="button" className="mascota-esconder" aria-label={`Esconder a ${nombre}`} title={`Esconder a ${nombre}`} onClick={esconder}>
        ×
      </button>
    </div>
  );
}
