"""Genera los MP4 originales con Pillow, FFmpeg y la voz Sabina de Windows."""
from argparse import ArgumentParser
from functools import lru_cache
import json
import math
from pathlib import Path
import subprocess
import tempfile
import textwrap
import wave

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
SALIDA = ROOT / "IMAGENES_SENAS" / "videos"
ANCHO, ALTO, FPS = 720, 404, 12
TINTA = "#17253d"
FUENTES = Path("C:/Windows/Fonts")

CUENTOS = [
    ("El Conejito y la Luna", "#223a70", [
        ("🐰 🌼", "Pepo, un conejito curioso, salió al prado cuando el cielo comenzó a oscurecer."),
        ("🐰 👋", "Vio una luz entre las nubes. Levantó la mano y saludó: «¡Hola!»."),
        ("🌙 ☁️", "El viento apartó las nubes. Era la luna, redonda y brillante."),
        ("🌙 🐰", "Pepo hizo las señas de luna y conejo. Así le contó quién era."),
        ("🐰 🏠", "Volvió a casa. Antes de dormir, miró la luna y le deseó buenas noches."),
    ]),
    ("Mis Primeros Saludos", "#b94b60", [
        ("🌅 🏠", "Vera se levantó temprano. Era el día de visitar a su amiga."),
        ("👧 👩", "Encontró a mamá en la cocina. Le sonrió y practicó la seña de mamá."),
        ("🎒 👨", "Papá le acercó su mochila. Vera le agradeció y practicó la seña de papá."),
        ("🚪 👋", "Antes de salir, Vera se volteó para decir adiós con la mano."),
        ("👧 🤝", "Al llegar, su amiga respondió a su saludo. Las dos entraron juntas a jugar."),
    ]),
    ("Cantando con Mamá", "#a84959", [
        ("👩 🎵", "Mamá y Sol querían preparar una canción para la familia."),
        ("👄 🎶", "Frente al espejo juntas, cerraron los labios y los abrieron al decir: mamá."),
        ("👨 👏", "Llegó papá. Sol probó la misma canción con otra palabra: papá."),
        ("💛 🎵", "La canción necesitaba un final. Sol eligió una palabra que les gustaba: amor."),
        ("👨‍👩‍👧 🎵", "Cantaron a su propio ritmo. Al terminar, todos se abrazaron."),
    ]),
    ("El Gato Mimoso en Casa", "#427778", [
        ("🐈 🏠", "Milo, el gato, encontró su casa silenciosa y decidió explorar."),
        ("🐈 📦", "Revisó una caja y se escondió dentro. Desde allí vio pasar unas patas."),
        ("🐈 🐕", "Eran las patas de su amigo Bruno. Bruno había venido a jugar."),
        ("🏠 🐱", "Milo salió de la caja y le mostró un rincón de la casa con dos cojines."),
        ("🐈 🤝", "Compartieron el rincón. Cuando llegó la noche, el gato y su amigo dormían juntos."),
    ]),
    ("Colores en el Parque", "#34775b", [
        ("☀️ 🌳", "Ana y su perro llegaron al parque y buscaron sombra bajo un árbol."),
        ("🟠 🐕", "Ana lanzó su pelota naranja. El perro corrió, pero la pelota desapareció."),
        ("🍃 🌳", "Buscaron entre hojas verdes y flores amarillas. Ana señaló un árbol grande."),
        ("🌳 🟠", "La pelota se había quedado entre las raíces. El perro la sacó con cuidado."),
        ("🐕 🟠", "Ana practicó árbol, perro y pelota. Luego jugaron a lanzar la pelota por turnos."),
    ]),
    ("La Casa del Sol Brillante", "#b66637", [
        ("☀️ 🏠", "El sol calentaba la casa de Nina. Ella quería preparar una merienda."),
        ("🏠 👧", "Abrió las ventanas y practicó casa, separando las sílabas con cuidado."),
        ("🥣 🥄", "La sopa estaba caliente. Nina esperó y sopló despacio sobre la cuchara."),
        ("💧 🥛", "Después sirvió agua y practicó la palabra mirando el movimiento de sus labios."),
        ("☀️ 🍽️", "Por fin todos se sentaron a comer. Nina repitió casa, sopa y agua a su ritmo."),
    ]),
    ("La Escuela de los Amigos", "#4d5ca0", [
        ("🏫 🌞", "Al entrar a la escuela, Alex saludó a su grupo con buenos días."),
        ("📚 👧", "La maestra repartió los libros. Sara buscaba uno con dibujos de aves."),
        ("📘 🐦", "Alex encontró el libro azul. En la portada había un pájaro amarillo."),
        ("📘 🤝", "Le prestó el libro a Sara. Ella le dijo gracias y lo invitó a leer a su lado."),
        ("📖 🏫", "Al final de la clase, los dos contaron al grupo lo que habían descubierto."),
    ]),
    ("Un Día con mi Familia", "#a05379", [
        ("🌅 👨‍👩‍👧", "Luz despertó al ver que su familia preparaba el desayuno."),
        ("🍎 🍞", "Puso fruta y pan en la mesa. Todos se reunieron para comer."),
        ("🥛 🤝", "Derramó un vaso por accidente. Su hermana la ayudó a secar la mesa."),
        ("💛 😊", "Luz le dio las gracias. Su hermana sonrió y Luz le contó que estaba feliz."),
        ("👨‍👩‍👧 ☀️", "Antes de levantarse, la familia decidió preparar el desayuno junta cada domingo."),
    ]),
    ("El Viaje del Tren Sonoro", "#325486", [
        ("🚂 🌌", "El tren de Eva salió al anochecer. Llevaba a tres amigos hacia la montaña."),
        ("🚂 ⭐", "Al pasar por el túnel, Eva vio una estrella. Marcó sus tres sílabas con los dedos."),
        ("😊 🚂", "El revisor saludó con una sonrisa. Los pasajeros la acompañaron con una rima."),
        ("🧒 🤝", "En la estación, los amigos practicaron la palabra amigos, poco a poco y por turnos."),
        ("⭐ 🚉", "El tren llegó. Eva bajó feliz y los tres repitieron estrella, sonrisa y amigos."),
    ]),
]

