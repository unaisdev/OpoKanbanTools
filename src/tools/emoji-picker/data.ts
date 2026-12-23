/**
 * Emoji list for the picker: one entry per line, the emoji followed by the
 * words it is found by (Spanish first, a few English ones too).
 * Hand-picked rather than the full Unicode set: what a team writes in tasks
 * and comments, kept small enough to bundle.
 */

export type Emoji = { char: string; words: string };
export type EmojiCategory = { id: string; name: string; icon: string; emojis: Emoji[] };

const RAW: Array<[id: string, name: string, icon: string, list: string]> = [
  [
    'work',
    'Trabajo',
    '✅',
    `
✅ hecho listo ok check terminado done
☑️ casilla marcada check
✔️ visto bueno check
❌ no error mal cruz fallo
❎ cruz no
⚠️ aviso cuidado atención warning
🚧 obras en curso wip bloqueo
⛔ prohibido bloqueado stop
🚫 prohibido no
🐛 bug error fallo bicho
🐞 bug mariquita error
🔥 fuego urgente incendio hot fire
🚀 cohete despliegue lanzar release deploy
🎯 objetivo meta diana okr
📌 chincheta fijar importante pin
📍 ubicación punto pin
🔖 marcador etiqueta
🏷️ etiqueta label
💡 idea bombilla
❓ pregunta duda
❔ pregunta duda
❗ exclamación importante
‼️ muy importante
⏳ esperando reloj arena pendiente
⌛ tiempo reloj arena
⏰ alarma despertador plazo
⏱️ cronómetro tiempo
🗓️ calendario fecha
📅 calendario fecha día
📆 calendario fecha
📝 nota apuntes escribir memo
✏️ lápiz editar
🖊️ bolígrafo
📋 portapapeles lista checklist
📎 clip adjunto
🔗 enlace link
📄 documento página
📑 pestañas documentos
📁 carpeta
📂 carpeta abierta
🗂️ archivador
📊 gráfico barras estadísticas métricas
📈 gráfico sube crecimiento tendencia
📉 gráfico baja caída
🧪 test prueba experimento laboratorio
🔬 microscopio investigar
🔍 lupa buscar revisar
🔎 lupa buscar
🛠️ herramientas arreglar
🔧 llave arreglar fix
🔨 martillo
⚙️ engranaje ajustes configuración
🧩 pieza puzzle integración
🔒 candado cerrado seguridad
🔓 candado abierto
🔑 llave clave contraseña
🛡️ escudo seguridad
💾 guardar disquete
💻 portátil ordenador código
🖥️ pantalla ordenador
📱 móvil app teléfono
⌨️ teclado
🖱️ ratón
🗄️ archivo base de datos
☁️ nube cloud
🌐 web internet mundo
📦 paquete caja entrega
📬 buzón correo
📧 email correo
✉️ sobre carta correo
📣 megáfono anuncio
📢 altavoz anuncio
🔔 campana aviso notificación
🔕 silencio sin avisos
💬 comentario bocadillo chat
🗨️ comentario
💭 pensamiento
👀 mirar ojos revisar
🤝 acuerdo apretón trato
🏁 meta fin bandera cuadros
🚩 bandera roja alerta
🏆 trofeo ganar
🥇 oro primero medalla
🎉 fiesta celebración tada
🎊 confeti celebración
✨ brillos nuevo magia
⭐ estrella favorito
🌟 estrella brillante
💯 cien perfecto
🆕 nuevo new
🆗 ok
🆙 arriba up
🔝 top arriba
🔄 recargar repetir sync
🔁 repetir bucle
↩️ deshacer volver
➡️ flecha derecha siguiente
⬅️ flecha izquierda anterior
⬆️ flecha arriba
⬇️ flecha abajo
↗️ flecha diagonal
🔼 subir
🔽 bajar
➕ más añadir sumar
➖ menos quitar
✖️ por multiplicar
➗ dividir
🟢 verde círculo ok
🟡 amarillo círculo
🟠 naranja círculo
🔴 rojo círculo
🔵 azul círculo
🟣 morado círculo
⚫ negro círculo
⚪ blanco círculo
🟩 cuadrado verde
🟨 cuadrado amarillo
🟥 cuadrado rojo
🟦 cuadrado azul
`,
  ],
  [
    'faces',
    'Caras',
    '😀',
    `
😀 sonrisa feliz contento
😃 sonrisa feliz
😄 risa feliz
😁 sonrisa dientes
😆 risa carcajada
😅 sonrisa sudor nervios uf
🤣 risa suelo carcajada
😂 risa lágrimas jaja lol
🙂 sonrisa leve
🙃 al revés ironía
😉 guiño
😊 sonrisa sonrojo
😇 ángel inocente
🥰 enamorado corazones
😍 ojos corazón amor encanta
🤩 estrellas alucinado wow
😘 beso
😋 rico delicioso
😛 lengua
😜 guiño lengua broma
🤪 loco
😝 lengua ojos cerrados
🤑 dinero
🤗 abrazo
🤭 risita tapar boca
🤫 silencio secreto
🤔 pensando duda hmm
🤐 boca cerrada secreto
🤨 ceja sospecha
😐 neutral serio
😑 sin expresión
😶 sin boca
🙄 ojos en blanco fastidio
😏 pícaro sonrisa ladeada
😬 mueca incómodo tenso
🤥 mentira pinocho
😌 aliviado tranquilo
😔 pensativo triste
😪 sueño
🤤 babeo
😴 dormido zzz
😷 mascarilla enfermo
🤒 fiebre enfermo
🤕 herido venda
🤢 náuseas asco
🤮 vomitar asco
🥵 calor
🥶 frío congelado
🥴 mareado
😵 mareado ko
🤯 explota cabeza mente
🤠 vaquero
🥳 fiesta celebrar cumpleaños
😎 gafas sol guay cool
🤓 empollón gafas nerd
🧐 monóculo examinar
😕 confuso
😟 preocupado
🙁 triste leve
😮 sorpresa boca abierta
😯 sorprendido
😲 asombrado
😳 sonrojado vergüenza
🥺 suplicando ojitos por favor
😦 frunce boca abierta
😧 angustiado
😨 miedo
😰 ansiedad sudor
😥 triste aliviado
😢 llorar lágrima
😭 llorar mucho
😱 grito miedo pánico
😖 frustrado
😣 perseverar
😞 decepcionado
😓 sudor frío
😩 cansado agotado
😫 agotado
🥱 bostezo aburrido
😤 resoplido triunfo
😡 enfadado rojo
😠 enfadado
🤬 insultos furioso
😈 diablillo
💀 calavera muerto
💩 caca
🤡 payaso
👻 fantasma
👽 alien extraterrestre
🤖 robot bot
😺 gato sonrisa
🙈 mono no ver
🙉 mono no oír
🙊 mono no hablar
`,
  ],
  [
    'people',
    'Gestos',
    '👍',
    `
👍 pulgar arriba bien ok like sí
👎 pulgar abajo mal no
👌 ok perfecto
🤌 dedos juntos italiano
✌️ victoria paz
🤞 dedos cruzados suerte
🤟 te quiero
🤘 rock cuernos
🤙 llámame
👈 señalar izquierda
👉 señalar derecha
👆 señalar arriba
👇 señalar abajo
☝️ índice arriba
✋ mano alto
🤚 mano dorso
🖐️ mano abierta
🖖 vulcano
👋 hola adiós saludo mano
👏 aplausos bravo
🙌 celebrar manos arriba
👐 manos abiertas
🤲 palmas
🙏 gracias por favor rezar
✍️ escribir
💪 fuerza músculo
🧠 cerebro pensar
👁️ ojo
👀 ojos mirar
🗣️ hablar
👤 persona silueta usuario
👥 personas usuarios equipo
🧑‍💻 programador desarrollador dev
👩‍💻 programadora desarrolladora
👨‍💻 programador desarrollador
🧑‍🎨 diseñador artista
🧑‍🏫 profesor docente
🧑‍🎓 estudiante alumno graduado
🧑‍🔧 mecánico técnico
🕵️ detective investigar
🦸 superhéroe
🧙 mago
🙋 levantar mano yo
🙅 no gesto
🙆 ok gesto
💁 información
🤷 no sé encogerse
🤦 facepalm palma cara
🏃 correr prisa
🚶 caminar
🧘 meditar calma
🏋️ pesas esfuerzo
`,
  ],
  [
    'hearts',
    'Corazones',
    '❤️',
    `
❤️ corazón rojo amor
🧡 corazón naranja
💛 corazón amarillo
💚 corazón verde
💙 corazón azul
💜 corazón morado
🤎 corazón marrón
🖤 corazón negro
🤍 corazón blanco
💔 corazón roto
❣️ corazón exclamación
💕 dos corazones
💞 corazones girando
💓 corazón latiendo
💗 corazón creciendo
💖 corazón brillante
💘 corazón flecha
💝 corazón regalo
💟 corazón decoración
❤️‍🔥 corazón en llamas
❤️‍🩹 corazón curado
`,
  ],
  [
    'nature',
    'Naturaleza',
    '🌱',
    `
🌱 brote planta crecer
🌿 hierba hoja
🍀 trébol suerte
🌵 cactus
🌲 árbol pino
🌳 árbol
🌴 palmera
🍁 hoja arce otoño
🍂 hojas otoño
🌸 flor cerezo
🌻 girasol
🌹 rosa
🌷 tulipán
🌈 arcoíris
☀️ sol
🌤️ sol nubes
⛅ nublado
🌧️ lluvia
⛈️ tormenta
🌩️ rayo
❄️ nieve copo frío
☃️ muñeco nieve
🌊 ola mar
💧 gota agua
⚡ rayo energía rápido
🌙 luna noche
🌍 tierra mundo planeta
🐶 perro
🐱 gato
🐭 ratón
🐰 conejo
🦊 zorro
🐻 oso
🐼 panda
🐨 koala
🐯 tigre
🦁 león
🐮 vaca
🐷 cerdo
🐸 rana
🐵 mono
🐔 gallina
🐧 pingüino
🐦 pájaro
🦆 pato rubber duck
🦉 búho
🐢 tortuga lento
🐍 serpiente python
🐙 pulpo
🦄 unicornio
🐝 abeja
🦋 mariposa
🐌 caracol lento
🐳 ballena docker
🐘 elefante
🦖 dinosaurio
`,
  ],
  [
    'food',
    'Comida',
    '☕',
    `
☕ café
🍵 té
🧉 mate
🥤 refresco
🍺 cerveza
🍻 brindis cervezas
🥂 brindis copas
🍷 vino
🍾 champán celebrar
🍕 pizza
🍔 hamburguesa
🍟 patatas fritas
🌭 perrito caliente
🌮 taco
🥪 sándwich bocadillo
🥗 ensalada
🍝 pasta espaguetis
🍜 ramen fideos
🍣 sushi
🥘 paella
🍳 huevo frito sartén
🥐 cruasán
🍞 pan
🧀 queso
🍎 manzana
🍊 naranja
🍋 limón
🍌 plátano
🍉 sandía
🍓 fresa
🍇 uvas
🍒 cerezas
🥑 aguacate
🍅 tomate
🌶️ guindilla picante
🍩 dónut
🍪 galleta cookie
🎂 tarta cumpleaños
🍰 pastel
🧁 magdalena cupcake
🍫 chocolate
🍬 caramelo
🍿 palomitas
`,
  ],
  [
    'activity',
    'Actividades',
    '⚽',
    `
⚽ fútbol balón
🏀 baloncesto
🏈 fútbol americano
⚾ béisbol
🎾 tenis
🏐 voleibol
🏓 ping pong
🏸 bádminton
🥅 portería gol
⛳ golf
🎳 bolos
🚴 bici ciclismo
🏊 nadar
⛷️ esquí
🏄 surf
🎮 videojuego mando
🕹️ joystick
🎲 dado azar
♟️ ajedrez estrategia
🧸 peluche
🎨 arte paleta pintar diseño
🎬 cine claqueta
🎤 micrófono
🎧 auriculares música
🎵 nota música
🎶 música notas
🎸 guitarra
🎹 piano teclado
🥁 batería tambor
🎭 teatro
🎟️ entrada ticket
🎁 regalo
🎈 globo
🎃 calabaza halloween
🎄 árbol navidad
`,
  ],
  [
    'travel',
    'Viajes',
    '✈️',
    `
✈️ avión viaje vuelo
🚗 coche
🚕 taxi
🚌 autobús
🚆 tren
🚇 metro
🚲 bicicleta
🛴 patinete
🏍️ moto
🚁 helicóptero
⛵ velero
🚢 barco
🛳️ crucero
⚓ ancla
🗺️ mapa
🧭 brújula
🏠 casa hogar
🏡 casa jardín
🏢 oficina edificio
🏫 colegio escuela
🏥 hospital
🏦 banco
🏨 hotel
⛺ tienda campaña
🏖️ playa vacaciones
🏔️ montaña nieve
🌋 volcán
🗽 estatua libertad
🗼 torre
🌅 amanecer
🌃 noche ciudad
🛣️ carretera
🚦 semáforo
🛑 stop parar
⛽ gasolina
🧳 maleta equipaje
`,
  ],
  [
    'objects',
    'Objetos',
    '💡',
    `
⌚ reloj
📷 cámara foto
📹 vídeo cámara
🎥 película
📺 televisión
📻 radio
☎️ teléfono
📞 llamada teléfono
🔋 batería
🔌 enchufe
🕯️ vela
💰 dinero bolsa
💵 billete dólar
💶 billete euro
💳 tarjeta pago
🧾 recibo factura
💎 diamante joya
⚖️ balanza justicia
🧰 caja herramientas
🧲 imán
🪜 escalera
🧱 ladrillo
⛓️ cadena
🧯 extintor
🛒 carrito compra
🎒 mochila
👓 gafas
🕶️ gafas sol
👔 corbata
🎓 graduación birrete
👑 corona
📚 libros estudiar
📖 libro abierto leer
📕 libro rojo
📒 libreta
📓 cuaderno
📰 periódico noticias
🗞️ periódico
✂️ tijeras cortar
📏 regla medir
📐 escuadra
🖍️ cera
🖌️ pincel
🔭 telescopio
💊 pastilla medicina
💉 jeringa vacuna
🩹 tirita
🧹 escoba limpiar
🧼 jabón
🗑️ papelera borrar basura
🚪 puerta
🛏️ cama
🪑 silla
🛋️ sofá
🧻 papel
`,
  ],
  [
    'symbols',
    'Símbolos',
    '🔣',
    `
♻️ reciclar
⚛️ átomo react
☢️ radiactivo
☣️ peligro biológico
🔞 mayores de edad
📵 sin móvil
🔇 silencio mudo
🔊 volumen alto
🔈 volumen bajo
🎦 cine
📶 cobertura señal
🛜 wifi
#️⃣ almohadilla
*️⃣ asterisco
0️⃣ cero
1️⃣ uno
2️⃣ dos
3️⃣ tres
4️⃣ cuatro
5️⃣ cinco
6️⃣ seis
7️⃣ siete
8️⃣ ocho
9️⃣ nueve
🔟 diez
🔤 abc letras
🔢 números
ℹ️ información
Ⓜ️ m metro
🅰️ a
🅱️ b
🆎 ab
🆑 cl
🆘 sos socorro ayuda
🆚 vs contra
🔅 brillo bajo
🔆 brillo alto
〽️ alternancia
⏩ avanzar rápido
⏪ retroceder
⏭️ siguiente pista
⏮️ anterior pista
⏸️ pausa
⏹️ parar stop
⏺️ grabar
▶️ play reproducir
◀️ atrás
🔀 aleatorio
💲 dólar
💱 cambio divisa
™️ marca registrada tm
©️ copyright
®️ registrado
〰️ ondulado
➰ bucle
➿ doble bucle
✳️ asterisco
✴️ estrella ocho puntas
❇️ destello
`,
  ],
  [
    'flags',
    'Banderas',
    '🏳️',
    `
🇪🇸 españa
🇲🇽 méxico
🇦🇷 argentina
🇨🇴 colombia
🇨🇱 chile
🇵🇪 perú
🇺🇸 estados unidos usa
🇬🇧 reino unido inglaterra uk
🇫🇷 francia
🇩🇪 alemania
🇮🇹 italia
🇵🇹 portugal
🇪🇺 europa unión europea
🏳️ bandera blanca
🏴 bandera negra
🏳️‍🌈 bandera arcoíris orgullo lgtb
🏴‍☠️ pirata
`,
  ],
];

export const EMOJI_CATEGORIES: EmojiCategory[] = RAW.map(([id, name, icon, list]) => ({
  id,
  name,
  icon,
  emojis: list
    .trim()
    .split('\n')
    .map((line) => {
      const space = line.indexOf(' ');
      return { char: line.slice(0, space), words: line.slice(space + 1).trim() };
    }),
}));

/** Lowercase without accents, for searching. */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const INDEX: Array<Emoji & { folded: string }> = [];
{
  const seen = new Set<string>();
  for (const cat of EMOJI_CATEGORIES) {
    for (const e of cat.emojis) {
      if (seen.has(e.char)) continue;
      seen.add(e.char);
      INDEX.push({ ...e, folded: foldText(e.words) });
    }
  }
}

/** Emoji whose words start with every term of `query` (prefix match per word). */
export function searchEmojis(query: string, limit = 80): Emoji[] {
  const terms = foldText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const out: Emoji[] = [];
  for (const e of INDEX) {
    const words = e.folded.split(' ');
    if (terms.every((t) => words.some((w) => w.startsWith(t)))) {
      out.push(e);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Words for one emoji (for the footer label), or ''. */
export function emojiWords(char: string): string {
  return INDEX.find((e) => e.char === char)?.words ?? '';
}
