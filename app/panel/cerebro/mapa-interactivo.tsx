"use client";
/* eslint-disable react-hooks/refs, react-hooks/immutability --
   Simulación de fuerzas a propósito imperativa: las posiciones viven en un ref que el cuadro de animación
   modifica 60 veces por segundo, y setCuadro fuerza el dibujo. Pasarlas a estado copiaría todo el grafo en
   cada cuadro. Deuda anotada en el diagnóstico de salud: si el mapa crece, moverlo a un useSyncExternalStore. */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  acomodar,
  ANCHO_TELEFONO,
  armar,
  COMPUTADORA,
  DIBUJO,
  haciaLaDerecha,
  medidaPara,
  nombreCorto,
  nombreEntero,
  paso,
  vistaInicial,
  VISTA_SIN_MEDIR,
  type Arista,
  type Nodo,
  type Rama,
} from "@/lib/panel/cerebro-mapa";

// El mapa de lo que sabe: la asistente al centro y alrededor cada fuente de la que aprende con sus elementos. Se arrastran los
// círculos, se mueve y se acerca (rueda, dos dedos, botones o teclado), se prenden o apagan fuentes y cada una se abre o se recoge.
// Cada fuente enseña de entrada lo que cabe en el lienzo sin salirse; en el teléfono, nada: al tocarla sale lo suyo en columna.

/** Un decimal alcanza, y así el servidor y cualquier navegador escriben el mismo número. */
const r1 = (n: number) => Math.round(n * 10) / 10;
const con = (s: ReadonlySet<string>, clave: string) => {
  const n = new Set(s);
  if (!n.delete(clave)) n.add(clave);
  return n;
};
/** Hasta medir el lienzo, el de una computadora: así lo dibuja el servidor. */
const SIN_MEDIR = { medida: COMPUTADORA[0]!, forma: 1.9 };

