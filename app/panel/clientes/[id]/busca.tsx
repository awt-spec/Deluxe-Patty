"use client";

import { useOptimistic, useRef } from "react";
import { montoClaro } from "@/lib/crm/contable";
import { monedaDe } from "@/lib/crm/dinero";
import type { Busca } from "@/lib/crm/perfil";
import { BotonEnviar } from "../../boton-enviar";
import { IconoLapiz } from "../../iconos";
import { CampoDinero } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { Tarjeta } from "../../ui/piezas";
import { deshacerCambio, guardarBusca } from "../acciones";
import { conCifra } from "../cifra";
import type { Ficha } from "./armar";
import { CampoZonas } from "./campo-zonas";
import { enElCampo } from "./cerrar-datos";
import { useFicha } from "./contexto";
import { buscaCuartos, TIPOS_CASA } from "./opciones";

// Lo que busca, dato por dato. Lo que se elige de una lista corta se guarda al tocarlo; lo que se escribe, con su botón.

const guardarEscrito = conCifra(guardarBusca, "presupuesto", "moneda");

type Dato = "operacion" | "tipo" | "zonas" | "presupuesto" | "cuartos";
const DATOS: { dato: Dato; nombre: string }[] = [
  { dato: "operacion", nombre: "Quiere" },
  { dato: "tipo", nombre: "Qué" },
  { dato: "zonas", nombre: "Dónde" },
  { dato: "presupuesto", nombre: "Paga hasta" },
  { dato: "cuartos", nombre: "Cuartos" },
];

function enPalabras(dato: Dato, b: Busca): string | null {
  switch (dato) {
    case "operacion":
      return b.operacion === "venta" ? "Comprar" : b.operacion === "alquiler" ? "Alquilar" : null;
    case "tipo":
      return b.tipo ? b.tipo.charAt(0).toUpperCase() + b.tipo.slice(1) : null;
    case "zonas":
      return b.zonas?.length ? b.zonas.join(", ") : null;
    case "presupuesto":
      return b.presupuesto_max ? `${montoClaro(b.presupuesto_max, monedaDe(b.moneda))}${b.operacion === "alquiler" ? " al mes" : ""}` : null;
    case "cuartos":
      return b.habitaciones ? `${b.habitaciones} o más` : null;
  }
}

export function LoQueBusca({ f }: { f: Pick<Ficha, "id" | "busca"> }) {
  return (
    <Tarjeta id="busca" titulo="Lo que busca" sinRelleno dataPatty="cliente-busca">
      {DATOS.filter(({ dato }) => dato !== "cuartos" || buscaCuartos(f.busca) || f.busca.habitaciones).map(({ dato, nombre }) => (
        <Corregible key={dato} dato={dato} nombre={nombre} cliente={f.id} busca={f.busca} />
      ))}
    </Tarjeta>
  );
}

/** De quien acaba de llegar, lo primero es saber qué quiere: cada pregunta se contesta ahí mismo. */
export function FaltaSaber({ f }: { f: Pick<Ficha, "id" | "alias" | "busca" | "falta"> }) {
  return (
    <Tarjeta titulo="Qué falta saber" apoyo={`Con esto te digo qué casas le sirven a ${f.alias}.`}>
      <ol className="u-cliente-preguntas">
        {f.falta.map(({ dato, pregunta }) => (
          <li key={dato} className="u-cliente-pregunta">
            <p className="u-cliente-paso-que">{pregunta}</p>
            <Respuesta dato={dato} cliente={f.id} busca={f.busca} />
          </li>
        ))}
      </ol>
    </Tarjeta>
  );
}

/** Un dato que se corrige al tocarlo. */
function Corregible({ dato, nombre, cliente, busca }: { dato: Dato; nombre: string; cliente: string; busca: Busca }) {
  const valor = enPalabras(dato, busca);
  const plegado = useRef<HTMLDetailsElement>(null);
  const cerrar = () => {
    if (!plegado.current) return;
    plegado.current.open = false;
    plegado.current.querySelector("summary")?.focus({ preventScroll: true });
  };
  return (
    // El mismo `name` en todos: al abrir uno se cierra el otro.
    <details ref={plegado} name="lo-que-busca" className="u-cliente-dato">
      <summary className="u-cliente-dato-cabeza">
        <span className="u-dato-nombre">{nombre}</span>
        <span className="u-cliente-dato-valor" data-falta={valor ? undefined : "si"}>
          {valor ?? "No lo ha dicho"}
        </span>
        <IconoLapiz tamano={15} />
      </summary>
      <div className="u-cliente-dato-cuerpo">
        <Respuesta dato={dato} cliente={cliente} busca={busca} alListo={cerrar} />
      </div>
    </details>
  );
}

