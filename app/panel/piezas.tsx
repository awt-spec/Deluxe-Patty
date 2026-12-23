import Link from "next/link";

// Las cifras de arriba y lo que se ve cuando una lista está vacía, en las pantallas que todavía no usan ui/piezas.tsx.

type IconoProps = { tamano?: number };
type Icono = (p: IconoProps) => React.ReactNode;

export type Tono = "verde" | "azul" | "morado" | "ambar" | "rojo";

/** Una cifra de arriba: ícono chico con el color de su tipo, número grande y qué es. */
export function Cifra({
  numero,
  children,
  Icono,
  tono = "verde",
  href,
  alerta,
  dataPatty,
}: {
  numero: React.ReactNode;
  /** Qué es la cifra, en palabras de todos los días. */
  children: React.ReactNode;
  Icono: Icono;
  tono?: Tono;
  href?: string;
  alerta?: boolean;
  dataPatty?: string;
}) {
  const clase = `tarjeta cifra${alerta ? " alerta" : ""}`;
  const cuerpo = (
    <>
      <span className="cifra-icono" aria-hidden>
        <Icono tamano={18} />
      </span>
      <strong>{numero}</strong>
      <span className="suave">{children}</span>
    </>
  );
  return href ? (
    <Link href={href} className={clase} data-tono={alerta ? "rojo" : tono} data-patty={dataPatty}>
      {cuerpo}
    </Link>
  ) : (
    <div className={clase} data-tono={alerta ? "rojo" : tono} data-patty={dataPatty}>
      {cuerpo}
    </div>
  );
}

/** Lista vacía: ícono grande y suave, qué pasa y, si la hay, la acción que sigue. */
export function Vacio({
  Icono,
  titulo,
  children,
  accion,
  compacto,
  className,
}: {
  Icono: Icono;
  titulo?: React.ReactNode;
  /** Una frase que explica qué va a aparecer aquí y cómo. */
  children?: React.ReactNode;
  /** El botón o enlace de lo que sigue. */
  accion?: React.ReactNode;
  /** Más bajo, para dentro de una tarjeta o una columna. */
  compacto?: boolean;
  className?: string;
}) {
  return (
    <div className={`vacio-bloque${compacto ? " compacto" : ""}${className ? ` ${className}` : ""}`}>
      <span className="vacio-icono" aria-hidden>
        <Icono tamano={compacto ? 26 : 34} />
      </span>
      {titulo && <p className="vacio-titulo">{titulo}</p>}
      {children && <p className="vacio-texto">{children}</p>}
      {accion && <div className="vacio-accion">{accion}</div>}
    </div>
  );
}
