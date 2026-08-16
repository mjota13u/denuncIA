/* ════════════════════════════════════════════════════════════
   Identidad — la misma idea de la web, con un paso menos.

   En la página hay que pedir nombre y celular, y verificar el celular
   con un código: es lo que convierte "50 clics" en "50 personas".

   En WhatsApp el celular YA está verificado — el mensaje llega desde
   ese número, el canal lo comprobó al vincularlo. Pedir un código
   sería pedirle a la persona que demuestre algo que el sistema ya
   sabe. Así que aquí solo se pregunta el nombre, una vez, y queda
   guardado para las próximas conversaciones.

   El teléfono se guarda hasheado, con los dos últimos dígitos a la
   vista, igual que en la web. El número en claro no se persiste.
   ════════════════════════════════════════════════════════════ */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { guardarUsuario } from './datos.js';

const ARCHIVO = process.env.ARCHIVO_USUARIOS || './data/usuarios.json';

/* Mismo hash que index.html: 'denuncIA|' + texto, SHA-256, 32 caracteres. */
export const hashTel = t => createHash('sha256').update('denuncIA|' + t).digest('hex').slice(0, 32);

/* La huella con la que se firman las confirmaciones. En la web es un valor
   del navegador; aquí es el número, que es más fuerte: un dispositivo se
   puede vaciar, un número no. Va hasheada, nunca en claro. */
export const huellaDe = telefono => 'wa:' + hashTel(telefono);

let cache = null;

async function leer(){
  if (cache) return cache;
  try { cache = JSON.parse(await readFile(ARCHIVO, 'utf8')); }
  catch (_) { cache = {}; }
  return cache;
}

async function escribir(){
  await mkdir(dirname(ARCHIVO), { recursive:true });
  await writeFile(ARCHIVO, JSON.stringify(cache, null, 2));
}

export async function quienEs(telefono){
  const todos = await leer();
  return todos[hashTel(telefono)] || null;
}

export async function registrar(telefono, nombre){
  const todos = await leer();
  const clave = hashTel(telefono);
  const ficha = {
    nombre: nombre.trim().slice(0, 60),
    telefono_fin: telefono.slice(-2),
    tel_verificado: true,               // lo verificó WhatsApp al entregar el mensaje
    autorizacion: new Date().toISOString()
  };
  todos[clave] = ficha;
  await escribir();
  // Se replica en la tabla usuarios cuando hay Supabase, para que el
  // documento pueda decir "vecinos verificados" y no solo "confirmaciones".
  await guardarUsuario({ ...ficha, telefono_hash: clave });
  return ficha;
}

/* Un nombre, no una frase. Sin esto, "no quiero decirlo" quedaría como nombre
   del firmante en un derecho de petición. */
export function pareceNombre(t){
  const x = (t || '').trim();
  if (x.length < 2 || x.length > 60) return false;
  if (/\d/.test(x)) return false;
  if (x.split(/\s+/).length > 5) return false;
  return /^[a-záéíóúñü.\s'-]+$/i.test(x);
}