# C = cierre bilabial, N = redondeo, A = apertura, E/I = abertura anterior.
ARTICULACION = [
    ("ma-ma", "MA-MÁ", "mamá", ["CA", "CA"], "Junta los labios y abre la boca en cada sílaba."),
    ("pa-pa", "PA-PÁ", "papá", ["CA", "CA"], "Junta los labios y suéltalos al abrir para la A."),
    ("a-mor", "A-MOR", "amor", ["A", "CNR"], "Empieza con la boca abierta y redondea los labios en MOR."),
    ("ca-sa", "CA-SA", "casa", ["AA", "SA"], "Abre para CA. Acerca los dientes antes de abrir en SA."),
    ("so-pa", "SO-PA", "sopa", ["SN", "CA"], "Redondea en SO y cierra los labios antes de PA."),
    ("a-gua", "A-GUA", "agua", ["A", "NA"], "Abre, redondea brevemente los labios y vuelve a abrir."),
    ("es-tre-lla", "ES-TRE-LLA", "estrella", ["ES", "SRE", "EA"], "Separa las tres sílabas. Observa el cambio de E a A."),
    ("son-ri-sa", "SON-RI-SA", "sonrisa", ["SN", "RI", "SA"], "Redondea en SON, estira en RI y abre para SA."),
    ("a-mi-gos", "A-MI-GOS", "amigos", ["A", "CI", "NS"], "Abre en A, cierra antes de MI y redondea en GOS."),
]
VISEMAS = {
    "C": (52, 2), "A": (50, 32), "N": (25, 24),
    "E": (60, 17), "I": (63, 12), "S": (57, 7), "R": (45, 15),
}

