"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { esCuentaDemo, leerContrasena, motivoContrasena } from "@/lib/panel/ajustes-cuenta";
import { COOKIE_DEMO } from "@/lib/panel/entrada";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { COOKIE_CORREDOR, sesionCorredor } from "@/lib/panel/sesion";
import { clienteConSesion } from "@/lib/supabase/servidor";

// Lo de la cuenta. Las demás acciones viven con su pantalla: conversaciones/, clientes/, agenda/, propiedades/, duenos/, ajustes/…

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function elegirCorredor(f: FormData) {
  (await cookies()).set(COOKIE_CORREDOR, texto(f, "corredor"), { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/panel");
}

/** Solo el código: ni el correo ni el mensaje del servidor de sesiones van a los registros. */
const anotarFalla = (que: string, e: { code?: string; status?: number }) =>
  console.error(JSON.stringify({ evento: "error_cuenta", que, status: e.status ?? null, codigo: e.code ?? null }));

/** Cierra la sesión de este aparato; en los demás sigue abierta. Sin exigir corredor: también sale quien entró sin tener acceso. */
export async function salir() {
  const supabase = await clienteConSesion();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  const almacen = await cookies();
  if (error) {
    // El servidor de sesiones no contestó: este aparato queda afuera igual.
    anotarFalla("salir", error);
    for (const c of almacen.getAll()) if (c.name.startsWith("sb-")) almacen.delete(c.name);
  }
  almacen.delete(COOKIE_CORREDOR);
  almacen.delete(COOKIE_DEMO);
  redirect("/entrar");
}

/** Cierra la sesión en todos los aparatos, este incluido. */
export async function salirDeTodos(): Promise<Resultado> {
  const { supabase, usuario } = await sesionCorredor();
  if (esCuentaDemo(usuario.email)) return mal("En la demostración no se puede: sacaría a todos los que la están viendo.");
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) {
    anotarFalla("salir_de_todos", error);
    return mal("No se pudo cerrar la sesión en tus aparatos. Vuelve a intentarlo en un momento.");
  }
  (await cookies()).delete(COOKIE_CORREDOR);
  redirect("/entrar");
}

/** Cambia la contraseña de quien tiene la sesión. Las sesiones de sus otros aparatos se cierran; esta sigue. */
export async function cambiarContrasena(f: FormData): Promise<Resultado> {
  const { supabase, usuario } = await sesionCorredor();
  if (esCuentaDemo(usuario.email)) return mal("En la demostración no se cambia la contraseña.");
  const nueva = leerContrasena(texto(f, "nueva"), texto(f, "otra"), usuario.email);
  if (!nueva.ok) return mal(nueva.motivo, nueva.campo);
  const { error } = await supabase.auth.updateUser({ password: nueva.valor });
  if (error) {
    anotarFalla("cambiar_contrasena", error);
    const { motivo, campo } = motivoContrasena(error);
    return mal(motivo, campo);
  }
  return bien("Contraseña cambiada. En tus otros aparatos vas a tener que entrar otra vez.");
}
