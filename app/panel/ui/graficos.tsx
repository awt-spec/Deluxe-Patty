"use client";

import { useEffect, useRef, useState } from "react";
import { compacto, marcasDelEje, miles } from "@/lib/panel/formato-panel";

// Gráficos del panel, dibujados aquí (sin librería): columnas por mes o por día y líneas. Al pasar, tocar o enfocar sale el
// detalle exacto; para lectores de pantalla va la misma información en una tabla oculta. Un solo eje: dos medidas de distinta
// escala (dólares y colones, plata y cantidad) van en dos gráficos.

export interface Serie {
  nombre: string;
  /** Variable de ui.css; si falta, la que toca por orden. */
  color?: string;
}

export interface PuntoGrafico {
  clave: string;
  /** Lo que va en el eje: "nov", "14". */
  nombre: string;
  /** Lo que dice el detalle: "Noviembre 2026". */
  titulo?: string;
  /** Un valor por serie. */
  valores: number[];
  /** El mismo valor como se lee ("$12.500"); si falta, el número. */
  textos?: string[];
  detalle?: string;
}

const colorDe = (s: Serie, i: number) => s.color ?? `var(--u-serie-${(i % 5) + 1})`;
const textoDe = (d: PuntoGrafico, i: number) => d.textos?.[i] ?? miles(d.valores[i] ?? 0);

function Leyenda({ series }: { series: Serie[] }) {
  return series.length < 2 ? null : (
    <div className="u-leyenda">
      {series.map((s, i) => (
        <span key={s.nombre} className="u-leyenda-serie" style={{ "--serie": colorDe(s, i) } as React.CSSProperties}>
          {s.nombre}
        </span>
      ))}
    </div>
  );
}

