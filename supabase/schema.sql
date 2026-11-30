-- Esquema completo de Ruway Tracker (referencia sincronizada con supabase/migrations)

-- 1. Tabla de perfiles vinculada a auth.users
CREATE TABLE IF NOT EXISTS public.perfiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nombre text NOT NULL DEFAULT '' CHECK (char_length(nombre) <= 100),
  rol text NOT NULL DEFAULT 'vendedor' CHECK (rol IN ('admin', 'vendedor')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Función auxiliar para verificar rol admin sin recursión en políticas RLS
CREATE OR REPLACE FUNCTION public.es_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles
    WHERE id = (SELECT auth.uid())
      AND rol = 'admin'
  );
$$;

-- 3. Trigger para crear automáticamente el perfil al registrarse un usuario en auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.perfiles (id, nombre, rol)
  VALUES (
    new.id,
    left(
      COALESCE(
        NULLIF(trim(new.raw_user_meta_data ->> 'nombre'), ''),
        NULLIF(split_part(COALESCE(new.email, ''), '@', 1), ''),
        'Usuario'
      ),
      100
    ),
    'vendedor'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 4. Tabla principal de solicitudes de cotización
CREATE TABLE IF NOT EXISTS public.solicitudes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (char_length(trim(codigo)) >= 1 AND char_length(codigo) <= 50),
  fecha_solicitud date NOT NULL,
  cliente text NOT NULL CHECK (char_length(trim(cliente)) >= 1 AND char_length(cliente) <= 150),
  email text NOT NULL CHECK (
    char_length(trim(email)) >= 3
    AND char_length(email) <= 254
    AND email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
  ),
  servicio text NOT NULL CHECK (servicio IN ('Consultoría IA', 'Automatización', 'Datos', 'Agentes IA')),
  monto_estimado numeric NOT NULL CHECK (monto_estimado >= 0),
  estado text NOT NULL CHECK (estado IN ('Nueva', 'En proceso', 'Cotizada', 'Ganada', 'Perdida')),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_solicitudes_owner_id ON public.solicitudes (owner_id);
CREATE INDEX IF NOT EXISTS idx_solicitudes_estado_servicio ON public.solicitudes (estado, servicio);

-- 5. Habilitar Row Level Security (RLS) en todas las tablas
ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.solicitudes ENABLE ROW LEVEL SECURITY;

-- 6. Políticas RLS para perfiles
DROP POLICY IF EXISTS "perfiles_select_own_or_admin" ON public.perfiles;
CREATE POLICY "perfiles_select_own_or_admin"
  ON public.perfiles
  FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.es_admin()));

DROP POLICY IF EXISTS "perfiles_update_admin_only" ON public.perfiles;
CREATE POLICY "perfiles_update_admin_only"
  ON public.perfiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.es_admin()))
  WITH CHECK ((SELECT public.es_admin()));

-- 7. Políticas RLS para solicitudes
DROP POLICY IF EXISTS "solicitudes_select_role_based" ON public.solicitudes;
CREATE POLICY "solicitudes_select_role_based"
  ON public.solicitudes
  FOR SELECT
  TO authenticated
  USING ((SELECT public.es_admin()) OR owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "solicitudes_insert_role_based" ON public.solicitudes;
CREATE POLICY "solicitudes_insert_role_based"
  ON public.solicitudes
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.es_admin()) OR owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "solicitudes_update_role_based" ON public.solicitudes;
CREATE POLICY "solicitudes_update_role_based"
  ON public.solicitudes
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.es_admin()) OR owner_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.es_admin()) OR owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "solicitudes_delete_admin_only" ON public.solicitudes;
CREATE POLICY "solicitudes_delete_admin_only"
  ON public.solicitudes
  FOR DELETE
  TO authenticated
  USING ((SELECT public.es_admin()));

-- 8. Permisos explícitos: solo rol authenticated (ninguno para anon)
REVOKE ALL ON TABLE public.perfiles FROM anon, PUBLIC;
REVOKE ALL ON TABLE public.solicitudes FROM anon, PUBLIC;
REVOKE ALL ON TABLE public.perfiles FROM authenticated;
REVOKE ALL ON TABLE public.solicitudes FROM authenticated;
REVOKE ALL ON FUNCTION public.es_admin() FROM anon, PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, PUBLIC, authenticated;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON TABLE public.perfiles TO authenticated;
GRANT UPDATE (nombre, rol) ON TABLE public.perfiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.solicitudes TO authenticated;
GRANT UPDATE (
  codigo,
  fecha_solicitud,
  cliente,
  email,
  servicio,
  monto_estimado,
  estado,
  owner_id
) ON TABLE public.solicitudes TO authenticated;
GRANT EXECUTE ON FUNCTION public.es_admin() TO authenticated;

-- Endurecimiento de la función interna de RLS automático de Supabase:
-- no requiere ejecución directa desde API por roles públicos ni autenticados.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- 9. Función mínima de keep-alive para generar actividad en Postgres desde GitHub Actions
CREATE OR REPLACE FUNCTION public.keepalive()
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT now();
$$;

REVOKE ALL ON FUNCTION public.keepalive() FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.keepalive() TO anon;
