// Páginas de detalle con información: perfil, este portafolio, créditos, proyecto, habilidad,
// sistema y la sección Música vacía. Todas reciben (painter, xmb, elemento, alfa).
import { credits, profile, projects } from "../../../content/portfolio.js";
import { ROOM, W } from "../layout.js";

/** Sobre mí → perfil: avatar con iniciales, nombre, bio y temas. */
function profilePage(p, _xmb, _item, a) {
  const { ctx } = p;
  const cx = 80;
  const cy = 140;
  ctx.save();
  ctx.globalAlpha = a;
  p.shadow(true);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fill();
  p.shadow(false);
  const ring = ctx.createLinearGradient(cx - 44, cy - 44, cx + 44, cy + 44);
  ring.addColorStop(0, "rgba(255,255,255,0.95)");
  ring.addColorStop(1, "rgba(255,255,255,0.15)");
  ctx.strokeStyle = ring;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  p.shadow(true);
  p.text(profile.initials, cx, cy + 1, 30, 750, a, "center");
  p.shadow(false);

  const x = 146;
  p.title(profile.name, x, 98, a, 21);
  p.text(`${profile.headline} · ${profile.role}`, x, 118, 10.5, 650, a * 0.72);
  const end = p.paragraph(profile.bio, x, 144, W - x - 26, 11.5, 16, a * 0.95);
  p.chips(profile.focus, x, end + 6, W - x - 26, a);
}

/** Sobre mí → este portafolio: cómo está hecho. */
function sitePage(p, xmb, _item, a) {
  const x = 22;
  p.title("Este portafolio", x, 48, a);
  const sys = xmb.labels.system();
  let y = p.paragraph(
    "Todo el portafolio vive dentro de esta consola portátil en 3D: navega con la cruceta como en un menú de consola.",
    x,
    74,
    W - 44,
    10.5,
    14.5,
    a,
  );
  y = p.paragraph(
    `Render con Three.js ${sys.revision} sobre ${sys.backend}. La pantalla es un material de nodos TSL: el fondo y las ondas se calculan en la GPU y esta interfaz se dibuja en un canvas que solo se sube como textura cuando cambia.`,
    x,
    y + 6,
    W - 44,
    10.5,
    14.5,
    a * 0.85,
  );
  y = p.paragraph(
    "El modelo se preparó en Blender: botones separados con su pivote para hundirse, pantalla con UV propias y compresión Meshopt + WebP (de 12 MB a 2,2 MB).",
    x,
    y + 6,
    W - 44,
    10.5,
    14.5,
    a * 0.85,
  );
  p.chips(["Three.js", "WebGPU", "TSL", "Blender", "Canvas 2D", "Web Audio"], x, y + 8, W - 44, a);
}

/** Sobre mí → créditos. */
function creditsPage(p, _xmb, _item, a) {
  const x = 22;
  p.title("Créditos", x, 48, a);
  const rows = [
    ["Modelo 3D", `«${credits.title}» de ${credits.author}`],
    ["Licencia", "Creative Commons Atribución 4.0"],
    ["Fuente", "sketchfab.com/strov"],
    ["Diseño y desarrollo", profile.name],
    ["Tipografía", "Manrope (SIL Open Font License)"],
    ["Juego", "DOOM © id Software, GPL-2.0 · WebAssembly de C. Diekmann"],
  ];
  rows.forEach(([k, v], i) => {
    const y = 78 + i * 28;
    p.shadow(true);
    p.text(k.toUpperCase(), x, y, 8, 750, a * 0.55);
    p.text(v, x, y + 13, 11.5, 650, a);
    p.shadow(false);
  });
}

/** Proyecto: portada, resumen, descripción y tecnologías. */
function projectPage(p, xmb, item, a) {
  const project = item.data;
  const size = 112;
  p.thumb(xmb.image(project.cover), 22 + size / 2, 64 + size / 2, size, a, 10);
  const x = 150;
  const w = W - x - 22;
  p.title(project.title, 22, 48, a);
  p.shadow(true);
  p.text(project.summary, x, 72, 10.5, 700, a * 0.78);
  p.shadow(false);
  const end = p.paragraph(project.description, x, 92, w, 10.3, 14.2, a * 0.95);
  p.chips(project.stack, x, Math.max(end + 4, 190), w, a);
}

