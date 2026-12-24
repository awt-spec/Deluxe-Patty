import { diaLargo } from "@/lib/agenda/formato";
import { aUtc, fechaDeIso } from "@/lib/agenda/tiempo";
import { leerConsumo, minutosDeVoz, type Consumo } from "@/lib/panel/ajustes-consumo";
import { miles } from "@/lib/panel/formato-panel";
import { inicioDeMes } from "@/lib/panel/negocio-patty";
import { EnergiaTarjeta } from "../energia";
import { IconoCamara, IconoChats, IconoEstrella, IconoMicrofono } from "../iconos";
import { Columnas } from "../ui/graficos";
import { Cifra, Cifras, Columna, Medidor, Nota, Tarjeta } from "../ui/piezas";
import type { PropsSeccion } from "./datos";

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** En una frase: si alcanza o en qué fecha se acaba. */
function aEstePaso(c: Consumo, zona: string): string {
  if (c.paso.tipo === "tope") return "Llegaste al tope de este mes.";
  if (c.paso.tipo === "nada") return "Todavía no hay mensajes este mes.";
  if (c.paso.tipo === "pronto") return "Todavía es pronto para decir en cuánto termina el mes.";
  if (c.paso.tipo === "alcanza") return `A este paso el mes termina en unos ${miles(c.paso.total)}: te alcanza.`;
  const fecha = fechaDeIso(c.paso.fecha);
  return fecha ? `A este paso llegas al tope el ${diaLargo(aUtc(fecha, 12 * 60, zona), zona)}.` : "A este paso llegas al tope antes de que termine el mes.";
}

export async function SeccionConsumo({ sesion: { supabase, corredor }, datos, ahora }: PropsSeccion) {
  const zona = corredor.zona_horaria;
  const asistente = corredor.nombre_asistente ?? "Patty";
  const [d, c] = await Promise.all([datos, leerConsumo(supabase, corredor, ahora)]);
  const energia = <EnergiaTarjeta id="energia" estado={d.energia} asistente={asistente} />;
  if (!c) {
    return (
      <>
        <Nota tono="ambar">No se pudo leer el consumo de este mes. Vuelve a abrir esta pantalla en un momento.</Nota>
        {energia}
      </>
    );
  }
  const antes = c.anteriores[0];
  const anio = inicioDeMes(ahora, zona).slice(0, 4);
  const tono = c.mensajes >= c.tope ? "rojo" : c.mensajes >= c.aviso ? "ambar" : undefined;
  return (
    <>
      <Cifras etiqueta={`Lo que va de ${c.nombre}`}>
        <Cifra etiqueta="Mensajes" Icono={IconoChats} tono={tono} valor={miles(c.mensajes)} nota={`${miles(c.recibidos)} recibidos y ${miles(c.mandados)} mandados`} />
        <Cifra etiqueta="Notas de voz" Icono={IconoMicrofono} valor={minutosDeVoz(c.segundosVoz)} nota={antes && `${minutosDeVoz(antes.segundosVoz)} en ${antes.nombre}`} />
        <Cifra etiqueta="Fotos mejoradas" Icono={IconoCamara} valor={miles(c.fotos)} nota={antes && `${miles(antes.fotos)} en ${antes.nombre}`} />
        <Cifra etiqueta="Imágenes con IA" Icono={IconoEstrella} valor={miles(c.imagenes)} nota={antes && `${miles(antes.imagenes)} en ${antes.nombre}`} />
      </Cifras>
      <div className="u-ajustes-columnas" data-columnas="ancha">
        <Columna>
          <Tarjeta titulo={`${mayuscula(c.nombre)}: ${miles(c.mensajes)} de ${miles(c.tope)} mensajes`}>
            <Medidor pct={c.pct} etiqueta="Mensajes usados del tope del mes" tono={tono} />
            <p>
              <strong>{aEstePaso(c, zona)}</strong>
            </p>
            <p className="u-suave u-chico">
              Al llegar a {miles(c.aviso)} {asistente} te avisa. Al llegar a {miles(c.tope)} deja de contestar y los chats quedan para ti hasta el día 1.
            </p>
          </Tarjeta>
          <Tarjeta titulo="Mensajes por día" apoyo="Los últimos 30 días">
            {c.porDia.some((d) => d.valores[0]) ? (
              <Columnas datos={c.porDia} series={[{ nombre: "Mensajes" }]} etiqueta="Mensajes por día en los últimos 30 días" alto={180} />
            ) : (
              <p className="u-suave">Todavía no hay ninguno.</p>
            )}
          </Tarjeta>
        </Columna>
        <Columna>
          {energia}
          <Tarjeta titulo="Meses anteriores" sinRelleno>
            {c.anteriores.length ? (
              <table className="u-ajustes-meses">
                <thead>
                  <tr>
                    <th scope="col">Mes</th>
                    <th scope="col">Mensajes</th>
                    <th scope="col">Voz</th>
                    <th scope="col">Fotos</th>
                  </tr>
                </thead>
                <tbody>
                  {c.anteriores.map((m) => (
                    <tr key={m.mes}>
                      <th scope="row">
                        {mayuscula(m.nombre)} {m.mes.startsWith(anio) ? "" : m.mes.slice(0, 4)}
                      </th>
                      <td>{miles(m.mensajes)}</td>
                      <td>{minutosDeVoz(m.segundosVoz)}</td>
                      <td>{miles(m.fotos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="u-ajustes-nada">Este es tu primer mes.</p>
            )}
          </Tarjeta>
        </Columna>
      </div>
    </>
  );
}
