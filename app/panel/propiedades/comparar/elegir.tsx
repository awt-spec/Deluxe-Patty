"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { rutaDeComparar } from "@/lib/crm/comparar-casas";
import type { Casa } from "@/lib/crm/casas";
import { nombreEstado, precioDe } from "@/lib/crm/lista-casas";
import { IconoAgregar, IconoCamara, IconoDocumento } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { avisar } from "../../ui/aviso-flotante";
import { Dialogo } from "../../ui/dialogo";
import { CampoElegir } from "../../ui/elegir";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Tarjeta } from "../../ui/piezas";
import { UnoDeSuLista } from "../ciclo";

// Lo que se toca al comparar: agregar otra casa, para quién son y copiar el mensaje.

type OpcionDeCasa = Pick<Casa, "id" | "titulo" | "codigo" | "zona" | "precio" | "moneda" | "operacion" | "portada" | "estado">;
const GRUPO = { activa: "En oferta", reservada: "En oferta", inactiva: "Pausadas", vendida: "Vendidas y alquiladas", alquilada: "Vendidas y alquiladas" } as const;
const ORDEN = ["En oferta", "Pausadas", "Vendidas y alquiladas"];

const enCuanto = (c: OpcionDeCasa) => {
  const p = precioDe(c);
  return p ? `${p.monto}${p.alMes ? " al mes" : ""}` : "Sin precio";
};

/** Cambia la dirección sin mover la pantalla; mientras llega, lo que hay se queda a la vista. */
function useIr() {
  const router = useRouter();
  const [cargando, empezar] = useTransition();
  return { cargando, ir: (casas: string[], cliente: string | null) => empezar(() => router.replace(rutaDeComparar(casas, cliente), { scroll: false })) };
}

export function AgregarCasa({ elegidas, cliente, faltan, opciones, sugeridas }: { elegidas: string[]; cliente: string | null; /** Cuántas faltan para poder comparar. */ faltan: number; opciones: OpcionDeCasa[]; sugeridas: { id: string; porque: string | null }[] }) {
  const { ir, cargando } = useIr();
  const lista = useMemo(
    () =>
      opciones
        .map((c) => ({ valor: c.id, nombre: c.titulo, detalle: [enCuanto(c), c.zona, c.codigo, c.estado === "reservada" && nombreEstado(c.estado)].filter(Boolean).join(" · "), foto: c.portada, grupo: GRUPO[c.estado] }))
        .sort((a, b) => ORDEN.indexOf(a.grupo) - ORDEN.indexOf(b.grupo)),
    [opciones],
  );
  const parecidas = sugeridas.flatMap((s) => {
    const casa = opciones.find((o) => o.id === s.id);
    return casa ? [{ casa, porque: s.porque }] : [];
  });
  return (
    <Tarjeta titulo={faltan === 2 ? "Elige de 2 a 4 casas" : faltan === 1 ? "Elige otra para compararla" : "Agregar otra"} className="u-comparar-agregar">
      <div className="u-comparar-elegir" aria-busy={cargando}>
        {/* Al agregar una, el campo queda vacío para la siguiente. */}
        <CampoElegir key={elegidas.join()} nombre="casa" etiqueta="Buscar una casa" sinEtiqueta opciones={lista} marcador="Título, código o zona" sinResultados="No tienes una casa así." alCambiar={(id) => id && ir([...elegidas, id], cliente)} />
        {parecidas.length > 0 && (
          <ul className="u-comparar-sugeridas">
            {parecidas.map(({ casa: c, porque }) => (
              <li key={c.id}>
                <EnlaceRapido href={rutaDeComparar([...elegidas, c.id], cliente)} replace={elegidas.length > 0} scroll={false} className="u-comparar-sugerida">
                  <span className="u-comparar-mini">{c.portada ? <Miniatura src={c.portada} ancho={160} loading="lazy" decoding="async" /> : <IconoCamara tamano={18} />}</span>
                  <span className="u-comparar-sugerida-texto">
                    <strong>{c.titulo}</strong>
                    <span className="u-comparar-sugerida-datos">
                      <span>{enCuanto(c)}</span>
                      {c.zona && <span>{c.zona}</span>}
                    </span>
                    {porque && <small>{porque}</small>}
                  </span>
                  <IconoAgregar tamano={18} />
                  <span className="u-oculto">Agregarla</span>
                </EnlaceRapido>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Tarjeta>
  );
}

export interface Quien {
  id: string;
  nombre: string;
  corto: string;
  /** Lo que busca, en una línea; null si no está anotado. */
  busca: string | null;
}
export function ParaQuien({ elegidas, quien }: { elegidas: string[]; quien: Quien | null }) {
  const { ir } = useIr();
  const [eligiendo, setEligiendo] = useState(false);
  return (
    <Tarjeta
      titulo="¿Para quién son?"
      className="u-comparar-para"
      accion={
        quien && !eligiendo ? (
          <button type="button" className="u-enlace" onClick={() => setEligiendo(true)}>
            Cambiar
          </button>
        ) : undefined
      }
    >
      <div className="u-comparar-elegir">
        {quien && !eligiendo ? (
          <>
            <p>
              <EnlaceRapido href={`/panel/clientes/${quien.id}`} className="u-comparar-quien">
                {quien.nombre}
              </EnlaceRapido>
            </p>
            {quien.busca ? (
              <p className="u-suave u-chico">Busca: {quien.busca}</p>
            ) : (
              <p className="u-suave u-chico">
                Todavía no has anotado qué busca.{" "}
                <EnlaceRapido href={`/panel/clientes/${quien.id}`} className="u-enlace">
                  Anotarlo en su ficha
                </EnlaceRapido>
              </p>
            )}
            <button type="button" className="u-boton" data-tamano="chico" onClick={() => ir(elegidas, null)}>
              Quitar a {quien.corto}
            </button>
          </>
        ) : eligiendo ? (
          <>
            <UnoDeSuLista
              etiqueta="Tu cliente"
              alElegir={(id) => {
                if (!id) return;
                setEligiendo(false);
                ir(elegidas, id);
              }}
            />
            <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={() => setEligiendo(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <>
            <p className="u-suave u-chico">Elige un cliente y verás qué cumple cada casa de lo que busca.</p>
            <button type="button" className="u-boton" data-tamano="chico" onClick={() => setEligiendo(true)}>
              Elegir un cliente
            </button>
          </>
        )}
      </div>
    </Tarjeta>
  );
}

export function CopiarParaWhatsapp({ texto }: { texto: string }) {
  const [aMano, setAMano] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar({ texto: "Copiado. Pégalo en el chat de WhatsApp.", tono: "bien" });
    } catch {
      // Hay navegadores que no dejan copiar solos: se muestra para copiarlo a mano.
      setAMano(true);
    }
  };
  return (
    <>
      <button type="button" className="u-boton" data-tipo="primario" onClick={() => void copiar()}>
        <IconoDocumento tamano={18} />
        Copiar para WhatsApp
      </button>
      <Dialogo abierto={aMano} alCerrar={() => setAMano(false)} titulo="Cópialo de aquí">
        <p className="u-dialogo-texto">Tu navegador no me dejó copiarlo solo. Selecciona todo y cópialo.</p>
        <textarea className="u-entrada" rows={12} readOnly value={texto} aria-label="El mensaje para WhatsApp" onFocus={(e) => e.target.select()} />
      </Dialogo>
    </>
  );
}
