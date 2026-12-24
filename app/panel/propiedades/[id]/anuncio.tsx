"use client";

import { BotonAnuncio, BotonPreparar, MenuAnuncio } from "../../anuncios/botones";
import { BotonEnlace, Chip, Dato, Datos, Enlace, Tarjeta } from "../../ui/piezas";
import { useFicha } from "./contexto";

/** Cómo va el anuncio de Encuentra24 y qué toca con él. Sale en «Cómo va» y en «Promoción». */
export function Anuncio({ id, dataPatty }: { id?: string; dataPatty?: string }) {
  const { f } = useFicha();
  const { anuncio: a, casa, enE24 } = f;
  const { total, dias30 } = casa.contactos;
  const seOfrece = casa.estado === "activa";
  if (!a && !enE24 && !seOfrece) return null;
  return (
    <Tarjeta
      id={id}
      titulo="Anuncio en Encuentra24"
      accion={a ? <MenuAnuncio acciones={a.acciones.filter((x) => x !== a.principal)} anuncio={a.abierto} ver /> : undefined}
    >
      {a ? (
        <div className="u-casa-anuncio">
          <p className="u-casa-anuncio-estado">
            <Chip tono={a.estado.tono} punto>
              {a.estado.nombre}
            </Chip>
            {/* Uno sin publicar o en pausa no tiene fecha que contar: lo dice su estado. */}
            {a.vence.texto !== a.estado.nombre && !a.porPublicar && (
              <span className="u-casa-tono" data-tono={a.vence.tono ?? undefined}>
                {a.vence.texto}
              </span>
            )}
            {a.publicado && <span className="u-suave">{a.publicado}</span>}
          </p>
          {a.porPublicar ? (
            <p className="u-casa-texto">Ya tiene el título y la descripción. Falta publicarlo: ese paso lo das tú en Encuentra24.</p>
          ) : (
            <>
              <Datos columnas={2}>
                <Dato nombre="Escribieron por él">{total === 0 ? "Nadie todavía" : total === 1 ? "1 persona" : `${total} personas`}</Dato>
                <Dato nombre="En los últimos 30 días">{dias30}</Dato>
              </Datos>
              <p className="u-suave">Solo cuenta quien escribió por el enlace de WhatsApp del anuncio.</p>
            </>
          )}
          {a.principal && (
            <div className="u-casa-botones">
              <BotonAnuncio accion={a.principal} anuncio={a.abierto} tipo={a.vence.tono ? "primario" : "suave"} chico dataPatty={dataPatty} />
            </div>
          )}
        </div>
      ) : enE24 ? (
        <div className="u-casa-anuncio">
          <p className="u-casa-texto">
            Está publicada, pero no la preparaste aquí: no sé cuándo vence ni quién escribe por ella. <Enlace href={enE24} fuera>Ver el anuncio</Enlace>
          </p>
          {seOfrece && (
            <div className="u-casa-botones">
              <BotonPreparar casa={f.id} texto="Preparar uno desde aquí" tipo="suave" chico dataPatty={dataPatty} />
            </div>
          )}
        </div>
      ) : (
        <div className="u-casa-anuncio">
          <p className="u-casa-texto">Todavía no está en Encuentra24. {f.asistente} escribe el título y la descripción, y tú lo publicas.</p>
          <div className="u-casa-botones">
            <BotonPreparar casa={f.id} texto="Preparar el anuncio" tipo="suave" chico dataPatty={dataPatty} />
            {f.fotos.length === 0 && (
              <BotonEnlace href="#fotos" chico>
                Primero, las fotos
              </BotonEnlace>
            )}
          </div>
        </div>
      )}
    </Tarjeta>
  );
}
