-- 002: sin PIN. El encuestador es la pregunta ENC al final del cuestionario.
alter table public.entrevistas alter column encuestador_id drop not null;
drop function if exists public.entrar(text);
drop function if exists public.guardar_entrevista(text, jsonb);

create or replace function privado.validar(def jsonb, r jsonb, p_estado text)
returns text language plpgsql stable set search_path = '' as $$
declare
  q jsonb; cod text; val jsonb; vis boolean; fin text := null;
  ops text[]; arr text[]; n numeric; k text; txt jsonb; o jsonb; req int; i int;
  completa boolean := p_estado in ('completa','rechazo');
begin
  for k in select jsonb_object_keys(r) loop
    if not exists (select 1 from jsonb_array_elements(def->'preguntas') x
                   where x->>'codigo' = k or x->>'codigo' || '__txt' = k) then
      raise exception 'pregunta_desconocida: %', k;
    end if;
  end loop;

  for q in select x from jsonb_array_elements(def->'preguntas') x order by (x->>'orden')::int loop
    cod := q->>'codigo';
    val := r->cod;
    if val is not null and (jsonb_typeof(val) = 'null' or val = '""'::jsonb or val = '[]'::jsonb) then val := null; end if;
    vis := (fin is null or coalesce((q->>'mostrar_al_terminar')::boolean, false)) and privado.cumple(q->'mostrar_si', r);
    if not vis then
      if val is not null or r ? (cod || '__txt') then raise exception 'respuesta_en_pregunta_oculta: %', cod; end if;
      continue;
    end if;
    if val is null then
      if completa and coalesce((q->>'obligatoria')::boolean, true) then raise exception 'falta_respuesta: %', cod; end if;
      continue;
    end if;

    -- códigos válidos (opciones propias o lista compartida)
    if q->>'tipo' in ('unica','multiple') then
      if q ? 'opciones' then ops := array(select jsonb_array_elements(q->'opciones')->>'codigo');
      elsif q ? 'opciones_de_lista' then ops := array(select jsonb_array_elements(def->'listas'->(q->>'opciones_de_lista'))->>'codigo');
      else -- P2: mismas opciones que su fuente
        ops := array(select jsonb_array_elements_text(r->(q->'opciones_desde'->>'pregunta')));
      end if;
    end if;

    case q->>'tipo'
      when 'unica' then
        if jsonb_typeof(val) <> 'string' or not (val#>>'{}' = any(ops)) then raise exception 'opcion_invalida: %', cod; end if;
        arr := array[val#>>'{}'];
      when 'multiple' then
        if jsonb_typeof(val) <> 'array' then raise exception 'formato_invalido: %', cod; end if;
        arr := array(select jsonb_array_elements_text(val));
        if cardinality(arr) <> (select count(distinct x) from unnest(arr) x)
           or not (arr <@ ops)
           or (cardinality(arr) > 1 and exists (select 1 from jsonb_array_elements(coalesce(q->'opciones','[]')) o2
                where (o2->>'exclusiva')::boolean and o2->>'codigo' = any(arr))) then
          raise exception 'opcion_invalida: %', cod;
        end if;
      when 'escala' then
        if jsonb_typeof(val) <> 'number' then raise exception 'numero_invalido: %', cod; end if;
        n := (val#>>'{}')::numeric;
        if n <> trunc(n) or n < (q->'escala'->>'min')::numeric or n > (q->'escala'->>'max')::numeric then
          raise exception 'numero_invalido: %', cod;
        end if;
      when 'abierta' then
        if jsonb_typeof(val) <> 'array' or jsonb_array_length(val) > (q->>'casillas')::int then raise exception 'formato_invalido: %', cod; end if;
        req := (q->>'casillas_obligatorias')::int;
        for i in 0 .. jsonb_array_length(val) - 1 loop
          if jsonb_typeof(val->i) <> 'string' or char_length(val->>i) > 2000 then raise exception 'texto_invalido: %', cod; end if;
          if completa and i < req and btrim(val->>i) = '' then raise exception 'falta_respuesta: %', cod; end if;
        end loop;
        if completa and jsonb_array_length(val) < req then raise exception 'falta_respuesta: %', cod; end if;
      when 'telefono' then
        if jsonb_typeof(val) <> 'string' or (val#>>'{}') !~ '^\d{8}$' then raise exception 'telefono_invalido: %', cod; end if;
      when 'texto' then
        if jsonb_typeof(val) <> 'string' or char_length(btrim(val#>>'{}')) not between 1 and 300 then raise exception 'texto_invalido: %', cod; end if;
      else raise exception 'tipo_desconocido: %', cod;
    end case;

    -- textos de "Otro" y abiertas condicionales: obligatorios al marcar, prohibidos si no
    txt := coalesce(r->(cod || '__txt'), '{}'::jsonb);
    if jsonb_typeof(txt) <> 'object' then raise exception 'formato_invalido: %__txt', cod; end if;
    for k in select jsonb_object_keys(txt) loop
      if not (k = any(arr)) or not exists (select 1 from jsonb_array_elements(coalesce(q->'opciones','[]')) o2
                                           where o2->>'codigo' = k and o2 ? 'abre_texto')
         or char_length(txt->>k) > 2000 then
        raise exception 'texto_invalido: %__txt', cod;
      end if;
    end loop;
    if completa and q->>'tipo' in ('unica','multiple') then
      for o in select x from jsonb_array_elements(coalesce(q->'opciones','[]')) x where x ? 'abre_texto' and x->>'codigo' = any(arr) loop
        if coalesce(btrim(txt->>(o->>'codigo')), '') = '' then raise exception 'falta_texto: %_%', cod, o->>'codigo'; end if;
      end loop;
    end if;

    if fin is null and q ? 'terminar_si' and privado.cumple(q->'terminar_si', r) then fin := coalesce(q->>'estado_si_termina', 'completa'); end if;
  end loop;

  if fin = 'rechazo' then return 'rechazo'; end if;
  if p_estado = 'rechazo' then raise exception 'estado_invalido'; end if;
  return p_estado;
end $$;


-- Guardar o actualizar una entrevista (parcial o final). Idempotente por id (UUID generado en la tablet).
create or replace function public.guardar_entrevista(p_e jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_def jsonb; v_estado text; v_prev public.entrevistas; v_id uuid;
begin
  if p_e is null or jsonb_typeof(p_e) <> 'object' or jsonb_typeof(p_e->'respuestas') <> 'object'
     or pg_column_size(p_e) > 200000 then raise exception 'formato_invalido'; end if;
  begin v_id := (p_e->>'id')::uuid; exception when others then raise exception 'formato_invalido'; end;
  select c.definicion into v_def from public.cuestionario c where c.version = p_e->>'version';
  if v_def is null then raise exception 'version_desconocida'; end if;
  if coalesce(p_e->>'estado','') not in ('completa','incompleta','rechazo') then raise exception 'estado_invalido'; end if;

  v_estado := privado.validar(v_def, p_e->'respuestas', p_e->>'estado');

  select * into v_prev from public.entrevistas where id = v_id;
  if found then
    if v_prev.estado in ('completa','rechazo') then return v_prev.estado; end if;
    update public.entrevistas set estado = v_estado, respuestas = p_e->'respuestas',
           fin = (p_e->>'fin')::timestamptz, actualizado_en = now()
     where id = v_id;
  else
    insert into public.entrevistas(id, version, estado, es_prueba, inicio, fin, dispositivo, respuestas)
    values (v_id, p_e->>'version', v_estado, coalesce((p_e->>'es_prueba')::boolean, false),
            (p_e->>'inicio')::timestamptz, (p_e->>'fin')::timestamptz, left(p_e->>'dispositivo', 100), p_e->'respuestas');
  end if;
  return v_estado;
end $$;

create or replace function public.exportar_entrevistas(p_clave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  select exists (select 1 from privado.config c where c.clave_hash = extensions.crypt(coalesce(p_clave, ''), c.clave_hash)) into ok;
  if not ok then perform pg_sleep(1); raise exception 'clave_incorrecta'; end if;
  return jsonb_build_object(
    'entrevistas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'version', e.version, 'encuestador', en.nombre, 'estado', e.estado, 'es_prueba', e.es_prueba,
        'inicio', e.inicio, 'fin', e.fin, 'recibido_en', e.recibido_en, 'dispositivo', e.dispositivo, 'respuestas', e.respuestas)
        order by e.inicio) from public.entrevistas e left join privado.encuestadores en on en.id = e.encuestador_id), '[]'::jsonb));
end $$;

revoke execute on all functions in schema privado from public, anon, authenticated;
revoke execute on function public.guardar_entrevista(jsonb), public.exportar_entrevistas(text) from public;
grant  execute on function public.guardar_entrevista(jsonb), public.exportar_entrevistas(text) to anon, authenticated;
