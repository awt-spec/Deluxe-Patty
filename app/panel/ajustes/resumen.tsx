import { telefonoBonito } from "@/lib/crm/perfil";
import { enLista } from "@/lib/formato";
import type { Conexion } from "@/lib/panel/ajustes-estado";
import { horaEnQueLlega, horaPlanTexto } from "@/lib/panel/ajustes-reglas";
import { rutaAjustes } from "@/lib/panel/ajustes-secciones";
import { datosPuesta, estadoPuesta, leFalta, renglonesPuesta } from "@/lib/panel/puesta";
import { EnergiaTarjeta } from "../energia";
import { IconoAsistente, IconoChats, IconoCorreo, IconoLlave } from "../iconos";
import { BotonEnlace, CajaIcono, Chip, Columna, Medidor, Tarjeta, type Icono } from "../ui/piezas";
import type { PropsSeccion } from "./datos";
import { DesconectarGoogle, ProbarWhatsApp } from "./formularios";

/** Una conexión: cómo está de verdad y lo que se puede hacer. */
function Renglon({ Icono, nombre, c, id, dataPatty, children }: { Icono: Icono; nombre: string; c: Conexion; id: string; dataPatty?: string; children?: React.ReactNode }) {
  return (
    <li className="u-ajustes-conexion" id={id} data-patty={dataPatty}>
      <CajaIcono Icono={Icono} tono={c.tono} />
      <div className="u-ajustes-conexion-texto">
        <h3 className="u-ajustes-conexion-nombre">
          {nombre}
          <Chip tono={c.tono} punto>
            {c.estado}
          </Chip>
        </h3>
        <p className="u-suave u-chico">{c.detalle}</p>
      </div>
      <div className="u-ajustes-conexion-acciones">{children}</div>
    </li>
  );
}

export async function SeccionResumen({ sesion: { supabase, corredor }, datos }: PropsSeccion) {
  const [d, leida] = await Promise.all([datos, datosPuesta(supabase, corredor)]);
  const puesta = estadoPuesta(leida);
  const asistente = corredor.nombre_asistente ?? "Patty";
  const { whatsapp, google, buscador, modo, avisos } = d.conexiones;
  const loQueAvisa = [
    ["Un cliente quiere hablar contigo", "al momento"],
    [`Algo que ${asistente} no supo contestar`, "al momento"],
    ["Una visita nueva, movida o cancelada", "al momento"],
    ["Un mensaje que no le llegó a un cliente", "al momento"],
    ["Cómo te fue en cada visita", "al terminar"],
    ["Tu plan del día", horaPlanTexto(horaEnQueLlega(corredor.hora_plan_dia))],
    ["Un anuncio por vencer", "3 días antes"],
  ];
  return (
    <div className="u-ajustes-columnas" data-columnas="ancha">
      <Columna>
        <Tarjeta titulo="Conexiones" sinRelleno>
          <ul className="u-ajustes-conexiones">
            <Renglon id="probar-whatsapp" Icono={IconoChats} nombre="WhatsApp" c={whatsapp}>
              {d.usaWhatsApp && <ProbarWhatsApp celular={corredor.whatsapp_corredor ? telefonoBonito(corredor.whatsapp_corredor) : ""} />}
            </Renglon>
            <Renglon id="modo" Icono={IconoAsistente} nombre={`Cómo contesta ${asistente}`} c={modo}>
              {!!d.pendientes && (
                <BotonEnlace href="/panel/revisar" chico>
                  Revisar
                </BotonEnlace>
              )}
              <BotonEnlace href={rutaAjustes("asistente")} chico etiqueta={`Cambiar cómo contesta ${asistente}`}>
                Cambiar
              </BotonEnlace>
            </Renglon>
            <Renglon id="google" Icono={IconoCorreo} nombre="Google" c={google} dataPatty={d.google ? "ajustes-google" : undefined}>
              {d.google?.ultimo_error && (
                <a href="/api/google/conectar" className="u-boton" data-tipo="primario" data-tamano="chico">
                  Volver a conectar
                </a>
              )}
              {d.google && <DesconectarGoogle correo={d.google.correo} />}
              {d.google === null && (
                <a href="/api/google/conectar" className="u-boton" data-tipo="primario" data-tamano="chico" data-patty="ajustes-google">
                  Conectar Google
                </a>
              )}
            </Renglon>
            <Renglon id="buscador" Icono={IconoLlave} nombre="Buscador de dueños" c={buscador}>
              {!d.extension.demo &&
                (d.extension.conectada === false ? (
                  <BotonEnlace href="/panel/duenos/extension" chico>
                    {d.extension.ultimaBusqueda ? "Volver a conectarlo" : d.extension.ultimaBusqueda === null ? "Instalarlo" : "Conectarlo"}
                  </BotonEnlace>
                ) : d.busqueda && !d.busqueda.zonas.length ? (
                  <BotonEnlace href={rutaAjustes("duenos")} chico>
                    Elegir zonas
                  </BotonEnlace>
                ) : (
                  <BotonEnlace href="/panel/duenos" chico etiqueta="Abrir Dueños directos">
                    Abrir
                  </BotonEnlace>
                ))}
            </Renglon>
          </ul>
        </Tarjeta>
        <EnergiaTarjeta estado={d.energia} asistente={asistente} />
      </Columna>
      <Columna>
        <Tarjeta
          titulo="Tus avisos"
          accion={
            <Chip tono={avisos.tono} punto>
              {avisos.estado}
            </Chip>
          }
          pie={corredor.activo === false || !corredor.whatsapp_corredor ? undefined : "Para cambiar el número, pídeselo a soporte."}
        >
          <p>{avisos.detalle}</p>
          <ul className="u-ajustes-pares">
            {loQueAvisa.map(([que, cuando]) => (
              <li key={que} className="u-ajustes-fila-par">
                <span>{que}</span>
                <span className="u-suave u-chico">{cuando}</span>
              </li>
            ))}
          </ul>
        </Tarjeta>
        {!puesta.completa && (
          <Tarjeta titulo="Puesta en marcha" accion={<BotonEnlace href="/panel/empezar" chico>Continuar</BotonEnlace>}>
            <Medidor pct={(puesta.listos / puesta.total) * 100} etiqueta="Puesta en marcha" />
            <p>
              {puesta.listos} de {puesta.total} listos. Te falta: {enLista(leFalta(renglonesPuesta(leida)))}.
            </p>
          </Tarjeta>
        )}
      </Columna>
    </div>
  );
}
