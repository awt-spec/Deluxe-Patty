"use client";

import { useMemo } from "react";
import { NOMBRE_ETAPA, resumenBusca } from "@/lib/crm/perfil";
import { comoSeLlama, losUltimos, mayuscula, opcionesDeCliente, primerNombre, yaTermino, type ClienteParaElegir } from "@/lib/panel/visita-reglas";
import { CampoTexto } from "../../ui/campos";
import { CampoElegir } from "../../ui/elegir";
import { FotoRedonda, Nota } from "../../ui/piezas";
import "../visita/elegir.css";

/** Con quién es la visita: los últimos que escribieron, a un toque; cualquiera de la lista, buscando; o alguien nuevo. */
export function ElegirCliente({
  clientes,
  valor,
  alCambiar,
  nuevo,
  alCambiarNuevo,
}: {
  clientes: ClienteParaElegir[];
  valor: string;
  alCambiar: (id: string) => void;
  /** null: se elige de la lista. */
  nuevo: { nombre: string; telefono: string } | null;
  alCambiarNuevo: (n: { nombre: string; telefono: string }) => void;
}) {
  const opciones = useMemo(() => opcionesDeCliente(clientes), [clientes]);
  const ultimos = useMemo(() => losUltimos(clientes), [clientes]);
  if (nuevo)
    return (
      <div className="u-campos" data-columnas="2">
        <CampoTexto nombre="nuevo_nombre" etiqueta="Nombre" valor={nuevo.nombre} maximo={120} alCambiar={(nombre) => alCambiarNuevo({ ...nuevo, nombre })} />
        <CampoTexto nombre="nuevo_telefono" etiqueta="WhatsApp" tipo="tel" modo="tel" marcador="8888 8888" valor={nuevo.telefono} alCambiar={(telefono) => alCambiarNuevo({ ...nuevo, telefono })} ayuda="Queda en tus clientes." />
      </div>
    );
  const elegido = clientes.find((c) => c.id === valor);
  return (
    <div className="u-visita-elegir">
      <CampoElegir
        nombre="contacto"
        etiqueta="Cliente"
        sinEtiqueta
        opciones={opciones}
        valor={valor}
        alCambiar={alCambiar}
        marcador="Busca por nombre o teléfono"
        sinResultados="No tienes un cliente así. Toca «Es alguien nuevo»."
        ayuda={elegido && [NOMBRE_ETAPA[elegido.etapa], resumenBusca(elegido.busca)].filter(Boolean).join(" · ")}
      />
      {elegido && yaTermino(elegido.etapa) && (
        <Nota tono="azul">
          {mayuscula(primerNombre(elegido))} está en {NOMBRE_ETAPA[elegido.etapa]}. Puedes agendarle igual: sigue ahí hasta que tú lo cambies.
        </Nota>
      )}
      {!elegido && ultimos.length > 0 && (
        <div className="u-visita-sugeridas" role="group" aria-label="Te escribieron hace poco">
          <p className="u-visita-sugeridas-titulo">Te escribieron hace poco</p>
          <div className="u-visita-ultimos">
            {ultimos.map((c) => (
              <button key={c.id} type="button" className="u-visita-ultimo-cliente" onClick={() => alCambiar(c.id)}>
                <FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />
                <span className="u-visita-ultimo-nombre">{comoSeLlama(c)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
