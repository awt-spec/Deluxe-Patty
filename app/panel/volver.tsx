import { VolverA } from "./ui/rastro";

/** Enlace para volver a la pantalla de donde se vino (o a `href` si no se sabe), con su flecha dibujada. */
export function Volver({ href, texto, className }: { href: string; texto: string; className?: string }) {
  return (
    <p className={className}>
      <VolverA href={href} texto={texto} className="volver" />
    </p>
  );
}
