import { Preguntar } from "./ui/preguntar";

/** Botón dentro de una pantalla que abre a la asistente con una pregunta sobre lo que se está viendo. */
export function PreguntarPatty({ pregunta, texto }: { pregunta: string; texto?: string; nombre?: string }) {
  return <Preguntar pregunta={pregunta} texto={texto} />;
}
