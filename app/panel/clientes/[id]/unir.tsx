"use client";

import { useState } from "react";
import { BotonEnviar } from "../../boton-enviar";
import { ChipEtapa } from "../../ui/piezas";
import { Dialogo } from "../../ui/dialogo";
import { CampoElegir } from "../../ui/elegir";
import { Formulario } from "../../ui/formulario";
import { unirCliente } from "../acciones";
import { Correo } from "./correo";
import { Pedido } from "./pedido";
import type { Candidato, ParUnir } from "./unir-datos";
import "./ventanas.css";

/** Cómo se dice que ninguno de los dos lo tiene. */
const NO_HAY = (dato: string) => (dato === "Qué busca" ? "Nada" : ["Le interesa", "Oferta", "Venta", "Notas"].includes(dato) ? "Ninguna" : "Ninguno");

/**
 * Unir dos fichas de la misma persona: se elige la otra (o ya viene elegida), se comparan, se ve qué queda de cada una y cuál se deja.
 * No se puede deshacer. Al unirlas abre la ficha que quedó.
 */
export function UnirClientes({
  abierta,
  alCerrar,
  cliente,
  nombre,
  otro,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** El id. */
  cliente: string;
  /** Cómo se llama, para el título. */
  nombre: string;
  /** El id del otro, si ya se sabe cuál. */
  otro?: string;
}) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={otro ? "¿Son la misma persona?" : `Unir a ${nombre} con otro cliente`} ancho="grande">
      <Pasos key={`${cliente} ${otro ?? ""}`} cliente={cliente} otro={otro ?? ""} alCerrar={alCerrar} />
    </Dialogo>
  );
}

function Pasos({ cliente, otro, alCerrar }: { cliente: string; otro: string; alCerrar: () => void }) {
  const [elegido, setElegido] = useState(otro);
  const url = `/panel/clientes/${encodeURIComponent(cliente)}/para-unir`;
  return (
    <div
      className="u-cliente-unir u-cliente-ventana"
      // Escribió otro nombre encima y no lo eligió: lo comparado es de la persona de antes, y unir no se deshace. Los estilos ya lo
      // esconden, pero en el teléfono el mismo toque que sale del campo alcanza a llegarle al botón.
      onSubmitCapture={(e) => {
        if (!e.currentTarget.querySelector(":scope > .u-campo[data-error]")) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {!otro && (
        <Pedido<Candidato[]> url={url}>
          {(candidatos) => (
            <CampoElegir
              nombre="otro"
              etiqueta="¿Cuál es el otro?"
              opciones={candidatos.map((c) => ({ valor: c.id, nombre: c.nombre, detalle: c.detalle, grupo: c.por ? `Tienen el mismo ${c.por}` : "Todos" }))}
              marcador="Escribe su nombre o su teléfono"
              sinResultados="No hay otro cliente con ese nombre."
              alCambiar={setElegido}
            />
          )}
        </Pedido>
      )}
      {elegido && (
        <Pedido<ParUnir> key={elegido} url={`${url}?otro=${encodeURIComponent(elegido)}`}>
          {(par) => <Comparar par={par} alCerrar={alCerrar} />}
        </Pedido>
      )}
    </div>
  );
}

function Comparar({ par, alCerrar }: { par: ParUnir; alCerrar: () => void }) {
  const [queda, setQueda] = useState(par.fichas[0].id);
  const sale = par.fichas.find((f) => f.id !== queda)!;
  const plan = par.siQueda[queda]!;
  return (
    <Formulario accion={unirCliente} alListo={alCerrar} className="u-cliente-ventana">
      <input type="hidden" name="otro" value={sale.id} />
      {/* Aquí ya se ve qué queda y que no se deshace: la acción no tiene que volver a preguntarlo. */}
      <input type="hidden" name="seguro" value="si" />
      <fieldset className="u-cliente-par">
        <legend className="u-campo-nombre">¿Cuál ficha se queda?</legend>
        {par.fichas.map((f) => (
          <label key={f.id} className="u-cliente-par-ficha">
            <input type="radio" name="cliente" value={f.id} checked={f.id === queda} onChange={() => setQueda(f.id)} />
            <span className="u-cliente-par-datos">
              <strong className="u-cliente-par-nombre">{f.nombre}</strong>
              {f.nombre !== f.telefono && <span>{f.telefono}</span>}
              {f.email && (
                <span className="u-cliente-par-correo">
                  <Correo correo={f.email} />
                </span>
              )}
              <span className="u-cliente-par-pie">
                <ChipEtapa etapa={f.etapa} /> Llegó {f.desde}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {plan.puede ? (
        <>
          <dl className="u-cliente-queda" aria-label="Qué queda">
            {plan.renglones.map((r) => (
              <div key={r.dato} className="u-cliente-queda-renglon">
                <dt>{r.dato}</dt>
                <dd>
                  {r.queda === null ? NO_HAY(r.dato) : <Correo correo={r.queda} />}
                  {r.ojo && <span className="u-cliente-queda-ojo">{r.ojo}</span>}
                </dd>
              </div>
            ))}
          </dl>
          <p className="u-nota" data-tono="ambar">
            <span>{plan.pregunta}</span>
          </p>
        </>
      ) : (
        <p className="u-nota" data-tono="rojo" role="alert">
          <span>{plan.motivo}</span>
        </p>
      )}
      <div className="u-dialogo-botones">
        <button type="button" className="u-boton" onClick={alCerrar}>
          {plan.puede ? "No son la misma" : "Cerrar"}
        </button>
        {plan.puede && <BotonEnviar tipo="primario" texto="Unirlos en uno" pendiente="Uniendo…" />}
      </div>
    </Formulario>
  );
}
