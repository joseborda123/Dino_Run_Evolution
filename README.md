# Dino Run Evolution

Un juego de dinosaurios estilo *endless runner*: esquiva obstáculos, recoge monedas y trata de superar tu récord. Elige entre siete dinosaurios, cada uno con una habilidad propia, y avanza por distintos escenarios mientras la velocidad aumenta.

## Características

- Siete personajes jugables con habilidades diferentes.
- Tres escenarios que aparecen conforme avanzas: desierto, caverna de lava y ciudad futurista.
- Obstáculos, monedas, puntuación y dificultad progresiva.
- Récord y monedas totales guardados en el navegador.
- Controles táctiles y diseño adaptable para jugar en móvil en horizontal.
- Efectos de sonido generados en el navegador.

## Personajes

| Dinosaurio | Habilidad |
| --- | --- |
| T-Rex | Activa la furia con **A**: se vuelve invulnerable y arrasa obstáculos durante unos segundos. |
| Velociraptor | Activa **tiempo lento** con **Shift**. |
| Triceratops | Empieza cada partida con un escudo que rompe el primer obstáculo. |
| Pterodáctilo | Mantén el botón de salto mientras está en el aire para planear. |
| Anquilosaurio | Atrae monedas, obtiene el doble de monedas y recibe un impulso al recogerlas. |
| Estegosaurio | Lanza escamas con **A** para despejar obstáculos cercanos. |
| Espinosaurio | Es inmune a obstáculos con agua; las lagunas aumentan su velocidad. Puede hacer un salto potenciado con **↓ + salto**. |

## Controles

### Teclado

- **Espacio** o **↑**: saltar.
- **↓**: agacharse.
- **A** o **Shift**: habilidad del personaje, cuando corresponda.
- En los menús, usa las **flechas** para elegir personaje y **Enter** o **Espacio** para confirmar.
- **Esc** durante la partida: volver a la selección de personaje.

### Pantalla táctil

- Toca la parte superior del área de juego para saltar y mantenla para planear con el Pterodáctilo.
- Mantén la parte inferior para agacharte.
- Los botones de habilidad aparecen durante la partida cuando están disponibles.
- En móvil, gira el dispositivo a horizontal.

## Cómo jugar

No necesitas instalar dependencias ni compilar el proyecto. Descarga o clona el repositorio y abre `index.html` en un navegador moderno.

```bash
git clone https://github.com/joseborda123/Dino_Run_Evolution.git
cd Dino_Run_Evolution
```

Después, abre `index.html` en el navegador. También puedes usar la extensión Live Server de VS Code si prefieres ejecutarlo desde un servidor local.

## Tecnologías

- **HTML5** para la página y el elemento Canvas.
- **JavaScript** sin frameworks para la lógica, los gráficos y el audio.
- **CSS3** para el diseño adaptable y los controles táctiles.
- **localStorage** para conservar el récord y las monedas en el navegador.

## Estructura del proyecto

```text
Dino_Run_Evolution/
├── index.html   # Página y Canvas del juego
├── style.css    # Estilos y adaptación a pantallas móviles
├── game.js      # Juego, personajes, controles y renderizado
└── README.md    # Documentación del proyecto
```
