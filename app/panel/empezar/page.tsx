import type { Metadata } from "next";
import Link from "next/link";
import { enLista } from "@/lib/panel/ajustes-reglas";
import { datosPuesta, leFalta, pasoPedido, renglonesPuesta, rutaPuesta, type RenglonPuesta } from "@/lib/panel/puesta";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { AvisoDeUnaVez } from "../aviso-de-una-vez";
import { IconoAlerta, IconoAsistente, IconoAtras, IconoCheck, IconoCorreo, IconoFlecha, IconoIdea, IconoProbar } from "../iconos";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { BotonEnlace, Cabecera, CajaIcono, Chip, Fila, Lista, Nota, Pagina, Tarjeta } from "../ui/piezas";
import { ESTADO_PASO, PASOS, type PropsPaso } from "./pasos";
import "../ajustes/ajustes.css";
import "./empezar.css";

// Puesta en marcha: los seis pasos a la vista con su dato real y uno abierto a la vez (`?paso=`). Lo que está hecho sale de los
// datos (lib/panel/puesta.ts), con las mismas reglas del Cerebro. En la computadora abre en el primero que falta; en el
// teléfono la lista es la pantalla. Con lo obligatorio hecho, abre en lo que sigue: probarla y dejar que conteste sola.

type Pedido = { searchParams: Promise<{ paso?: string | string[]; aviso?: string }> };

export async function generateMetadata({ searchParams }: Pedido): Promise<Metadata> {
  const paso = pasoPedido((await searchParams).paso);
  return { title: paso ? `${PASOS[paso].titulo} · Puesta en marcha` : "Puesta en marcha" };
}

