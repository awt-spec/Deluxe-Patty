"use client";

import { useState } from "react";
import { conPunto } from "@/lib/agenda/formato";
import { MOTIVOS_PERDIDA } from "@/lib/crm/perfil";
import { BotonEnviar } from "../../boton-enviar";
import { CampoTexto, Casilla } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { Formulario } from "../../ui/formulario";
import { cambiarEtapa, deshacerCambio } from "../acciones";
import { enLista } from "./cerrar-datos";
import { sinPuntoSuelto } from "./reglas/palabras";
import "./ventanas.css";

/**
 * Dar por perdido a un cliente con su motivo, o cambiar el motivo de uno ya perdido: la misma ventana en su ficha, en la lista y en
 * el tablero. Guarda con `cambiarEtapa`, que ofrece Deshacer.
 */
export function PerderCliente({
  abierta,
  alCerrar,
  cliente,
  nombre,
  perdido,
  visitas = [],
  alListo,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** El id. */
  cliente: string;
  /** Cómo se llama, para el título. */
  nombre: string;
  /** Si ya se dio por perdido: la ventana solo cambia el motivo. */
  perdido?: { motivo: string | null };
  /** Cuándo es cada visita que tiene por delante ("jueves 24 de diciembre, 9:30 a. m."): si hay, ofrece cancelarlas. */
  visitas?: string[];
  /** Después de guardar, con la ventana ya cerrada. */
  alListo?: () => void;
}) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={`¿Por qué se perdió ${nombre}?`}>
      <Motivo
        key={cliente}
        cliente={cliente}
        perdido={perdido}
        visitas={visitas}
        alCerrar={alCerrar}
        alListo={() => {
          alCerrar();
          alListo?.();
        }}
      />
    </Dialogo>
  );
}

const OTRO = "otro";
const esDeLista = (motivo: string) => MOTIVOS_PERDIDA.some((m) => m === motivo);

function Motivo({ cliente, perdido, visitas, alCerrar, alListo }: { cliente: string; perdido?: { motivo: string | null }; visitas: string[]; alCerrar: () => void; alListo: () => void }) {
  const antes = perdido?.motivo ?? "";
  const [elegido, setElegido] = useState<string>(!antes || esDeLista(antes) ? antes : OTRO);
  return (
    <Formulario accion={cambiarEtapa} alDeshacer={deshacerCambio} alListo={alListo} className="u-cliente-ventana">
      <input type="hidden" name="cliente" value={cliente} />
      <input type="hidden" name="etapa" value="perdido" />
      {!perdido && <p className="u-dialogo-texto">Sale de tus clientes activos y se quita su recordatorio. Su ficha y su Historia se quedan.</p>}
      <fieldset className="u-campo u-fichas">
        <legend className="u-oculto">Motivo</legend>
        <span className="u-fichas-todas">
          {[...MOTIVOS_PERDIDA.map((m) => ({ valor: m as string, nombre: m as string })), { valor: OTRO, nombre: "Otro motivo" }].map((m) => (
            <label key={m.valor} className="u-ficha">
              <input type="radio" name="cual" className="u-ficha-marca" value={m.valor} checked={elegido === m.valor} onChange={() => setElegido(m.valor)} />
              <span className="u-ficha-texto">{m.nombre}</span>
            </label>
          ))}
        </span>
      </fieldset>
      {elegido === OTRO ? (
        <CampoTexto nombre="motivo" etiqueta="¿Qué pasó?" valor={esDeLista(antes) ? "" : antes} maximo={200} marcador="Se fue a vivir fuera del país" />
      ) : (
        <input type="hidden" name="motivo" value={elegido} />
      )}
      {!perdido && visitas.length > 0 && (
        <Casilla
          nombre="cancelar_visitas"
          marcada
          etiqueta={visitas.length === 1 ? "Cancelar la visita que tenía" : `Cancelar las ${visitas.length} visitas que tenía`}
          detalle={`${sinPuntoSuelto(conPunto(`${visitas.length === 1 ? "Es" : "Son"} ${enLista(visitas.map((v) => `el ${v}`))}`))} No se le escribe.`}
        />
      )}
      <div className="u-dialogo-botones">
        <button type="button" className="u-boton" onClick={alCerrar}>
          Cancelar
        </button>
        <BotonEnviar tipo="primario" texto={perdido ? "Guardar el motivo" : "Marcar como perdido"} pendiente="Guardando…" />
      </div>
    </Formulario>
  );
}