function Respuesta({ dato, cliente, busca: b, alListo }: { dato: Dato; cliente: string; busca: Busca; alListo?: () => void }) {
  if (dato === "zonas" || dato === "presupuesto")
    return (
      <Formulario accion={guardarEscrito} alDeshacer={deshacerCambio} alListo={alListo} className="u-cliente-respuesta">
        <input type="hidden" name="cliente" value={cliente} />
        {dato === "zonas" ? (
          <CampoZonas key={b.zonas?.join()} valor={b.zonas ?? []} />
        ) : (
          <CampoDinero
            nombre="presupuesto"
            nombreMoneda="moneda"
            etiqueta="Hasta cuánto puede pagar"
            sinEtiqueta
            valor={b.presupuesto_max ? enElCampo(b.presupuesto_max) : ""}
            moneda={monedaDe(b.moneda)}
            marcador={b.operacion === "alquiler" ? "1.500" : "250.000"}
            ayuda={b.operacion === "alquiler" ? "Lo que pagaría cada mes." : undefined}
          />
        )}
        <BotonEnviar tipo="suave" texto="Guardar" pendiente="Guardando…" />
      </Formulario>
    );
  if (dato === "operacion")
    return (
      <SeGuardanAlTocar
        campo="operacion"
        etiqueta="Compra o alquila"
        valor={b.operacion ?? ""}
        opciones={[{ valor: "venta", nombre: "Compra" }, { valor: "alquiler", nombre: "Alquila" }, ...(b.operacion ? [{ valor: "", nombre: "No sé" }] : [])]}
        alListo={alListo}
      />
    );
  if (dato === "tipo") {
    // El que anotó la asistente puede ser otro («casa de playa»): también sale.
    const otro = b.tipo && !TIPOS_CASA.some((t) => t.valor === b.tipo) ? [{ valor: b.tipo, nombre: enPalabras("tipo", b)! }] : [];
    return <SeGuardanAlTocar campo="tipo" etiqueta="Qué tipo de propiedad" valor={b.tipo ?? ""} opciones={[...otro, ...TIPOS_CASA, ...(b.tipo ? [{ valor: "", nombre: "Cualquiera" }] : [])]} alListo={alListo} />;
  }
  const cuantos = [...new Set([1, 2, 3, 4, 5, 6, b.habitaciones ?? 1])].sort((x, y) => x - y);
  return (
    <SeGuardanAlTocar
      campo="cuartos"
      etiqueta="Cuántos cuartos, por lo menos"
      valor={String(b.habitaciones ?? "")}
      opciones={[...cuantos.map((n) => ({ valor: String(n), nombre: String(n) })), ...(b.habitaciones ? [{ valor: "", nombre: "Da igual" }] : [])]}
      alListo={alListo}
    />
  );
}

/** La opción sin valor borra lo que había: nunca sale puesta. */
function SeGuardanAlTocar({ campo, etiqueta, opciones, valor, alListo }: { campo: Dato; etiqueta: string; opciones: { valor: string; nombre: string }[]; valor: string; alListo?: () => void }) {
  const { hacer, ocupado } = useFicha();
  const [puesto, poner] = useOptimistic(valor);
  const elegir = (v: string) =>
    hacer(
      (datos) => {
        poner(v);
        return guardarBusca(datos);
      },
      { [campo]: v },
      { alListo },
    );
  return (
    <fieldset className="u-campo u-fichas">
      <legend className="u-oculto">{etiqueta}</legend>
      <span className="u-fichas-todas">
        {opciones.map((o) => (
          <label key={o.valor} className="u-ficha">
            <input type="checkbox" className="u-ficha-marca" checked={puesto === o.valor && o.valor !== ""} disabled={ocupado} onChange={() => o.valor !== puesto && elegir(o.valor)} />
            <span className="u-ficha-texto">{o.nombre}</span>
          </label>
        ))}
      </span>
    </fieldset>
  );
}
