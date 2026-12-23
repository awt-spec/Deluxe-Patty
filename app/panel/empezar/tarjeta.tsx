import { cookies } from "next/headers";
import { enLista } from "@/lib/panel/ajustes-reglas";
import { COOKIE_LUEGO, NOMBRE_PASO, OBLIGATORIOS, PASOS_PUESTA } from "@/lib/panel/puesta";
import { BotonEnviar } from "../boton-enviar";
import { Formulario } from "../ui/formulario";
import { BotonEnlace, Medidor } from "../ui/piezas";
import { dejarParaLuego } from "./acciones";
import "./empezar.css";

/** En el Inicio, mientras falte algo de lo obligatorio de la puesta en marcha. «Más tarde» la esconde unos días. */
export async function TarjetaPuesta({ corredor, asistente, listos, total, hechos }: { corredor: string; asistente: string; listos: number; total: number; hechos: boolean[] }) {
  if ((await cookies()).get(COOKIE_LUEGO)?.value === corredor) return null;
  const falta = PASOS_PUESTA.filter((p, i) => !hechos[i] && OBLIGATORIOS.includes(p)).map((p) => NOMBRE_PASO[p].toLowerCase());
  return (
    <section className="u-tarjeta u-empezar-tarjeta" aria-labelledby="puesta-titulo" data-patty="inicio-puesta">
      <div className="u-empezar-tarjeta-texto">
        <h2 id="puesta-titulo" className="u-tarjeta-titulo">
          Termina de preparar a {asistente}
        </h2>
        <Medidor pct={(listos / total) * 100} etiqueta="Puesta en marcha" />
        <p className="u-suave u-chico">
          {listos} de {total} listos · te falta: {enLista(falta)}
        </p>
      </div>
      <div className="u-empezar-tarjeta-acciones">
        <Formulario accion={dejarParaLuego} alDeshacer={dejarParaLuego} etiqueta="Dejarlo para más tarde">
          <BotonEnviar texto="Más tarde" pendiente="Más tarde" tipo="liso" dataPatty="inicio-puesta-luego" />
        </Formulario>
        <BotonEnlace href="/panel/empezar" tipo="primario" dataPatty="inicio-puesta-continuar">
          Continuar
        </BotonEnlace>
      </div>
    </section>
  );
}
