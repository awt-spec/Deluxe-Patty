"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { NIVEL_INTERES, porMoneda, sinPartirHora, totalesActivos, totalesCerrados, type Elegido, type FilaLista } from "@/lib/crm/lista-clientes";
import { AYUDA_ETAPA, ETAPAS, NOMBRE_ETAPA, type Etapa } from "@/lib/crm/perfil";
import { IconoMas } from "../iconos";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Numero, TONO_ETAPA } from "../ui/piezas";
import { useAcciones } from "./(lista)/acciones-cliente";

// El tablero de Clientes, para la computadora: una columna por etapa. Cada cliente se arrastra a cualquier altura de la columna o se
// mueve con el botón de su tarjeta (con el teclado o el dedo). En Cerró y Perdido solo están los de este mes: el resto, en la tabla.

type HacerEnlace = (cambios: Partial<Elegido>, antes?: () => void) => { href: string; onClick: (ev: React.MouseEvent) => void };

const TODOS = { cerrado: "cerrados", perdido: "perdidos" } as const;

/** Quien no ha dicho su nombre sale con su teléfono: si no cabe, se parte después del «+506» y no en medio del número. */
const sinPartirNumero = (nombre: string) => nombre.replace(/(\d{4}) (\d{4})$/, "$1\u00a0$2");

