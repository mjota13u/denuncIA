-- denuncIA — esquema mínimo para el MVP
-- Péguelo completo en Supabase → SQL Editor → Run.
-- Crea las tablas, las reglas de acceso y 98 casos de prueba en 20 localidades de Bogotá.
-- Entre ellos, diez son HISTÓRICOS: el mismo daño, en el mismo punto, en meses
-- distintos. Sin ellos no se puede demostrar la reincidencia, que es el
-- argumento más fuerte que tiene un ciudadano frente a una entidad.

-- ─────────────────────────────────────────────────────────────
-- 1. Tablas
-- ─────────────────────────────────────────────────────────────

create sequence if not exists radicado_seq start 1000;

create table if not exists casos (
  id                  uuid primary key default gen_random_uuid(),
  radicado            text unique not null default ('DN-' || nextval('radicado_seq')),
  categoria           text not null,
  familia             text not null,          -- dano_visible | interrupcion_servicio
  entidad             text not null,
  titulo              text,
  descripcion         text,
  direccion           text,
  localidad           text,
  lat                 double precision,
  lng                 double precision,
  radio_zona          integer,                -- solo interrupciones de servicio
  evidencia_requerida text default 'foto',    -- foto | video | ninguna
  foto_url            text,
  foto_publicable     boolean default true,
  estado              text default 'validando',
  prioridad_score     integer default 40,
  prioridad_nivel     text default 'media',
  prioridad_explicacion text,
  umbral              integer default 20,
  prestador           text,                   -- la EMPRESA que presta: EAAB, Enel, Vanti, el operador de aseo…
  -- ¿ya se le había pedido a quien responde que lo solucionara? Cambia la
  -- naturaleza del caso: deja de ser una primera solicitud y pasa a ser una
  -- omisión con fecha. Es lo que sostiene el paso a la acción popular.
  reclamo_previo      boolean default false,
  duracion_declarada  text,
  creado_en           timestamptz default now()
);

-- ─────────────────────────────────────────────────────────────
-- Personas. Mirar el mapa no pide nada; reportar o confirmar exige un celular
-- verificado, y firmar acciones exige cédula.
--
-- Lo que NO se guarda aquí es tan importante como lo que sí:
--   · la cédula nunca llega en claro — solo un hash, que basta para saber que
--     la persona está verificada sin poder leer el número;
--   · el teléfono también va hasheado, con los dos últimos dígitos aparte para
--     que la persona reconozca su propia cuenta.
-- Ley 1581 de 2012: la autorización se pide en la app y queda con fecha.
-- ─────────────────────────────────────────────────────────────
create table if not exists usuarios (
  id             uuid primary key default gen_random_uuid(),
  nombre         text not null,
  telefono_hash  text unique not null,
  telefono_fin   text,                  -- últimos dos dígitos, para reconocerse
  tel_verificado boolean default false,
  cedula_hash    text,                  -- hash de cédula + fecha de expedición
  id_verificada  boolean default false,
  autorizacion   timestamptz,           -- cuándo autorizó el tratamiento de datos
  creado_en      timestamptz default now()
);
alter table usuarios enable row level security;
drop policy if exists "cualquiera puede registrarse" on usuarios;
create policy "cualquiera puede registrarse" on usuarios for insert with check (true);
-- Sin política de lectura: nadie consulta la tabla de personas desde el navegador.

create table if not exists confirmaciones (
  id        uuid primary key default gen_random_uuid(),
  caso_id   uuid references casos(id) on delete cascade,
  huella    text not null,
  usuario_id uuid references usuarios(id) on delete set null,
  verificada boolean default false,   -- la hizo alguien con celular verificado
  ip_hash   text,                 -- la IP se guarda hasheada: es un dato personal
  creado_en timestamptz default now(),
  unique (caso_id, huella)        -- un dispositivo confirma una sola vez por caso
);

alter table confirmaciones add column if not exists ip_hash text;
alter table confirmaciones add column if not exists usuario_id uuid references usuarios(id) on delete set null;
alter table confirmaciones add column if not exists verificada boolean default false;
alter table casos add column if not exists prestador text;
alter table casos add column if not exists reclamo_previo boolean default false;

create index if not exists idx_conf_caso on confirmaciones(caso_id);
create index if not exists idx_conf_ip on confirmaciones(ip_hash, creado_en);

