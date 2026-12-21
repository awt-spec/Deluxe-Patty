import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createAdminClient } from "../supabase/admin";
import { clienteConSesion } from "../supabase/servidor";

// Superadministrador de la plataforma: ve el gasto de IA de todos los corredores y define los topes.
// Quién lo es está en la tabla superadmins (por correo de Supabase Auth), que solo lee el backend.
// A quien no lo es, /admin le responde "no existe" (no se revela que hay una pantalla ahí).

/** Lo que hace falta del usuario de Supabase Auth para saber si es superadministrador. */
export interface UsuarioAuth {
  email?: string | null;
  email_confirmed_at?: string | null;
}

/**
 * Solo un correo **confirmado** que esté en la tabla, y nunca la cuenta de la demo (cualquiera puede entrar con ella).
 * Así nadie se hace superadministrador poniéndose el correo de uno que todavía no tiene cuenta.
 */
export async function esSuperadmin(usuario: UsuarioAuth | null | undefined): Promise<boolean> {
  const correo = usuario?.email?.trim().toLowerCase();
  if (!correo || !usuario?.email_confirmed_at) return false;
  if (correo === process.env.DEMO_CORREO?.trim().toLowerCase()) return false;
  const { data, error } = await createAdminClient().from("superadmins").select("correo").eq("correo", correo).maybeSingle();
  return !error && !!data;
}

/**
 * Usuario con sesión que es superadministrador; si no, 404. La llaman el layout, CADA página de /admin (el layout no se
 * vuelve a dibujar en cada navegación, así que no basta) y cada acción. Con `cache` de React se consulta una sola vez
 * por petición aunque la llamen el layout y la página.
 */
export const sesionSuperadmin = cache(async () => {
  const supabase = await clienteConSesion();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email || !(await esSuperadmin(data.user))) notFound();
  return { usuario: data.user, correo: data.user.email };
});