@lru_cache
def font(size, bold=False, emoji=False):
    nombre = "seguiemj.ttf" if emoji else "segoeuib.ttf" if bold else "segoeui.ttf"
    return ImageFont.truetype(str(FUENTES / nombre), size)

def centrado(dibujo, x, y, texto, tamaño, color=TINTA, negrita=False):
    dibujo.text((x, y), texto, fill=color, font=font(tamaño, negrita), anchor="mm")

def tarjeta(tema, titulo, detalle):
    imagen = Image.new("RGB", (ANCHO, ALTO), "#f9f8f1")
    dibujo = ImageDraw.Draw(imagen)
    dibujo.rectangle((0, 0, ANCHO, 72), fill=tema)
    centrado(dibujo, 360, 28, titulo, 30, "white", True)
    centrado(dibujo, 360, 55, detalle, 15, "white")
    return imagen

def cuadro_cuento(tema, titulo, indice, total, iconos, texto, tiempo):
    imagen = tarjeta(tema, titulo, f"Escena {indice + 1} de {total}")
    d = ImageDraw.Draw(imagen)
    d.ellipse((-100, 175, 445, 415), fill="#d9ead9")
    d.ellipse((293, 186, 820, 423), fill="#c0dfd5")
    d.ellipse((525, 100, 573, 148), fill="#fcca74")
    d.rounded_rectangle((38, 270, 682, 382), radius=22, fill="#fffdf7", outline=TINTA, width=2)
    for i, icono in enumerate(iconos.split()):
        x = (240, 470)[i]
        salto = 6 * math.sin(tiempo * 2 + i)
        d.text((x, 179 + salto), icono, font=font(99, emoji=True), anchor="mm", embedded_color=True)
    lineas = textwrap.wrap(texto, width=48)
    for i, linea in enumerate(lineas):
        centrado(d, 360, 322 + (i - (len(lineas) - 1) / 2) * 29, linea, 25, TINTA, True)
    return imagen

def cuadro_boca(etiqueta, instruccion, silabas, secuencia, tiempo, duracion):
    imagen = tarjeta("#22676b", etiqueta, "Observa la boca · modelo animado")
    d = ImageDraw.Draw(imagen)
    progreso = min(.999, tiempo / max(duracion, .001))
    indice = int(progreso * len(secuencia))
    poses = secuencia[indice]
    pos = (progreso * len(secuencia) - indice) * len(poses)
    paso = min(int(pos), len(poses) - 1)
    actual = VISEMAS[poses[paso]]
    anterior = VISEMAS[poses[paso - 1]] if paso else VISEMAS[secuencia[indice - 1][-1]] if indice else (48, 6)
    transicion = min(1.0, (pos - paso) * 3)
    rx, ry = (viejo + (nuevo - viejo) * transicion for viejo, nuevo in zip(anterior, actual))
    d.ellipse((245, 88, 475, 290), fill="#f4c6a4", outline=TINTA, width=3)
    for x in (316, 404):
        d.ellipse((x - 6, 140, x + 6, 153), fill=TINTA)
    d.ellipse((353, 165, 367, 181), fill="#d59376")
    d.ellipse((360 - rx - 7, 218 - ry - 8, 360 + rx + 7, 218 + ry + 8), fill="#b3465a")
    d.ellipse((360 - rx, 218 - ry, 360 + rx, 218 + ry), fill="#512532")
    if ry >= 10:
        d.rounded_rectangle((360 - rx + 9, 219 - ry, 360 + rx - 9, 226 - ry), radius=4, fill="#fff7e7")
    for i, silaba in enumerate(silabas):
        x = 360 + (i - (len(silabas) - 1) / 2) * 105
        d.rounded_rectangle((x - 47, 298, x + 47, 337), radius=13,
                            fill="#22676b" if indice == i else "#e7e8e1")
        centrado(d, x, 317, silaba, 22, "white" if indice == i else TINTA, True)
    for i, linea in enumerate(textwrap.wrap(instruccion, width=63)):
        centrado(d, 360, 359 + i * 20, linea, 19)
    return imagen

