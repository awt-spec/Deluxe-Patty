"use client";

import { useMemo } from "react";
import { NOMBRE_ETAPA, resumenBusca } from "@/lib/crm/perfil";
import { comoSeLlama, losUltimos, mayuscula, opcionesDeCliente, primerNombre, yaTermino, yaTieneVisita, type ClienteParaElegir, type VisitaPorDelante } from "@/lib/panel/visita-reglas";
import { IconoAgenda } from "../../iconos";
import { CampoTexto } from "../../ui/campos";
import { CampoElegir } from "../../ui/elegir";
import { Enlace, FotoRedonda, Nota } from "../../ui/piezas";
import "../visita/elegir.css";

/** Con quién es la visita: los últimos que escribieron, a un toque; cualquiera de la lista, buscando; o alguien nuevo. */
export function ElegirCliente({
  clientes,
  elegido,
  suyas,
  alCambiar,
  nuevo,
  alCambiarNuevo,
}: {
  clientes: ClienteParaElegir[];
  /** El de la lista o, si se escribió como nuevo a alguien que ya estaba, ese mismo. */
  elegido: ClienteParaElegir | null;
  /** Las visitas que ya tiene en pie. */
  suyas: VisitaPorDelante[];
  alCambiar: (id: string) => void;
  /** null: se elige de la lista. */
  nuevo: { nombre: string; telefono: string } | null;
  alCambiarNuevo: (n: { nombre: string; telefono: string }) => void;
}) {
  const opciones = useMemo(() => opcionesDeCliente(clientes), [clientes]);
  const ultimos = useMemo(() => losUltimos(clientes), [clientes]);
  const yaTiene = elegido && yaTieneVisita(primerNombre(elegido), suyas);
  const aviso = yaTiene && (
    <Nota tono="ambar" Icono={IconoAgenda} rol="status">
      {yaTiene} <Enlace href={`/panel/agenda/visita/${suyas[0]!.id}${suyas.length === 1 ? "/mover" : ""}`}>{suyas.length === 1 ? "Moverla" : "Verla"}</Enlace>
    </Nota>
  );
  if (nuevo)
    return (
      <div className="u-visita-elegir">
        <div className="u-campos" data-columnas="2">
          <CampoTexto nombre="nuevo_nombre" etiqueta="Nombre" valor={nuevo.nombre} maximo={120} alCambiar={(nombre) => alCambiarNuevo({ ...nuevo, nombre })} />
          <CampoTexto nombre="nuevo_telefono" etiqueta="WhatsApp" tipo="tel" modo="tel" marcador="8888 8888" valor={nuevo.telefono} alCambiar={(telefono) => alCambiarNuevo({ ...nuevo, telefono })} ayuda={elegido ? undefined : "Queda en tus clientes."} />
        </div>
        {elegido?.nombre && (
          <Nota tono="azul" rol="status">
            Ese número ya es de {elegido.nombre}: la visita queda a su nombre.{" "}
            <button type="button" className="u-enlace" onClick={() => alCambiar(elegido.id)}>
              Elegir a {primerNombre(elegido)}
            </button>
          </Nota>
        )}
        {aviso}
      </div>
    );
  return (
    <div className="u-visita-elegir">
      <CampoElegir
        nombre="contacto"
        etiqueta="Cliente"
        sinEtiqueta
        opciones={opciones}
        valor={elegido?.id ?? ""}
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
      {aviso}
      {!elegido && ultimos.length > 0 && (
        <div className="u-visita-sugeridas" role="group" aria-label="Te escribieron hace poco">
          <p className="u-visita-sugeridas-titulo">Te escribieron hace poco</p>
          <div className="u-visita-ultimos">
            {ultimos.map((c) => (
              <button key={c.id} type="button" className="u-visita-ultimo-cliente" onClick={() => alCambiar(c.id)}>
                <FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />
                {/* Si es un teléfono y no cabe, bajan juntos sus ocho números. */}
                <span className="u-visita-ultimo-nombre">{comoSeLlama(c).replace(/ (?=\d{4}$)/, "\u00a0")}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
