// Contenido del portafolio. Trasladado de D:\portfolio (hero, secciones, proyectos y habilidades).
// Las descripciones de los proyectos se resumieron de los README / specs de cada repositorio:
// edítalas aquí libremente, la pantalla se adapta sola (texto con salto de línea automático).

export const profile = {
  name: "Alejandro Lasso",
  initials: "AL",
  role: "dev",
  headline: "Desarrollador",
  /** Línea bajo el nombre, arriba a la izquierda de la página. */
  tagline: "Desarrollador · experiencias web inmersivas",
  bio: "Hola, soy Alejandro, desarrollador interesado en crear experiencias web visuales e inmersivas.",
  focus: ["Web 3D", "Interfaces", "Apps"],
};

export const projects = [
  {
    id: "museum",
    title: "Motorsports 3D Museum",
    cover: "/projects/museum.webp",
    summary: "Museo virtual 3D del automovilismo",
    description:
      "Museo virtual e interactivo dedicado a la historia del automovilismo. Se recorre a pie con física real y presenta ocho vehículos legendarios de Fórmula 1, Rally y Le Mans con reseñas, fichas técnicas, galerías y un visor 3D detallado.",
    stack: ["Next.js", "React Three Fiber", "Rapier", "Supabase"],
    skills: ["Next.js", "React", "Three.js", "Tailwind CSS", "JavaScript"],
    url: "https://github.com/104stars/3D-Motorsports-Museum",
  },
  {
    id: "caps",
    title: "Streetwear Caps",
    cover: "/projects/caps.webp",
    summary: "Gorras 3D texturizadas",
    description:
      "Serie de gorras modeladas en Blender y texturizadas en Substance Painter, con bakes de normales, materiales PBR y variantes de estampados y bordados.",
    stack: ["Blender", "Substance Painter", "Photoshop"],
    skills: ["Blender", "Substance Painter", "Photoshop"],
  },
  {
    id: "mdmuse",
    title: "mdmuse",
    cover: "/projects/mdmuse.webp",
    summary: "Editor de markdown minimalista",
    description:
      "Editor de markdown de escritorio, minimalista y asistido por IA. Vista dividida con previsualización en vivo, barra de formato y conteo de palabras en tiempo real.",
    stack: ["Tauri", "React", "CodeMirror", "Tailwind CSS"],
    skills: ["React", "Tailwind CSS", "JavaScript"],
  },
  {
    id: "spotter",
    title: "Spotter",
    cover: "/projects/spotter.webp",
    summary: "App móvil para entrenar",
    description:
      "App móvil para registrar entrenamientos: rutinas organizadas en carpetas, seguimiento de series, temporizadores de descanso con notificaciones y una biblioteca de más de 200 ejercicios.",
    stack: ["React", "Ionic", "Capacitor", "Zustand"],
    skills: ["React", "JavaScript"],
  },
  {
    id: "stitches",
    title: "Stitches",
    cover: "/projects/stitches.webp",
    summary: "Editor de punto de cruz",
    description:
      "Editor de patrones de punto de cruz en el navegador: texto, conversión de imágenes a pixel art, imagen de referencia superpuesta y tamaño real según el conteo de la tela.",
    stack: ["React", "Vite", "Zustand", "jsPDF"],
    skills: ["React", "Tailwind CSS", "JavaScript"],
  },
];

// tile: color de fondo del icono (los logos tipo "app" conservan su propio color).
// model: GLB con la luz horneada que se muestra en su página (src/screen/room.js).
export const skills = [
  { name: "JavaScript", logo: "/skills/javascript.svg", tile: "#f0db4f", scale: 0.8, group: "Lenguaje" },
  { name: "Next.js", logo: "/skills/nextjs.svg", tile: "#f7f1e8", scale: 0.58, group: "Framework web" },
  { name: "React", logo: "/skills/react.svg", tile: "#f7f1e8", scale: 0.62, group: "Librería de interfaces" },
  { name: "Three.js", logo: "/skills/threejs.svg", tile: "#f7f1e8", scale: 0.6, group: "Gráficos 3D en la web" },
  { name: "Tailwind CSS", logo: "/skills/tailwindcss.svg", tile: "#f7f1e8", scale: 0.64, group: "Estilos" },
  { name: "Python", logo: "/skills/python.svg", tile: "#f7f1e8", scale: 0.58, group: "Lenguaje" },
  { name: "Blender", logo: "/skills/blender.svg", tile: "#f7f1e8", scale: 0.64, group: "Modelado 3D", model: "/models/room.glb" },
  { name: "Photoshop", logo: "/skills/photoshop.svg", tile: "#001e36", scale: 0.8, group: "Diseño y texturas" },
  { name: "Substance Painter", logo: "/skills/substance-painter.svg", tile: "#1e3101", scale: 0.8, group: "Texturizado PBR" },
];

// Atribución del modelo 3D: la usan el panel «Créditos» de la página y Sobre mí → Créditos.
export const credits = {
  title: "Sony PSP",
  author: "Ilya Ostrovsky",
  authorUrl: "https://sketchfab.com/strov",
  license: "CC BY 4.0",
  licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
  url: "https://sketchfab.com/3d-models/sony-psp-dca89d10ec304d0cab76837750df7761",
};