def sintetizar(temporal, textos):
    trabajo = temporal / "locuciones.json"
    trabajo.write_text(json.dumps(textos, ensure_ascii=False), encoding="utf-8")
    script = temporal / "locutar.ps1"
    script.write_text("""
param([string]$Destino, [string]$Textos)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$voz = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$voz.SelectVoice('Microsoft Sabina Desktop')
$voz.Rate = -2
$lista = Get-Content -LiteralPath $Textos -Encoding UTF8 -Raw | ConvertFrom-Json
for ($i = 0; $i -lt $lista.Count; $i++) {
  $voz.SetOutputToWaveFile((Join-Path $Destino "$i.wav"))
  $voz.Speak($lista[$i])
}
$voz.Dispose()
""", encoding="utf-8-sig")
    subprocess.run(["powershell.exe", "-NoProfile", "-File", str(script), str(temporal), str(trabajo)], check=True)

def generar(ffmpeg, salida, temporal, indices, minimo, dibujar):
    audio = temporal / "pista.wav"
    segmentos = []
    with wave.open(str(audio), "wb") as pista:
        for indice in indices:
            with wave.open(str(temporal / f"{indice}.wav"), "rb") as voz:
                frecuencia = voz.getframerate()
                if not segmentos:
                    pista.setnchannels(voz.getnchannels())
                    pista.setsampwidth(voz.getsampwidth())
                    pista.setframerate(frecuencia)
                datos = voz.readframes(voz.getnframes())
                voz_segundos = voz.getnframes() / frecuencia
                cuadros = math.ceil(max(minimo, voz_segundos + .65) * FPS)
                muestras = round(cuadros / FPS * frecuencia)
                silencio = (muestras - voz.getnframes()) * voz.getnchannels() * voz.getsampwidth()
                pista.writeframesraw(datos + bytes(silencio))
                segmentos.append((cuadros, voz_segundos))
    salida.parent.mkdir(parents=True, exist_ok=True)
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pixel_format", "rgb24",
           "-video_size", f"{ANCHO}x{ALTO}", "-framerate", str(FPS), "-i", "pipe:0", "-i", str(audio),
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "72k", "-movflags", "+faststart", "-shortest", str(salida)]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proceso:
        for segmento, (cuadros, voz_segundos) in enumerate(segmentos):
            for cuadro in range(cuadros):
                proceso.stdin.write(dibujar(segmento, cuadro / FPS, voz_segundos).tobytes())
        proceso.stdin.close()
        if proceso.wait():
            raise RuntimeError(f"No se pudo codificar {salida.name}")
    print(salida.relative_to(ROOT), flush=True)

def main():
    args = ArgumentParser()
    args.add_argument("--ffmpeg", default="ffmpeg")
    opciones = args.parse_args()
    textos = [texto for _, _, escenas in CUENTOS for _, texto in escenas]
    textos.extend(palabra for _, _, palabra, _, _ in ARTICULACION)
    with tempfile.TemporaryDirectory(prefix="senas-media-") as ruta:
        temporal = Path(ruta)
        sintetizar(temporal, textos)
        posicion = 0
        for numero, (titulo, tema, escenas) in enumerate(CUENTOS, 1):
            generar(opciones.ffmpeg, SALIDA / "cuentos" / f"{numero:02}.mp4", temporal,
                    range(posicion, posicion + len(escenas)), 4.8,
                    lambda i, t, _: cuadro_cuento(tema, titulo, i, len(escenas), *escenas[i], t))
            posicion += len(escenas)
        for nombre, etiqueta, _, secuencia, instruccion in ARTICULACION:
            generar(opciones.ffmpeg, SALIDA / "articulacion" / f"{nombre}.mp4", temporal,
                    [posicion, posicion], 2.1,
                    lambda _, t, d: cuadro_boca(etiqueta, instruccion, etiqueta.split("-"), secuencia, t, d))
            posicion += 1

if __name__ == "__main__":
    main()
