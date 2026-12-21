-- Avance de campo SIN clave (seguimiento.html). Devuelve solo conteos de entrevistas reales por día, lugar,
-- entidad principal y código de encuestador. Nunca respuestas, teléfonos, nombres de clientes ni el texto de "Otros".
create or replace function public.avance_campo()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (
    select e.estado, coalesce(to_char(e.inicio at time zone 'America/El_Salvador', 'YYYY-MM-DD'), '') as dia,
           e.respuestas->>'LUGAR' as lugar, e.respuestas->>'P2' as p2, e.respuestas->>'ENC' as enc, count(*)::int as n
      from public.entrevistas e where not e.es_prueba
     group by 1, 2, 3, 4, 5) t
$$;
revoke execute on function public.avance_campo() from public;
grant  execute on function public.avance_campo() to anon, authenticated;
