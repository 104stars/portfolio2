// Categorías y elementos del menú, a partir del contenido (src/content/).
//
// Tipos de elemento:
//   setting  se cambia en el sitio con ✕ (`action` va al manejador de ajustes, `value` es la
//            etiqueta del valor actual)
//   detail   abre una vista (`detail`: profile, site, credits, project, skill, system, track...)
//   game     se lanza al pulsar ✕, sin vista intermedia (`game`: id del juego)
import { games } from "../../content/games.js";
import { credits, profile, projects, skills } from "../../content/portfolio.js";

/**
 * @param {object} o
 * @param {object} o.labels  textos de los ajustes (themeLabel(), soundLabel()...)
 * @param {import("../../audio/music.js").MusicPlayer | null} o.music
 * @param {(src: string) => object} o.image  carga (una vez) una imagen de la interfaz
 */
export function buildCategories({ labels, music, image }) {
  return [
    {
      id: "settings",
      label: "Ajustes",
      icon: "gear",
      items: [
        { label: "Color del tema", icon: "palette", kind: "setting", action: "theme", value: () => labels.themeLabel() },
        { label: "Color de la consola", icon: "shell", kind: "setting", action: "colorway", value: () => labels.colorwayLabel() },
        { label: "Sonido", icon: "speaker", kind: "setting", action: "sound", value: () => labels.soundLabel() },
        { label: "Brillo de pantalla", icon: "sun", kind: "setting", action: "brightness", value: () => labels.brightnessLabel() },
        { label: "Efectos de luz", icon: "sparkle", kind: "setting", action: "fx", value: () => labels.fxLabel() },
        { label: "Información del sistema", icon: "chip", kind: "detail", detail: "system", sub: "Renderizador y rendimiento" },
      ],
    },
    {
      id: "about",
      label: "Sobre mí",
      icon: "person",
      items: [
        { label: profile.name, sub: profile.headline, icon: "idcard", kind: "detail", detail: "profile" },
        { label: "Este portafolio", sub: "Cómo está hecho", icon: "handheld", kind: "detail", detail: "site" },
        { label: "Créditos", sub: "Modelo 3D y licencia", icon: "star", kind: "detail", detail: "credits", url: credits.url },
      ],
    },
    {
      id: "projects",
      label: "Proyectos",
      icon: "cards",
      items: projects.map((p) => ({
        label: p.title,
        sub: p.summary,
        image: image(p.cover),
        kind: "detail",
        detail: "project",
        data: p,
        url: p.url,
      })),
    },
    {
      id: "skills",
      label: "Habilidades",
      icon: "cube",
      items: skills.map((s) => ({
        label: s.name,
        sub: s.group,
        logo: { ...s, img: image(s.logo) },
        kind: "detail",
        detail: "skill",
        data: s,
      })),
    },
    {
      id: "music",
      label: "Música",
      icon: "note",
      items: music?.tracks.length
        ? music.tracks.map((t, i) => ({
            label: t.title,
            sub: t.artist,
            image: image(t.cover),
            kind: "detail",
            detail: "track",
            data: t,
            track: i,
          }))
        : [{ label: "Agrega tus canciones", sub: "src/content/music.json", icon: "note", kind: "detail", detail: "musicEmpty" }],
    },
    {
      id: "games",
      label: "Juegos",
      icon: "gamepad",
      // Como la lista de juegos del PSP: portada ancha, título y fecha/tamaño; ✕ lo abre directamente.
      items: games.map((g) => ({
        label: g.title,
        sub: g.info,
        cover: image(g.cover),
        kind: "game",
        game: g.id,
      })),
    },
  ];
}