export default async function Empezar({ searchParams }: Pedido) {
  const { paso: pedido, aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const datos = await datosPuesta(supabase, corredor);
  const asistente = corredor.nombre_asistente ?? "Patty";
  const renglones = renglonesPuesta(datos);
  const falta = leFalta(renglones);
  const google = renglones.find((r) => r.paso === "google")?.estado;
  const abierto = pasoPedido(pedido);
  const primero = renglones.find((r) => r.estado === "falta");
  // Sin paso pedido: el primero que falta, o lo que sigue si ya no falta nada.
  const enPantalla = renglones.find((r) => r.paso === abierto) ?? primero ?? null;
  const listos = renglones.filter((r) => r.estado === "hecho").length;
  const apoyo = `${listos} de ${renglones.length} listos${
    falta.length ? ` · te falta: ${enLista(falta)}` : google === "revisar" ? " · revisa la conexión de Google" : google === "opcional" ? " · Google es opcional" : ""
  }`;
  const comun: PropsPaso = { corredor, datos, asistente };
  return (
    <Pagina className="u-ajustes">
      <div className={abierto ? "u-solo-pc" : undefined}>
        <Cabecera
          titulo="Puesta en marcha"
          apoyo={apoyo}
          acciones={
            <BotonEnlace href="/panel/probar" Icono={IconoProbar} dataPatty="empezar-probar">
              Probarla
            </BotonEnlace>
          }
        />
      </div>
      {abierto && (
        <header className="u-cabecera u-solo-tel">
          <Link href={rutaPuesta()} className="u-volver" data-patty="empezar-empezar-de-nuevo">
            <IconoAtras tamano={20} />
            Puesta en marcha
          </Link>
          <h1 className="u-oculto">Puesta en marcha: {PASOS[abierto].titulo.toLowerCase()}</h1>
        </header>
      )}
      {aviso && (
        <Nota rol="status">
          {aviso}
          <AvisoDeUnaVez />
        </Nota>
      )}
      <div className="u-ajustes-marco" data-abierta={abierto ? "si" : undefined} data-lista={enPantalla ? undefined : "si"} data-patty="empezar-guia">
        <nav className="u-ajustes-indice" aria-label="Los seis pasos">
          <ol className="u-ajustes-indice-lista">
            {renglones.map((r, i) => (
              <li key={r.paso}>
                <EnlaceRapido
                  href={rutaPuesta(r.paso)}
                  className="u-ajustes-renglon"
                  data-puesta={r === enPantalla ? "si" : undefined}
                  aria-current={r.paso === abierto ? "step" : undefined}
                  data-patty={`empezar-paso-${r.paso}`}
                >
                  <span className="u-ajustes-renglon-icono u-empezar-numero" data-estado={r.estado} aria-hidden>
                    {r.estado === "hecho" ? <IconoCheck tamano={18} /> : r.estado === "revisar" ? <IconoAlerta tamano={18} /> : i + 1}
                  </span>
                  <span className="u-ajustes-renglon-texto">
                    <span className="u-ajustes-renglon-nombre">{r.nombre}</span>
                    <span className="u-ajustes-renglon-valor" data-revisar={r.estado === "falta" || r.estado === "revisar" ? "si" : undefined}>
                      {r.valor}
                    </span>
                  </span>
                  <span className="u-oculto">{ESTADO_PASO[r.estado].texto}</span>
                  <span className="u-solo-tel" aria-hidden>
                    <IconoFlecha tamano={18} />
                  </span>
                </EnlaceRapido>
              </li>
            ))}
          </ol>
          {!primero && (
            <EnlaceRapido
              href={rutaPuesta()}
              className="u-ajustes-renglon u-empezar-despues u-solo-pc"
              data-puesta={enPantalla ? undefined : "si"}
              aria-current={enPantalla ? undefined : "page"}
              data-patty="empezar-empezar-de-nuevo"
            >
              <span className="u-ajustes-renglon-icono" aria-hidden>
                <IconoAsistente tamano={19} />
              </span>
              <span className="u-ajustes-renglon-texto">
                <span className="u-ajustes-renglon-nombre">Lo que sigue</span>
                <span className="u-ajustes-renglon-valor">Probarla y que conteste sola</span>
              </span>
            </EnlaceRapido>
          )}
          {primero && (
            <div className="u-solo-tel u-empezar-seguir">
              <BotonEnlace href={rutaPuesta(primero.paso)} tipo="primario" ancho="todo">
                Seguir: {primero.nombre}
              </BotonEnlace>
            </div>
          )}
        </nav>
        <div className="u-ajustes-contenido">
          {enPantalla ? <Paso r={enPantalla} renglones={renglones} {...comun} /> : <YaEsta google={google} {...comun} />}
        </div>
      </div>
    </Pagina>
  );
}

/** El paso abierto: lo que hay, dónde se hace y a cuál seguir. */
function Paso({ r, renglones, ...comun }: PropsPaso & { r: RenglonPuesta; renglones: RenglonPuesta[] }) {
  const { titulo, Cuerpo, Dibujo, ayuda, guarda } = PASOS[r.paso];
  const i = renglones.indexOf(r);
  const antes = renglones[i - 1];
  const sigue = renglones[i + 1];
  const primero = renglones.find((x) => x.estado === "falta" && x !== r);
  const estado = ESTADO_PASO[r.estado];
  return (
    <Tarjeta
      titulo={titulo}
      accion={
        <Chip tono={estado.tono} punto>
          {estado.texto}
        </Chip>
      }
      pie={
        <nav className="u-empezar-pie" aria-label="Paso anterior y siguiente">
          {antes && (
            <EnlaceRapido href={rutaPuesta(antes.paso)} className="u-enlace" data-patty="empezar-atras">
              <IconoAtras tamano={16} />
              {antes.nombre}
            </EnlaceRapido>
          )}
          {/* Hecho el paso, lo que sigue es el botón de la pantalla; los que se guardan aquí mismo ya traen el suyo. */}
          <BotonEnlace href={rutaPuesta(sigue?.paso ?? primero?.paso)} tipo={r.estado === "hecho" && !guarda ? "primario" : undefined} dataPatty="empezar-siguiente">
            {sigue ? `Siguiente: ${sigue.nombre}` : primero ? `Te falta: ${primero.nombre}` : "Ver lo que sigue"}
          </BotonEnlace>
        </nav>
      }
    >
      <div className="u-empezar-paso" data-dibujo={Dibujo ? "si" : undefined}>
        <div className="u-empezar-cuerpo">
          <Cuerpo {...comun} />
          {ayuda && (
            <details data-patty="empezar-ayuda">
              <summary className="u-enlace">¿No te sale así?</summary>
              <dl className="u-empezar-ayuda">
                {ayuda.map((a) => (
                  <div key={a.p}>
                    <dt>{a.p}</dt>
                    <dd>{a.r}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
        {Dibujo && (
          <div className="u-empezar-dibujo">
            <Dibujo asistente={comun.asistente} />
          </div>
        )}
      </div>
    </Tarjeta>
  );
}

/** Con lo obligatorio hecho: probarla, dejar que conteste sola y enseñarle más. */
function YaEsta({ corredor, datos: { casas }, asistente, google }: PropsPaso & { google?: RenglonPuesta["estado"] }) {
  const sola = corredor.respuesta_automatica;
  const flecha = <IconoFlecha tamano={18} />;
  return (
    <Tarjeta titulo={`${asistente} está lista`} sinRelleno>
      <p className="u-empezar-lista">
        Ya conoce {casas.length === 1 ? "tu casa" : `tus ${casas.length} casas`}, cuándo recibes visitas, cómo escribes y qué te toca a ti.{" "}
        {sola ? "Contesta sola; tus temas y lo que no sabe te los pasa." : "Cada respuesta espera tu visto bueno antes de salir."}
      </p>
      <Lista etiqueta="Lo que sigue">
        <Fila href="/panel/probar" izquierda={<CajaIcono Icono={IconoProbar} tono="verde" />} titulo="Pruébala como cliente" detalle="Nada sale por WhatsApp" derecha={flecha} />
        <Fila
          href="/panel/empezar/sola"
          izquierda={<CajaIcono Icono={IconoAsistente} tono="verde" />}
          titulo={sola ? "Ya contesta sola" : "¿Que conteste sola?"}
          detalle={sola ? "Cómo le va y dónde se apaga" : "Mira cómo le ha ido"}
          derecha={flecha}
          dataPatty="empezar-ir-sola"
        />
        <Fila href="/panel/cerebro?ver=sabe#ensenar" izquierda={<CajaIcono Icono={IconoIdea} />} titulo="Enséñale lo que te preguntan" detalle="Mascotas, pagos, parqueo" derecha={flecha} />
        {google !== "hecho" && (
          <Fila
            href={rutaPuesta("google")}
            izquierda={<CajaIcono Icono={IconoCorreo} tono={google === "revisar" ? "ambar" : "gris"} />}
            titulo={google === "revisar" ? "Vuelve a conectar Google" : "Conecta tu Google"}
            detalle={google === "revisar" ? "Tus visitas no pasan a tu calendario" : "Opcional: calendario y correo"}
            derecha={flecha}
          />
        )}
      </Lista>
    </Tarjeta>
  );
}
