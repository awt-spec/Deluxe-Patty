"use client";

import { useState } from "react";
import { cifraAmbigua, leerCifra } from "@/lib/crm/dinero";
import { precio } from "@/lib/formato";
import { contraLista } from "@/lib/panel/inicio-reglas";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { CampoDinero, CampoTexto } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { CampoElegir } from "../../ui/elegir";
import { Formulario } from "../../ui/formulario";
import { deshacerCambio, guardarContacto, guardarOportunidad, marcarInteres } from "../acciones";
import type { Ficha } from "./armar";
import { enElCampo, opcionDe, operacionDe, type DatosCierre } from "./cerrar-datos";
import { Pedido } from "./pedido";
import "./ventanas.css";

// Las ventanas chicas de la ficha: corregir sus datos, anotar cuánto ofreció y elegir la casa que le interesa.

interface Ventana {
  abierta: boolean;
  alCerrar: () => void;
}

export function CorregirDatos({ abierta, alCerrar, f }: Ventana & { f: Pick<Ficha, "id" | "nombre" | "email" | "telefonoBonito"> }) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={f.nombre ? "Corregir sus datos" : "¿Cómo se llama?"}>
      <Formulario accion={guardarContacto} alDeshacer={deshacerCambio} alListo={alCerrar} className="u-cliente-ventana">
        <input type="hidden" name="cliente" value={f.id} />
        <CampoTexto nombre="nombre" etiqueta="Nombre" valor={f.nombre ?? ""} maximo={LIMITES.nombre} marcador="Laura Méndez" />
        <CampoTexto nombre="email" etiqueta="Correo" tipo="email" modo="email" opcional valor={f.email ?? ""} marcador="laura@ejemplo.com" />
        <div className="u-campo">
          <span className="u-campo-nombre">Teléfono</span>
          <span className="u-num">{f.telefonoBonito}</span>
          <p className="u-campo-ayuda">No se cambia: por él se sabe de quién es cada mensaje. Si ahora usa otro, agrégalo como cliente nuevo y únelo con este.</p>
        </div>
        <Botones alCerrar={alCerrar} texto="Guardar" pendiente="Guardando…" />
      </Formulario>
    </Dialogo>
  );
}

export function AnotarOferta({ abierta, alCerrar, cliente, nombre }: Ventana & { cliente: string; nombre: string }) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={`¿Cuánto ofreció ${nombre}?`}>
      <Pedido<DatosCierre> url={`/panel/clientes/${encodeURIComponent(cliente)}/para-cerrar`}>{(d) => <Oferta d={d} alCerrar={alCerrar} />}</Pedido>
    </Dialogo>
  );
}

function Oferta({ d, alCerrar }: { d: DatosCierre; alCerrar: () => void }) {
  const [casa, setCasa] = useState(d.casa ?? "");
  const [escrito, setEscrito] = useState<{ monto?: string; moneda?: string }>(d.oferta ? { monto: enElCampo(d.oferta.monto) } : {});
  const elegida = d.casas.find((c) => c.id === casa) ?? null;
  const deAntes = d.oferta && casa === (d.casa ?? "") ? d.oferta : null;
  const moneda = deAntes?.moneda ?? elegida?.moneda ?? d.oferta?.moneda ?? "USD";
  const alquiler = operacionDe(d, casa || null) === "alquiler";
  const alMes = alquiler ? " al mes" : "";

  const monto = leerCifra(escrito.monto ?? "");
  const contra =
    elegida?.precio && typeof monto === "number" && monto > 0 && !cifraAmbigua(escrito.monto ?? "") && (escrito.moneda ?? moneda) === elegida.moneda ? contraLista((monto - elegida.precio) / elegida.precio) : null;
  return (
    <Formulario accion={guardarOportunidad} alDeshacer={deshacerCambio} alListo={alCerrar} className="u-cliente-ventana">
      <input type="hidden" name="cliente" value={d.cliente} />
      <CampoElegir nombre="casa" etiqueta="¿Por cuál casa?" opciones={d.casas.map(opcionDe)} valor={d.casa ?? ""} marcador="Busca por nombre, zona o código" sinResultados="No tienes una casa con ese nombre." alCambiar={setCasa} />
      <div
        className="u-cliente-ventana-monto"
        onChange={(e) => {
          const campo = e.target;
          if (campo instanceof HTMLInputElement) setEscrito((x) => ({ ...x, monto: campo.value }));
          if (campo instanceof HTMLSelectElement) setEscrito((x) => ({ ...x, moneda: campo.value }));
        }}
      >
        <CampoDinero
          nombre="oferta"
          nombreMoneda="oferta_moneda"
          etiqueta={alquiler ? "Ofrece cada mes" : "Lo que ofreció"}
          valor={d.oferta ? enElCampo(d.oferta.monto) : ""}
          moneda={moneda}
          marcador={elegida?.precio ? enElCampo(elegida.precio) : undefined}
          ayuda={elegida?.precio ? [`Piden ${precio(elegida.precio, elegida.moneda)}${alMes}`, contra && `ofrece ${contra}`].filter(Boolean).join(": ") : undefined}
        />
      </div>
      <Botones alCerrar={alCerrar} texto={d.oferta ? "Guardar la oferta" : "Anotar la oferta"} pendiente="Guardando…" />
    </Formulario>
  );
}

export function ElegirCasa({ abierta, alCerrar, cliente, nombre }: Ventana & { cliente: string; nombre: string }) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={`¿Qué casa le interesa a ${nombre}?`}>
      <Pedido<DatosCierre> url={`/panel/clientes/${encodeURIComponent(cliente)}/para-cerrar`}>
        {(d) => (
          <Formulario accion={marcarInteres} alDeshacer={deshacerCambio} alListo={alCerrar} className="u-cliente-ventana">
            <input type="hidden" name="cliente" value={d.cliente} />
            <CampoElegir
              nombre="casa"
              etiqueta="Casa"
              opciones={d.casas.map(opcionDe)}
              valor={d.casa ?? ""}
              marcador="Busca por nombre, zona o código"
              sinResultados="No tienes una casa con ese nombre."
              ayuda="Si ya no le interesa ninguna en particular, quítala y guarda."
            />
            <Botones alCerrar={alCerrar} texto="Guardar" pendiente="Guardando…" />
          </Formulario>
        )}
      </Pedido>
    </Dialogo>
  );
}

function Botones({ alCerrar, texto, pendiente }: { alCerrar: () => void; texto: string; pendiente: string }) {
  return (
    <div className="u-dialogo-botones">
      <button type="button" className="u-boton" onClick={alCerrar}>
        Cancelar
      </button>
      <BotonEnviar tipo="primario" texto={texto} pendiente={pendiente} />
    </div>
  );
}