-- Antiduplicado: dos casos de la misma categoría, muy cerca y el mismo día,
-- son casi con certeza el mismo daño. La función lo detecta antes de crear.
create or replace function caso_duplicado(
  p_categoria text, p_lat double precision, p_lng double precision, p_radio integer
) returns table (radicado text, confirmaciones bigint) language sql stable as $$
  select c.radicado, count(f.id)
  from casos c left join confirmaciones f on f.caso_id = c.id
  where c.categoria = p_categoria
    and c.estado <> 'cerrado_verificado'
    and c.creado_en > now() - interval '24 hours'
    and 6371000 * 2 * asin(sqrt(
          power(sin(radians(c.lat - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(c.lat)) *
          power(sin(radians(c.lng - p_lng) / 2), 2))) <= p_radio
  group by c.radicado, c.creado_en
  order by c.creado_en desc
  limit 1;
$$;
create index if not exists idx_casos_cat on casos(categoria);

-- ─────────────────────────────────────────────────────────────
-- 2. Acceso público
-- El mapa es público por definición y no hay cuentas de usuario.
-- Lectura e inserción abiertas; nadie puede editar ni borrar desde el navegador.
-- ─────────────────────────────────────────────────────────────

alter table casos enable row level security;
alter table confirmaciones enable row level security;

drop policy if exists "lectura publica de casos" on casos;
create policy "lectura publica de casos"
  on casos for select using (true);

drop policy if exists "cualquiera puede reportar" on casos;
create policy "cualquiera puede reportar"
  on casos for insert with check (true);

drop policy if exists "lectura publica de confirmaciones" on confirmaciones;
create policy "lectura publica de confirmaciones"
  on confirmaciones for select using (true);

drop policy if exists "cualquiera puede confirmar" on confirmaciones;
create policy "cualquiera puede confirmar"
  on confirmaciones for insert with check (true);

-- ─────────────────────────────────────────────────────────────
-- 3. Datos de prueba
-- Sin estos, el mapa arranca vacío y la demo se ve muerta.
-- ─────────────────────────────────────────────────────────────

insert into casos
(categoria, familia, entidad, titulo, descripcion, direccion, localidad,
 lat, lng, radio_zona, evidencia_requerida, estado, prioridad_score,
 prioridad_nivel, umbral, duracion_declarada, creado_en)
values
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cl 5 Sur con Cra 12','Antonio Nariño',4.58836,-74.08651,null,'video','escalado',88,'critica',20,'3 días',now() - interval '2 hours'),
('arbol','dano_visible','el Jardín Botánico','Árbol caído sin retirar','El árbol se cayó hace días y sigue bloqueando el paso.','Cra 15 con Cl 65','Chapinero',4.6644,-74.05695,null,'foto','en_gestion',70,'alta',20,'4 meses',now() - interval '4 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo apagado en cruce grande','El semáforo está apagado, en hora pico es un caos y nadie regula.','Cra 2B con Cl 12','La Candelaria',4.59665,-74.06867,null,'video','escalado',84,'critica',20,'1 mes',now() - interval '6 hours'),
('alumbrado','dano_visible','Enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cl 73C con Cra 23','Barrios Unidos',4.66944,-74.09087,null,'foto','escalado',53,'media',20,'4 meses',now() - interval '8 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cl 23 con Cra 36','Puente Aranda',4.61527,-74.10248,null,'video','escalado',74,'alta',20,'3 días',now() - interval '10 hours'),
('bache','dano_visible','la UMV','Vía sin pavimentar','La buseta ya no entra al barrio por el estado de la vía.','Cl 69 con Cra 4','Chapinero',4.6587,-74.07505,null,'foto','validando',60,'alta',20,'2 meses',now() - interval '12 hours'),
('anden','dano_visible','el IDU','Baldosas sueltas','Baldosas sueltas en todo el andén, ya se cayeron dos personas.','Cra 27A con Cl 51 Sur','Ciudad Bolívar',4.54802,-74.14616,null,'foto','validando',65,'alta',20,'4 meses',now() - interval '14 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Agua corriendo por la calle','El agua lleva días corriendo calle abajo, es el mismo tubo que ya han arreglado dos veces.','Cra 60B con Cl 39','Kennedy',4.61978,-74.13964,null,'foto','escalado',74,'alta',20,'2 semanas',now() - interval '16 hours'),
('anden','dano_visible','el IDU','Rampa destruida','La rampa de acceso está rota, es imposible pasar con coche o silla.','Cra 30 con Cl 37','Teusaquillo',4.61933,-74.07968,null,'foto','validando',61,'alta',20,'4 meses',now() - interval '18 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cra 17B con Cl 13 Sur','Antonio Nariño',4.59636,-74.10425,null,'foto','validando',73,'alta',20,'1 mes',now() - interval '20 hours'),
('alumbrado','dano_visible','Enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cl 79 Sur con Cra 41','Ciudad Bolívar',4.55798,-74.17233,null,'foto','escalado',48,'media',20,'5 horas',now() - interval '22 hours'),
('bache','dano_visible','la UMV','Hueco frente al colegio','Hay un hueco justo en la entrada del colegio y los niños pasan por ahí.','Cl 29 con Cra 6','Santa Fe',4.60699,-74.07954,null,'foto','en_gestion',55,'alta',20,'3 horas',now() - interval '24 hours'),
('arbol','dano_visible','el Jardín Botánico','Rama a punto de caer','Rama gigante colgando encima del andén por donde pasa la gente.','Cl 2C con Cra 5','La Candelaria',4.59906,-74.0579,null,'foto','cerrado_verificado',72,'alta',20,'1 mes',now() - interval '26 hours'),
('basuras','dano_visible','la UAESP','Punto crítico de escombros','Punto crítico de escombros y basura, el olor es insoportable y hay ratas.','Cl 64C Sur con Cra 14','Usme',4.49556,-74.10825,null,'foto','validando',55,'alta',20,'3 horas',now() - interval '28 hours'),
('bache','dano_visible','la UMV','Hundimiento en la calzada','La calzada se hundió y los carros se están dañando.','Cra 41 con Cl 50 Sur','Tunjuelito',4.55549,-74.13583,null,'foto','validando',65,'alta',20,'3 semanas',now() - interval '30 hours'),
('anden','dano_visible','el IDU','Rampa destruida','La rampa de acceso está rota, es imposible pasar con coche o silla.','Cra 2 con Cl 8','La Candelaria',4.59398,-74.06114,null,'foto','validando',45,'media',20,'5 horas',now() - interval '32 hours'),
('energia_servicio','interrupcion_servicio','Enel','Sector sin energía','Toda la cuadra lleva sin luz desde anoche y no dan información.','Sector Tunjuelito','Tunjuelito',4.58548,-74.14702,550,'ninguna','escalado',67,'alta',20,'2 días',now() - interval '34 hours'),
('basuras','dano_visible','la UAESP','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cl 2 con Cra 34','Puente Aranda',4.60775,-74.10763,null,'foto','en_gestion',43,'media',20,'3 días',now() - interval '37 hours'),
('alumbrado','dano_visible','Enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cl 54B Sur con Cra 72','Bosa',4.61632,-74.19854,null,'foto','en_gestion',53,'media',20,'3 días',now() - interval '39 hours'),
('alumbrado','dano_visible','Enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cl 18 con Cra 96','Fontibón Centro',4.68006,-74.15732,null,'foto','cerrado_verificado',61,'alta',20,'2 semanas',now() - interval '41 hours'),
('alumbrado','dano_visible','Enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cra 107 con Cl 30','Fontibón',4.68809,-74.12661,null,'foto','escalado',45,'media',20,'5 horas',now() - interval '43 hours'),
('alumbrado','dano_visible','Enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cra 80B con Cl 75 Sur','Bosa',4.62667,-74.18868,null,'foto','escalado',48,'media',20,'3 horas',now() - interval '45 hours'),
('alumbrado','dano_visible','Enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 15B con Cl 33','Santa Fe',4.62471,-74.06155,null,'foto','en_gestion',55,'alta',20,'2 días',now() - interval '47 hours'),
('basuras','dano_visible','la UAESP','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cra 39B con Cl 30 Sur','Rafael Uribe',4.58014,-74.12921,null,'foto','escalado',38,'media',20,'5 horas',now() - interval '49 hours'),
('alumbrado','dano_visible','Enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cl 104 con Cra 6','Usaquén',4.70516,-74.04759,null,'foto','en_gestion',64,'alta',20,'2 semanas',now() - interval '51 hours'),
('arbol','dano_visible','el Jardín Botánico','Rama a punto de caer','Rama gigante colgando encima del andén por donde pasa la gente.','Cl 95 con Cra 38','Barrios Unidos',4.668,-74.05401,null,'foto','escalado',80,'critica',20,'2 meses',now() - interval '53 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Sin agua en todo el sector','Llevamos sin una gota de agua y nadie de la empresa ha dado razón.','Sector Bosa','Bosa',4.6116,-74.19451,650,'ninguna','validando',63,'alta',20,'4 meses',now() - interval '55 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Agua turbia e intermitente','El agua sale sucia y el servicio se va varias veces al día.','Sector Tunjuelito','Tunjuelito',4.56898,-74.15666,750,'ninguna','validando',54,'media',20,'3 horas',now() - interval '57 hours'),
('arbol','dano_visible','el Jardín Botánico','Árbol inclinado sobre la vía','Árbol enorme inclinado sobre la vía, con la lluvia se va a caer.','Cl 15 con Cra 8','La Candelaria',4.5957,-74.06674,null,'foto','escalado',64,'alta',20,'5 horas',now() - interval '59 hours'),
('arbol','dano_visible','el Jardín Botánico','Árbol inclinado sobre la vía','Árbol enorme inclinado sobre la vía, con la lluvia se va a caer.','Cl 78 con Cra 40','Barrios Unidos',4.65851,-74.06852,null,'foto','cerrado_verificado',72,'alta',20,'1 semana',now() - interval '61 hours'),
('basuras','dano_visible','la UAESP','Basuras cerca del colegio','Las basuras se acumulan justo donde pasan los niños del colegio.','Cl 20C con Cra 129','Fontibón',4.66457,-74.13623,null,'foto','en_gestion',53,'media',20,'5 horas',now() - interval '63 hours'),
('alumbrado','dano_visible','Enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cra 16 con Cl 7 Sur','Antonio Nariño',4.59101,-74.08665,null,'foto','escalado',48,'media',20,'4 meses',now() - interval '65 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cl 26C Sur con Cra 1','San Cristóbal',4.57323,-74.10396,null,'foto','escalado',72,'alta',20,'5 horas',now() - interval '67 hours'),
('bache','dano_visible','la UMV','Hundimiento en la calzada','La calzada se hundió y los carros se están dañando.','Cra 64C con Cl 31','Kennedy',4.6342,-74.13437,null,'foto','escalado',68,'alta',20,'2 semanas',now() - interval '69 hours'),
('bache','dano_visible','la UMV','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 10 con Cl 186','Usaquén',4.71391,-74.02569,null,'foto','validando',51,'media',20,'4 meses',now() - interval '71 hours'),
('bache','dano_visible','la UMV','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 1 con Cl 11','La Candelaria',4.58357,-74.06712,null,'foto','escalado',57,'alta',20,'5 horas',now() - interval '73 hours'),
('bache','dano_visible','la UMV','Vía destruida','La vía está destruida, son varios huecos seguidos en la calzada.','Cl 6 con Cra 100','Kennedy',4.62487,-74.15534,null,'foto','escalado',75,'alta',20,'2 semanas',now() - interval '75 hours'),
('anden','dano_visible','el IDU','Baldosas sueltas','Baldosas sueltas en todo el andén, ya se cayeron dos personas.','Cl 6A con Cra 9','La Candelaria',4.59615,-74.05566,null,'foto','validando',63,'alta',20,'1 semana',now() - interval '77 hours'),
('anden','dano_visible','el IDU','Baldosas sueltas','Baldosas sueltas en todo el andén, ya se cayeron dos personas.','Cra 21 con Cl 57 Sur','Ciudad Bolívar',4.5618,-74.15154,null,'foto','cerrado_verificado',45,'media',20,'5 horas',now() - interval '79 hours'),
('alumbrado','dano_visible','Enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cra 47A con Cl 114','Suba',4.73035,-74.08717,null,'foto','escalado',53,'media',20,'2 días',now() - interval '81 hours'),
('energia_servicio','interrupcion_servicio','Enel','Cortes repetidos de luz','La luz se va todos los días varias veces, ya se dañaron electrodomésticos.','Sector San Cristóbal','San Cristóbal',4.55173,-74.09374,650,'ninguna','validando',71,'alta',20,'3 horas',now() - interval '83 hours'),
('alumbrado','dano_visible','Enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 22C con Cl 84','Barrios Unidos',4.68488,-74.07042,null,'foto','validando',66,'alta',20,'5 horas',now() - interval '85 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Agua corriendo por la calle','El agua lleva días corriendo calle abajo y se está desperdiciando toda.','Cl 17B con Cra 48','Puente Aranda',4.63398,-74.09148,null,'foto','escalado',74,'alta',20,'2 meses',now() - interval '87 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo peatonal no funciona','El semáforo peatonal no cambia, la gente cruza a las carreras.','Cl 84 con Cra 68','Engativá',4.71056,-74.10059,null,'video','cerrado_verificado',87,'critica',20,'3 horas',now() - interval '89 hours'),
('basuras','dano_visible','la UAESP','Punto crítico de escombros','Punto crítico de escombros y basura, el olor es insoportable y hay ratas.','Cl 25A con Cra 45','Puente Aranda',4.62078,-74.09652,null,'foto','validando',55,'alta',20,'2 semanas',now() - interval '91 hours'),
('bache','dano_visible','la UMV','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cl 14 con Cra 29','Los Mártires',4.61987,-74.08154,null,'foto','validando',76,'alta',20,'1 mes',now() - interval '93 hours'),
('bache','dano_visible','la UMV','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 83B con Cl 50','Kennedy',4.62313,-74.16312,null,'foto','en_gestion',51,'media',20,'2 semanas',now() - interval '95 hours'),
('arbol','dano_visible','el Jardín Botánico','Árbol con raíces expuestas','El árbol tiene las raíces al aire y se mueve con el viento.','Cra 19B con Cl 104 Sur','Usme',4.51797,-74.11994,null,'foto','en_gestion',75,'alta',20,'5 horas',now() - interval '97 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Sin agua en todo el sector','Llevamos tres días sin una gota de agua y nadie de la empresa ha dado razón. En el segundo piso hay un adulto mayor enfermo que necesita el agua para su tratamiento.','Sector Kennedy','Kennedy',4.63661,-74.16179,450,'ninguna','escalado',84,'critica',20,'3 días',now() - interval '99 hours'),
('alumbrado','dano_visible','Enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 105 con Cl 83','Engativá',4.68891,-74.12755,null,'foto','validando',43,'media',20,'3 días',now() - interval '101 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo peatonal no funciona','El semáforo peatonal no cambia, la gente cruza a las carreras.','Cl 48 Sur con Cra 39','Tunjuelito',4.56216,-74.14794,null,'video','escalado',88,'critica',20,'2 días',now() - interval '103 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cl 45 con Cra 20','Teusaquillo',4.63722,-74.06441,null,'foto','escalado',77,'alta',20,'2 semanas',now() - interval '105 hours'),
('arbol','dano_visible','el Jardín Botánico','Árbol caído sin retirar','El árbol se cayó hace días y sigue bloqueando el paso.','Cra 10 con Cl 6','Santa Fe',4.61218,-74.07058,null,'foto','validando',76,'alta',20,'1 mes',now() - interval '107 hours'),
('basuras','dano_visible','la UAESP','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cra 32A con Cl 54 Sur','Tunjuelito',4.56462,-74.15557,null,'foto','validando',42,'media',20,'2 semanas',now() - interval '110 hours'),
('arbol','dano_visible','el Jardín Botánico','Árbol caído sin retirar','El árbol se cayó hace días y sigue bloqueando el paso.','Cl 149C con Cra 69','Suba',4.7338,-74.08742,null,'foto','cerrado_verificado',54,'media',20,'2 meses',now() - interval '112 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Presión muy baja','El agua no sube a los tanques, en los pisos altos no llega nada.','Sector Teusaquillo','Teusaquillo',4.63338,-74.07022,450,'ninguna','en_gestion',59,'alta',20,'4 meses',now() - interval '114 hours'),
('alumbrado','dano_visible','Enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cl 24 con Cra 18','Los Mártires',4.6065,-74.08744,null,'foto','escalado',43,'media',20,'3 horas',now() - interval '116 hours'),
('basuras','dano_visible','la UAESP','Punto crítico de escombros','Punto crítico de escombros y basura, el olor es insoportable y hay ratas.','Cl 22A con Cra 13','Santa Fe',4.61456,-74.08353,null,'foto','escalado',53,'media',20,'3 semanas',now() - interval '118 hours'),
('basuras','dano_visible','la UAESP','Basuras cerca del colegio','Las basuras se acumulan justo donde pasan los niños del colegio.','Cra 18 con Cl 100 Sur','Usme',4.50959,-74.09842,null,'foto','escalado',43,'media',20,'5 horas',now() - interval '120 hours'),
('bache','dano_visible','la UMV','Hueco frente al colegio','Hay un hueco justo en la entrada del colegio y los niños pasan por ahí.','Cl 6C con Cra 25','Los Mártires',4.61214,-74.07851,null,'foto','validando',74,'alta',20,'3 semanas',now() - interval '122 hours'),
('alumbrado','dano_visible','Enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 41 con Cl 2','Puente Aranda',4.61899,-74.11359,null,'foto','validando',51,'media',20,'3 horas',now() - interval '124 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 8A con Cl 156','Usaquén',4.71892,-74.04762,null,'video','escalado',70,'alta',20,'5 horas',now() - interval '126 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Agua corriendo por la calle','El agua lleva días corriendo calle abajo y se está desperdiciando toda.','Cra 114 con Cl 65','Engativá',4.69387,-74.10021,null,'foto','escalado',86,'critica',20,'1 semana',now() - interval '128 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 125 con Cl 26','Fontibón',4.66269,-74.12799,null,'video','validando',88,'critica',20,'3 semanas',now() - interval '130 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cl 16B con Cra 104','Fontibón',4.68161,-74.15802,null,'video','escalado',69,'alta',20,'2 días',now() - interval '132 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Desabastecimiento de agua','No tenemos agua hace días, nos toca comprarla y recogerla en baldes.','Sector Bosa','Bosa',4.60795,-74.17418,450,'ninguna','validando',56,'alta',20,'2 días',now() - interval '134 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo intermitente','El semáforo lleva días parpadeando y ya hubo un choque.','Cra 24 con Cl 26 Sur','Rafael Uribe',4.59049,-74.11471,null,'video','escalado',65,'alta',20,'2 meses',now() - interval '136 hours'),
('bache','dano_visible','la UMV','Vía sin pavimentar','La buseta ya no entra al barrio por el estado de la vía.','Cra 12A con Cl 12 Sur','Antonio Nariño',4.59087,-74.11301,null,'foto','validando',56,'alta',20,'1 semana',now() - interval '138 hours'),
('bache','dano_visible','la UMV','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 15 con Cl 109 Sur','Usme',4.5157,-74.10332,null,'foto','escalado',47,'media',20,'5 horas',now() - interval '140 hours'),
('bache','dano_visible','la UMV','Hundimiento en la calzada','La calzada se hundió y los carros se están dañando.','Cl 47 con Cra 67','Kennedy',4.61617,-74.14514,null,'foto','en_gestion',76,'alta',20,'2 meses',now() - interval '142 hours'),
('basuras','dano_visible','la UAESP','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cl 122B con Cra 68','Suba',4.74214,-74.0751,null,'foto','validando',56,'alta',20,'2 semanas',now() - interval '144 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Fuga de acueducto en la vía','Hay un tubo roto y el agua sale a chorro, ya se llevó parte del andén.','Cl 14 con Cra 62','Puente Aranda',4.62946,-74.10148,null,'foto','escalado',67,'alta',20,'5 horas',now() - interval '146 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cra 98 con Cl 34','Kennedy',4.63892,-74.15433,null,'foto','en_gestion',79,'critica',20,'2 semanas',now() - interval '148 hours'),
('bache','dano_visible','la UMV','Hueco frente al colegio','Hay un hueco justo en la entrada del colegio y los niños pasan por ahí.','Cra 104 con Cl 70','Engativá',4.69442,-74.11734,null,'foto','validando',64,'alta',20,'1 mes',now() - interval '150 hours'),
('alumbrado','dano_visible','Enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cra 32B con Cl 7 Sur','Antonio Nariño',4.59164,-74.1056,null,'foto','validando',58,'alta',20,'2 meses',now() - interval '152 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Agua turbia e intermitente','El agua sale sucia y el servicio se va varias veces al día.','Sector Usaquén','Usaquén',4.7144,-74.04382,650,'ninguna','escalado',74,'alta',20,'1 mes',now() - interval '154 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 4 con Cl 1 Sur','San Cristóbal',4.5761,-74.10385,null,'video','escalado',81,'critica',20,'4 meses',now() - interval '156 hours'),
('alumbrado','dano_visible','Enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cl 33A con Cra 34','Teusaquillo',4.64078,-74.0882,null,'foto','validando',59,'alta',20,'2 días',now() - interval '158 hours'),
('anden','dano_visible','el IDU','Andén levantado','El andén está levantado y quien usa bastón o silla no puede pasar.','Cl 17 con Cra 100','Fontibón Centro',4.66239,-74.15234,null,'foto','validando',51,'media',20,'3 horas',now() - interval '160 hours'),
('alumbrado','dano_visible','Enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cra 10B con Cl 13','La Candelaria',4.58082,-74.06321,null,'foto','en_gestion',70,'alta',20,'2 días',now() - interval '162 hours'),
('anden','dano_visible','el IDU','Rampa destruida','La rampa de acceso está rota, es imposible pasar con coche o silla.','Cl 166B con Cra 100','Suba',4.75323,-74.08499,null,'foto','validando',39,'media',20,'3 semanas',now() - interval '164 hours'),
('anden','dano_visible','el IDU','Andén roto por raíces','Las raíces levantaron el andén y quedó intransitable.','Cra 8B con Cl 115','Usaquén',4.71885,-74.03775,null,'foto','escalado',57,'alta',20,'4 meses',now() - interval '166 hours'),
('semaforo','dano_visible','la Secretaría de Movilidad','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 118C con Cl 28','Fontibón',4.69407,-74.14592,null,'video','escalado',81,'critica',20,'5 horas',now() - interval '168 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Agua turbia e intermitente','El agua sale sucia y el servicio se va varias veces al día.','Sector Bosa','Bosa',4.62308,-74.19298,750,'ninguna','validando',56,'alta',20,'5 horas',now() - interval '170 hours'),
('gas_fuga','dano_visible','Vanti','Olor a gas en el andén','Se siente olor a gas fuerte sobre el andén, justo frente a la panadería.','Cra 24 con Cl 53','Teusaquillo',4.64163,-74.06918,null,'ninguna','escalado',99,'critica',1,'2 días',now() - interval '172 hours'),
('gas_fuga','dano_visible','Vanti','Olor a gas en el conjunto','Huele a gas en los pasillos del primer piso, hay familias con niños.','Cl 138 con Cra 91','Suba',4.73512,-74.08009,null,'ninguna','en_gestion',99,'critica',1,'1 semana',now() - interval '174 hours'),
('gas_servicio','interrupcion_servicio','Vanti','Sin gas hace tres días','No hay gas en ninguna casa de la cuadra, no podemos ni cocinar.','Sector Bosa','Bosa',4.61988,-74.19012,600,'ninguna','validando',74,'alta',20,'3 días',now() - interval '176 hours'),
('gas_servicio','interrupcion_servicio','Vanti','Presión baja en el gas','La estufa apenas prende, el calentador no alcanza a encender.','Sector San Cristóbal','San Cristóbal',4.56412,-74.09122,600,'ninguna','validando',58,'alta',20,'2 semanas',now() - interval '178 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Tubo roto en la esquina','Se reventó el mismo tubo otra vez. Ya lo habían arreglado en enero.','Cra 60B con Cl 39','Kennedy',4.61943,-74.13931,null,'foto','cerrado_verificado',70,'alta',20,'1 semana',now() - interval '3072 hours'),
('agua_dano','dano_visible','el Acueducto de Bogotá','Fuga sobre la calzada','Salía agua a chorro de la misma esquina. Vinieron, taparon y quedó igual.','Cra 60B con Cl 39','Kennedy',4.62012,-74.13998,null,'foto','cerrado_verificado',68,'alta',20,'10 días',now() - interval '6888 hours'),
('bache','dano_visible','la UMV','Hueco frente al colegio','El hueco volvió a abrirse en el mismo punto donde lo parchearon.','Cl 29 con Cra 6','Santa Fe',4.60731,-74.07982,null,'foto','cerrado_verificado',58,'alta',20,'3 semanas',now() - interval '3864 hours'),
('bache','dano_visible','la UMV','Hueco frente al colegio','Hueco en la entrada del colegio, ya se cayó un niño de la bicicleta.','Cl 29 con Cra 6','Santa Fe',4.60668,-74.07921,null,'foto','cerrado_verificado',62,'alta',20,'1 mes',now() - interval '7968 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Sin agua en todo el sector','Otra vez sin agua todo el sector, es el tercer corte en pocos meses.','Sector Kennedy','Kennedy',4.63698,-74.16142,450,'ninguna','cerrado_verificado',66,'alta',20,'2 días',now() - interval '2304 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Sin agua en todo el sector','Llevamos dos días sin agua y no avisaron nada.','Sector Kennedy','Kennedy',4.63625,-74.16211,450,'ninguna','cerrado_verificado',61,'alta',20,'2 días',now() - interval '5112 hours'),
('agua_servicio','interrupcion_servicio','el Acueducto de Bogotá','Presión muy baja','El agua no sube a los tanques desde hace días, otra vez.','Sector Kennedy','Kennedy',4.63677,-74.16158,450,'ninguna','cerrado_verificado',55,'media',20,'1 semana',now() - interval '7224 hours'),
('alumbrado','dano_visible','Enel','Poste apagado hace semanas','Cambiaron el bombillo y a las tres semanas volvió a quedar apagado.','Cl 104 con Cra 6','Usaquén',4.70548,-74.04728,null,'foto','cerrado_verificado',58,'alta',20,'3 semanas',now() - interval '3528 hours'),
('bache','dano_visible','la UMV','Hueco profundo en la vía','Mismo hueco de siempre. Lo tapan con material suelto y a la semana está igual.','Cra 10 con Cl 186','Usaquén',4.71356,-74.02601,null,'foto','cerrado_verificado',54,'media',20,'2 semanas',now() - interval '4752 hours'),
('gas_fuga','dano_visible','Vanti','Olor a gas en el conjunto','Ya habían venido por lo mismo hace unos meses y volvió el olor en el primer piso.','Cl 138 con Cra 91','Suba',4.73484,-74.08036,null,'ninguna','cerrado_verificado',99,'critica',1,'3 días',now() - interval '3624 hours')
on conflict do nothing;
-- La empresa que presta el servicio en cada caso. Agua, energía y gas tienen un
-- solo prestador en Bogotá; el aseo depende de la localidad (esquema de áreas de
-- servicio de la UAESP, en transición a libre competencia: confírmelo en la
-- factura antes de radicar).
update casos set prestador = 'Empresa de Acueducto y Alcantarillado de Bogotá — EAAB-ESP'
  where categoria in ('agua_dano','agua_servicio') and prestador is null;
update casos set prestador = 'Enel Colombia S.A. E.S.P.'
  where categoria in ('energia_servicio','alumbrado') and prestador is null;
update casos set prestador = 'Vanti S.A. E.S.P.'
  where categoria in ('gas_fuga','gas_servicio') and prestador is null;
update casos set prestador = case
    when localidad in ('Usaquén','Chapinero','Santa Fe','San Cristóbal','Usme','La Candelaria','Sumapaz')
      then 'Promoambiental Distrito S.A.S. E.S.P.'
    when localidad in ('Tunjuelito','Teusaquillo','Bosa','Los Mártires','Antonio Nariño','Puente Aranda','Rafael Uribe Uribe','Ciudad Bolívar')
      then 'LIME S.A. E.S.P.'
    when localidad in ('Kennedy','Fontibón','Fontibón Centro') then 'Ciudad Limpia Bogotá S.A. E.S.P.'
    when localidad in ('Engativá','Barrios Unidos')            then 'Bogotá Limpia S.A.S. E.S.P.'
    when localidad = 'Suba'                                    then 'Área Limpia D.C. S.A.S. E.S.P.'
  end
  where categoria = 'basuras' and prestador is null;

-- Confirmaciones sembradas, para que los contadores no arranquen en cero.
-- El número sale del estado y de la prioridad, no de un azar: los casos ya
-- escalados quedan por encima del umbral de 20 y los que siguen en validación
-- por debajo, que es la única forma de que el mapa cuente algo coherente.
-- El escape de gas es la excepción: su umbral es 1 y no necesita vecinos.
do $$
declare c record; i int; n int;
begin
  for c in select id, prioridad_score, umbral, estado from casos loop
    n := case when c.umbral = 1 then 3
              when c.estado = 'validando'
              then greatest(0, least(c.umbral - 1, (c.prioridad_score / 8)::int))
              else greatest(c.umbral, (c.prioridad_score / 2)::int) end;
    for i in 1..n loop
      insert into confirmaciones (caso_id, huella)
      values (c.id, 'semilla-' || c.id || '-' || i)
      on conflict do nothing;
    end loop;
  end loop;
end $$;