export function MapaInteractivo({ ramas, asistente }: { ramas: Rama[]; asistente: string }) {
  const router = useRouter();
  const [apagadas, setApagadas] = useState<ReadonlySet<string>>(new Set());
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const [vista, setVista] = useState(VISTA_SIN_MEDIR);
  const [medido, setMedido] = useState(false);
  /** Cuánto se enseña y la proporción del lienzo, a la que se acomoda todo. */
  const [como, setComo] = useState(SIN_MEDIR);
  const telefono = como.medida.telefono === true;
  const [, setCuadro] = useState(0);
  const [foco, setFoco] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const grafo = useRef<{ nodos: Nodo[]; aristas: Arista[]; como: typeof SIN_MEDIR | null }>({ nodos: [], aristas: [], como: null });
  const arrastre = useRef<{ id: string | null; movio: boolean; px: number; py: number } | null>(null);
  const punteros = useRef(new Map<number, { x: number; y: number }>());
  /** El cuadro pedido, o 0 si está quieto. */
  const animando = useRef(0);
  /** El tamaño del lienzo para el que se eligió. */
  const lienzo = useRef({ w: 0, h: 0 });
  /** Recién armado, con cada cosa ya en su lugar: no hace falta moverlo. */
  const quieto = useRef(false);
  // Mientras nadie mueva ni acerque el mapa, la vista se ajusta sola al grafo y al tamaño del lienzo.
  const auto = useRef(true);
  const ajustarRef = useRef<() => void>(() => {});
  /** La última que se abrió: si no cabe todo, se ve esa. */
  const ultima = useRef<string | null>(null);

  const animar = useCallback(() => {
    if (animando.current || (telefono && arrastre.current?.id)) return;
    // En el teléfono todo sale ya en su lugar; con «reducir movimiento» se acomoda de una vez, sin verse mover.
    if (telefono || (!arrastre.current?.id && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      if (!telefono) acomodar(grafo.current, como.forma);
      setCuadro((c) => c + 1);
      ajustarRef.current();
      return;
    }
    let vueltas = 0;
    const cuadro = () => {
      const { nodos, aristas } = grafo.current;
      const seMueven = paso(nodos, aristas, arrastre.current?.id ?? null, como.forma) > nodos.length * 0.06;
      setCuadro((c) => c + 1);
      vueltas++;
      if ((seMueven || arrastre.current?.id) && vueltas < 600) animando.current = requestAnimationFrame(cuadro);
      else {
        animando.current = 0;
        ajustarRef.current();
      }
    };
    animando.current = requestAnimationFrame(cuadro);
  }, [telefono, como]);
  // Al cambiar de tamaño o salir de la pantalla, lo que venía moviéndose se detiene.
  useEffect(
    () => () => {
      cancelAnimationFrame(animando.current);
      animando.current = 0;
    },
    [animar],
  );

  // Rearma el grafo al prender, apagar, abrir o recoger una fuente, conservando dónde quedó cada nodo. Para otro tamaño se
  // acomoda de nuevo antes de dibujarlo, salvo lo que el corredor puso en un lugar.
  useMemo(() => {
    const deAntes = grafo.current.como === como;
    const previos = new Map(telefono ? [] : grafo.current.nodos.filter((n) => deAntes || n.fijo).map((n) => [n.id, n]));
    grafo.current = { ...armar(ramas, asistente, new Set(ramas.map((r) => r.clave).filter((c) => !apagadas.has(c))), abiertas, previos, como.medida), como };
    if (deAntes) return;
    quieto.current = true;
    if (!telefono) acomodar(grafo.current, como.forma);
  }, [ramas, asistente, apagadas, abiertas, telefono, como]);
  useEffect(() => {
    if (!quieto.current) return animar();
    quieto.current = false;
    ajustarRef.current();
  }, [apagadas, abiertas, animar]);

  /** De un punto de la pantalla a las coordenadas del mapa. */
  const aMapa = (cx: number, cy: number) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: vista.x + ((cx - r.left) / r.width) * vista.w, y: vista.y + ((cy - r.top) / r.height) * vista.h };
  };

  const zoom = (factor: number, cx?: number, cy?: number) => {
    auto.current = false;
    setVista((v) => {
      const w = Math.min(Math.max(v.w * factor, 240), 3000);
      const h = (w * v.h) / v.w;
      const r = svg.current?.getBoundingClientRect();
      const fx = r && cx !== undefined ? (cx - r.left) / r.width : 0.5;
      const fy = r && cy !== undefined ? (cy - r.top) / r.height : 0.5;
      return { x: v.x + (v.w - w) * fx, y: v.y + (v.h - h) * fy, w, h };
    });
  };

  // La rueda acerca el mapa sin mover la página.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY);
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
  }, []);

  const alPresionar = (e: React.PointerEvent, id: string | null) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    arrastre.current = { id, movio: false, px: e.clientX, py: e.clientY };
    if (id) animar();
  };

  const alMover = (e: React.PointerEvent) => {
    const antes = punteros.current.get(e.pointerId);
    if (!antes) return;
    // Dos dedos: acercar o alejar.
    if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      const otro = (a === antes ? b : a)!;
      const d0 = Math.hypot(antes.x - otro.x, antes.y - otro.y);
      const d1 = Math.hypot(e.clientX - otro.x, e.clientY - otro.y);
      punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (arrastre.current) arrastre.current.movio = true;
      if (d0 > 0 && d1 > 0) zoom(d0 / d1, (e.clientX + otro.x) / 2, (e.clientY + otro.y) / 2);
      return;
    }
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const a = arrastre.current;
    if (!a) return;
    if (Math.hypot(e.clientX - a.px, e.clientY - a.py) > 4) a.movio = true;
    if (a.id) {
      const n = grafo.current.nodos.find((x) => x.id === a.id);
      if (!n || !a.movio) return;
      Object.assign(n, aMapa(e.clientX, e.clientY), { fijo: true });
      setCuadro((c) => c + 1);
    } else {
      const r = svg.current!.getBoundingClientRect();
      auto.current = false;
      setVista((v) => ({ ...v, x: v.x - ((e.clientX - antes.x) / r.width) * v.w, y: v.y - ((e.clientY - antes.y) / r.height) * v.h }));
    }
  };

  /** Una fuente se abre o se recoge; un elemento lleva a donde se cambia. */
  const abrir = (n: Nodo) => {
    if (n.href) return router.push(n.href);
    const rama = n.rama;
    if (!rama) return;
    const seAbre = !abiertas.has(rama);
    ultima.current = seAbre ? rama : null;
    // En el teléfono se ve una a la vez.
    if (telefono) auto.current = true;
    setAbiertas(telefono ? new Set(seAbre ? [rama] : []) : con(abiertas, rama));
  };

  const alSoltar = (e: React.PointerEvent, nodo?: Nodo) => {
    punteros.current.delete(e.pointerId);
    const a = arrastre.current;
    arrastre.current = null;
    // Un toque, sin arrastrar.
    if (a && !a.movio && nodo && e.type === "pointerup") abrir(nodo);
  };

  const ajustar = () => {
    const r = svg.current?.getBoundingClientRect();
    if (!r?.width || !r.height) return;
    // En un lienzo de otro tamaño cabe más o menos: se rearma y vuelve aquí.
    if (Math.abs(r.width - lienzo.current.w) > 40 || Math.abs(r.height - lienzo.current.h) > 40 || r.width < ANCHO_TELEFONO !== telefono) {
      lienzo.current = { w: r.width, h: r.height };
      return setComo({ medida: medidaPara(ramas, asistente, r.width, r.height), forma: r.width / r.height });
    }
    setVista(vistaInicial(grafo.current.nodos, r.width, r.height, ultima.current));
    setMedido(true);
  };
  ajustarRef.current = () => {
    if (auto.current) ajustar();
  };
  // Al abrir y cuando cambia el tamaño del lienzo: lo mismo que hace «Centrar».
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const o = new ResizeObserver(() => ajustarRef.current());
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const centrar = () => {
    for (const n of grafo.current.nodos) n.fijo = false;
    auto.current = true;
    ultima.current = null;
    // En el teléfono, de vuelta a todas las fuentes.
    if (telefono) return setAbiertas(new Set());
    ajustar();
    animar();
  };

  /** Con el teclado: lo que recibe el foco se trae a la vista. */
  const alEnfocar = (e: React.FocusEvent, n: Nodo) => {
    setFoco(n.id);
    if (!e.currentTarget.matches(":focus-visible")) return;
    const dentro = n.x > vista.x + 60 && n.x < vista.x + vista.w - 60 && n.y > vista.y + 40 && n.y < vista.y + vista.h - 40;
    if (dentro) return;
    auto.current = false;
    setVista((v) => ({ ...v, x: n.x - v.w / 2, y: n.y - v.h / 2 }));
  };

  const { nodos, aristas } = grafo.current;
  const porId = new Map(nodos.map((n) => [n.id, n]));
  // Con algo señalado, lo de las otras fuentes se atenúa.
  const enFoco = (id: string) => {
    const f = foco ? porId.get(foco) : undefined;
    const n = porId.get(id);
    return !f || !n || f.tipo === "centro" || n.tipo === "centro" || n.rama === f.rama;
  };

  return (
    <div className="u-cerebro-mapa">
      <div className="u-cerebro-mapa-filtros" role="group" aria-label="Qué se ve en el mapa">
        {ramas.map((r) => (
          <button key={r.clave} type="button" className="u-cerebro-mapa-filtro" data-tono={r.tono} aria-pressed={!apagadas.has(r.clave)} onClick={() => setApagadas((s) => con(s, r.clave))}>
            {r.nombre} <span className="u-num">{r.hojas.length}</span>
          </button>
        ))}
      </div>

      <div className="u-cerebro-mapa-zoom" role="group" aria-label="Acercar el mapa">
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => zoom(1 / 1.25)} aria-label="Acercar">
          +
        </button>
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => zoom(1.25)} aria-label="Alejar">
          −
        </button>
        <button type="button" className="u-boton" data-tamano="chico" onClick={centrar}>
          Centrar
        </button>
      </div>
      <svg
        ref={svg}
        className="u-cerebro-mapa-lienzo"
        viewBox={`${vista.x} ${vista.y} ${vista.w} ${vista.h}`}
        data-medido={medido ? "si" : "no"}
        role="group"
        aria-label={`Mapa de lo que sabe ${asistente}`}
        onPointerDown={(e) => alPresionar(e, null)}
        onPointerMove={alMover}
        onPointerUp={(e) => alSoltar(e)}
        onPointerCancel={(e) => alSoltar(e)}
      >
        {aristas.map((e) => {
          const a = porId.get(e.de)!;
          const b = porId.get(e.a)!;
          return (
            <line
              key={`${e.de}-${e.a}`}
              x1={r1(a.x)}
              y1={r1(a.y)}
              x2={r1(b.x)}
              y2={r1(b.y)}
              className="u-cerebro-mapa-union"
              data-tono={b.tono}
              data-fuerte={a.tipo === "centro" ? "si" : undefined}
              data-apagada={enFoco(b.id) ? undefined : "si"}
            />
          );
        })}
        {nodos.map((n) => {
          const lado = haciaLaDerecha(n, porId.get(`r:${n.rama}`)) ? 1 : -1;
          const accion = n.tipo !== "centro";
          return (
            <g
              key={n.id}
              className="u-cerebro-mapa-nodo"
              data-tipo={n.tipo}
              data-tono={n.tono}
              data-apagada={enFoco(n.id) ? undefined : "si"}
              transform={`translate(${r1(n.x)} ${r1(n.y)})`}
              onPointerDown={(e) => alPresionar(e, n.id)}
              onPointerUp={(e) => alSoltar(e, n)}
              onPointerEnter={() => setFoco(n.id)}
              onPointerLeave={() => setFoco(null)}
              onFocus={(e) => alEnfocar(e, n)}
              onBlur={() => setFoco(null)}
              {...(accion && {
                tabIndex: 0,
                role: n.href ? "link" : "button",
                "aria-expanded": n.href ? undefined : abiertas.has(n.rama!),
                "aria-label": n.tipo === "rama" ? `${n.total} ${n.texto}` : nombreEntero(n.texto, n.letras ?? DIBUJO.letras),
                onKeyDown: (e: React.KeyboardEvent) => {
                  if (e.key !== "Enter" && (e.key !== " " || n.href)) return;
                  e.preventDefault();
                  abrir(n);
                },
              })}
            >
              {n.tipo === "hoja" ? (
                <>
                  {/* El dedo no tiene que atinarle al punto. */}
                  <circle r={22} className="u-cerebro-mapa-toque" />
                  <circle r={DIBUJO.hoja} />
                  <text aria-hidden x={14 * lado} y={5} textAnchor={lado > 0 ? "start" : "end"} fontSize={DIBUJO.letra}>
                    {nombreCorto(n.texto, foco === n.id ? 80 : (n.letras ?? DIBUJO.letras))}
                  </text>
                </>
              ) : (
                <>
                  <circle r={DIBUJO[n.tipo]} />
                  {n.tipo === "rama" && (
                    <text aria-hidden textAnchor="middle" y={-1} fontSize={20} fontWeight={700}>
                      {`${n.total} `}
                    </text>
                  )}
                  <text aria-hidden textAnchor="middle" y={n.tipo === "rama" ? 17 : 6} fontSize={n.tipo === "rama" ? 12.5 : 17} fontWeight={n.tipo === "rama" ? 600 : 700}>
                    {nombreCorto(n.texto, n.tipo === "rama" ? 13 : 10)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <p className="u-cerebro-mapa-pie">
        <span className="u-solo-pc">Arrastra para mover y acerca con la rueda. Toca una fuente para abrirla y un tema para ir a él.</span>
        <span className="u-solo-tel">Toca una fuente o un tema para abrirlo.</span>
      </p>
    </div>
  );
}