/** Los mismos datos en una tabla, para quien usa lector de pantalla. La caja es la que se esconde: una tabla no se deja encoger. */
function TablaOculta({ datos, series, etiqueta }: { datos: PuntoGrafico[]; series: Serie[]; etiqueta: string }) {
  return (
    <div className="u-oculto">
      <table>
        <caption>{etiqueta}</caption>
        <thead>
          <tr>
            <th scope="col">Cuándo</th>
            {series.map((s) => (
              <th key={s.nombre} scope="col">
                {s.nombre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.map((d) => (
            <tr key={d.clave}>
              <th scope="row">{d.titulo ?? d.nombre}</th>
              {series.map((s, i) => (
                <td key={s.nombre}>{textoDe(d, i)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Globo({ dato, series, izquierda, arriba }: { dato: PuntoGrafico; series: Serie[]; izquierda: number; arriba: number }) {
  return (
    <span className="u-globo" style={{ left: `clamp(80px, ${izquierda}%, calc(100% - 80px))`, top: arriba }}>
      <span className="u-globo-titulo">{dato.titulo ?? dato.nombre}</span>
      {series.map((s, i) => (
        <span key={s.nombre} className="u-globo-linea">
          <span className="u-leyenda-serie" style={{ "--serie": colorDe(s, i), color: "inherit" } as React.CSSProperties}>
            {s.nombre}
          </span>
          <strong className="u-num">{textoDe(dato, i)}</strong>
        </span>
      ))}
      {dato.detalle && <span className="u-globo-detalle">{dato.detalle}</span>}
    </span>
  );
}

/** Columnas por mes, semana o día. Con dos o más series van lado a lado; con `apiladas`, una encima de otra. */
export function Columnas({
  datos,
  series,
  etiqueta,
  alto = 190,
  apiladas = false,
  simbolo = "",
  resaltar,
}: {
  datos: PuntoGrafico[];
  series: Serie[];
  etiqueta: string;
  alto?: number;
  apiladas?: boolean;
  /** "$" o "₡" delante de las marcas del eje. */
  simbolo?: string;
  /** Clave de la columna que se compara (el mes en curso): las demás van más claras. */
  resaltar?: string;
}) {
  const [activo, setActivo] = useState<number | null>(null);
  const totalDe = (d: PuntoGrafico) => (apiladas ? d.valores.reduce((s, v) => s + v, 0) : Math.max(0, ...d.valores));
  const marcas = marcasDelEje(Math.max(...datos.map(totalDe), 0));
  const tope = marcas[marcas.length - 1] || 1;
  const cada = Math.max(1, Math.ceil(datos.length / 12));
  const dato = activo === null ? null : datos[activo];
  return (
    <figure className="u-grafico" aria-label={etiqueta}>
      <Leyenda series={series} />
      <div className="u-columnas" style={{ height: alto }} onPointerLeave={() => setActivo(null)}>
        <div className="u-columnas-eje" aria-hidden>
          {marcas.map((m) => (
            <span key={m} className="u-columnas-marca" style={{ bottom: `${(m / tope) * 100}%` }}>
              <span className="u-columnas-numero">
                {m > 0 ? simbolo : ""}
                {compacto(m)}
              </span>
            </span>
          ))}
        </div>
        <div className="u-columnas-bandas" style={{ gridTemplateColumns: `repeat(${datos.length}, minmax(0, 1fr))` }}>
          {datos.map((d, i) => (
            <div
              key={d.clave}
              className="u-columnas-banda"
              data-activa={activo === i ? "si" : undefined}
              data-apiladas={apiladas ? "si" : undefined}
              data-tenue={resaltar && resaltar !== d.clave ? "si" : undefined}
              tabIndex={0}
              role="img"
              aria-label={`${d.titulo ?? d.nombre}: ${series.map((s, k) => `${s.nombre} ${textoDe(d, k)}`).join(", ")}${d.detalle ? `. ${d.detalle}` : ""}`}
              onPointerEnter={() => setActivo(i)}
              onPointerDown={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
            >
              {series.map((s, k) => {
                const v = d.valores[k] ?? 0;
                return v > 0 ? <span key={s.nombre} className="u-columnas-barra" style={{ height: `${(v / tope) * 100}%`, background: colorDe(s, k) }} /> : null;
              })}
            </div>
          ))}
        </div>
        {dato && activo !== null && (
          <div className="u-columnas-globos">
            <Globo dato={dato} series={series} izquierda={((activo + 0.5) / datos.length) * 100} arriba={Math.max(0, alto * (1 - totalDe(dato) / tope) - 8)} />
          </div>
        )}
      </div>
      <div className="u-columnas-nombres" style={{ gridTemplateColumns: `repeat(${datos.length}, minmax(0, 1fr))` }} aria-hidden>
        {datos.map((d, i) => (
          <span key={d.clave} className="u-columnas-nombre" data-actual={resaltar === d.clave ? "si" : undefined}>
            {i % cada === 0 ? d.nombre : ""}
          </span>
        ))}
      </div>
      <TablaOculta datos={datos} series={series} etiqueta={etiqueta} />
    </figure>
  );
}

/** Líneas en el tiempo (hasta tres): mensajes por día, clientes nuevos por semana. */
export function Lineas({ datos, series, etiqueta, alto = 180 }: { datos: PuntoGrafico[]; series: Serie[]; etiqueta: string; alto?: number }) {
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(640);
  const [activo, setActivo] = useState<number | null>(null);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => e && setAncho(Math.max(160, Math.round(e.contentRect.width))));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const marcas = marcasDelEje(Math.max(0, ...datos.flatMap((d) => d.valores)));
  const tope = marcas[marcas.length - 1] || 1;
  const IZQ = 40;
  const util = ancho - IZQ - 8;
  const x = (i: number) => IZQ + (datos.length < 2 ? util / 2 : (i * util) / (datos.length - 1));
  const y = (v: number) => alto - (v / tope) * (alto - 10);
  const cada = Math.max(1, Math.ceil(datos.length / Math.max(3, Math.floor(util / 64))));
  const dato = activo === null ? null : datos[activo];
  const mover = (clientX: number) => {
    const r = caja.current?.getBoundingClientRect();
    if (!r || !datos.length) return;
    const i = Math.round(((clientX - r.left - IZQ) / util) * (datos.length - 1));
    setActivo(Math.max(0, Math.min(datos.length - 1, i)));
  };
  return (
    <figure className="u-grafico" aria-label={etiqueta}>
      <Leyenda series={series} />
      <div
        ref={caja}
        className="u-lineas"
        tabIndex={0}
        role="group"
        aria-label={`${etiqueta}. Con las flechas izquierda y derecha se lee punto por punto.`}
        onPointerMove={(e) => mover(e.clientX)}
        onPointerDown={(e) => mover(e.clientX)}
        onPointerLeave={() => setActivo(null)}
        onBlur={() => setActivo(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setActivo((a) => Math.max(0, Math.min(datos.length - 1, (a ?? (e.key === "ArrowRight" ? -1 : datos.length)) + (e.key === "ArrowRight" ? 1 : -1))));
        }}
      >
        <svg className="u-grafico-dibujo" width={ancho} height={alto + 22} viewBox={`0 0 ${ancho} ${alto + 22}`} aria-hidden focusable="false">
          {marcas.map((m) => (
            <g key={m}>
              <line x1={IZQ} x2={ancho} y1={y(m)} y2={y(m)} stroke={m === 0 ? "#c9d3cd" : "#e8edea"} strokeWidth={1} />
              <text x={IZQ - 8} y={y(m) + 4} textAnchor="end" fontSize={12} fill="#54656f">
                {compacto(m)}
              </text>
            </g>
          ))}
          {datos.map((d, i) =>
            i % cada === 0 ? (
              <text key={d.clave} x={x(i)} y={alto + 18} textAnchor={i === 0 ? "start" : "middle"} fontSize={12} fill="#54656f">
                {d.nombre}
              </text>
            ) : null,
          )}
          {activo !== null && <line x1={x(activo)} x2={x(activo)} y1={0} y2={alto} stroke="#8a989f" strokeWidth={1} strokeDasharray="3 3" />}
          {series.map((s, k) => (
            <path
              key={s.nombre}
              d={datos.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.valores[k] ?? 0).toFixed(1)}`).join("")}
              fill="none"
              stroke={colorDe(s, k)}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {dato &&
            activo !== null &&
            series.map((s, k) => <circle key={s.nombre} cx={x(activo)} cy={y(dato.valores[k] ?? 0)} r={4.5} fill={colorDe(s, k)} stroke="#fff" strokeWidth={2} />)}
        </svg>
        {dato && activo !== null && (
          <Globo dato={dato} series={series} izquierda={(x(activo) / ancho) * 100} arriba={Math.max(0, Math.min(...dato.valores.map(y)) - 10)} />
        )}
        <span className="u-oculto" role="status">
          {dato ? `${dato.titulo ?? dato.nombre}: ${series.map((s, k) => `${s.nombre} ${textoDe(dato, k)}`).join(", ")}` : ""}
        </span>
      </div>
      <TablaOculta datos={datos} series={series} etiqueta={etiqueta} />
    </figure>
  );
}
