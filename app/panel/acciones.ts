"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_CORREDOR } from "@/lib/panel/sesion";
import { clienteConSesion } from "@/lib/supabase/servidor";

// Lo de la cuenta. Las demás acciones viven con su pantalla: conversaciones/, clientes/, agenda/, propiedades/, duenos/, ajustes/…

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function elegirCorredor(f: FormData) {
  (await cookies()).set(COOKIE_CORREDOR, texto(f, "corredor"), { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/panel");
}

// Sin exigir corredor: también sale quien entró con un correo que todavía no tiene acceso.
export async function salir() {
  const supabase = await clienteConSesion();
  await supabase.auth.signOut();
  (await cookies()).delete(COOKIE_CORREDOR);
  redirect("/entrar");
}
