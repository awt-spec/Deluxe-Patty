// Lo que se ve al instalar la extensión: el paso a paso, el de actualizar, la tarjeta de cómo está y la pantalla del teléfono y de
// otro navegador. Solo forma: el estado y las acciones llegan de asistente.tsx. La guía usa las piezas de app/panel/pasos/pasos.css.

import { pasosHero, quedoConectada, type Marca, type PasoHero } from "@/lib/panel/extension-hero";
import {
  direccionExtensiones,
  haceDias,
  instalada,
  nombreNavegador,
  numeroDePaso,
  PASOS,
  PASOS_ACTUALIZAR,
  type EstadoExtension,
  type Navegador,
  type Paso,
  type PasoActualizar,
} from "@/lib/panel/extension-instalar";
import { IconoAlerta, IconoAtras, IconoCheck, IconoFlecha, IconoPantalla } from "../../iconos";
import { BotonCopiar } from "../../pasos/asistente-pasos";
import { BotonEnlace, Nota, type Tono } from "../../ui/piezas";
import { novedadesDesde } from "./novedades";
import {
  IlusAbrirBarra,
  IlusAbrirMenu,
  IlusCargarDescomprimida,
  IlusComputadora,
  IlusConectar,
  IlusDescargar,
  IlusDescomprimirMac,
  IlusDescomprimirWindows,
  IlusFijar,
  IlusModoDesarrollador,
  IlusRecargar,
  IlusReemplazar,
} from "./ilustraciones";

export const ZIP = "/extension/buscador-duenos.zip";
export const ARCHIVO = "buscador-duenos.zip";
export const CARPETA = "buscador-duenos";

export type Conexion =
  | { fase: "nada" }
  | { fase: "conectando" }
  | { fase: "lista"; corredor: string }
  | { fase: "error"; mensaje: string };

// --- Cómo está ---------------------------------------------------------------------------------------------

const mayuscula = (t: string) => t.replace(/^./, (c) => c.toUpperCase());

export function textoEstado(e: EstadoExtension, conexion: Conexion, demo: boolean, enOtro = false): { tono: Tono; titulo: string; detalle: string } {
  if (demo) return { tono: "gris", titulo: "Demo: no se conecta de verdad", detalle: "Puedes recorrer la instalación para ver cómo es." };
  if (conexion.fase === "conectando") return { tono: "azul", titulo: "Conectando…", detalle: "Un momento: la extensión está pidiendo su permiso." };
  switch (e.tipo) {
    case "buscando":
      return { tono: "gris", titulo: "Buscando la extensión…", detalle: "Revisando si está en este navegador." };
    case "conectada":
      return {
        tono: "verde",
        titulo: enOtro ? "Ya está conectada en tu computadora" : e.corredor ? `Instalada y conectada a ${e.corredor}` : "Instalada y conectada",
        detalle: `${mayuscula(haceDias(e.ultimaBusquedaDias))}. Busca sola cada semana, con Chrome abierto.`,
      };
    case "sin_conectar":
      return { tono: "ambar", titulo: "Instalada, pero sin conectar", detalle: "Falta un toque para que trabaje con tu panel." };
    case "nueva_version":
      return { tono: "ambar", titulo: `Hay una versión nueva: ${e.version}`, detalle: e.conectada ? "Son tres pasos y no pierdes nada: sigue conectada y con tus búsquedas." : "Son tres pasos, y después la conectas a tu panel." };
    case "vieja":
      return {
        tono: "ambar",
        titulo: "Conectada, pero no la veo en este navegador",
        detalle: "Si la instalaste en esta computadora, es una versión anterior: actualízala para que se conecte sola.",
      };
    case "no_instalada":
      return { tono: "gris", titulo: "No la veo en este navegador", detalle: "Se instala una sola vez, en tu computadora." };
    case "sin_conectar_servidor":
      return { tono: "gris", titulo: "Todavía no está conectada", detalle: "Se instala una sola vez, en tu computadora." };
    case "sin_leer":
      return { tono: "gris", titulo: "No se pudo leer cómo está la extensión", detalle: "Si ya la tenías, sigue instalada: no hay que instalarla otra vez. Vuelve a revisar en un momento." };
  }
}

