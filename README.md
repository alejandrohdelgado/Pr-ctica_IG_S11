# Neon Arcade Pinball 3D — Three.js, Ammo.js & Tween.js

Prototipo interactivo de una máquina recreativa de **Pinball 3D** desarrollado en **Three.js** como práctica de animación, física de cuerpos rígidos y estructuras articuladas para la asignatura de **Informática Gráfica** (Escuela de Ingeniería Informática — ULPGC).

- **Autor:** Alejandro Celis Hernández Delgado
- **Tecnologías:** Three.js, `@tweenjs/tween.js`, `ammojs-typed` (Bullet Physics), Web Audio API, HTML5 Canvas / MediaRecorder API.
- **Video:** https://youtu.be/c8POvjSPoEw

---

## Descripción del prototipo

El proyecto recrea una mesa de pinball completa con estética neón que combina simulación física en tiempo real, animaciones por fotogramas clave y síntesis de audio:

1. **Simulación Física (`ammojs-typed`):**
   - **Universo físico (`btDiscreteDynamicsWorld`):** Configurado con un vector de gravedad inclinada `(0, -18, 7.5)` que simula la pendiente natural de una máquina recreativa manteniendo la geometría alineada con el plano $XZ$.
   - **Cúpula superior curva y compuerta antirretorno (*One-Way Gate*):** Arco superior compuesto por 24 segmentos tangentes que canalizan suavemente el lanzamiento hacia la zona de juego, acompañado de una compuerta física que se cierra automáticamente tras el paso de la bola para evitar que vuelva al carril de salida.
   - **Detección continua de colisiones (CCD):** Aplicada sobre la esfera metálica (`btSphereShape`) para evitar que atraviese las paletas o los muros a altas velocidades.
   - **Estructuras articuladas (`btHingeConstraint`):** Las dos paletas inferiores (*flippers*) están unidas a pivotes fijos mediante restricciones de bisagra con límites angulares y motores rotacionales controlados por teclado.
   - **Elementos de tablero:** Incluye pasillos superiores (*rollover lanes*), 6 bumpers de alto rebote, dianas laterales, *slingshots* triangulares, pasillos de pérdida (*outlanes*) despejados y desagüe central.

2. **Animación por Fotogramas Clave (`@tweenjs/tween.js`):**
   - **Bumpers reactivos:** Al recibir un impacto, los aros de neón interpolan su escala e intensidad emisiva mediante curvas elásticas (`TWEEN.Easing.Elastic.Out`).
   - **Dianas móviles motorizadas:** Dos bloques horizontales (superior e inferior) animados en bucle infinito (`repeat(Infinity).yoyo(true)`) con interpolación sinusoidal y cuadrática sincronizados con cuerpos cinemáticos en Ammo.js.
   - **Spinner central giratorio:** Paleta giratoria en el centro de la mesa que rota mediante `TWEEN` al paso de la bola otorgando bonificaciones de puntos.

3. **Marcador 3D estilo *Backbox / Dot-Matrix LED*:**
   - Cabezal vertical en la parte superior del tablero renderizado dinámicamente mediante `THREE.CanvasTexture`, mostrando puntuación en tiempo real, récord (*Hi-Score*), multiplicador de combos (`x1` a `x5`), bolas restantes y mensajes de estado.

4. **Síntesis de Audio (`Web Audio API`):**
   - Efectos sonoros generados procedimentalmente sin archivos externos mediante osciladores (`AudioContext`): descenso tonal retro al perder una bola y melodía arcade de 4 notas descendentes al alcanzar el *Game Over*.

5. **Captura de vídeo integrada (`MediaRecorder`):**
   - Permite grabar directamente el flujo del `<canvas>` WebGL en formato `.webm` pulsando una tecla.

---

## Controles

| Tecla / Acción | Función |
| :--- | :--- |
| **`Espacio` (mantener y soltar)** | Comprime el muelle lanzador (*plunger*) y dispara la bola al tablero |
| **`A` / `Flecha Izquierda`** | Acciona la paleta (*flipper*) izquierda |
| **`D` / `Flecha Derecha`** | Acciona la paleta (*flipper*) derecha |
| **`N` / `Enter`** | Reinicia la partida (resetea puntuación, multiplicador y las 3 bolas) |
| **`R`** | Inicia / detiene la grabación de vídeo del canvas (`pinball_alejandro.webm`) |
| **Ratón (arrastrar / rueda)** | Control orbital de cámara (`OrbitControls`) |

---

## Estructura del proyecto

```text
NODEBOX/
├── package.json          # Dependencias (three, @tweenjs/tween.js, ammojs-typed)
├── README.md             # Documentación de la práctica
└── src/
    ├── index.html        # Punto de entrada HTML
    ├── index.js          # Lógica principal: escena 3D, física Ammo.js, tweens, audio y marcador LED
    └── styles.css        # Estilos base
```


---

## Referencias y fuentes utilizadas

- **Material docente y ejemplos base de la asignatura:** Guion de prácticas de *Animación* (`script_41_tween.js`, `script_43_tween_record.js`, `script_44_tween_record_audio.js`, `script_45_ammo.js`, `script_46_articulada.js`).
- **Documentación oficial de Three.js:** [https://threejs.org/docs/](https://threejs.org/docs/)
- **Documentación y ejemplos de Tween.js:** [https://github.com/tweenjs/tween.js](https://github.com/tweenjs/tween.js)
- **Bullet Physics / Ammo.js (`ammojs-typed`):** Ejemplos oficiales de cuerpos rígidos y `btHingeConstraint` en la galería de Three.js.
- **Web Audio API (MDN Web Docs):** Síntesis de sonido con osciladores y envolventes de ganancia.
- **Discover three.js** — Lewy Blue.

---

## Uso de herramientas de Inteligencia Artificial

Se ha utilizado **Google Gemini** como asistente de apoyo para estructurar el proyecto, resolver errores de configuración en CodeSandbox y ajustar las restricciones físicas (`btHingeConstraint`) y animaciones (`TWEEN.js`).