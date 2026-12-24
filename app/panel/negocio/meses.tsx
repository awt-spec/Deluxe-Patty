"use client";

import { useState, type CSSProperties } from "react";
import { montoClaro } from "@/lib/crm/contable";
import type { Moneda, Montos } from "@/lib/crm/dinero";
import { cuantos, enlaceLista, mayuscula, montoCorto, NOMBRE_MONEDA } from "@/lib/panel/resultados-reglas";

export interface MesDibujado {
  /** "2026-12". */
  clave: string;
  /** "Diciembre de 2026", "dic" y el año solo donde hace falta decirlo. */
  nombre: string;
  corto: string;
  anio: number | null;
  ganado: Montos;
  cierres: number;
  enCurso: boolean;
  /** Entra en el periodo que se está viendo. */
  elegido: boolean;
}

/** En el teléfono caben seis meses con su monto encima. */
const EN_TELEFONO = 6;
const OTRA: Record<Moneda, Moneda> = { USD: "CRC", CRC: "USD" };
const SIGNO: Record<Moneda, string> = { USD: "$", CRC: "₡" };
const cuantosCierres = (n: number) => (n ? cuantos(n, "cierre", "cierres") : "Sin cierres");

/** Una gráfica por moneda, una debajo de la otra: juntas, los colones aplastarían a los dólares. En el teléfono se elige cuál. */
export function GraficaMeses({ meses, monedas }: { meses: MesDibujado[]; monedas: Moneda[] }) {
  const [elegida, setElegida] = useState(monedas[0]);
  // Al pasar de ventas a alquileres puede que en la que estaba elegida ya no haya nada.
  const enTelefono = elegida && monedas.includes(elegida) ? elegida : monedas[0];
  return (
    <div className="u-resultados-meses">
      {monedas.length > 1 && (
        <div className="u-segmento u-solo-tel u-resultados-moneda" role="group" aria-label="Moneda">
          {monedas.map((k) => (
            <button key={k} type="button" className="u-segmento-opcion" aria-pressed={k === enTelefono} onClick={() => setElegida(k)}>
              {mayuscula(NOMBRE_MONEDA[k])}
            </button>
          ))}
        </div>
      )}
      {monedas.map((k) => (
        <UnaMoneda key={k} meses={meses} moneda={k} varias={monedas.length > 1} aqui={k === enTelefono} />
      ))}
    </div>
  );
}

function UnaMoneda({ meses, moneda, varias, aqui }: { meses: MesDibujado[]; moneda: Moneda; varias: boolean; aqui: boolean }) {
  // Todas las barras miden desde cero contra el mes más alto de los que se ven.
  const mayor = (lista: MesDibujado[]) => Math.max(1, ...lista.map((m) => m.ganado[moneda]));
  const [enPc, enTel] = [mayor(meses), mayor(meses.slice(-EN_TELEFONO))];
  return (
    <figure className={aqui ? "u-resultados-moneda-una" : "u-resultados-moneda-una u-solo-pc"}>
      {/* En el teléfono lo dice el botón elegido; si hay una sola moneda, este renglón, porque ahí los montos van sin su signo. */}
      <figcaption className={`u-resultados-moneda-titulo ${varias ? "u-solo-pc" : "u-solo-tel"}`}>En {NOMBRE_MONEDA[moneda]}</figcaption>
      <ol className="u-resultados-columnas" aria-label={`Comisiones por mes en ${NOMBRE_MONEDA[moneda]}`}>
        {meses.map((m) => (
          <UnMes key={m.clave} m={m} moneda={moneda} alto={{ "--alto": m.ganado[moneda] / enPc, "--alto-tel": m.ganado[moneda] / enTel } as CSSProperties} />
        ))}
      </ol>
    </figure>
  );
}

function UnMes({ m, moneda, alto }: { m: MesDibujado; moneda: Moneda; alto: CSSProperties }) {
  const monto = m.ganado[moneda];
  const otra = OTRA[moneda];
  const enOtra = m.ganado[otra];
  const dentro = (
    <>
      <span className="u-resultados-mes-dibujo" style={alto} aria-hidden>
        {monto > 0 ? (
          <>
            <span className="u-resultados-mes-monto">
              <span className="u-resultados-mes-exacto">{montoClaro(monto, moneda)}</span>
              <span className="u-resultados-mes-corto">
                <span className="u-resultados-mes-signo">{SIGNO[moneda]}</span>
                {montoCorto(monto, moneda).slice(1)}
              </span>
            </span>
            <span className="u-resultados-mes-barra" />
          </>
        ) : (
          // Un mes que solo tuvo colones no puede verse como un mes en cero.
          enOtra > 0 && <span className="u-resultados-mes-otra">en {SIGNO[otra]}</span>
        )}
      </span>
      <span className="u-resultados-mes-nombre" aria-hidden>
        {m.corto}
        {(m.enCurso || m.anio) && <small className="u-resultados-mes-nota">{m.enCurso ? "en curso" : m.anio}</small>}
      </span>
      <span className="u-oculto">
        {m.nombre}: {montoClaro(monto, moneda)}. {cuantosCierres(m.cierres)}.
      </span>
      <span className="u-globo u-resultados-globo" aria-hidden>
        <span className="u-globo-titulo">{m.nombre}</span>
        {monto > 0 && <span className="u-globo-linea">{montoClaro(monto, moneda)}</span>}
        {enOtra > 0 && <span className="u-globo-linea">{montoClaro(enOtra, otra)}</span>}
        <span className="u-globo-detalle">{cuantosCierres(m.cierres)}</span>
      </span>
    </>
  );
  return (
    <li className="u-resultados-mes" data-elegido={m.elegido || undefined} data-actual={m.enCurso || undefined}>
      {m.cierres > 0 ? (
        <a href={enlaceLista(`mes-${m.clave}`)} className="u-resultados-mes-zona">
          {dentro}
        </a>
      ) : (
        <span className="u-resultados-mes-zona">{dentro}</span>
      )}
    </li>
  );
}
