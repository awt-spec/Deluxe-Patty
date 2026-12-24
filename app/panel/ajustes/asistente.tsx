import { veredictoSola } from "@/lib/panel/puesta";
import { IconoIdea, IconoProbar } from "../iconos";
import { CajaIcono, Columna, Enlace, Fila, Lista, Tarjeta } from "../ui/piezas";
import { FormularioTemas, FormularioTono, InterruptorSola } from "./asistente-campos";
import type { PropsSeccion } from "./datos";
import { FormularioNombre } from "./formularios";

export async function SeccionAsistente({ sesion: { supabase, corredor }, datos, ahora }: PropsSeccion) {
  const asistente = corredor.nombre_asistente ?? "Patty";
  const [d, veredicto] = await Promise.all([datos, veredictoSola(supabase, corredor.id, asistente, ahora, corredor.zona_horaria)]);
  const temas = corredor.reglas_escalamiento ?? [];
  return (
    <div className="u-ajustes-columnas">
      <Columna>
        <Tarjeta titulo="Quién manda las respuestas">
          <InterruptorSola activa={corredor.respuesta_automatica} asistente={asistente} temas={temas} veredicto={veredicto} pendientes={d.pendientes ?? 0} />
          <div>
            <Enlace href="/panel/empezar/sola" dataPatty="ajustes-ir-sola">
              Ver cómo le ha ido
            </Enlace>
          </div>
        </Tarjeta>
        <Tarjeta titulo="Cómo escribe" id="tono">
          <FormularioTono tono={corredor.tono ?? ""} asistente={asistente} />
        </Tarjeta>
      </Columna>
      <Columna>
        <Tarjeta titulo="Temas que te pasa a ti" apoyo={`${asistente} no contesta estos temas: te avisa y el chat queda para ti.`} id="reglas">
          <FormularioTemas temas={temas} asistente={asistente} />
        </Tarjeta>
        <Tarjeta titulo="Su nombre">
          <FormularioNombre nombre={asistente} />
        </Tarjeta>
        <Tarjeta titulo="Mira cómo contesta" sinRelleno>
          <Lista>
            <Fila href="/panel/probar" izquierda={<CajaIcono Icono={IconoProbar} />} titulo="Probarla" detalle="Escríbele como si fueras un cliente" />
            <Fila href="/panel/cerebro" izquierda={<CajaIcono Icono={IconoIdea} />} titulo="Lo que sabe" detalle="Lo que le enseñaste y lo que no supo" />
          </Lista>
        </Tarjeta>
      </Columna>
    </div>
  );
}
