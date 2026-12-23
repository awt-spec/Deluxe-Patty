import type { Metadata } from "next";
import { respuestasPorAprobar } from "@/lib/panel/ajustes-espera";
import { nombreDeTema, TONO_VEREDICTO } from "@/lib/panel/ajustes-reglas";
import { rutaAjustes } from "@/lib/panel/ajustes-secciones";
import { datosSola, rutaPuesta, veredictoSola } from "@/lib/panel/puesta";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { InterruptorSola } from "../../ajustes/asistente-campos";
import { AvisoDeUnaVez } from "../../aviso-de-una-vez";
import { IconoProbar } from "../../iconos";
import { Barras, BotonEnlace, Cabecera, Chip, Columna, Enlace, Nota, Pagina, Tarjeta } from "../../ui/piezas";
import "../../ajustes/ajustes.css";
import "../empezar.css";

// «¿Lista para contestar sola?»: cómo le ha ido en 30 días (contado por el código), lo último que se le corrigió, lo que le
// sigue pasando al corredor y el interruptor, que es el mismo de Ajustes y del Cerebro.

export const metadata: Metadata = { title: "Contestar sola" };

export default async function ContestarSola({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const asistente = corredor.nombre_asistente ?? "Patty";
  const sola = corredor.respuesta_automatica;
  const temas = corredor.reglas_escalamiento ?? [];
  const ahora = new Date();
  const [v, d, pendientes] = await Promise.all([
    veredictoSola(supabase, corredor.id, asistente, ahora, corredor.zona_horaria),
    datosSola(supabase, corredor.id, ahora, corredor.zona_horaria),
    respuestasPorAprobar(supabase, corredor),
  ]);
  const barras = v && [
    ...(sola || d.solas ? [{ clave: "sola", nombre: "Contestó sola", valor: d.solas, color: "var(--u-azul)" }] : []),
    { clave: "bien", nombre: "Aprobaste", valor: v.aprobadas },
    { clave: "corregidas", nombre: "Corregiste", valor: v.corregidas, color: "var(--u-ambar)" },
    { clave: "no", nombre: "No mandaste", valor: v.descartadas, color: "var(--u-tinta-3)" },
  ];
  const respuestas = barras?.reduce((n, b) => n + b.valor, 0) ?? 0;
  return (
    <Pagina className="u-ajustes">
      <Cabecera
        titulo={sola ? `${asistente} contesta sola` : "¿Lista para contestar sola?"}
        apoyo={sola ? "Sus respuestas salen al momento" : `Hoy cada respuesta de ${asistente} espera tu visto bueno`}
        migas={[{ texto: "Puesta en marcha", href: rutaPuesta() }, { texto: "Contestar sola" }]}
        acciones={
          <BotonEnlace href="/panel/probar" Icono={IconoProbar} dataPatty="sola-probar">
            Probarla
          </BotonEnlace>
        }
      />
      {aviso && (
        <Nota rol="status">
          {aviso}
          <AvisoDeUnaVez />
        </Nota>
      )}
      <div className="u-ajustes-contenido" data-patty="sola-guia">
        <div className="u-ajustes-columnas">
          <Columna>
            <Tarjeta titulo="Cómo le ha ido" apoyo="Sus respuestas de los últimos 30 días" dataPatty="sola-paso-como">
              {!barras && <Nota tono="ambar">No se pudo leer cómo le ha ido. Vuelve a abrir esta pantalla en un momento.</Nota>}
              {barras && respuestas > 0 && (
                <div data-patty="sola-cifras">
                  <Barras etiqueta="Respuestas de los últimos 30 días" filas={barras.map((b) => ({ ...b, detalle: `${Math.round((b.valor / respuestas) * 100)} %` }))} />
                </div>
              )}
              {/* Con la respuesta automática casi no hay respuestas revisadas: el veredicto diría «son pocas» sin serlo. */}
              {v && !sola && (
                <div className="u-nota" data-tono={TONO_VEREDICTO[v.tono]}>
                  <p className="u-ajustes-parrafo">
                    <strong>{v.titulo}.</strong> {v.detalle}
                  </p>
                </div>
              )}
              <details data-patty="sola-ayuda">
                <summary className="u-enlace">¿De dónde salen estas cifras?</summary>
                <p className="u-suave u-empezar-ayuda">
                  «Aprobaste» son las que mandaste tal cual desde Revisar; «Corregiste», las que cambiaste antes de mandar. No cuentan las que no le
                  llegaron al cliente ni las que {asistente} cambió por otra porque el cliente volvió a escribir.
                </p>
              </details>
            </Tarjeta>
            <Tarjeta
              titulo="Lo que te sigue pasando a ti"
              accion={
                <BotonEnlace href={`${rutaAjustes("asistente")}#reglas`} chico etiqueta={temas.length ? "Cambiar tus temas" : "Elegir tus temas"} dataPatty="sola-editar-temas">
                  {temas.length ? "Cambiar" : "Elegir"}
                </BotonEnlace>
              }
              dataPatty="sola-paso-temas"
            >
              {temas.length ? (
                <ul className="u-empezar-temas" data-patty="sola-temas">
                  {temas.map((t) => (
                    <li key={t}>
                      <Chip>{nombreDeTema(t)}</Chip>
                    </li>
                  ))}
                </ul>
              ) : (
                <Nota tono="ambar">Todavía no tienes temas: {sola ? "contesta" : "contestaría"} hasta las ofertas y las quejas.</Nota>
              )}
              <p className="u-suave u-chico">También lo que no sabe, los videos y los archivos que no puede leer.</p>
            </Tarjeta>
          </Columna>
          <Columna>
            <Tarjeta titulo="Quién manda las respuestas" dataPatty="sola-paso-encender">
              <InterruptorSola lugar="sola" activa={sola} asistente={asistente} temas={temas} veredicto={v} pendientes={pendientes} />
            </Tarjeta>
            {d.correcciones.length > 0 && (
              <Tarjeta titulo="Lo último que le corregiste" accion={<Enlace href="/panel/cerebro?ver=contesta#correcciones">Verlas todas</Enlace>} sinRelleno>
                <ul className="u-empezar-correcciones">
                  {d.correcciones.map((c) => (
                    <li key={c.id}>
                      <dl>
                        <dt>Escribió</dt>
                        <dd>{c.original}</dd>
                        <dt>Mandaste</dt>
                        <dd>{c.corregido}</dd>
                      </dl>
                    </li>
                  ))}
                </ul>
              </Tarjeta>
            )}
          </Columna>
        </div>
      </div>
    </Pagina>
  );
}
