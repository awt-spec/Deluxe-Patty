import { redirect } from "next/navigation";

// El resumen de antes ya es parte de Inicio; la dirección sigue viva por si alguien la guardó.
export default function Resumen(): never {
  redirect("/panel");
}
