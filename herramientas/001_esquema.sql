-- Encuesta CX SISTEMA FEDECRÉDITO 2026: esquema, seguridad y RPCs
create extension if not exists pgcrypto with schema extensions;
create schema if not exists privado;

-- Cuestionario (fuente única, mismo JSON que usa el formulario)
create table public.cuestionario (
  version     text primary key,
  definicion  jsonb not null,
  activo      boolean not null default false,
  creado_en   timestamptz not null default now()
);
create unique index cuestionario_un_activo on public.cuestionario (activo) where activo;

create table privado.encuestadores (
  id        smallint generated always as identity primary key,
  nombre    text not null unique,
  pin_hash  text not null,
  activo    boolean not null default true
);

create table public.entrevistas (
  id             uuid primary key,                -- generado en la tablet (idempotente)
  version        text not null references public.cuestionario(version),
  encuestador_id smallint not null references privado.encuestadores(id),
  estado         text not null check (estado in ('completa','incompleta','rechazo')),
  es_prueba      boolean not null default false,
  inicio         timestamptz,
  fin            timestamptz,
  dispositivo    text,
  respuestas     jsonb not null default '{}'::jsonb,
  recibido_en    timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index on public.entrevistas (recibido_en);

create table privado.config (clave_hash text not null);

alter table public.cuestionario enable row level security;
alter table public.entrevistas  enable row level security;   -- sin políticas: nadie lee ni escribe directo
create policy "lectura publica cuestionario activo" on public.cuestionario for select to anon, authenticated using (activo);

-- ============================================================
-- Evaluador de reglas (misma semántica que motor.js)
-- ============================================================
create or replace function privado.cumple(c jsonb, r jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare x jsonb; v text[]; ref text;
begin
  if c is null or jsonb_typeof(c) = 'null' then return true; end if;
  if c ? 'todas' then
    for x in select * from jsonb_array_elements(c->'todas') loop
      if not privado.cumple(x, r) then return false; end if;
    end loop;
    return true;
  end if;
  if c ? 'alguna' then
    for x in select * from jsonb_array_elements(c->'alguna') loop
      if privado.cumple(x, r) then return true; end if;
    end loop;
    return false;
  end if;
  ref := c->>'p';
  if jsonb_typeof(r->ref) = 'array' then v := array(select jsonb_array_elements_text(r->ref));
  elsif r->ref is null or jsonb_typeof(r->ref) = 'null' or r->>ref = '' then v := '{}';
  else v := array[r->>ref];
  end if;
  case c->>'op'
    when 'en'          then return v && array(select jsonb_array_elements_text(c->'valores'));
    when 'no_en'       then return cardinality(v) > 0 and not (v && array(select jsonb_array_elements_text(c->'valores')));
    when 'respondida'  then return cardinality(v) > 0;
    when 'mayor_igual' then return cardinality(v) > 0 and v[1]::numeric >= (c->>'valor')::numeric;
    when 'menor_igual' then return cardinality(v) > 0 and v[1]::numeric <= (c->>'valor')::numeric;
    else raise exception 'condicion_invalida: %', c;
  end case;
end $$;

-- Valida respuestas contra el cuestionario. Devuelve el estado calculado.
create or replace function privado.validar(def jsonb, r jsonb, p_estado text)
returns text language plpgsql stable set search_path = '' as $$
declare
  q jsonb; cod text; val jsonb; vis boolean; fin text := null;
  ops text[]; arr text[]; n numeric; k text; txt jsonb; o jsonb; req int; i int;
  completa boolean := p_estado = 'completa';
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
    vis := fin is null and privado.cumple(q->'mostrar_si', r);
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

    if q ? 'terminar_si' and privado.cumple(q->'terminar_si', r) then fin := coalesce(q->>'estado_si_termina', 'completa'); end if;
  end loop;

  if fin = 'rechazo' then return 'rechazo'; end if;
  if p_estado = 'rechazo' then raise exception 'estado_invalido'; end if;
  return p_estado;
end $$;

create or replace function privado.encuestador_por_pin(p_pin text)
returns smallint language plpgsql stable set search_path = '' as $$
declare v smallint;
begin
  select e.id into v from privado.encuestadores e
   where e.activo and e.pin_hash = extensions.crypt(coalesce(p_pin, ''), e.pin_hash) limit 1;
  return v;
end $$;

-- ============================================================
-- RPC públicas
-- ============================================================
-- Inicio de sesión del encuestador: devuelve su nombre
create or replace function public.entrar(p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v smallint;
begin
  v := privado.encuestador_por_pin(p_pin);
  if v is null then perform pg_sleep(1); raise exception 'pin_incorrecto'; end if;
  return (select jsonb_build_object('id', e.id, 'nombre', e.nombre) from privado.encuestadores e where e.id = v);
end $$;

-- Guardar o actualizar una entrevista (parcial o final). Idempotente por id.
create or replace function public.guardar_entrevista(p_pin text, p_e jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_enc smallint; v_def jsonb; v_estado text; v_prev public.entrevistas; v_id uuid;
begin
  v_enc := privado.encuestador_por_pin(p_pin);
  if v_enc is null then perform pg_sleep(1); raise exception 'pin_incorrecto'; end if;
  if p_e is null or jsonb_typeof(p_e) <> 'object' or jsonb_typeof(p_e->'respuestas') <> 'object'
     or pg_column_size(p_e) > 200000 then raise exception 'formato_invalido'; end if;
  begin v_id := (p_e->>'id')::uuid; exception when others then raise exception 'formato_invalido'; end;
  select c.definicion into v_def from public.cuestionario c where c.version = p_e->>'version';
  if v_def is null then raise exception 'version_desconocida'; end if;
  if coalesce(p_e->>'estado','') not in ('completa','incompleta','rechazo') then raise exception 'estado_invalido'; end if;

  v_estado := privado.validar(v_def, p_e->'respuestas', p_e->>'estado');

  select * into v_prev from public.entrevistas where id = v_id;
  if found then
    if v_prev.encuestador_id <> v_enc then raise exception 'no_autorizado'; end if;
    if v_prev.estado in ('completa','rechazo') then return v_prev.estado; end if;  -- reenvío: ya estaba cerrada
    update public.entrevistas set estado = v_estado, respuestas = p_e->'respuestas',
           fin = (p_e->>'fin')::timestamptz, actualizado_en = now()
     where id = v_id;
  else
    insert into public.entrevistas(id, version, encuestador_id, estado, es_prueba, inicio, fin, dispositivo, respuestas)
    values (v_id, p_e->>'version', v_enc, v_estado, coalesce((p_e->>'es_prueba')::boolean, false),
            (p_e->>'inicio')::timestamptz, (p_e->>'fin')::timestamptz, left(p_e->>'dispositivo', 100), p_e->'respuestas');
  end if;
  return v_estado;
end $$;

-- Exportar todo (página de descarga). Un solo jsonb para evitar el límite de 1000 filas.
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
        order by e.inicio) from public.entrevistas e join privado.encuestadores en on en.id = e.encuestador_id), '[]'::jsonb),
    'encuestadores', coalesce((select jsonb_agg(en.nombre order by en.nombre) from privado.encuestadores en where en.activo), '[]'::jsonb));
end $$;

-- ============================================================
-- Permisos
-- ============================================================
revoke all on schema privado from public, anon, authenticated;
revoke all on all tables in schema privado from public, anon, authenticated;
revoke execute on all functions in schema privado from public, anon, authenticated;
revoke all on public.entrevistas from anon, authenticated;
revoke insert, update, delete, truncate on public.cuestionario from anon, authenticated;
revoke execute on function public.entrar(text), public.guardar_entrevista(text, jsonb), public.exportar_entrevistas(text) from public;
grant  execute on function public.entrar(text), public.guardar_entrevista(text, jsonb), public.exportar_entrevistas(text) to anon, authenticated;
grant select on public.cuestionario to anon, authenticated;
