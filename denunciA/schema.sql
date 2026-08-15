-- denuncIA — esquema mínimo para el MVP
-- Péguelo completo en Supabase → SQL Editor → Run.
-- Crea las tablas, las reglas de acceso y 84 casos de prueba en 20 localidades de Bogotá.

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
  umbral              integer default 10,
  duracion_declarada  text,
  creado_en           timestamptz default now()
);

create table if not exists confirmaciones (
  id        uuid primary key default gen_random_uuid(),
  caso_id   uuid references casos(id) on delete cascade,
  huella    text not null,
  creado_en timestamptz default now(),
  unique (caso_id, huella)      -- un dispositivo confirma una sola vez por caso
);

create index if not exists idx_conf_caso on confirmaciones(caso_id);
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
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cl 5 Sur con Cra 12','Antonio Nariño',4.58836,-74.08651,null,'video','escalado',88,'critica',5,'3 días',now() - interval '30 hours'),
('arbol','dano_visible','jbb','Árbol caído sin retirar','El árbol se cayó hace días y sigue bloqueando el paso.','Cra 15 con Cl 65','Chapinero',4.6644,-74.05695,null,'foto','en_gestion',70,'alta',5,'4 meses',now() - interval '30 hours'),
('semaforo','dano_visible','sdm','Semáforo apagado en cruce grande','El semáforo está apagado, en hora pico es un caos y nadie regula.','Cra 2B con Cl 12','La Candelaria',4.59665,-74.06867,null,'video','escalado',84,'critica',5,'1 mes',now() - interval '2 hours'),
('alumbrado','dano_visible','enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cl 73C con Cra 23','Barrios Unidos',4.66944,-74.09087,null,'foto','escalado',53,'media',10,'4 meses',now() - interval '14 hours'),
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cl 23 con Cra 36','Puente Aranda',4.61527,-74.10248,null,'video','escalado',74,'alta',5,'3 días',now() - interval '80 hours'),
('bache','dano_visible','umv','Vía sin pavimentar','La buseta ya no entra al barrio por el estado de la vía.','Cl 69 con Cra 4','Chapinero',4.6587,-74.07505,null,'foto','validando',60,'alta',10,'2 meses',now() - interval '44 hours'),
('anden','dano_visible','idu','Baldosas sueltas','Baldosas sueltas en todo el andén, ya se cayeron dos personas.','Cra 27A con Cl 51 Sur','Ciudad Bolívar',4.54802,-74.14616,null,'foto','validando',65,'alta',15,'4 meses',now() - interval '100 hours'),
('agua_dano','dano_visible','eaab','Agua corriendo por la calle','El agua lleva días corriendo calle abajo y se está desperdiciando toda.','Cra 60B con Cl 39','Kennedy',4.61978,-74.13964,null,'foto','validando',72,'alta',5,'2 semanas',now() - interval '100 hours'),
('anden','dano_visible','idu','Rampa destruida','La rampa de acceso está rota, es imposible pasar con coche o silla.','Cra 30 con Cl 37','Teusaquillo',4.61933,-74.07968,null,'foto','validando',61,'alta',15,'4 meses',now() - interval '22 hours'),
('agua_dano','dano_visible','eaab','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cra 17B con Cl 13 Sur','Antonio Nariño',4.59636,-74.10425,null,'foto','validando',73,'alta',5,'1 mes',now() - interval '9 hours'),
('alumbrado','dano_visible','enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cl 79 Sur con Cra 41','Ciudad Bolívar',4.55798,-74.17233,null,'foto','escalado',48,'media',10,'5 horas',now() - interval '22 hours'),
('bache','dano_visible','umv','Hueco frente al colegio','Hay un hueco justo en la entrada del colegio y los niños pasan por ahí.','Cl 29 con Cra 6','Santa Fe',4.60699,-74.07954,null,'foto','en_gestion',55,'alta',10,'3 horas',now() - interval '30 hours'),
('arbol','dano_visible','jbb','Rama a punto de caer','Rama gigante colgando encima del andén por donde pasa la gente.','Cl 2C con Cra 5','La Candelaria',4.59906,-74.0579,null,'foto','cerrado_verificado',72,'alta',5,'1 mes',now() - interval '170 hours'),
('basuras','dano_visible','uaesp','Punto crítico de escombros','Punto crítico de escombros y basura, el olor es insoportable y hay ratas.','Cl 64C Sur con Cra 14','Usme',4.49556,-74.10825,null,'foto','validando',55,'alta',15,'3 horas',now() - interval '22 hours'),
('bache','dano_visible','umv','Hundimiento en la calzada','La calzada se hundió y los carros se están dañando.','Cra 41 con Cl 50 Sur','Tunjuelito',4.55549,-74.13583,null,'foto','validando',65,'alta',10,'3 semanas',now() - interval '2 hours'),
('anden','dano_visible','idu','Rampa destruida','La rampa de acceso está rota, es imposible pasar con coche o silla.','Cra 2 con Cl 8','La Candelaria',4.59398,-74.06114,null,'foto','validando',45,'media',15,'5 horas',now() - interval '2 hours'),
('energia_servicio','interrupcion_servicio','enel','Sector sin energía','Toda la cuadra lleva sin luz desde anoche y no dan información.','Sector Tunjuelito','Tunjuelito',4.58548,-74.14702,550,'ninguna','escalado',67,'alta',10,'2 días',now() - interval '44 hours'),
('basuras','dano_visible','uaesp','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cl 2 con Cra 34','Puente Aranda',4.60775,-74.10763,null,'foto','en_gestion',43,'media',15,'3 días',now() - interval '44 hours'),
('alumbrado','dano_visible','enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cl 54B Sur con Cra 72','Bosa',4.61632,-74.19854,null,'foto','en_gestion',53,'media',10,'3 días',now() - interval '300 hours'),
('alumbrado','dano_visible','enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cl 18 con Cra 96','Fontibón Centro',4.68006,-74.15732,null,'foto','cerrado_verificado',61,'alta',10,'2 semanas',now() - interval '100 hours'),
('alumbrado','dano_visible','enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cra 107 con Cl 30','Fontibón',4.68809,-74.12661,null,'foto','escalado',45,'media',10,'5 horas',now() - interval '420 hours'),
('alumbrado','dano_visible','enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cra 80B con Cl 75 Sur','Bosa',4.62667,-74.18868,null,'foto','escalado',48,'media',10,'3 horas',now() - interval '30 hours'),
('alumbrado','dano_visible','enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 15B con Cl 33','Santa Fe',4.62471,-74.06155,null,'foto','en_gestion',55,'alta',10,'2 días',now() - interval '420 hours'),
('basuras','dano_visible','uaesp','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cra 39B con Cl 30 Sur','Rafael Uribe',4.58014,-74.12921,null,'foto','escalado',38,'media',15,'5 horas',now() - interval '44 hours'),
('alumbrado','dano_visible','enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cl 104 con Cra 6','Usaquén',4.70516,-74.04759,null,'foto','en_gestion',64,'alta',10,'2 semanas',now() - interval '300 hours'),
('arbol','dano_visible','jbb','Rama a punto de caer','Rama gigante colgando encima del andén por donde pasa la gente.','Cl 95 con Cra 38','Barrios Unidos',4.668,-74.05401,null,'foto','escalado',80,'critica',5,'2 meses',now() - interval '420 hours'),
('agua_servicio','interrupcion_servicio','eaab','Sin agua en todo el sector','Llevamos sin una gota de agua y nadie de la empresa ha dado razón.','Sector Bosa','Bosa',4.6116,-74.19451,650,'ninguna','validando',63,'alta',10,'4 meses',now() - interval '44 hours'),
('agua_servicio','interrupcion_servicio','eaab','Agua turbia e intermitente','El agua sale sucia y el servicio se va varias veces al día.','Sector Tunjuelito','Tunjuelito',4.56898,-74.15666,750,'ninguna','validando',54,'media',10,'3 horas',now() - interval '220 hours'),
('arbol','dano_visible','jbb','Árbol inclinado sobre la vía','Árbol enorme inclinado sobre la vía, con la lluvia se va a caer.','Cl 15 con Cra 8','La Candelaria',4.5957,-74.06674,null,'foto','escalado',64,'alta',5,'5 horas',now() - interval '420 hours'),
('arbol','dano_visible','jbb','Árbol inclinado sobre la vía','Árbol enorme inclinado sobre la vía, con la lluvia se va a caer.','Cl 78 con Cra 40','Barrios Unidos',4.65851,-74.06852,null,'foto','cerrado_verificado',72,'alta',5,'1 semana',now() - interval '22 hours'),
('basuras','dano_visible','uaesp','Basuras cerca del colegio','Las basuras se acumulan justo donde pasan los niños del colegio.','Cl 20C con Cra 129','Fontibón',4.66457,-74.13623,null,'foto','en_gestion',53,'media',15,'5 horas',now() - interval '80 hours'),
('alumbrado','dano_visible','enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cra 16 con Cl 7 Sur','Antonio Nariño',4.59101,-74.08665,null,'foto','escalado',48,'media',10,'4 meses',now() - interval '22 hours'),
('agua_dano','dano_visible','eaab','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cl 26C Sur con Cra 1','San Cristóbal',4.57323,-74.10396,null,'foto','escalado',72,'alta',5,'5 horas',now() - interval '80 hours'),
('bache','dano_visible','umv','Hundimiento en la calzada','La calzada se hundió y los carros se están dañando.','Cra 64C con Cl 31','Kennedy',4.6342,-74.13437,null,'foto','escalado',68,'alta',10,'2 semanas',now() - interval '14 hours'),
('bache','dano_visible','umv','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 10 con Cl 186','Usaquén',4.71391,-74.02569,null,'foto','validando',51,'media',10,'4 meses',now() - interval '600 hours'),
('bache','dano_visible','umv','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 1 con Cl 11','La Candelaria',4.58357,-74.06712,null,'foto','escalado',57,'alta',10,'5 horas',now() - interval '14 hours'),
('bache','dano_visible','umv','Vía destruida','La vía está destruida, son varios huecos seguidos en la calzada.','Cl 6 con Cra 100','Kennedy',4.62487,-74.15534,null,'foto','escalado',75,'alta',10,'2 semanas',now() - interval '220 hours'),
('anden','dano_visible','idu','Baldosas sueltas','Baldosas sueltas en todo el andén, ya se cayeron dos personas.','Cl 6A con Cra 9','La Candelaria',4.59615,-74.05566,null,'foto','validando',63,'alta',15,'1 semana',now() - interval '80 hours'),
('anden','dano_visible','idu','Baldosas sueltas','Baldosas sueltas en todo el andén, ya se cayeron dos personas.','Cra 21 con Cl 57 Sur','Ciudad Bolívar',4.5618,-74.15154,null,'foto','cerrado_verificado',45,'media',15,'5 horas',now() - interval '130 hours'),
('alumbrado','dano_visible','enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cra 47A con Cl 114','Suba',4.73035,-74.08717,null,'foto','escalado',53,'media',10,'2 días',now() - interval '9 hours'),
('energia_servicio','interrupcion_servicio','enel','Cortes repetidos de luz','La luz se va todos los días varias veces, ya se dañaron electrodomésticos.','Sector San Cristóbal','San Cristóbal',4.55173,-74.09374,650,'ninguna','validando',71,'alta',10,'3 horas',now() - interval '44 hours'),
('alumbrado','dano_visible','enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 22C con Cl 84','Barrios Unidos',4.68488,-74.07042,null,'foto','validando',66,'alta',10,'5 horas',now() - interval '420 hours'),
('agua_dano','dano_visible','eaab','Agua corriendo por la calle','El agua lleva días corriendo calle abajo y se está desperdiciando toda.','Cl 17B con Cra 48','Puente Aranda',4.63398,-74.09148,null,'foto','escalado',74,'alta',5,'2 meses',now() - interval '5 hours'),
('semaforo','dano_visible','sdm','Semáforo peatonal no funciona','El semáforo peatonal no cambia, la gente cruza a las carreras.','Cl 84 con Cra 68','Engativá',4.71056,-74.10059,null,'video','cerrado_verificado',87,'critica',5,'3 horas',now() - interval '2 hours'),
('basuras','dano_visible','uaesp','Punto crítico de escombros','Punto crítico de escombros y basura, el olor es insoportable y hay ratas.','Cl 25A con Cra 45','Puente Aranda',4.62078,-74.09652,null,'foto','validando',55,'alta',15,'2 semanas',now() - interval '9 hours'),
('bache','dano_visible','umv','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cl 14 con Cra 29','Los Mártires',4.61987,-74.08154,null,'foto','validando',76,'alta',10,'1 mes',now() - interval '22 hours'),
('bache','dano_visible','umv','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 83B con Cl 50','Kennedy',4.62313,-74.16312,null,'foto','en_gestion',51,'media',10,'2 semanas',now() - interval '420 hours'),
('arbol','dano_visible','jbb','Árbol con raíces expuestas','El árbol tiene las raíces al aire y se mueve con el viento.','Cra 19B con Cl 104 Sur','Usme',4.51797,-74.11994,null,'foto','en_gestion',75,'alta',5,'5 horas',now() - interval '100 hours'),
('agua_servicio','interrupcion_servicio','eaab','Sin agua en todo el sector','Llevamos sin una gota de agua y nadie de la empresa ha dado razón.','Sector Kennedy','Kennedy',4.63661,-74.16179,450,'ninguna','validando',80,'critica',10,'3 días',now() - interval '44 hours'),
('alumbrado','dano_visible','enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 105 con Cl 83','Engativá',4.68891,-74.12755,null,'foto','validando',43,'media',10,'3 días',now() - interval '80 hours'),
('semaforo','dano_visible','sdm','Semáforo peatonal no funciona','El semáforo peatonal no cambia, la gente cruza a las carreras.','Cl 48 Sur con Cra 39','Tunjuelito',4.56216,-74.14794,null,'video','escalado',88,'critica',5,'2 días',now() - interval '9 hours'),
('agua_dano','dano_visible','eaab','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cl 45 con Cra 20','Teusaquillo',4.63722,-74.06441,null,'foto','escalado',77,'alta',5,'2 semanas',now() - interval '100 hours'),
('arbol','dano_visible','jbb','Árbol caído sin retirar','El árbol se cayó hace días y sigue bloqueando el paso.','Cra 10 con Cl 6','Santa Fe',4.61218,-74.07058,null,'foto','validando',76,'alta',5,'1 mes',now() - interval '100 hours'),
('basuras','dano_visible','uaesp','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cra 32A con Cl 54 Sur','Tunjuelito',4.56462,-74.15557,null,'foto','validando',42,'media',15,'2 semanas',now() - interval '130 hours'),
('arbol','dano_visible','jbb','Árbol caído sin retirar','El árbol se cayó hace días y sigue bloqueando el paso.','Cl 149C con Cra 69','Suba',4.7338,-74.08742,null,'foto','cerrado_verificado',54,'media',5,'2 meses',now() - interval '60 hours'),
('agua_servicio','interrupcion_servicio','eaab','Presión muy baja','El agua no sube a los tanques, en los pisos altos no llega nada.','Sector Teusaquillo','Teusaquillo',4.63338,-74.07022,450,'ninguna','en_gestion',59,'alta',10,'4 meses',now() - interval '30 hours'),
('alumbrado','dano_visible','enel','Cuadra sin alumbrado','Cuadra completa sin luz hace semanas, ya han atracado a vecinos.','Cl 24 con Cra 18','Los Mártires',4.6065,-74.08744,null,'foto','escalado',43,'media',10,'3 horas',now() - interval '300 hours'),
('basuras','dano_visible','uaesp','Punto crítico de escombros','Punto crítico de escombros y basura, el olor es insoportable y hay ratas.','Cl 22A con Cra 13','Santa Fe',4.61456,-74.08353,null,'foto','escalado',53,'media',15,'3 semanas',now() - interval '60 hours'),
('basuras','dano_visible','uaesp','Basuras cerca del colegio','Las basuras se acumulan justo donde pasan los niños del colegio.','Cra 18 con Cl 100 Sur','Usme',4.50959,-74.09842,null,'foto','escalado',43,'media',15,'5 horas',now() - interval '5 hours'),
('bache','dano_visible','umv','Hueco frente al colegio','Hay un hueco justo en la entrada del colegio y los niños pasan por ahí.','Cl 6C con Cra 25','Los Mártires',4.61214,-74.07851,null,'foto','validando',74,'alta',10,'3 semanas',now() - interval '300 hours'),
('alumbrado','dano_visible','enel','Luminarias intermitentes','Las luces prenden y apagan toda la noche, la cuadra queda a oscuras.','Cra 41 con Cl 2','Puente Aranda',4.61899,-74.11359,null,'foto','validando',51,'media',10,'3 horas',now() - interval '600 hours'),
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 8A con Cl 156','Usaquén',4.71892,-74.04762,null,'video','escalado',70,'alta',5,'5 horas',now() - interval '44 hours'),
('agua_dano','dano_visible','eaab','Agua corriendo por la calle','El agua lleva días corriendo calle abajo y se está desperdiciando toda.','Cra 114 con Cl 65','Engativá',4.69387,-74.10021,null,'foto','escalado',86,'critica',5,'1 semana',now() - interval '600 hours'),
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 125 con Cl 26','Fontibón',4.66269,-74.12799,null,'video','validando',88,'critica',5,'3 semanas',now() - interval '80 hours'),
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cl 16B con Cra 104','Fontibón',4.68161,-74.15802,null,'video','escalado',69,'alta',5,'2 días',now() - interval '130 hours'),
('agua_servicio','interrupcion_servicio','eaab','Desabastecimiento de agua','No tenemos agua hace días, nos toca comprarla y recogerla en baldes.','Sector Bosa','Bosa',4.60795,-74.17418,450,'ninguna','validando',56,'alta',10,'2 días',now() - interval '22 hours'),
('semaforo','dano_visible','sdm','Semáforo intermitente','El semáforo lleva días parpadeando y ya hubo un choque.','Cra 24 con Cl 26 Sur','Rafael Uribe',4.59049,-74.11471,null,'video','escalado',65,'alta',5,'2 meses',now() - interval '100 hours'),
('bache','dano_visible','umv','Vía sin pavimentar','La buseta ya no entra al barrio por el estado de la vía.','Cra 12A con Cl 12 Sur','Antonio Nariño',4.59087,-74.11301,null,'foto','validando',56,'alta',10,'1 semana',now() - interval '130 hours'),
('bache','dano_visible','umv','Hueco profundo en la vía','Hueco enorme, ya se cayó un motociclista. Es un cráter, no un bache.','Cra 15 con Cl 109 Sur','Usme',4.5157,-74.10332,null,'foto','escalado',47,'media',10,'5 horas',now() - interval '420 hours'),
('bache','dano_visible','umv','Hundimiento en la calzada','La calzada se hundió y los carros se están dañando.','Cl 47 con Cra 67','Kennedy',4.61617,-74.14514,null,'foto','en_gestion',76,'alta',10,'2 meses',now() - interval '100 hours'),
('basuras','dano_visible','uaesp','Escombros en el andén','Dejaron escombros de una obra y no los ha recogido nadie.','Cl 122B con Cra 68','Suba',4.74214,-74.0751,null,'foto','validando',56,'alta',15,'2 semanas',now() - interval '420 hours'),
('agua_dano','dano_visible','eaab','Fuga de acueducto en la vía','Hay un tubo roto y el agua sale a chorro, ya se llevó parte del andén.','Cl 14 con Cra 62','Puente Aranda',4.62946,-74.10148,null,'foto','escalado',67,'alta',5,'5 horas',now() - interval '14 hours'),
('agua_dano','dano_visible','eaab','Tubo roto en la esquina','Se reventó un tubo y la calle lleva días inundada.','Cra 98 con Cl 34','Kennedy',4.63892,-74.15433,null,'foto','en_gestion',79,'critica',5,'2 semanas',now() - interval '300 hours'),
('bache','dano_visible','umv','Hueco frente al colegio','Hay un hueco justo en la entrada del colegio y los niños pasan por ahí.','Cra 104 con Cl 70','Engativá',4.69442,-74.11734,null,'foto','validando',64,'alta',10,'1 mes',now() - interval '14 hours'),
('alumbrado','dano_visible','enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cra 32B con Cl 7 Sur','Antonio Nariño',4.59164,-74.1056,null,'foto','validando',58,'alta',10,'2 meses',now() - interval '22 hours'),
('agua_servicio','interrupcion_servicio','eaab','Agua turbia e intermitente','El agua sale sucia y el servicio se va varias veces al día.','Sector Usaquén','Usaquén',4.7144,-74.04382,650,'ninguna','escalado',74,'alta',10,'1 mes',now() - interval '300 hours'),
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 4 con Cl 1 Sur','San Cristóbal',4.5761,-74.10385,null,'video','escalado',81,'critica',5,'4 meses',now() - interval '9 hours'),
('alumbrado','dano_visible','enel','Parque sin iluminación','El parque queda totalmente oscuro, los niños no pueden quedarse.','Cl 33A con Cra 34','Teusaquillo',4.64078,-74.0882,null,'foto','validando',59,'alta',10,'2 días',now() - interval '30 hours'),
('anden','dano_visible','idu','Andén levantado','El andén está levantado y quien usa bastón o silla no puede pasar.','Cl 17 con Cra 100','Fontibón Centro',4.66239,-74.15234,null,'foto','validando',51,'media',15,'3 horas',now() - interval '22 hours'),
('alumbrado','dano_visible','enel','Poste apagado hace semanas','El poste de la esquina lleva semanas apagado y nadie viene.','Cra 10B con Cl 13','La Candelaria',4.58082,-74.06321,null,'foto','en_gestion',70,'alta',10,'2 días',now() - interval '220 hours'),
('anden','dano_visible','idu','Rampa destruida','La rampa de acceso está rota, es imposible pasar con coche o silla.','Cl 166B con Cra 100','Suba',4.75323,-74.08499,null,'foto','validando',39,'media',15,'3 semanas',now() - interval '300 hours'),
('anden','dano_visible','idu','Andén roto por raíces','Las raíces levantaron el andén y quedó intransitable.','Cra 8B con Cl 115','Usaquén',4.71885,-74.03775,null,'foto','escalado',57,'alta',15,'4 meses',now() - interval '300 hours'),
('semaforo','dano_visible','sdm','Semáforo tapado por un árbol','El semáforo no se ve por las ramas, los carros se lo pasan.','Cra 118C con Cl 28','Fontibón',4.69407,-74.14592,null,'video','escalado',81,'critica',5,'5 horas',now() - interval '60 hours'),
('agua_servicio','interrupcion_servicio','eaab','Agua turbia e intermitente','El agua sale sucia y el servicio se va varias veces al día.','Sector Bosa','Bosa',4.62308,-74.19298,750,'ninguna','validando',56,'alta',10,'5 horas',now() - interval '9 hours')
on conflict do nothing;
-- Confirmaciones sembradas, para que los contadores no arranquen en cero
do $$
declare c record; i int; n int;
begin
  for c in select id, prioridad_score, umbral, estado from casos loop
    n := case when c.estado = 'validando'
              then greatest(0, least(c.umbral - 1, (c.prioridad_score / 8)::int))
              else greatest(c.umbral, (c.prioridad_score / 2)::int) end;
    for i in 1..n loop
      insert into confirmaciones (caso_id, huella)
      values (c.id, 'semilla-' || c.id || '-' || i)
      on conflict do nothing;
    end loop;
  end loop;
end $$;
