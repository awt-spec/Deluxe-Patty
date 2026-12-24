"use client";

import { use, useEffect, useRef, useState } from "react";
import { cambioDePrecio, comoCifra } from "@/lib/crm/casas-ventanas";
import { monedaDe } from "@/lib/crm/dinero";
import type { Resultado } from "@/lib/panel/resultado";
import { precioEscrito } from "@/lib/propiedades/datos-casa";
import { BotonEnviar } from "../../boton-enviar";
import { IconoLapiz } from "../../iconos";
import { Formulario } from "../../ui/formulario";
import { ContextoFormulario } from "../../ui/formulario-contexto";
import { cambiarPrecio as guardarPrecio, deshacerCiclo } from "../ciclo-acciones";
import { CampoPrecio } from "../formulario-bloques";
import { useFicha } from "./contexto";

/** Se escribe «450 mil» y viaja como cifra, con la moneda que de verdad se quiso decir. */
function guardar(f: FormData): Promise<Resultado> {
  const { precio, moneda } = comoCifra({ precio: String(f.get("precio") ?? ""), moneda: monedaDe(String(f.get("moneda"))) });
  f.set("precio", precio);
  f.set("moneda", moneda);
  return guardarPrecio(f);
}

/** El precio, con el lápiz para cambiarlo ahí mismo. En una casa cerrada o que viene del sitio solo se lee. */
export function Precio() {
  const { f, precio: abierto, cambiarPrecio, mandaElSitio } = useFicha();
  const lapiz = useRef<HTMLButtonElement>(null);
  const seCambia = !f.cerrada && !mandaElSitio;
  const cerrar = () => {
    cambiarPrecio(false);
    lapiz.current?.focus();
  };
  return (
    <div className="u-casa-precio">
      <p className="u-casa-monto u-num" data-falta={f.precio ? undefined : "si"}>
        {f.precio ? f.precio.monto : "Sin precio"}
        {f.precio?.alMes && <span className="u-casa-al-mes"> al mes</span>}
      </p>
      {seCambia && (
        <button ref={lapiz} type="button" className="u-boton-icono" aria-label={f.precio ? "Cambiar el precio" : "Ponerle precio"} aria-expanded={abierto} onClick={() => cambiarPrecio(!abierto)}>
          <IconoLapiz tamano={17} />
        </button>
      )}
      {seCambia && abierto && <OtroPrecio alCerrar={cerrar} />}
    </div>
  );
}

function OtroPrecio({ alCerrar }: { alCerrar: () => void }) {
  const { casa } = useFicha().f;
  const caja = useRef<HTMLDivElement>(null);
  const [cambio, setCambio] = useState<string | null>(null);
  useEffect(() => {
    caja.current?.querySelector<HTMLInputElement>('input[name="precio"]')?.select();
    caja.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const leer = () => {
    const precio = caja.current?.querySelector<HTMLInputElement>('input[name="precio"]')?.value ?? "";
    const p = precioEscrito(precio, caja.current?.querySelector<HTMLSelectElement>('select[name="moneda"]')?.value, casa.operacion);
    setCambio(p.tipo === "bien" || p.tipo === "duda" ? cambioDePrecio({ precio: p.valor, moneda: p.moneda }, casa) : null);
  };
  return (
    <div
      ref={caja}
      className="u-casa-otro-precio"
      onInput={leer}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        alCerrar();
      }}
    >
      <Formulario accion={guardar} alDeshacer={deshacerCiclo} alListo={alCerrar} className="u-casa-otro-precio-forma" etiqueta="Cambiar el precio">
        <SinCorrerLaPagina />
        <input type="hidden" name="id" value={casa.id} />
        <CampoPrecio casa={casa} />
        {cambio && (
          <p className="u-suave u-num" role="status">
            {cambio}
          </p>
        )}
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
          <BotonEnviar tipo="primario" texto="Guardar" pendiente="Guardando…" />
        </div>
      </Formulario>
    </div>
  );
}

/**
 * Con un error, el formulario lleva el campo a media pantalla. Este va en la cabecera, que se queda fija al bajar: no se movería el campo
 * sino todo lo de abajo. Se queda donde estaba.
 */
function SinCorrerLaPagina() {
  const { error } = use(ContextoFormulario);
  useEffect(() => {
    if (!error || !window.matchMedia("(min-width: 900px)").matches) return;
    const y = window.scrollY;
    const cuadro = requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
    return () => cancelAnimationFrame(cuadro);
  }, [error]);
  return null;
}
