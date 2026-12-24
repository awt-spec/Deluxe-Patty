import type { Corredor } from "@/lib/datos/tipos";
import type { CorreccionLeida } from "@/lib/panel/cerebro-datos";
import { CORRECCIONES_EN_USO } from "@/lib/panel/cerebro-saber";
import type { Hecho } from "@/lib/panel/cerebro-cifras";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import type { Veredicto } from "@/lib/panel/puesta";
import { FormularioTemas, FormularioTono, InterruptorSola } from "../ajustes/asistente-campos";
import { IconoLapiz } from "../iconos";
import { BotonEnlace, Columna, Enlace, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { corta, Cuando, nombreDe } from "./hechos";
import { TablaCorrecciones } from "./tabla-correcciones";

// Cómo contesta: quién manda las respuestas, cómo escribe y lo que le pasa al corredor (las mismas piezas de Ajustes); debajo, lo
// que aprendió de sus correcciones.

export function VistaContesta({
  corredor,
  asistente,
  veredicto,
  pendientes,
  correcciones,
  suena,
  ahora,
}: {
  corredor: Corredor;
  asistente: string;
  veredicto: Veredicto | null;
  /** Respuestas que esperan su visto bueno. */
  pendientes: number;
  correcciones: CorreccionLeida[];
  /** Lo último que salió como ella lo escribió. */
  suena: Hecho[];
  ahora: Date;
}) {
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const temas = corredor.reglas_escalamiento ?? [];
  const enUso = Math.min(correcciones.length, CORRECCIONES_EN_USO);
  return (
    <>
      <Rejilla columnas="2">
        <Columna>
          <Tarjeta titulo="Quién manda las respuestas" apoyo={`${asistente} las escribe; tú decides si salen sin que las veas.`}>
            <InterruptorSola activa={corredor.respuesta_automatica} asistente={asistente} temas={temas} veredicto={veredicto} pendientes={pendientes} lugar="cerebro" />
          </Tarjeta>
          <Tarjeta titulo="Cómo escribe" apoyo="El tono con que les contesta a tus clientes" id="tono">
            <FormularioTono tono={corredor.tono ?? ""} asistente={asistente} lugar="cerebro" />
          </Tarjeta>
        </Columna>
        <Columna>
          <Tarjeta titulo="Temas que te pasa a ti" apoyo={`${asistente} no contesta estos temas: te avisa y el chat queda para ti.`} id="reglas">
            <FormularioTemas temas={temas} asistente={asistente} lugar="cerebro" />
          </Tarjeta>
          <Tarjeta
            titulo={`Así contesta ${asistente}`}
            apoyo={suena.length ? "Lo último que salió como ella lo escribió" : undefined}
            pie={
              <span className="u-cerebro-esperan">
                ¿Cambiaste algo? Escríbele como un cliente.
                <BotonEnlace href="/panel/probar" tipo="suave" chico>
                  Probarla
                </BotonEnlace>
              </span>
            }
          >
            {suena.length ? (
              suena.map((h) => (
                <div key={h.id} className="u-cerebro-charla">
                  <p className="u-cerebro-charla-quien">
                    <Enlace href={`/panel/conversaciones/${h.conversacionId}`}>
                      <span className="u-cerebro-dos">{nombreDe(h.cliente)}</span>
                    </Enlace>
                    <Cuando iso={h.cuando} ahora={ahora} zona={zona} />
                  </p>
                  <p className="u-cerebro-globo" data-de="cliente">
                    {corta(h.dijo ?? "")}
                  </p>
                  <p className="u-cerebro-globo" data-de="asistente">
                    <span className="u-oculto">{asistente}: </span>
                    {corta(h.texto)}
                  </p>
                </div>
              ))
            ) : (
              <p className="u-suave">En 30 días no ha mandado respuestas tal como las escribe. Pruébala y mira cómo suena.</p>
            )}
          </Tarjeta>
        </Columna>
      </Rejilla>
      <Tarjeta
        titulo="Lo que le corregiste"
        numero={correcciones.length || null}
        apoyo={correcciones.length ? `${enUso === 1 ? "La usa" : `Usa ${correcciones.length > enUso ? `las ${enUso} más nuevas` : `las ${enUso}`}`} de ejemplo para escribir como tú` : undefined}
        id="correcciones"
        sinRelleno
        dataPatty="cerebro-pestana-correcciones"
      >
        {correcciones.length ? (
          <TablaCorrecciones
            correcciones={correcciones.map((c, i) => ({
              id: c.id,
              original: c.original,
              corregido: c.corregido,
              cuando: c.created_at,
              dia: cuandoCorto(c.created_at, ahora, zona, () => "Hoy"),
              enUso: i < CORRECCIONES_EN_USO,
              quien: c.dePrueba ? "En una prueba" : c.conversacionId ? nombreDe(c.cliente) : "Un chat que ya no está",
              chat: c.conversacionId ? `/panel/conversaciones/${c.conversacionId}` : null,
            }))}
          />
        ) : (
          <Vacio
            Icono={IconoLapiz}
            titulo="Todavía no le corregiste nada"
            accion={pendientes > 0 ? <BotonEnlace href="/panel/revisar">Revisar {pendientes === 1 ? "la que espera" : `las ${pendientes} que esperan`}</BotonEnlace> : <BotonEnlace href="/panel/probar">Probarla</BotonEnlace>}
          >
            Cuando cambias una respuesta antes de mandarla, {asistente} la usa de ejemplo para escribir como tú.
          </Vacio>
        )}
      </Tarjeta>
    </>
  );
}