/** Habilidad: logo, grupo y proyectos donde se usa. */
function skillPage(p, xmb, item, a) {
  const s = item.data;
  if (s.model) return modelPage(p, xmb, item, a);
  p.logoTile(item.logo, 22 + 46, 68 + 46, 92, a);
  const x = 136;
  p.title(s.name, 22, 48, a);
  p.shadow(true);
  p.text(s.group, x, 76, 10.5, 650, a * 0.78);
  p.text("USADO EN", x, 102, 8, 750, a * 0.55);
  p.shadow(false);
  const used = projects.filter((pr) => pr.skills.includes(s.name));
  if (!used.length) {
    p.paragraph("Aún no hay proyectos con esta herramienta en el portafolio.", x, 122, W - x - 22, 10.5, 14, a * 0.8);
    return;
  }
  used.slice(0, 5).forEach((pr, i) => {
    const y = 124 + i * 24;
    p.thumb(xmb.image(pr.cover), x + 9, y, 18, a, 4);
    p.shadow(true);
    p.text(pr.title, x + 26, y, 10.5, 650, a);
    p.shadow(false);
  });
}

/** Habilidad con modelo 3D: ficha estrecha a la izquierda; el modelo lo pone la pantalla (GPU). */
function modelPage(p, xmb, item, a) {
  const s = item.data;
  const x = 22;
  p.title(s.name, x, 48, a);
  p.shadow(true);
  p.text(s.group, x, 68, 10.5, 650, a * 0.78);
  p.shadow(false);
  p.logoTile(item.logo, x + 26, 108, 52, a);
  p.shadow(true);
  p.text("USADO EN", x, 156, 8, 750, a * 0.55);
  const used = projects.filter((pr) => pr.skills.includes(s.name));
  used.slice(0, 3).forEach((pr, i) => {
    const y = 176 + i * 22;
    p.thumb(xmb.image(pr.cover), x + 8, y, 16, a, 4);
    p.shadow(true);
    p.text(p.fit(pr.title, ROOM.x - x - 22, 10, 650), x + 22, y, 10, 650, a);
  });
  p.shadow(false);
  if (xmb.modelState === "ready") return;
  const message = xmb.modelState === "error" ? "No se pudo cargar el modelo" : "Cargando modelo…";
  p.shadow(true);
  p.text(message, ROOM.x + ROOM.w / 2, ROOM.y + ROOM.h / 2, 10.5, 650, a * 0.7, "center");
  p.shadow(false);
}

/** Ajustes → información del sistema (se refresca dos veces por segundo). */
function systemPage(p, xmb, _item, a) {
  const s = xmb.labels.system();
  const x = 22;
  p.title("Información del sistema", x, 48, a);
  const rows = [
    ["Renderizador", s.backend],
    ["Three.js", s.revision],
    ["Fotogramas", `${s.fps} FPS`],
    ["Resolución", s.resolution],
    ["Modelo", s.model],
    ["Pantalla", s.screen],
  ];
  rows.forEach(([k, v], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const xx = x + col * 222;
    const y = 82 + row * 46;
    p.shadow(true);
    p.text(k.toUpperCase(), xx, y, 8, 750, a * 0.55);
    p.text(v, xx, y + 15, 12, 650, a);
    p.shadow(false);
  });
}

/** Música sin canciones: cómo agregarlas. */
function musicEmptyPage(p, _xmb, _item, a) {
  const x = 22;
  p.title("Tu música", x, 48, a);
  const y = p.paragraph(
    "Agrega aquí las canciones de los artistas que te gustan: edita src/content/music.json con el título, el artista, la portada y un fragmento de audio.",
    x,
    76,
    W - 44,
    10.5,
    14.5,
    a,
  );
  p.paragraph(
    "Las portadas van en public/music/covers y los fragmentos (mp3) en public/music/previews.",
    x,
    y + 6,
    W - 44,
    10.5,
    14.5,
    a * 0.8,
  );
}

/** `item.detail` -> página. El reproductor (track) va aparte, en player.js. */
export const pages = {
  profile: profilePage,
  site: sitePage,
  credits: creditsPage,
  project: projectPage,
  skill: skillPage,
  system: systemPage,
  musicEmpty: musicEmptyPage,
};
