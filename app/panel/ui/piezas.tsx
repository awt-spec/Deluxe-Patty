import { colorEInicial } from "../avatar";
import { IconoAbajo, IconoArriba, IconoDesplegar, IconoFlecha } from "../iconos";
import { NOMBRE_ETAPA, type Etapa } from "@/lib/crm/perfil";
import { miles } from "@/lib/panel/formato-panel";
import { EnlaceRapido as Link } from "./enlace-rapido";
import { Mini } from "./mini";
import { EnlaceMiga, VolverA } from "./rastro";

// Piezas de presentación del panel: solo forma. Sirven en páginas del servidor y en componentes del navegador. El estilo
// está en ui.css (clases "u-…"); los datos y los textos los pone cada pantalla.

export type Tono = "verde" | "ambar" | "rojo" | "azul" | "morado" | "gris";
export type Icono = (p: { tamano?: number }) => React.ReactNode;

const unir = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Contenedor de la pantalla: pone la letra, la tinta y el espacio entre bloques. */
export function Pagina({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={unir("u-pagina", className)}>{children}</div>;
}

export interface Miga {
  texto: string;
  href?: string;
}

/** Título de la pantalla, con la ruta arriba (si no es de primer nivel), una línea de apoyo, acciones y pestañas. */
export function Cabecera({
  titulo,
  apoyo,
  migas,
  junto,
  acciones,
  children,
}: {
  titulo: React.ReactNode;
  apoyo?: React.ReactNode;
  migas?: Miga[];
  /** Etiquetas al lado del título (estado, etapa). */
  junto?: React.ReactNode;
  acciones?: React.ReactNode;
  /** Pestañas o filtros debajo. */
  children?: React.ReactNode;
}) {
  // En el teléfono las migas son una flecha a la pantalla de donde se vino (o a la de arriba).
  const arriba = migas?.findLast((m) => m.href);
  return (
    <header className="u-cabecera">
      {arriba?.href && <VolverA href={arriba.href} texto={arriba.texto} className="u-volver" />}
      {migas && migas.length > 0 && (
        <nav className="u-migas" aria-label="Dónde estás">
          {migas.map((m, i) => (
            <span key={`${m.texto}-${i}`} className="u-miga">
              {i > 0 && <IconoFlecha tamano={13} />}
              {m.href ? (
                <EnlaceMiga href={m.href}>{m.texto}</EnlaceMiga>
              ) : (
                <span className="u-miga">{m.texto}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="u-cabecera-fila">
        <div className="u-cabecera-texto">
          <h1 className="u-cabecera-titulo">
            {titulo}
            {junto}
          </h1>
          {apoyo && <p className="u-cabecera-apoyo">{apoyo}</p>}
        </div>
        {acciones && <div className="u-cabecera-acciones">{acciones}</div>}
      </div>
      {children}
    </header>
  );
}

/** Caja blanca con título. `sinRelleno` para listas y tablas que llegan a los bordes. */
export function Tarjeta({
  titulo,
  apoyo,
  numero,
  tonoNumero,
  accion,
  pie,
  sinRelleno = false,
  children,
  className,
  id,
  nivel = "h2",
  dataPatty,
}: {
  titulo?: React.ReactNode;
  apoyo?: React.ReactNode;
  /** Cuántos hay, junto al título. */
  numero?: number | null;
  tonoNumero?: Tono;
  accion?: React.ReactNode;
  pie?: React.ReactNode;
  sinRelleno?: boolean;
  children?: React.ReactNode;
  className?: string;
  id?: string;
  nivel?: "h2" | "h3";
  dataPatty?: string;
}) {
  const Titulo = nivel;
  return (
    <section className={unir("u-tarjeta", className)} id={id} aria-label={typeof titulo === "string" ? titulo : undefined} data-patty={dataPatty}>
      {(titulo || accion) && (
        <div className="u-tarjeta-cabeza">
          <div className="u-tarjeta-titulos">
            {titulo && (
              <Titulo className="u-tarjeta-titulo">
                {titulo}
                {typeof numero === "number" && <Numero tono={tonoNumero}>{numero}</Numero>}
              </Titulo>
            )}
            {apoyo && <p className="u-tarjeta-apoyo">{apoyo}</p>}
          </div>
          {accion}
        </div>
      )}
      <div className="u-tarjeta-cuerpo" data-relleno={sinRelleno ? "no" : undefined}>
        {children}
      </div>
      {pie && <div className="u-tarjeta-pie">{pie}</div>}
    </section>
  );
}

export function Numero({ children, tono }: { children: React.ReactNode; tono?: Tono }) {
  return (
    <span className="u-numero-suelto" data-tono={tono}>
      {typeof children === "number" ? miles(children) : children}
    </span>
  );
}

/** Columnas de la pantalla: "2", "3", "ancha" (3 a 2) o "lateral" (contenido y una columna de 340 px). */
export function Rejilla({
  columnas = "2",
  igual = false,
  children,
  className,
}: {
  columnas?: "2" | "3" | "ancha" | "lateral";
  /** Todas del mismo alto. */
  igual?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={unir("u-rejilla", className)} data-columnas={columnas} data-igual={igual ? "si" : undefined}>
      {children}
    </div>
  );
}

export function Columna({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={unir("u-columna", className)}>{children}</div>;
}

export function Cifras({ children, etiqueta }: { children: React.ReactNode; etiqueta?: string }) {
  return (
    <div className="u-cifras" role="group" aria-label={etiqueta}>
      {children}
    </div>
  );
}

export interface CambioCifra {
  /** "+12 %", "3 más", "igual". */
  texto: string;
  /** Si el cambio es bueno para el negocio (no si sube o baja). */
  tono: "bien" | "mal" | "igual";
  sentido?: "sube" | "baja";
  /** Contra qué se compara: "que en noviembre". */
  contra?: string;
}

/** «₡190.000.000» no cabe en media pantalla al tamaño de siempre: se achica un poco para que no se parta en dos renglones. */
const larga = (valor: string) => (valor.length > 12 ? "mucho" : valor.length > 10 ? "algo" : undefined);

/** Una cifra del negocio: qué es, cuánto, cómo cambió y, si hay historia, su tendencia. */
export function Cifra({
  etiqueta,
  valor,
  Icono,
  cambio,
  nota,
  tendencia,
  tono,
  href,
  dataPatty,
}: {
  etiqueta: React.ReactNode;
  valor: React.ReactNode;
  Icono?: Icono;
  cambio?: CambioCifra | null;
  nota?: React.ReactNode;
  /** Valores en orden, del más viejo al más nuevo (al menos 3). */
  tendencia?: number[];
  /** Solo si pide atención. */
  tono?: "ambar" | "rojo";
  href?: string;
  dataPatty?: string;
}) {
  const cuerpo = (
    <>
      <span className="u-cifra-etiqueta">
        {Icono && <Icono tamano={16} />}
        {etiqueta}
      </span>
      <strong className="u-cifra-valor">{typeof valor === "string" ? <span data-larga={larga(valor)}>{valor}</span> : typeof valor === "number" ? miles(valor) : valor}</strong>
      {tendencia && tendencia.length >= 3 && (
        <span className="u-cifra-mini">
          <Mini valores={tendencia} />
        </span>
      )}
      {(cambio || nota) && (
        <span className="u-cifra-pie">
          {cambio && <Cambio {...cambio} />}
          {cambio?.contra && <span className="u-cifra-nota">{cambio.contra}</span>}
          {nota && <span className={unir("u-cifra-nota", cambio && "u-cifra-aparte")}>{nota}</span>}
        </span>
      )}
    </>
  );
  return href ? (
    <Link href={href} className="u-cifra" data-tono={tono} data-patty={dataPatty}>
      {cuerpo}
    </Link>
  ) : (
    <div className="u-cifra" data-tono={tono} data-patty={dataPatty}>
      {cuerpo}
    </div>
  );
}

export function Cambio({ texto, tono, sentido }: CambioCifra) {
  return (
    <span className="u-cambio" data-tono={tono}>
      {sentido === "sube" && <IconoArriba tamano={13} />}
      {sentido === "baja" && <IconoAbajo tamano={13} />}
      {texto}
    </span>
  );
}

export function Chip({ children, tono = "gris", punto = false, titulo }: { children: React.ReactNode; tono?: Tono; punto?: boolean; titulo?: string }) {
  return (
    <span className="u-chip" data-tono={tono} data-punto={punto ? "si" : undefined} title={titulo}>
      {children}
    </span>
  );
}

/** El color de cada etapa del cliente, igual en todas las pantallas. */
export const TONO_ETAPA: Record<Etapa, Tono> = {
  nuevo: "azul",
  interesado: "verde",
  visita: "morado",
  negociando: "ambar",
  cerrado: "verde",
  perdido: "gris",
};

export function ChipEtapa({ etapa }: { etapa: Etapa }) {
  return (
    <Chip tono={TONO_ETAPA[etapa] ?? "gris"} punto>
      {NOMBRE_ETAPA[etapa] ?? etapa}
    </Chip>
  );
}

type TipoBoton = "primario" | "suave" | "liso" | "peligro";

/** Enlace con forma de botón. */
export function BotonEnlace({
  href,
  children,
  tipo,
  chico = false,
  Icono,
  ancho,
  fuera = false,
  etiqueta,
  dataPatty,
  className,
}: {
  href: string;
  children: React.ReactNode;
  tipo?: TipoBoton;
  chico?: boolean;
  Icono?: Icono;
  ancho?: "todo";
  /** Se abre aparte (WhatsApp, Google, Encuentra24). */
  fuera?: boolean;
  etiqueta?: string;
  dataPatty?: string;
  className?: string;
}) {
  const props = {
    className: unir("u-boton", className),
    "data-tipo": tipo,
    "data-tamano": chico ? "chico" : undefined,
    "data-ancho": ancho,
    "aria-label": etiqueta,
    "data-patty": dataPatty,
  };
  const dentro = (
    <>
      {Icono && <Icono tamano={chico ? 16 : 18} />}
      {children}
    </>
  );
  return fuera || /^(https?:|tel:|mailto:)/.test(href) ? (
    <a href={href} {...props} {...(fuera ? { target: "_blank", rel: "noreferrer" } : {})}>
      {dentro}
    </a>
  ) : (
    <Link href={href} {...props}>
      {dentro}
    </Link>
  );
}

/** Enlace de texto ("Ver todos"). */
export function Enlace({ href, children, fuera = false, dataPatty }: { href: string; children: React.ReactNode; fuera?: boolean; dataPatty?: string }) {
  return fuera ? (
    <a href={href} className="u-enlace" target="_blank" rel="noreferrer" data-patty={dataPatty}>
      {children}
    </a>
  ) : (
    <Link href={href} className="u-enlace" data-patty={dataPatty}>
      {children}
    </Link>
  );
}

export interface OpcionEnlace {
  id: string;
  nombre: string;
  href: string;
  /** Cuántos hay; null u omitido, sin número. */
  numero?: number | null;
  tonoNumero?: Tono;
  Icono?: Icono;
  dataPatty?: string;
}

/** Pestañas de una pantalla: enlaces, así "Atrás" y compartir la dirección funcionan. */
export function Pestanas({ items, actual, etiqueta }: { items: OpcionEnlace[]; actual: string; etiqueta: string }) {
  return (
    <nav className="u-pestanas tira-desliza" aria-label={etiqueta} suppressHydrationWarning>
      {items.map((o) => (
        <Link key={o.id} href={o.href} className="u-pestana" aria-current={o.id === actual ? "page" : undefined} data-patty={o.dataPatty} scroll={false}>
          {o.Icono && <o.Icono tamano={17} />}
          {o.nombre}
          {typeof o.numero === "number" && <Numero tono={o.tonoNumero}>{o.numero}</Numero>}
        </Link>
      ))}
    </nav>
  );
}

/** Dos a cinco opciones de la misma vista (Tabla / Tablero, Semana / Mes). */
export function Segmento({ items, actual, etiqueta }: { items: OpcionEnlace[]; actual: string; etiqueta: string }) {
  return (
    <nav className="u-segmento" aria-label={etiqueta}>
      {items.map((o) => (
        <Link
          key={o.id}
          href={o.href}
          className="u-segmento-opcion"
          aria-current={o.id === actual ? "page" : undefined}
          data-patty={o.dataPatty}
          scroll={false}
        >
          {o.Icono && <o.Icono tamano={16} />}
          {o.nombre}
          {typeof o.numero === "number" && <Numero tono={o.tonoNumero}>{o.numero}</Numero>}
        </Link>
      ))}
    </nav>
  );
}

export function Lista({ children, etiqueta }: { children: React.ReactNode; etiqueta?: string }) {
  return (
    <ul className="u-lista" aria-label={etiqueta}>
      {children}
    </ul>
  );
}

/** Una fila de lista: algo a la izquierda (foto, ícono u hora), título, detalle y lo de la derecha. */
export function Fila({
  href,
  fuera = false,
  izquierda,
  titulo,
  detalle,
  derecha,
  dataPatty,
}: {
  href?: string;
  fuera?: boolean;
  izquierda?: React.ReactNode;
  titulo: React.ReactNode;
  detalle?: React.ReactNode;
  derecha?: React.ReactNode;
  dataPatty?: string;
}) {
  const dentro = (
    <>
      {izquierda}
      <span className="u-fila-texto">
        <span className="u-fila-titulo">{titulo}</span>
        {detalle && <span className="u-fila-detalle">{detalle}</span>}
      </span>
      {derecha && <span className="u-fila-derecha">{derecha}</span>}
    </>
  );
  return (
    <li className="u-lista-item">
      {!href ? (
        <div className="u-fila" data-patty={dataPatty}>
          {dentro}
        </div>
      ) : fuera ? (
        <a href={href} className="u-fila" target="_blank" rel="noreferrer" data-patty={dataPatty}>
          {dentro}
        </a>
      ) : (
        <Link href={href} className="u-fila" data-patty={dataPatty}>
          {dentro}
        </Link>
      )}
    </li>
  );
}

/** Foto redonda con la inicial del cliente (el mismo color en todas las pantallas). */
export function FotoRedonda({ nombre, telefono, tamano }: { nombre: string | null; telefono: string; tamano?: "chico" | "grande" }) {
  const { color, inicial } = colorEInicial(nombre, telefono);
  return (
    <span className="u-foto-redonda" data-tamano={tamano} style={{ background: color }} aria-hidden>
      {inicial}
    </span>
  );
}

export function CajaIcono({ Icono, tono = "gris" }: { Icono: Icono; tono?: Tono }) {
  return (
    <span className="u-icono-caja" data-tono={tono} aria-hidden>
      <Icono tamano={18} />
    </span>
  );
}

export function Datos({ children, columnas = 2 }: { children: React.ReactNode; columnas?: 1 | 2 | 3 | 4 }) {
  return (
    <dl className="u-datos" data-columnas={columnas}>
      {children}
    </dl>
  );
}

export function Dato({ nombre, children }: { nombre: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="u-dato">
      <dt className="u-dato-nombre">{nombre}</dt>
      <dd className="u-dato-valor">{children}</dd>
    </div>
  );
}

/** Barra de avance de 0 a 100. */
export function Medidor({ pct, etiqueta, tono }: { pct: number; etiqueta: string; tono?: "ambar" | "rojo" | "gris" }) {
  const p = Math.max(0, Math.min(100, Number.isFinite(pct) ? Math.round(pct) : 0));
  return (
    <span className="u-medidor" role="img" aria-label={`${etiqueta}: ${p} %`} data-tono={tono}>
      <span className="u-medidor-lleno" style={{ width: `${p}%` }} />
    </span>
  );
}

export interface FilaBarra {
  clave: string;
  nombre: React.ReactNode;
  valor: number;
  /** Lo que se lee a la derecha; si falta, el valor. */
  texto?: React.ReactNode;
  detalle?: React.ReactNode;
  href?: string;
  /** Color de la barra: una variable de ui.css ("var(--u-serie-2)"). */
  color?: string;
}

/** Barras de lado, con su nombre y su cifra. `embudo`: pasos en orden, cada uno más oscuro. */
export function Barras({ filas, embudo = false, etiqueta }: { filas: FilaBarra[]; embudo?: boolean; etiqueta: string }) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  const paso = (i: number) => `var(--u-paso-${Math.min(5, i + 1)})`;
  return (
    <ul className="u-barras" aria-label={etiqueta}>
      {filas.map((f, i) => {
        const dentro = (
          <>
            <span className="u-barra-nombre">{f.nombre}</span>
            <span className="u-barra-pista" aria-hidden>
              <span
                className="u-barra-valor"
                data-cero={f.valor === 0 ? "si" : undefined}
                style={{ width: `${(f.valor / max) * 100}%`, "--barra": f.color ?? (embudo ? paso(i) : undefined) } as React.CSSProperties}
              />
            </span>
            <span className="u-barra-texto">
              {f.texto ?? f.valor}
              {f.detalle && <small>{f.detalle}</small>}
            </span>
          </>
        );
        return (
          <li key={f.clave} className="u-barra-item">
            {f.href ? (
              <Link href={f.href} className="u-barra-fila">
                {dentro}
              </Link>
            ) : (
              <span className="u-barra-fila">{dentro}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface Evento {
  clave: string;
  Icono: Icono;
  tono?: Tono;
  titulo: React.ReactNode;
  detalle?: React.ReactNode;
  cuando: string;
  href?: string;
}

/** Lo que ha pasado, de lo más nuevo a lo más viejo. */
export function LineaTiempo({ eventos }: { eventos: Evento[] }) {
  return (
    <ol className="u-tiempo">
      {eventos.map((e) => (
        <li key={e.clave} className="u-tiempo-evento">
          <CajaIcono Icono={e.Icono} tono={e.tono} />
          <div className="u-tiempo-texto">
            <div className="u-tiempo-cabeza">
              {e.href ? (
                <Link href={e.href} className="u-tiempo-titulo">
                  {e.titulo}
                </Link>
              ) : (
                <span className="u-tiempo-titulo">{e.titulo}</span>
              )}
              <span className="u-tiempo-cuando">{e.cuando}</span>
            </div>
            {e.detalle && <div className="u-suave">{e.detalle}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Las 2 o 3 acciones de una ficha, pegadas abajo en el teléfono (encima de la barra de navegación). Va de última dentro de <Pagina>.
 * En la computadora no sale: ahí esas acciones están en la cabecera.
 */
export function AccionesFijas({ children, etiqueta }: { children: React.ReactNode; etiqueta: string }) {
  return (
    <div className="u-acciones-fijas u-solo-tel" role="group" aria-label={etiqueta}>
      {children}
    </div>
  );
}

/** Lo que se ve cuando no hay nada: qué pasa y qué hacer. */
export function Vacio({ Icono, titulo, children, accion }: { Icono?: Icono; titulo: React.ReactNode; children?: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="u-vacio">
      {Icono && (
        <span className="u-vacio-icono" aria-hidden>
          <Icono tamano={22} />
        </span>
      )}
      <p className="u-vacio-titulo">{titulo}</p>
      {children && <p className="u-vacio-texto">{children}</p>}
      {accion && <div className="u-vacio-accion">{accion}</div>}
    </div>
  );
}

/** Aviso dentro de la página (nunca una ventana encima). */
export function Nota({ children, tono, Icono, rol }: { children: React.ReactNode; tono?: "ambar" | "rojo" | "verde" | "azul"; Icono?: Icono; rol?: "status" | "alert" }) {
  return (
    <div className="u-nota" data-tono={tono} role={rol}>
      {Icono && <Icono tamano={18} />}
      <div className="u-nota-texto">{children}</div>
    </div>
  );
}

export function Tecla({ children }: { children: React.ReactNode }) {
  return <kbd className="u-tecla">{children}</kbd>;
}

/** Bloques grises con la forma de lo que viene, mientras carga. */
export function Cargando({ cifras = 4, tarjetas = 2 }: { cifras?: number; tarjetas?: number }) {
  return (
    <div className="u-pagina" role="status" aria-label="Cargando">
      <span className="u-hueso" style={{ width: 220, height: 28 }} />
      {cifras > 0 && (
        <div className="u-cifras">
          {Array.from({ length: cifras }, (_, i) => (
            <span key={i} className="u-hueso" style={{ height: 92 }} />
          ))}
        </div>
      )}
      {Array.from({ length: tarjetas }, (_, i) => (
        <span key={i} className="u-hueso" style={{ height: 220 }} />
      ))}
    </div>
  );
}

/** Lo secundario, plegado: el título, su número y un resumen de lo que hay dentro sin tener que abrirlo. */
export function Plegable({
  titulo,
  numero,
  resumen,
  abierto = false,
  id,
  dataPatty,
  className,
  sinRelleno = false,
  children,
}: {
  titulo: React.ReactNode;
  numero?: number | null;
  resumen?: React.ReactNode;
  abierto?: boolean;
  id?: string;
  dataPatty?: string;
  className?: string;
  sinRelleno?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className={["u-tarjeta u-plegable", className].filter(Boolean).join(" ")} id={id} open={abierto} data-patty={dataPatty}>
      <summary className="u-plegable-cabeza">
        <span className="u-tarjeta-titulo">{titulo}</span>
        {!!numero && <Numero>{numero}</Numero>}
        {resumen && <span className="u-plegable-resumen">{resumen}</span>}
        <span className="u-plegable-flecha" aria-hidden style={resumen ? undefined : { marginLeft: "auto" }}>
          <IconoDesplegar tamano={18} />
        </span>
      </summary>
      <div className={sinRelleno ? undefined : "u-tarjeta-cuerpo"}>{children}</div>
    </details>
  );
}
