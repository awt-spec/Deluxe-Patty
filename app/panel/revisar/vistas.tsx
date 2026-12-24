"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { ANCLA_CASAS, casaPedida, vistaDe, type HechoDeArriba } from "@/lib/panel/revisar-reglas";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Cabecera, Pagina, Pestanas } from "../ui/piezas";
import { useAncla } from "./ancla";

// Las dos partes de Revisar: quiénes esperan y las casas nuevas que le sirven a alguien. Se pasa de una a otra sin pedirle nada al
// servidor, y lo que se llevaba a medias en cada una sigue ahí.

export function Vistas({ resumen, esperan, casas, porRevisar, paraClientes }: { resumen: HechoDeArriba[]; esperan: number; casas: number; porRevisar: ReactNode; paraClientes: ReactNode }) {
  const q = useSearchParams();
  const ancla = useAncla();
  const pedido = { ver: q.get("ver"), chat: q.get("chat"), ancla };
  const clave = Object.values(pedido).join("|");
  // Se decide al llegar o al pedir otra: que se resuelva la última respuesta no la saca de donde está.
  const [abierta, setAbierta] = useState({ clave, vista: vistaDe(pedido, { respuestas: esperan, casas }) });
  if (abierta.clave !== clave) setAbierta({ clave, vista: vistaDe(pedido, { respuestas: esperan, casas }) });
  const { vista } = abierta;

  // La casa que se tocó en Inicio o en «Lo que sigue», ya abierta y con su pestaña a la vista. El navegador no la encuentra solo: al llegar,
  // lo primero que se dibuja es el esqueleto.
  const casa = casaPedida(vista, ancla);
  useEffect(() => {
    if (casa) document.getElementById(casa)?.scrollIntoView();
  }, [casa]);

  const pasar = (e: MouseEvent<HTMLElement>) => {
    const pestana = (e.target as HTMLElement).closest("a");
    // Con Ctrl, Mayús o el botón del medio se abre aparte, como cualquier enlace.
    if (!pestana || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!pestana.hasAttribute("aria-current")) window.history.pushState(null, "", pestana.href);
  };

  const hechos = (
    <span className="u-revisar-resumen">
      {resumen.map(({ texto, href, deCasas }) => (
        <span key={texto} data-casas={deCasas && esperan > 0 ? "si" : undefined}>
          {href ? (
            <EnlaceRapido href={href} className="u-revisar-resumen-enlace">
              {texto}
            </EnlaceRapido>
          ) : (
            texto
          )}
        </span>
      ))}
    </span>
  );

  return (
    <Pagina className="u-revisar">
      <Cabecera titulo="Revisar" apoyo={hechos} migas={[{ texto: "Chats", href: "/panel/conversaciones" }, { texto: "Revisar" }]}>
        <div className="u-revisar-pestanas" onClickCapture={pasar}>
          <Pestanas
            etiqueta="Qué revisar"
            actual={vista}
            items={[
              { id: "respuestas", nombre: "Por revisar", href: "/panel/revisar?ver=respuestas", numero: esperan, tonoNumero: esperan ? "ambar" : "gris", dataPatty: "revisar-respuestas" },
              { id: "casas", nombre: "Casas para tus clientes", href: "/panel/revisar?ver=casas", numero: casas, tonoNumero: casas ? "verde" : "gris", dataPatty: ANCLA_CASAS },
            ]}
          />
        </div>
      </Cabecera>
      <section className="u-revisar-vista" aria-label="Por revisar" hidden={vista !== "respuestas"}>
        {porRevisar}
      </section>
      <section className="u-revisar-vista" aria-label="Casas para tus clientes" id={ANCLA_CASAS} hidden={vista !== "casas"}>
        {paraClientes}
      </section>
    </Pagina>
  );
}
