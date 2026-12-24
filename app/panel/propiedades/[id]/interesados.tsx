"use client";

import { useState } from "react";
import type { FilaDeInteresado } from "@/lib/crm/casa-ficha";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoChats, IconoPersonas } from "../../iconos";
import { BotonEnlace, ChipEtapa, FotoRedonda, Tarjeta, Vacio } from "../../ui/piezas";
import { CeldaPrincipal, Tabla, type ColumnaTabla, type FilaTabla } from "../../ui/tabla";
import { useFicha } from "./contexto";

// Quién quiere la casa, qué tan en serio va y qué toca con cada uno. También los que la conocen y hoy miran otra (la vieron, vienen a
// verla o llegaron por su anuncio), y los que se perdieron: ahí está por qué no se ha vendido.

const GRUPOS = [
  { id: "interesados", nombre: "Activos" },
  { id: "tambien", nombre: "También la conocen" },
  { id: "perdidos", nombre: "Perdidos" },
] as const;

const columnas = (perdidos: boolean): ColumnaTabla[] => [
  { clave: "cliente", titulo: "Cliente", orden: "asc" },
  { clave: "etapa", titulo: "Etapa", tel: "arriba" },
  { clave: "contacto", titulo: "Último contacto", orden: "asc" },
  { clave: "visito", titulo: "Visitó", orden: "desc" },
  { clave: "oferta", titulo: "Oferta", orden: "desc" },
  { clave: "sigue", titulo: perdidos ? "Por qué" : "Qué sigue", tel: perdidos ? "todo" : undefined },
  { clave: "escribir", titulo: "Escribirle", tel: "todo", ancho: "96px" },
];

const dosRenglones = (arriba: string, abajo: string | null) => (
  <span className="u-casa-celda u-casa-monto-de">
    {arriba}
    {abajo && <small className="u-casa-celda-apoyo">{abajo}</small>}
  </span>
);

function enFila(c: FilaDeInteresado, perdido: boolean): FilaTabla {
  return {
    id: c.id,
    href: `/panel/clientes/${c.id}`,
    celdas: {
      cliente: <CeldaPrincipal izquierda={<FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />} titulo={c.nombre} detalle={c.bajoElNombre} href={`/panel/clientes/${c.id}`} />,
      etapa: (
        <>
          <ChipEtapa etapa={c.etapa} />
          <small className="u-casa-celda-apoyo u-casa-contacto-abajo">{c.ultimoContacto}</small>
        </>
      ),
      contacto: c.ultimoContacto,
      visito: c.visito ? dosRenglones(c.visito.texto, c.visito.detalle) : "No",
      oferta: c.oferta ? dosRenglones(c.oferta.monto, c.oferta.contra) : "—",
      sigue: perdido ? (c.motivo ?? "Sin motivo anotado") : c.sigue ? <span data-urgente={c.sigue.urgente ? "si" : undefined} className="u-casa-celda">{c.sigue.texto}</span> : "—",
      escribir: <Escribirle c={c} />,
    },
    orden: {
      cliente: paraBuscar(c.nombre),
      contacto: c.quieto,
      visito: c.visito?.orden ?? null,
      // Dólares y colones no se comparan: primero todas las de una moneda y luego las de la otra.
      oferta: c.oferta ? (c.oferta.moneda === "USD" ? 1e12 : 0) + c.oferta.valor : null,
    },
  };
}

function Escribirle({ c }: { c: FilaDeInteresado }) {
  const dentro = (
    <>
      <IconoChats tamano={18} />
      <span className="u-solo-tel">WhatsApp</span>
    </>
  );
  return c.chat ? (
    <BotonEnlace href={`/panel/conversaciones/${c.chat}`} chico etiqueta={`WhatsApp con ${c.nombre}`} className="u-casa-escribir">
      {dentro}
    </BotonEnlace>
  ) : (
    <EnlaceWhatsApp telefono={c.telefono} texto="" className="u-boton u-casa-escribir" title={`Escribirle a ${c.nombre} desde tu WhatsApp`}>
      {dentro}
    </EnlaceWhatsApp>
  );
}

export function Interesados() {
  const { f, mandar } = useFicha();
  const conGente = GRUPOS.filter((g) => f[g.id].length > 0);
  const [elegido, setElegido] = useState<(typeof GRUPOS)[number]["id"] | null>(null);
  const grupo = conGente.find((g) => g.id === elegido) ?? conGente[0] ?? GRUPOS[0];
  const suyos = f[grupo.id];
  const perdidos = grupo.id === "perdidos";
  if (f.cerrada && conGente.length === 0) return null;
  return (
    <Tarjeta
      id="interesados"
      className="u-casa-gente"
      titulo={f.cerrada ? "Quiénes la querían" : "Interesados"}
      // En una cerrada son todos los que la quisieron; mientras se ofrece, los que siguen en pie.
      numero={f.cerrada ? conGente.reduce((n, g) => n + f[g.id].length, 0) : f.interesados.length}
      sinRelleno
      accion={
        // Si solo quedan los que no siguen, también se dice cuáles son.
        (conGente.length > 1 || (!f.cerrada && conGente[0] && conGente[0].id !== "interesados")) && (
          <div className="u-segmento" role="group" aria-label="Qué clientes ver">
            {conGente.map((g) => (
              <button key={g.id} type="button" className="u-segmento-opcion" aria-pressed={g.id === grupo.id} onClick={() => setElegido(g.id)}>
                {g.id === "interesados" && f.cerrada ? "Se quedaron sin ella" : g.nombre} <span className="u-num">{f[g.id].length}</span>
              </button>
            ))}
          </div>
        )
      }
    >
      {suyos.length === 0 ? (
        <Vacio
          Icono={IconoPersonas}
          titulo="Nadie ha preguntado por ella todavía"
          accion={
            f.casa.estado === "activa" && (
              <button type="button" className="u-boton" data-tipo="suave" onClick={() => mandar()}>
                Mandársela a un cliente
              </button>
            )
          }
        >
          Aquí sale quien pregunta por esta casa, la visita o le hace una oferta.
        </Vacio>
      ) : (
        <Tabla
          // Cada grupo es otra tabla: que no herede el orden de la anterior.
          key={grupo.id}
          etiqueta={`${grupo.nombre} de esta casa`}
          columnas={columnas(perdidos)}
          filas={suyos.map((c) => enFila(c, perdidos))}
          unidad={["cliente", "clientes"]}
          prefijo="i"
          densa
        />
      )}
    </Tarjeta>
  );
}