export function Tablero({ filas, cerrados, perdidos, enlace }: { /** Los que se ven: los activos del filtro y los que cerraron o se perdieron este mes. */ filas: FilaLista[]; /** Cuántos hay en total. */ cerrados: number; perdidos: number; enlace: HacerEnlace }) {
  const { mover } = useAcciones();
  const [lleva, setLleva] = useState<string | null>(null);
  const [encima, setEncima] = useState<Etapa | null>(null);
  const total: Partial<Record<Etapa, number>> = { cerrado: cerrados, perdido: perdidos };

  const soltar = (ev: React.DragEvent, etapa: Etapa) => {
    ev.preventDefault();
    setEncima(null);
    setLleva(null);
    const f = filas.find((x) => x.c.id === ev.dataTransfer.getData("text/plain"));
    // Soltarlo donde estaba es arrepentirse: en Cerró abría la ventana de la venta.
    if (f && f.c.etapa !== etapa) mover(f, etapa);
  };

  return (
    <ol className="u-clientes-tablero" aria-label="Clientes por etapa">
      {ETAPAS.map((etapa) => {
        const suyas = filas.filter((f) => f.c.etapa === etapa);
        const deMes = etapa === "cerrado" || etapa === "perdido";
        return (
          <li
            key={etapa}
            className="u-clientes-columna"
            data-etapa={etapa}
            data-encima={encima === etapa ? "si" : undefined}
            aria-label={`${NOMBRE_ETAPA[etapa]}${deMes ? " este mes" : ""}: ${suyas.length}`}
            onDragOver={(ev) => {
              if (!lleva) return;
              ev.preventDefault();
              ev.dataTransfer.dropEffect = "move";
              if (encima !== etapa) setEncima(etapa);
            }}
            onDragLeave={(ev) => !ev.currentTarget.contains(ev.relatedTarget as Node | null) && setEncima(null)}
            onDrop={(ev) => soltar(ev, etapa)}
          >
            <header className="u-clientes-columna-cabeza" title={AYUDA_ETAPA[etapa]}>
              <h2 className="u-clientes-columna-titulo">
                <span className="u-clientes-punto" data-tono={TONO_ETAPA[etapa]} aria-hidden />
                {NOMBRE_ETAPA[etapa]}
                <Numero>{suyas.length}</Numero>
              </h2>
              <Suma etapa={etapa} filas={suyas} />
            </header>
            {suyas.length > 0 ? (
              <ul className="u-clientes-columna-lista" aria-label={NOMBRE_ETAPA[etapa]}>
                {suyas.map((f) => (
                  <Tarjeta key={f.c.id} f={f} lleva={lleva === f.c.id} alTomar={setLleva} alSoltar={() => (setLleva(null), setEncima(null))} />
                ))}
              </ul>
            ) : (
              <p className="u-clientes-columna-nadie">{lleva ? "Suéltalo aquí" : deMes ? "Ninguno este mes" : "Nadie por ahora"}</p>
            )}
            {deMes && total[etapa]! > suyas.length && (
              <a className="u-enlace u-clientes-columna-todos" {...enlace({ ver: TODOS[etapa], etapa: "", falta: "" })}>
                Ver los {total[etapa]}
                <span className="u-oculto"> de {NOMBRE_ETAPA[etapa]}</span>
              </a>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Cuánto suma la columna: cada casa una vez, cada moneda en su renglón y la renta de un mes aparte. En Cerró, lo que ganó. */
function Suma({ etapa, filas }: { etapa: Etapa; filas: FilaLista[] }) {
  if (etapa === "perdido") return null;
  const t = etapa === "cerrado" ? totalesCerrados(filas) : totalesActivos(filas);
  const montos = etapa === "cerrado" ? porMoneda(t.comision).map((m) => `Ganaste ${m}`) : [...porMoneda(t.ventas), ...porMoneda(t.rentas).map((m) => `${m} al mes`)];
  if (!montos.length) return null;
  return (
    <p className="u-clientes-columna-suma">
      {montos.map((m) => (
        <span key={m}>{m}</span>
      ))}
    </p>
  );
}

function Tarjeta({ f, lleva, alTomar, alSoltar }: { f: FilaLista; lleva: boolean; alTomar: (id: string) => void; alSoltar: () => void }) {
  const { menu } = useAcciones();
  const router = useRouter();
  const ficha = `/panel/clientes/${f.c.id}`;
  const { cierre, perdida } = f;
  const vale = cierre ? cierre.precio && { texto: cierre.precio, alMes: cierre.alMes, fuerte: true } : f.valor && !perdida && { ...f.valor, fuerte: f.valor.de === "oferta" };
  const casa = cierre?.casa?.titulo ?? f.casa?.titulo ?? (f.pide && `Busca ${f.pide.que}`);
  return (
    <li
      className="u-clientes-tarjeta"
      draggable
      data-lleva={lleva ? "si" : undefined}
      onDragStart={(ev) => {
        ev.dataTransfer.setData("text/plain", f.c.id);
        ev.dataTransfer.effectAllowed = "move";
        alTomar(f.c.id);
      }}
      onDragEnd={alSoltar}
      onClick={(ev) => {
        if ((ev.target as HTMLElement).closest("a, button") || window.getSelection()?.toString()) return;
        if (ev.metaKey || ev.ctrlKey) window.open(ficha, "_blank", "noopener");
        else router.push(ficha);
      }}
    >
      <EnlaceRapido href={ficha} className="u-clientes-tarjeta-nombre" draggable={false} title={f.nombre}>
        {sinPartirNumero(f.nombre)}
      </EnlaceRapido>
      {vale && (
        <span className="u-clientes-monto" data-fuerte={vale.fuerte ? "si" : undefined}>
          {vale.texto}
          {vale.alMes && <small> al mes</small>}
        </span>
      )}
      {perdida ? (
        <span className="u-clientes-tarjeta-casa">{perdida.motivo ?? "Sin motivo anotado"}</span>
      ) : (
        casa && (
          <span className="u-clientes-tarjeta-casa u-corto" title={casa}>
            {casa}
          </span>
        )
      )}
      {f.casa?.aviso && <small className="u-clientes-ojo">{f.casa.aviso}</small>}
      {cierre?.comision && <span className="u-clientes-tarjeta-casa">Ganaste {cierre.comision}</span>}
      {!cierre && !perdida && f.paso && (
        <span className="u-clientes-tarjeta-paso" data-tono={f.paso.tono}>
          <span className="u-clientes-paso-texto" title={f.paso.texto}>
            {sinPartirHora(f.paso.texto)}
          </span>
          {f.paso.detalle && <small>{f.paso.detalle}</small>}
        </span>
      )}
      <span className="u-clientes-tarjeta-pie">
        {f.c.interes && (
          <span className="u-clientes-tarjeta-interes" title={f.c.interes.razones.join(", ")}>
            <span className="u-clientes-punto" data-nivel={f.c.interes.nivel} aria-hidden />
            {NIVEL_INTERES[f.c.interes.nivel]}
          </span>
        )}
        <button type="button" className="u-boton-icono u-clientes-tarjeta-mover" aria-haspopup="dialog" aria-label={`Mover a ${f.nombre} a otra etapa`} title="Mover a…" onClick={(ev) => menu(f, ev.currentTarget, "etapa")}>
          <IconoMas tamano={18} />
        </button>
      </span>
    </li>
  );
}
