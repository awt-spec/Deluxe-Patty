"use client";

import { useMemo } from "react";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import type { Guardado } from "@/lib/redes/en-navegador";
import { FALTAS, NOMBRE_PIEZA, type Falta, type Sugerencia } from "@/lib/redes/material";
import { HACER_PIEZA, rutaPieza, rutaRedes } from "@/lib/redes/rutas";
import { IconoAgregar, IconoCamara, IconoCasa } from "../iconos";
import { Miniatura } from "../miniatura";
import { BotonEnlace, Chip, Enlace, Rejilla, Tarjeta, Vacio, type Tono } from "../ui/piezas";
import { Preguntar } from "../ui/preguntar";
import { CeldaPrincipal, Tabla, type FilaTabla } from "../ui/tabla";
import { LoGuardado, useGuardado } from "./guardado";
import type { CasaLista } from "./tipos";

// Redes sociales abre aquí: cuál casa conviene publicar primero, lo que ya se armó y, de cada casa, qué se puede sacar y qué le falta.

const TONO_MOTIVO: Record<Sugerencia["motivo"], Tono> = { anuncio: "ambar", nueva: "verde", quieta: "azul" };
const ESTADO = { activa: null, reservada: "Reservada", inactiva: "Pausada" } as const;

export function Casas({
  casas,
  primero,
  corredorId,
  asistente,
  ahora,
  zona,
}: {
  casas: CasaLista[];
  primero: Sugerencia[];
  corredorId: string;
  asistente: string;
  /** La hora del servidor: «ayer» y «hace 3 días» dicen lo mismo aquí y allá. */
  ahora: string;
  zona: string;
}) {
  const guardado = useGuardado(corredorId);
  const porId = useMemo(() => new Map(casas.map((c) => [c.id, c])), [casas]);
  const primeras = primero.flatMap((s) => {
    const casa = porId.get(s.casaId);
    return casa ? [{ ...s, casa }] : [];
  });

  if (casas.length === 0) {
    return (
      <Tarjeta>
        <Vacio
          Icono={IconoCasa}
          titulo="Todavía no tienes casas en oferta"
          accion={
            <>
              <BotonEnlace href="/panel/propiedades/nueva" tipo="primario" Icono={IconoAgregar}>
                Agregar una casa
              </BotonEnlace>
              <BotonEnlace href={rutaRedes("post")}>Mejorar un post sin casa</BotonEnlace>
            </>
          }
        >
          Con una casa y sus fotos salen el post, la historia, el video, el texto, la estrategia y la pauta.
        </Vacio>
      </Tarjeta>
    );
  }

  return (
    <>
      <Rejilla columnas="lateral">
        <Tarjeta titulo="Publica primero" pie={<Preguntar pregunta="¿Qué publico esta semana en redes?" texto={`Preguntarle a ${asistente} qué publicar`} />}>
          {primeras.length === 0 ? (
            <p className="u-suave">
              {casas.some((c) => c.estado === "activa" && c.fotos > 0)
                ? "Ninguna casa te apura: no hay anuncios por vencer y todas se movieron en las últimas dos semanas."
                : "Con fotos en tus casas activas, aquí sale cuál conviene publicar y por qué."}
            </p>
          ) : (
            <ul className="u-redes-primero">
              {primeras.map(({ casa, motivo, razon, pieza }, i) => (
                <li key={casa.id} className="u-redes-primero-casa">
                  {casa.portada && <Miniatura src={casa.portada} ancho={640} className="u-redes-primero-foto" loading={i ? "lazy" : "eager"} />}
                  <div className="u-redes-primero-dicho">
                    <Chip tono={TONO_MOTIVO[motivo]}>{razon}</Chip>
                    <h3 className="u-redes-primero-titulo">{casa.titulo}</h3>
                    <span className="u-suave u-chico">
                      {casa.etiqueta} · {casa.precio ?? "Sin precio"}
                    </span>
                  </div>
                  <BotonEnlace href={rutaPieza(casa.id, pieza)} tipo={i === 0 ? "primario" : undefined} etiqueta={`${HACER_PIEZA[pieza]} de ${casa.titulo}`} className="u-redes-primero-boton">
                    {HACER_PIEZA[pieza]}
                  </BotonEnlace>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <LoGuardado guardado={guardado} casas={porId} ahora={ahora} zona={zona} />
      </Rejilla>
      <Tarjeta titulo="Tus casas" sinRelleno className="u-redes-casas">
        <Tabla
          etiqueta="Tus casas para redes"
          unidad={["casa", "casas"]}
          buscar="Buscar por nombre, código o zona"
          filtros={[
            {
              clave: "op",
              todos: "Venta y alquiler",
              opciones: [
                { valor: "venta", nombre: "Venta" },
                { valor: "alquiler", nombre: "Alquiler" },
              ],
            },
            { clave: "falta", todos: "Qué le falta", opciones: (Object.keys(FALTAS) as Falta[]).map((f) => ({ valor: f, nombre: FALTAS[f] })) },
          ]}
          columnas={[
            { clave: "casa", titulo: "Casa", orden: "asc" },
            { clave: "material", titulo: "Material", ancho: "26%", tel: "todo" },
            // En el teléfono, la estrategia y la pauta están al entrar a la casa: así caben más casas a la vista.
            { clave: "plan", titulo: "Plan", ancho: "16.5%", tel: "no" },
            { clave: "movimiento", titulo: "Movimiento", orden: "desc", ancho: "18%", tel: "todo" },
          ]}
          filas={casas.map((c) => fila(c, guardado ?? [], (iso) => cuandoCorto(iso, new Date(ahora), zona, () => "hoy").toLowerCase()))}
          sinResultados="Ninguna casa coincide."
          dataPatty="redes-casas"
        />
      </Tarjeta>
    </>
  );
}

function fila(c: CasaLista, guardado: Guardado[], cuando: (iso: string) => string): FilaTabla {
  const estudio = `/panel/propiedades/${c.id}/redes`;
  const plan = (["estrategia", "pauta"] as const).map((tipo) => ({
    tipo,
    nombre: tipo === "pauta" ? "Pauta" : "Estrategia",
    href: rutaRedes(tipo === "pauta" ? "pautas" : "estrategia", c.id),
    hecha: guardado.find((g) => g.casaId === c.id && g.tipo === tipo)?.fecha ?? null,
  }));
  return {
    id: c.id,
    href: estudio,
    texto: paraBuscar(`${c.titulo} ${c.codigo} ${c.etiqueta}`),
    filtros: { op: c.operacion, falta: c.faltas },
    orden: { casa: c.titulo, movimiento: c.movimiento.dias },
    celdas: {
      casa: (
        <CeldaPrincipal
          href={estudio}
          titulo={c.titulo}
          detalle={
            <>
              {ESTADO[c.estado] && `${ESTADO[c.estado]} · `}
              <strong className="u-redes-precio">{c.precio ?? "Sin precio"}</strong> · {c.etiqueta} · <span className="u-num">{c.codigo}</span>
            </>
          }
          izquierda={
            c.portada ? (
              <Miniatura src={c.portada} ancho={160} className="u-miniatura" loading="lazy" />
            ) : (
              <span className="u-miniatura u-redes-sin-foto" aria-hidden>
                <IconoCamara tamano={18} />
              </span>
            )
          }
        />
      ),
      material: (
        <span className="u-redes-celda">
          <span className="u-redes-piezas" data-cuatro="si">
            {c.piezas.map(({ pieza, falta }) =>
              falta ? (
                <span key={pieza} className="u-redes-falta">
                  {NOMBRE_PIEZA[pieza]}
                  <span className="u-oculto">: {falta.toLowerCase()}</span>
                </span>
              ) : (
                <BotonEnlace key={pieza} href={rutaPieza(c.id, pieza)} chico etiqueta={`${NOMBRE_PIEZA[pieza]} de ${c.titulo}`}>
                  {NOMBRE_PIEZA[pieza]}
                </BotonEnlace>
              ),
            )}
          </span>
          <span className="u-redes-nota">
            {c.nota} {c.fotos === 0 && <Enlace href={`/panel/propiedades/${c.id}#fotos`}>Subir fotos</Enlace>}
          </span>
        </span>
      ),
      plan: (
        <span className="u-redes-celda">
          <span className="u-redes-piezas">
            {plan.map((p) => (
              <BotonEnlace key={p.tipo} href={p.href} chico tipo={p.hecha ? "suave" : undefined} etiqueta={`${p.nombre} de ${c.titulo}${p.hecha ? ", ya hecha" : ""}`}>
                {p.nombre}
              </BotonEnlace>
            ))}
          </span>
          {plan.some((p) => p.hecha) && (
            <span className="u-redes-nota">
              {plan
                .filter((p) => p.hecha)
                .map((p) => `${p.nombre}: ${cuando(p.hecha!)}`)
                .join(" · ")}
            </span>
          )}
        </span>
      ),
      movimiento: (
        <span className="u-redes-celda" data-renglon="si">
          <span>{c.movimiento.texto}</span>
          <span className="u-redes-nota" data-tono={c.anuncio.tono ?? undefined}>
            {c.anuncio.texto}
          </span>
        </span>
      ),
    },
  };
}