const ICONO: Record<Marca, React.ReactNode> = { ok: <IconoCheck tamano={14} />, falta: <IconoAlerta tamano={14} />, no_se: null };

function Puntos({ puntos }: { puntos: PasoHero[] }) {
  return (
    <ul className="u-duenos-ext-puntos">
      {puntos.map((p) => (
        <li key={p.clave} className="u-duenos-ext-punto">
          <span className="u-duenos-ext-marca" data-marca={p.marca} aria-hidden>
            {ICONO[p.marca]}
          </span>
          {p.texto}
        </li>
      ))}
    </ul>
  );
}

export function TarjetaEstado({
  estado,
  conexion,
  demo,
  enOtro = false,
  aMano = false,
  version,
  semanal = null,
  vista = false,
  accion,
  children,
}: {
  estado: EstadoExtension;
  conexion: Conexion;
  demo: boolean;
  /** Se mira desde un teléfono o un navegador donde no se instala. */
  enOtro?: boolean;
  /** Dijo que ya la tenía: va a actualizarla aunque aquí no se vea. */
  aMano?: boolean;
  version: string;
  /** Si busca sola cada semana (null: este navegador no lo sabe). */
  semanal?: boolean | null;
  /** La página vio la extensión en este navegador. */
  vista?: boolean;
  /** El botón que corresponde (Conectar, Actualizarla…). */
  accion?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = aMano ? { tono: "ambar" as const, titulo: "Actualízala en tres pasos", detalle: quedoConectada(estado) ? "No pierdes nada: sigue conectada y con tus búsquedas." : "Después la conectas a tu panel." } : textoEstado(estado, conexion, demo, enOtro);
  const conPuntos = !demo && !enOtro && (instalada(estado) || estado.tipo === "vieja");
  return (
    <section className="u-tarjeta u-duenos-ext-estado" aria-label="Cómo está la extensión" data-patty="extension-estado">
      <div className="u-duenos-ext-estado-fila">
        <span className="u-icono-caja" data-tono={t.tono} aria-hidden>
          {t.tono === "verde" ? <IconoCheck tamano={19} /> : t.tono === "ambar" ? <IconoAlerta tamano={19} /> : <IconoPantalla tamano={19} />}
        </span>
        <div className="u-duenos-ext-estado-texto" role="status">
          <strong className="u-duenos-ext-estado-titulo">{t.titulo}</strong>
          <span className="u-suave">{t.detalle}</span>
        </div>
        {accion}
      </div>
      {conPuntos && <Puntos puntos={pasosHero({ estado, version, semanal, vista })} />}
      {children}
    </section>
  );
}

// --- Piezas de las dos guías ---------------------------------------------------------------------------------

function Indice<P extends string>({
  etiqueta,
  cuenta,
  pasos,
  actual,
  alElegir,
  patty,
}: {
  etiqueta: string;
  cuenta: string;
  pasos: { id: P; nombre: string }[];
  /** Cuál se está viendo (en el final, el número de pasos). */
  actual: number;
  alElegir: (p: P) => void;
  patty?: string;
}) {
  return (
    <nav className="u-pasos-indice" aria-label={etiqueta}>
      <p className="u-pasos-cuenta">{cuenta}</p>
      <ol className="u-pasos-lista">
        {pasos.map((p, i) => (
          <li key={p.id} className="u-pasos-punto" data-estado={i < actual ? "hecho" : i === actual ? "actual" : "falta"}>
            <button
              type="button"
              className="u-pasos-ir"
              onClick={() => alElegir(p.id)}
              aria-current={i === actual ? "step" : undefined}
              // Los que faltan se abren al llegar: así la página se da cuenta sola cuando ve la extensión.
              disabled={i > actual}
              data-patty={patty && `${patty}-${p.id}`}
            >
              <span className="u-pasos-numero" aria-hidden>
                {i < actual ? <IconoCheck tamano={15} /> : i + 1}
              </span>
              <span className="u-pasos-nombre">{p.nombre}</span>
              {i < actual && <span className="u-oculto"> (hecho)</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Paso({ titulo, ilustracion, pie, hecho = false, children }: { titulo: string; ilustracion: React.ReactNode; pie?: React.ReactNode; hecho?: boolean; children: React.ReactNode }) {
  return (
    <section className="u-tarjeta u-pasos-tarjeta" aria-labelledby="ext-paso-titulo">
      <div className="u-pasos-paso" data-dibujo="si">
        <div className="u-pasos-texto">
          <h2 id="ext-paso-titulo" className="u-pasos-titulo" tabIndex={-1}>
            {hecho && (
              <span className="u-pasos-listo" aria-hidden>
                <IconoCheck tamano={18} />
              </span>
            )}
            {titulo}
          </h2>
          {children}
        </div>
        <div className="u-pasos-dibujo">{ilustracion}</div>
      </div>
      {pie && <div className="u-tarjeta-pie u-pasos-pie">{pie}</div>}
    </section>
  );
}

function Pie({ alAtras, alSiguiente, texto = "Ya lo hice, siguiente", principal = false }: { alAtras?: () => void; alSiguiente?: () => void; texto?: string; principal?: boolean }) {
  return (
    <>
      {alAtras && (
        <button type="button" className="u-boton" data-tipo="liso" onClick={alAtras} data-patty="extension-atras">
          <IconoAtras tamano={17} />
          Atrás
        </button>
      )}
      {alSiguiente && (
        <button type="button" className="u-boton u-pasos-siguiente" data-tipo={principal ? "primario" : undefined} onClick={alSiguiente} data-patty="extension-siguiente">
          {texto}
          <IconoFlecha tamano={17} />
        </button>
      )}
    </>
  );
}

function Ayuda({ items }: { items: { p: string; r: React.ReactNode }[] }) {
  return (
    <details className="u-duenos-ext-mas" data-patty="extension-ayuda">
      <summary className="u-enlace">¿No te sale así?</summary>
      <dl className="u-pasos-ayuda">
        {items.map((i) => (
          <div key={i.p}>
            <dt>{i.p}</dt>
            <dd>{i.r}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** chrome:// no se puede enlazar: se copia y se pega. */
function Direccion({ direccion }: { direccion: string }) {
  return (
    <div className="u-duenos-ext-direccion">
      <code className="u-duenos-ext-codigo">{direccion}</code>
      <BotonCopiar texto={direccion} etiqueta="Copiar la dirección" patty="extension-copiar" principal />
    </div>
  );
}

function Descarga({ children, alBajar }: { children: React.ReactNode; alBajar: () => void }) {
  return (
    <a href={ZIP} download className="u-boton u-duenos-ext-descargar" data-tipo="primario" onClick={alBajar} data-patty="extension-descargar">
      {children}
    </a>
  );
}

function OtraVez({ alTocar }: { alTocar: () => void }) {
  return (
    <p className="u-pasos-otra-vez">
      <button type="button" className="u-enlace" onClick={alTocar} data-patty="extension-empezar">
        Empezar de nuevo
      </button>
    </p>
  );
}

const Girando = () => <span className="u-duenos-ext-gira" aria-hidden />;

const menuDe = (n: Navegador) =>
  n === "edge" ? { extensiones: "Extensiones", gestionar: "Administrar extensiones" } : { extensiones: "Extensiones", gestionar: "Gestionar extensiones" };

// --- Instalarla ------------------------------------------------------------------------------------------------

type PasoContado = Exclude<Paso, "listo">;

export interface AccionesAsistente {
  elegir(p: Paso): void;
  siguiente(): void;
  atras(): void;
  descargar(): void;
  elegirSistema(s: "windows" | "mac"): void;
  conectar(): void;
  recargar(): void;
  empezarDeNuevo(): void;
  actualizar(): void;
}

export interface PropsAsistente {
  paso: Paso;
  estado: EstadoExtension;
  conexion: Conexion;
  navegador: Navegador;
  sistema: "windows" | "mac";
  demo: boolean;
  version: string;
  asistente: string;
  acciones: AccionesAsistente;
  /** El método a mano (pedir el código y escribirlo en la extensión), de respaldo. */
  manual: React.ReactNode;
}

export function Asistente(p: PropsAsistente) {
  const { paso, acciones: a } = p;
  const { numero, total } = numeroDePaso(paso);
  const nombres: Record<PasoContado, string> = {
    descargar: "Descargarla",
    descomprimir: "Abrir el archivo",
    abrir: "Abrir las extensiones",
    cargar: `Ponerla en ${nombreNavegador(p.navegador)}`,
    conectar: "Conectarla",
  };
  return (
    <div className="u-pasos" data-paso={paso}>
      <Indice
        etiqueta="Pasos para instalar la extensión"
        cuenta={paso === "listo" ? "Todo listo" : `Paso ${numero} de ${total}`}
        pasos={PASOS.filter((q): q is PasoContado => q !== "listo").map((id) => ({ id, nombre: nombres[id] }))}
        actual={PASOS.indexOf(paso)}
        alElegir={a.elegir}
        patty="extension-paso"
      />
      <PasoAbierto {...p} />
      {paso !== "descargar" && <OtraVez alTocar={a.empezarDeNuevo} />}
    </div>
  );
}

function PasoAbierto(p: PropsAsistente) {
  const { acciones: a, navegador } = p;
  const dir = direccionExtensiones(navegador);
  const nav = nombreNavegador(navegador);
  const mac = p.sistema === "mac";
  const seguir = <Pie alAtras={a.atras} alSiguiente={a.siguiente} />;
  switch (p.paso) {
    case "descargar":
      return (
        <Paso titulo="Descarga la extensión" ilustracion={<IlusDescargar />} pie={<Pie alSiguiente={a.siguiente} texto="Ya la descargué, siguiente" />}>
          <p className="pap-instruccion">
            Toca el botón verde. Se descarga un archivo llamado <strong>{ARCHIVO}</strong> a tu carpeta <strong>Descargas</strong>.
          </p>
          <Descarga alBajar={a.descargar}>Descargar la extensión</Descarga>
          <p className="u-suave">Versión {p.version}. Se instala una sola vez.</p>
          <Ayuda
            items={[
              { p: "No veo el archivo", r: <>Abre la carpeta Descargas de tu computadora. En {nav} también está en el menú de los tres puntos, en Descargas.</> },
              { p: `${nav} dice que el archivo puede ser peligroso`, r: <>Toca Conservar. Es la extensión de {p.asistente} y viene de tu propio panel.</> },
              {
                p: "Ya la tenía instalada",
                r: (
                  <>
                    Entonces solo hay que actualizarla.{" "}
                    <button type="button" className="u-enlace" onClick={a.actualizar}>
                      Ver cómo se actualiza
                    </button>
                  </>
                ),
              },
            ]}
          />
        </Paso>
      );
    case "descomprimir":
      return (
        <Paso titulo="Abre el archivo" ilustracion={mac ? <IlusDescomprimirMac /> : <IlusDescomprimirWindows />} pie={seguir}>
          <div className="pap-opciones" role="group" aria-label="Tu computadora">
            <button type="button" aria-pressed={!mac} onClick={() => a.elegirSistema("windows")} data-patty="extension-windows">
              Tengo Windows
            </button>
            <button type="button" aria-pressed={mac} onClick={() => a.elegirSistema("mac")} data-patty="extension-mac">
              Tengo Mac
            </button>
          </div>
          {mac ? (
            <p className="pap-instruccion">
              Abre tu carpeta <strong>Descargas</strong> y haz <strong>doble clic</strong> en <strong>{ARCHIVO}</strong>. Al lado aparece una carpeta
              llamada <strong>{CARPETA}</strong>.
            </p>
          ) : (
            <p className="pap-instruccion">
              Abre tu carpeta <strong>Descargas</strong>, haz <strong>clic derecho</strong> sobre <strong>{ARCHIVO}</strong> y elige{" "}
              <strong>Extraer todo…</strong> Luego toca <strong>Extraer</strong>. Queda una carpeta llamada <strong>{CARPETA}</strong>.
            </p>
          )}
          <p className="pap-nota">Esa carpeta se queda en tu computadora: si la borras, la extensión deja de funcionar. Si quieres, muévela a Documentos.</p>
          <Ayuda
            items={[
              {
                p: mac ? "No pasa nada al hacer doble clic" : "No sale «Extraer todo…»",
                r: mac ? (
                  <>Haz clic derecho sobre el archivo y elige Abrir con, y luego Utilidad de Archivo.</>
                ) : (
                  <>Haz doble clic en el archivo: se abre y adentro está la carpeta {CARPETA}. Arrástrala a Documentos.</>
                ),
              },
              { p: `Quedó una carpeta ${CARPETA} dentro de otra igual`, r: <>Está bien. En el paso 4 elige la de adentro, la que tiene los archivos.</> },
              { p: "Dice que ya existe una carpeta con ese nombre", r: <>Ya la habías descargado antes. Elige reemplazarla.</> },
            ]}
          />
        </Paso>
      );
    case "abrir":
      return (
        <Paso titulo={`Abre las extensiones de ${nav}`} ilustracion={<IlusAbrirBarra direccion={dir} />} pie={seguir}>
          <p className="pap-instruccion">
            Copia esta dirección, ábrela en una <strong>pestaña nueva</strong> (pégala en la barra de arriba) y presiona <strong>Enter</strong>.
          </p>
          <Direccion direccion={dir} />
          <p className="pap-nota">{nav} no deja abrir esta página con un botón: por seguridad hay que pegar la dirección. Deja esta pestaña abierta para volver.</p>
          <details className="u-duenos-ext-mas">
            <summary className="u-enlace">O llega por el menú</summary>
            <p className="u-duenos-ext-mas-texto">
              Toca los <strong>tres puntos</strong> de arriba a la derecha, luego <strong>{menuDe(navegador).extensiones}</strong> y{" "}
              <strong>{menuDe(navegador).gestionar}</strong>.
            </p>
            <IlusAbrirMenu {...menuDe(navegador)} />
          </details>
          <Ayuda
            items={[
              { p: "Al presionar Enter sale una búsqueda", r: <>Revisa que diga exactamente {dir}, sin espacios, y vuelve a presionar Enter.</> },
              { p: "Es la computadora del trabajo y no me deja", r: <>Algunas empresas bloquean las extensiones. Pídele permiso a quien maneja esa computadora, o usa la tuya.</> },
            ]}
          />
        </Paso>
      );
    case "cargar":
      return (
        <Paso
          titulo={`Ponla en ${nav}`}
          ilustracion={
            <>
              <IlusModoDesarrollador direccion={dir} />
              <IlusCargarDescomprimida direccion={dir} />
            </>
          }
          pie={seguir}
        >
          <ol className="pap-subpasos">
            <li>
              Arriba a la derecha, enciende <strong>Modo de desarrollador</strong>.
            </li>
            <li>
              Arriba a la izquierda aparece <strong>Cargar descomprimida</strong>: tócalo y elige la carpeta <strong>{CARPETA}</strong>.
            </li>
          </ol>
          <p className="pap-nota pap-nota-verde">Cuando la cargues, vuelve a esta pestaña: la página se da cuenta sola y sigue.</p>
          <Ayuda
            items={[
              { p: "No veo «Cargar descomprimida»", r: <>Aparece al encender Modo de desarrollador, arriba a la derecha.</> },
              { p: "Dice que no encuentra el archivo de manifiesto", r: <>Elegiste el archivo .zip o la carpeta de afuera. Elige la carpeta {CARPETA} que tiene los archivos adentro.</> },
              { p: "Sale un aviso sobre extensiones en modo de desarrollador", r: <>Es normal. Ciérralo y no la desactives.</> },
            ]}
          />
        </Paso>
      );
    case "conectar":
      return <PasoConectar {...p} />;
    case "listo":
      return (
        <Paso
          titulo="Listo: ya está conectada"
          hecho
          ilustracion={<IlusFijar />}
          pie={
            // Carga la página entera: así Dueños directos ve la extensión.
            <a href="/panel/duenos" className="u-boton" data-tipo="primario" data-patty="extension-volver">
              Volver a Dueños directos
            </a>
          }
        >
          <dl className="u-duenos-ext-hace">
            <Hace nombre="Tenla a mano">
              Toca la <strong>pieza de rompecabezas</strong> junto a la barra de direcciones y luego el alfiler de <strong>Buscador de dueños</strong>{" "}
              para fijarla.
            </Hace>
            <Hace nombre="Busca dueños sola cada semana">
              Con {nav} abierto, una vez por semana abre Encuentra24 en una pestaña de fondo y los dueños aparecen en Dueños directos. Va a tu ritmo, como
              lo harías tú, y si Encuentra24 pide confirmar que eres tú, se detiene y te avisa.
            </Hace>
            <Hace nombre="Lee un anuncio">
              Abre el anuncio de una casa en Encuentra24, toca la extensión y luego <strong>Leer este anuncio</strong>: la casa llega a Mis casas,
              pausada para que la revises.
            </Hace>
            <Hace nombre="Llena el formulario para publicar">
              En la página de publicar de Encuentra24, {p.asistente} pone el título, la descripción, el precio y las fotos del anuncio que preparó. Tú
              revisas y publicas.
            </Hace>
          </dl>
        </Paso>
      );
  }
}

function Hace({ nombre, children }: { nombre: string; children: React.ReactNode }) {
  return (
    <div className="u-duenos-ext-hace-parte">
      <dt className="u-duenos-ext-hace-nombre">{nombre}</dt>
      <dd className="u-duenos-ext-hace-texto">{children}</dd>
    </div>
  );
}

function PasoConectar(p: PropsAsistente) {
  const { estado, conexion, acciones: a, demo } = p;
  const nav = nombreNavegador(p.navegador);
  const conectada = conexion.fase === "lista" || estado.tipo === "conectada";
  const corredor = conexion.fase === "lista" ? conexion.corredor : estado.tipo === "conectada" ? estado.corredor : "";
  let cuerpo: React.ReactNode;
  let pie: React.ReactNode = <Pie alAtras={a.atras} />;
  if (conectada) {
    cuerpo = (
      <>
        <Nota tono="verde" Icono={IconoCheck} rol="status">
          <strong>{corredor && !demo ? `Conectada a ${corredor}` : demo ? "Conectada, de muestra" : "Conectada"}</strong>
        </Nota>
        <p className="pap-instruccion">Ya puede buscar dueños por ti. Falta ver qué hace y cómo tenerla a mano.</p>
      </>
    );
    pie = <Pie alAtras={a.atras} alSiguiente={a.siguiente} texto="Terminar" principal />;
  } else if (conexion.fase === "conectando" || (estado.tipo === "buscando" && !demo)) {
    pie = undefined;
    cuerpo = (
      <p className="u-duenos-ext-espera" role="status">
        <Girando />
        {conexion.fase === "conectando" ? "Conectando…" : "Buscando la extensión…"}
      </p>
    );
  } else if (demo) {
    cuerpo = (
      <>
        <p className="pap-instruccion">
          En tu cuenta, al volver a esta pestaña con la extensión cargada, se conecta sola. En la demo no se conecta de verdad: mira cómo se vería.
        </p>
        <BotonConectar alTocar={a.conectar}>Ver cómo se conecta</BotonConectar>
      </>
    );
  } else if (instalada(estado)) {
    cuerpo = (
      <>
        {conexion.fase === "error" && (
          <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
            {conexion.mensaje}
          </Nota>
        )}
        <p className="pap-instruccion">La extensión ya está en {nav}. Falta conectarla a tu panel: es un toque.</p>
        <BotonConectar alTocar={a.conectar}>{conexion.fase === "error" ? "Intentar otra vez" : "Conectar ahora"}</BotonConectar>
      </>
    );
  } else {
    cuerpo = (
      <>
        <p className="pap-instruccion">
          Todavía no la veo en {nav}. Si ya tocaste <strong>Cargar descomprimida</strong> y elegiste la carpeta, recarga esta página.
        </p>
        <button type="button" className="u-boton u-duenos-ext-descargar" data-tipo="primario" onClick={a.recargar} data-patty="extension-recargar">
          Recargar la página
        </button>
      </>
    );
  }
  return (
    <Paso titulo="Conéctala a tu panel" ilustracion={<IlusConectar conectada={conectada} version={p.version} />} pie={pie}>
      {cuerpo}
      {!conectada && (
        <details className="u-duenos-ext-mas" data-patty="extension-manual">
          <summary className="u-enlace">¿No se conectó sola? Hazlo a mano</summary>
          <ol className="pap-subpasos u-duenos-ext-mas-texto">
            <li>
              Toca la <strong>pieza de rompecabezas</strong> junto a la barra de direcciones y abre <strong>Buscador de dueños</strong>.
            </li>
            <li>Pide un código aquí abajo y escríbelo en la extensión (vale 10 minutos).</li>
          </ol>
          {p.manual}
        </details>
      )}
    </Paso>
  );
}

function BotonConectar({ alTocar, children }: { alTocar: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="u-boton u-duenos-ext-descargar" data-tipo="primario" onClick={alTocar} data-patty="extension-conectar">
      {children}
    </button>
  );
}

// --- Actualizarla ------------------------------------------------------------------------------------------------

export interface PropsActualizar {
  paso: PasoActualizar;
  navegador: Navegador;
  sistema: "windows" | "mac";
  version: string;
  acciones: {
    elegir(p: PasoActualizar): void;
    recargar(): void;
  };
}

/** De qué versión a cuál se pasa y qué trae la nueva: va dentro de la tarjeta de cómo está. */
export function Novedades({
  instalada: tiene,
  version,
  asistente,
  alInstalar,
}: {
  instalada: string | null;
  version: string;
  asistente: string;
  /** Para quien nunca la puso en esta computadora: le toca instalarla. */
  alInstalar?: () => void;
}) {
  return (
    <div className="u-duenos-ext-nueva">
      <p className="u-duenos-ext-salto">
        {tiene ? `Tienes la ${tiene}` : "Tienes una anterior"}
        <IconoFlecha tamano={15} />
        <strong>La nueva es la {version}</strong>
      </p>
      <ul className="u-duenos-ext-trae" aria-label="Qué trae">
        {novedadesDesde(tiene, asistente).map((t) => (
          <li key={t} className="u-duenos-ext-trae-algo">
            {t}
          </li>
        ))}
      </ul>
      {alInstalar && (
        <p className="u-suave">
          ¿Nunca la instalaste en esta computadora?{" "}
          <button type="button" className="u-enlace" onClick={alInstalar} data-patty="extension-primera-vez">
            Instalarla desde el principio
          </button>
        </p>
      )}
    </div>
  );
}

const NOMBRES_ACTUALIZAR: Record<PasoActualizar, string> = { descargar: "Descargar la nueva", reemplazar: "Reemplazar la carpeta", recargar: "Volver a cargarla" };

export function Actualizar({ paso, acciones: a, navegador, sistema, version }: PropsActualizar) {
  const i = PASOS_ACTUALIZAR.indexOf(paso);
  const dir = direccionExtensiones(navegador);
  const nav = nombreNavegador(navegador);
  const ir = (d: number) => a.elegir(PASOS_ACTUALIZAR[Math.min(Math.max(i + d, 0), PASOS_ACTUALIZAR.length - 1)]);
  return (
    <div className="u-pasos" data-paso={paso}>
      <Indice
        etiqueta="Pasos para actualizar la extensión"
        cuenta={`Paso ${i + 1} de 3`}
        pasos={PASOS_ACTUALIZAR.map((id) => ({ id, nombre: NOMBRES_ACTUALIZAR[id] }))}
        actual={i}
        alElegir={a.elegir}
      />
      {paso === "descargar" && (
        <Paso titulo="Descarga la versión nueva" ilustracion={<IlusDescargar />} pie={<Pie alSiguiente={() => ir(1)} texto="Ya la descargué, siguiente" />}>
          <p className="pap-instruccion">
            Toca el botón verde. Llega otra vez <strong>{ARCHIVO}</strong> a tu carpeta Descargas.
          </p>
          <Descarga alBajar={() => setTimeout(() => ir(1), 700)}>Descargar la versión {version}</Descarga>
        </Paso>
      )}
      {paso === "reemplazar" && (
        <Paso titulo="Reemplaza la carpeta" ilustracion={<IlusReemplazar />} pie={<Pie alAtras={() => ir(-1)} alSiguiente={() => ir(1)} />}>
          <p className="pap-instruccion">
            {sistema === "mac" ? <>Haz doble clic en el archivo nuevo. </> : <>Haz clic derecho sobre el archivo nuevo y elige Extraer todo. </>}
            Pon la carpeta nueva <strong>{CARPETA}</strong> en el mismo lugar donde estaba la anterior y elige <strong>Reemplazar</strong>.
          </p>
          <p className="pap-nota">¿No te acuerdas dónde estaba? En {dir}, en la tarjeta de Buscador de dueños, toca Detalles: abajo dice de dónde se cargó.</p>
        </Paso>
      )}
      {paso === "recargar" && (
        <Paso
          titulo="Vuelve a cargarla"
          ilustracion={<IlusRecargar direccion={dir} />}
          pie={
            <>
              <Pie alAtras={() => ir(-1)} />
              <button type="button" className="u-boton u-pasos-siguiente" data-tipo="primario" onClick={a.recargar} data-patty="extension-recargar">
                Recargar la página
              </button>
            </>
          }
        >
          <p className="pap-instruccion">
            Abre {nav} en <strong>{dir}</strong>, busca la tarjeta de <strong>Buscador de dueños</strong> y toca la <strong>flecha circular</strong>.
          </p>
          <Direccion direccion={dir} />
          <p className="pap-nota pap-nota-verde">Luego vuelve a esta pestaña: se da cuenta sola. Si no cambia, recárgala.</p>
        </Paso>
      )}
    </div>
  );
}

// --- Cuando aquí no se puede instalar -------------------------------------------------------------------------

export function PantallaOtroAparato({
  tipo,
  navegador,
  enlace,
  conectada,
  alCompartir,
}: {
  tipo: "movil" | "otro_navegador";
  navegador: Navegador;
  enlace: string;
  /** Ya trabaja en alguna computadora: esto es solo por si se quiere en otra. */
  conectada: boolean;
  /** Si el teléfono sabe compartir. */
  alCompartir?: () => void;
}) {
  const movil = tipo === "movil";
  return (
    <section className="u-tarjeta u-duenos-ext-otro" aria-labelledby="ext-otro-titulo">
      <div className="u-duenos-ext-otro-texto">
        <h2 id="ext-otro-titulo" className="u-pasos-titulo">
          {!movil ? "La extensión funciona en Google Chrome" : conectada ? "¿La quieres también en otra computadora?" : "Esto se hace una sola vez, en tu computadora"}
        </h2>
        <p className="pap-instruccion">
          {movil
            ? "La búsqueda de dueños corre en Chrome de tu computadora, no en el teléfono. Mándate este enlace y ábrelo allá: la instalación te lleva paso a paso."
            : `Estás usando ${nombreNavegador(navegador)}, que no carga esta extensión. Abre esta misma página en Chrome (también sirven Edge o Brave) en tu computadora.`}
        </p>
        <code className="u-duenos-ext-codigo">{enlace}</code>
        <div className="u-duenos-ext-otro-botones">
          {movil && alCompartir && (
            <button type="button" className="u-boton" data-tipo="primario" onClick={alCompartir} data-patty="extension-enviar">
              Enviarme el enlace
            </button>
          )}
          <BotonCopiar texto={enlace} etiqueta="Copiar el enlace" patty="extension-copiar-enlace" principal={!alCompartir} />
        </div>
        {!movil && (
          <p className="u-suave">
            ¿No tienes Chrome? Se descarga gratis en{" "}
            <BotonEnlace href="https://www.google.com/chrome/" fuera tipo="liso" chico>
              google.com/chrome
            </BotonEnlace>
          </p>
        )}
      </div>
      <div className="u-pasos-dibujo">
        <IlusComputadora />
      </div>
    </section>
  );
}
