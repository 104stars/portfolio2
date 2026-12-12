// Mapa de la Tierra para el charm del globo, pintado en canvas (proyección equirectangular): costas
// simplificadas a mano (longitud, latitud en grados; con un globo de 6 mm no hace falta más
// detalle), biomas por latitud y zonas de desierto, plataforma continental más clara, nubes de
// ruido y casquetes de hielo. Devuelve el color y la rugosidad (océano barnizado, tierra mate).

/** Continentes e islas grandes: [lon, lat]. */
const LAND = [
  // Norteamérica (con la bahía de Hudson, Florida, el golfo de México, Centroamérica y Baja California)
  [[-168, 66], [-162, 70], [-156, 71.3], [-140, 69.6], [-128, 70], [-115, 68.5], [-100, 68], [-90, 69], [-85, 69.3], [-82, 66.5], [-86, 64], [-90, 63], [-94, 61], [-93, 58.8], [-88, 57], [-82, 55], [-79, 52], [-79, 55], [-77, 60], [-78, 62.3], [-73, 62], [-70, 61], [-65, 60], [-61, 56], [-56, 52], [-60, 48], [-65, 48.5], [-66, 45], [-70, 42], [-75, 39], [-76, 35], [-81, 31], [-80, 26], [-81, 25], [-82, 27], [-84, 30], [-90, 29], [-97, 27], [-97.5, 22], [-94, 18], [-90.5, 19.5], [-90, 21.3], [-87, 21.5], [-88, 16], [-83, 15], [-83.5, 11], [-80, 8.5], [-77.5, 8.5], [-80, 7.5], [-82, 8.2], [-86, 12], [-92, 14.5], [-96, 15.8], [-105, 20], [-106, 23], [-109, 26], [-112, 29], [-114.5, 31.5], [-112.5, 27], [-110, 23], [-112, 25], [-114, 28], [-116, 31], [-117.5, 33.5], [-121, 35], [-124, 40], [-124, 46], [-125, 49], [-130, 54], [-135, 58], [-142, 60], [-150, 61], [-152, 58], [-158, 57], [-164, 55], [-158, 59], [-162, 60], [-165, 62], [-168, 66]],
  // Groenlandia, islas árticas de Canadá, Islandia
  [[-73, 78], [-60, 82], [-30, 83.5], [-20, 80], [-18, 75], [-22, 70], [-27, 68], [-40, 65], [-43, 60], [-48, 61], [-52, 65], [-54, 69], [-58, 75], [-68, 77]],
  [[-80, 73.5], [-72, 72], [-64, 67], [-62, 66], [-68, 63], [-75, 65], [-78, 70]],
  [[-92, 81], [-75, 77], [-62, 82], [-80, 83]],
  [[-118, 70], [-100, 70], [-100, 73], [-115, 74.5], [-122, 73]],
  [[-24, 65.5], [-22, 66.5], [-15, 66.5], [-13.5, 65], [-18, 63.4], [-22, 63.8]],
  // Caribe
  [[-85, 22], [-80, 23.2], [-74, 20], [-78, 19.8], [-84, 21.5]],
  [[-74.3, 19.8], [-69, 19.6], [-68.5, 18.3], [-72.5, 18]],
  // Sudamérica
  [[-77.5, 8.5], [-72, 12], [-64, 10.5], [-60, 8.3], [-52, 5], [-50, 0], [-44, -2.5], [-35, -5], [-35, -9], [-39, -14], [-40, -21], [-45, -23.5], [-48.5, -26], [-53, -33], [-58, -34.8], [-57, -38], [-62, -39], [-65, -42], [-66, -47], [-68.5, -50.5], [-68.5, -54.5], [-72, -54], [-75, -50], [-74, -43], [-73.5, -37], [-71.5, -30], [-70.3, -18], [-76, -14], [-80, -6.5], [-81, -3], [-80, 1], [-77, 4], [-77.5, 8.5]],
  // África y Madagascar
  [[-17, 21], [-13, 28], [-9.5, 32], [-6, 35.8], [0, 35.9], [10, 37], [11, 33.5], [20, 31], [25, 32], [32, 31.3], [32.5, 30], [35, 24], [37.5, 19], [39.5, 15], [43.3, 12.5], [51, 11.8], [48, 5], [41, -2], [39.5, -11], [35, -20], [35.5, -25], [32.5, -29], [27, -33.8], [20, -34.8], [18, -32], [14.5, -27], [12, -17], [13.5, -10], [9, -1], [9.5, 4], [5, 6], [-3, 5], [-8, 4.5], [-13, 8], [-17, 14.5], [-17, 21]],
  [[44, -25], [47.2, -25], [50.4, -15.5], [49.3, -12], [44, -17]],
  // Eurasia (de Iberia por el Mediterráneo, Arabia, India, Indochina y China hasta Chukotka, y
  // de vuelta por el Ártico, Escandinavia y el mar del Norte)
  [[-9, 43.5], [-9, 37], [-6, 36], [-2, 36.8], [0, 39], [3, 42], [6, 43], [9, 44.3], [12, 42], [16, 38], [16.5, 40], [18.5, 40], [12.5, 44], [13.5, 45.7], [19, 42], [20, 39.5], [22, 37], [23, 38], [23, 40.2], [26, 40.8], [26.5, 39], [28, 37], [32, 36.2], [36, 36.2], [35.8, 34], [35, 32], [34.3, 31.2], [35, 28], [39, 21], [42, 16], [43.5, 12.8], [45, 13], [52, 16], [57, 18.8], [59.5, 22.5], [56.5, 24.5], [56, 26], [54, 24], [51.5, 24], [50.5, 26], [48.5, 29], [48, 30], [50, 30], [52, 28], [56, 27], [58, 25.6], [62, 25.2], [67, 24.5], [70, 21], [73, 16], [77.5, 8], [80.3, 10], [80.2, 15.5], [87, 21.5], [90, 22], [92, 21], [94.3, 17], [97.5, 16.5], [98.5, 9], [100.3, 6], [103.4, 1.4], [104.2, 2], [103.4, 6], [100.5, 13.4], [102.8, 11.5], [105, 8.6], [109, 12], [108.3, 17], [106.5, 20.5], [111, 21.4], [117, 23], [121, 28], [122, 31], [120.5, 34.5], [122.5, 37], [119, 39], [121.5, 41], [125, 40], [126.5, 37.5], [126.4, 35], [129.3, 35.3], [129.5, 37], [128, 40], [130, 42.5], [135, 44], [140, 48], [141, 52], [137, 54], [142, 59], [150, 59.5], [155, 59.5], [156.5, 57], [156.5, 51], [160, 54], [163, 56], [163, 60], [170, 60], [179.9, 64.5], [179.9, 69], [170, 70], [160, 70], [150, 72], [140, 72.5], [130, 71], [120, 73], [113, 74], [105, 77.5], [100, 79], [95, 76], [80, 73], [72, 73], [68, 69], [60, 69], [50, 68], [44, 68], [41, 66.5], [40, 65], [35, 66], [40, 67], [33, 69.3], [25, 71], [16, 69], [10, 63.5], [5, 62], [6, 58], [10, 59], [11.5, 58], [12.5, 56], [13, 55.4], [16, 56], [19, 58], [17, 61], [21, 64], [25, 65.8], [25, 64], [21.5, 61], [23, 60], [29, 60], [24, 59.3], [21.5, 57], [21, 55.2], [14, 54], [10, 54], [10.5, 56.5], [9, 57], [8.2, 55], [8.5, 53.5], [5, 53], [2, 51], [-1.5, 49.5], [-4.5, 48.5], [-1.5, 46], [-1.8, 43.4], [-9, 43.5]],
  [[52, 71], [55, 75], [68, 77], [60, 75], [56, 72]],
  [[142, 46], [143, 54], [144, 49]],
  [[80, 6], [81.9, 7.2], [81, 9.6], [79.8, 9]],
  // Islas Británicas
  [[-5.5, 50], [1.4, 51], [1.8, 53], [-0.5, 54.5], [-2, 56], [-1.8, 57.6], [-5, 58.6], [-6.2, 56.5], [-4.8, 54.8], [-3, 54], [-4.6, 52.8], [-5, 51.6], [-5.5, 50]],
  [[-10, 51.7], [-6, 52], [-6, 55.2], [-8, 55.3], [-10, 54]],
  // Japón
  [[130.2, 31.2], [132, 33.8], [135, 34], [140, 35], [141, 38], [142, 40.5], [140.5, 41.3], [139.8, 38.5], [136.5, 37], [133, 35.6], [130.5, 34]],
  [[140, 42], [141.5, 45.5], [145.3, 43.5], [143, 42]],
  // Insulindia y Filipinas
  [[95.3, 5.6], [98, 4], [104, -2], [106, -5.9], [102, -4], [97, 1.5]],
  [[105.5, -6], [114.5, -7], [114.5, -8.6], [106, -7.2]],
  [[109, 1.8], [115.5, 5], [119, 6.5], [118, 1], [116, -4], [110, -3]],
  [[119.5, -5.5], [120, 0.8], [124.5, 1.2], [121, -1], [122.5, -5]],
  [[131, -1], [138, -1.8], [147, -6], [150.5, -10.5], [143, -9.2], [138, -8.4], [135, -4], [132, -3]],
  [[120.2, 18.5], [122.3, 18.4], [122, 14], [124, 12.5], [126.3, 7], [125.3, 5.8], [122, 7], [121, 13.5], [120, 15]],
  // Australia, Tasmania, Nueva Zelanda
  [[113.5, -22], [114, -26.5], [115, -34], [118, -35], [124, -33.8], [129, -31.6], [135, -34.8], [138, -35.5], [140, -38], [146, -39], [150, -37.5], [153.5, -31], [153, -25], [146, -19], [145.3, -15], [142.5, -10.8], [141.5, -17], [136, -12], [130, -12], [126, -14], [122, -17], [113.5, -22]],
  [[144.7, -40.7], [148.3, -40.9], [147, -43.6]],
  [[172.7, -34.5], [178.5, -37.7], [176.8, -41], [174.8, -41.4], [174, -39], [172.7, -34.5]],
  [[172.6, -40.6], [174.3, -41.6], [171, -44.5], [168, -46.7], [166.5, -45.8], [170.5, -42]],
  // Antártida (cerrada por el polo)
  [[-180, -78], [-160, -78.5], [-150, -76.5], [-135, -74.5], [-120, -73.5], [-100, -73], [-80, -73], [-68, -70], [-60, -64], [-57.5, -63.2], [-62, -66], [-62.5, -70], [-60, -75], [-45, -78], [-35, -77.5], [-20, -73.5], [0, -70], [20, -70], [40, -69], [60, -67], [80, -67], [100, -66], [120, -66.5], [140, -66.5], [160, -70.5], [170, -72], [167, -78], [180, -78], [180, -90], [-180, -90]],
];

/** Mares interiores que el contorno de Eurasia cubre. */
const SEAS = [
  [[27.8, 42], [28.5, 45.2], [33, 46], [38, 47], [41.5, 41.8], [36, 41.5], [30, 41.1]],
  [[47, 45], [53, 47], [54, 41], [52.5, 37], [49, 38], [49.5, 41]],
];

/** Ruido de valor 2D con octavas (fbm), periódico en x para que la costura no se note. */
function makeNoise(seed = 1) {
  const N = 256;
  const perm = new Uint8Array(N);
  for (let i = 0; i < N; i++) perm[i] = i;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const val = new Float32Array(N);
  for (let i = 0; i < N; i++) val[i] = rnd();
  const lattice = (x, y, period) => val[perm[(((x % period) + period) % period + perm[y & 255]) & 255]];
  const fade = (t) => t * t * (3 - 2 * t);
  const value = (x, y, period) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = fade(x - xi);
    const fy = fade(y - yi);
    const a = lattice(xi, yi, period);
    const b = lattice(xi + 1, yi, period);
    const c = lattice(xi, yi + 1, period);
    const d = lattice(xi + 1, yi + 1, period);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  // u en [0, 1) (vuelta completa), v en [0, 1]
  return (u, v, base = 8, octaves = 5) => {
    let sum = 0;
    let amp = 0.5;
    let f = base;
    for (let o = 0; o < octaves; o++) {
      sum += amp * value(u * f, v * f * 0.5, f);
      amp *= 0.5;
      f *= 2;
    }
    return sum / (1 - 0.5 ** octaves);
  };
}

const smooth = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Zonas áridas: [lon0, lon1, lat0, lat1] con bordes suaves. */
const DESERTS = [
  [-15, 35, 15, 31],
  [36, 58, 15, 31],
  [55, 72, 25, 33],
  [58, 112, 36, 47],
  [76, 90, 33, 38],
  [118, 145, -31, -19],
  [-118, -102, 25, 36],
  [15, 25, -28, -18],
  [-72, -66, -28, -16],
];

/**
 * @param {object} o
 * @param {number} [o.width]
 * @param {number} [o.lon0]  longitud que queda en u = 0,25 (la cara +Z de SphereGeometry)
 * @returns {{ color: HTMLCanvasElement, roughness: HTMLCanvasElement }}
 */
export function drawEarth({ width = 2048, lon0 = -25 } = {}) {
  const W = width;
  const H = width / 2;
  const canvas = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return c;
  };
  const toX = (lon) => ((((lon - lon0) / 360 + 0.25) % 1) + 1) % 1 * W;
  const toY = (lat) => ((90 - lat) / 180) * H;

  // Máscara de tierra (tres copias desplazadas una vuelta para cubrir la costura).
  const mask = canvas();
  const mc = mask.getContext("2d");
  const fill = (polys, style) => {
    mc.fillStyle = style;
    for (const poly of polys) {
      for (const shift of [-W, 0, W]) {
        mc.beginPath();
        let prev = null;
        const x0 = toX(poly[0][0]);
        poly.forEach(([lon, lat], i) => {
          // sin saltos de costura dentro de un polígono: longitud continua desde el primer punto
          // (salvo un salto de 360° exactos, que es la vuelta completa de la Antártida)
          let l = lon;
          if (prev !== null && Math.abs(lon - prev) !== 360) {
            while (l - prev > 180) l -= 360;
            while (prev - l > 180) l += 360;
          }
          prev = l;
          const x = x0 + ((l - poly[0][0]) / 360) * W;
          if (i === 0) mc.moveTo(x + shift, toY(lat));
          else mc.lineTo(x + shift, toY(lat));
        });
        mc.closePath();
        mc.fill();
      }
    }
  };
  mc.fillStyle = "#000";
  mc.fillRect(0, 0, W, H);
  fill(LAND, "#fff");
  fill(SEAS, "#000");
  // Proximidad a la costa (para la plataforma continental): la máscara emborronada.
  const near = canvas();
  const nc = near.getContext("2d");
  nc.filter = `blur(${W / 260}px)`;
  nc.drawImage(mask, 0, 0);

  const land = mc.getImageData(0, 0, W, H).data;
  const coast = nc.getImageData(0, 0, W, H).data;
  const color = canvas();
  const rough = canvas();
  const cImg = color.getContext("2d").createImageData(W, H);
  const rImg = rough.getContext("2d").createImageData(W, H);
  const noise = makeNoise(3);
  const cloudNoise = makeNoise(11);

  const deep = hex("#08224f");
  const shallow = hex("#1d5f96");
  const rain = hex("#24461c");
  const temperate = hex("#4b6e2d");
  const boreal = hex("#2f4a2c");
  const tundra = hex("#7d7a5c");
  const sand = hex("#c8a266");
  const rock = hex("#9a7a52");
  const ice = hex("#eef3f7");

  for (let y = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180;
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const u = x / W;
      const lon = ((((u - 0.25) * 360 + lon0 + 180) % 360) + 360) % 360 - 180;
      const isLand = land[i] / 255;
      const n = noise(u, v, 10, 5);
      const a = Math.abs(lat);

      // océano: más claro sobre la plataforma
      const sea = mix3(deep, shallow, smooth(0.05, 0.6, coast[i] / 255) * 0.9);

      // tierra: bioma por latitud, desiertos por zona, ruido para manchas
      let g = mix3(rain, temperate, smooth(10, 28, a + (n - 0.5) * 12));
      g = mix3(g, boreal, smooth(48, 58, a + (n - 0.5) * 8));
      g = mix3(g, tundra, smooth(62, 70, a + (n - 0.5) * 6));
      let arid = 0;
      for (const [l0, l1, b0, b1] of DESERTS) {
        const inLon = smooth(l0 - 4, l0 + 3, lon) * (1 - smooth(l1 - 3, l1 + 4, lon));
        const inLat = smooth(b0 - 4, b0 + 3, lat) * (1 - smooth(b1 - 3, b1 + 4, lat));
        arid = Math.max(arid, inLon * inLat);
      }
      arid = Math.min(1, arid * (0.75 + n * 0.5));
      g = mix3(g, mix3(sand, rock, smooth(0.45, 0.8, n)), arid);
      const iceT = Math.max(smooth(-66, -70, lat), smooth(74, 78, lat), lon > -75 && lon < -10 && lat > 59 ? 1 : 0);
      g = mix3(g, ice, iceT);

      let c = mix3(sea, g, isLand);
      // casquete de hielo marino en el Ártico
      c = mix3(c, ice, smooth(80, 85, lat + (n - 0.5) * 6) * (1 - isLand));

      // nubes: bandas en las latitudes templadas y en la ITCZ, más finas en los subtrópicos
      const band = 0.45 + 0.35 * smooth(35, 55, a) + 0.25 * (1 - smooth(4, 12, a)) - 0.25 * smooth(15, 25, a) * (1 - smooth(28, 35, a));
      const cn = cloudNoise(u + 0.05 * Math.sin(v * 12), v, 6, 6);
      const cloud = smooth(0.62 - band * 0.18, 0.8, cn) * 0.85;
      c = mix3(c, [244, 246, 248], cloud);

      cImg.data[i] = c[0];
      cImg.data[i + 1] = c[1];
      cImg.data[i + 2] = c[2];
      cImg.data[i + 3] = 255;
      // rugosidad (canal G): océano liso, tierra y nubes mates
      const r = Math.round(255 * Math.min(1, 0.12 + isLand * 0.55 + cloud * 0.5));
      rImg.data[i] = r;
      rImg.data[i + 1] = r;
      rImg.data[i + 2] = r;
      rImg.data[i + 3] = 255;
    }
  }
  color.getContext("2d").putImageData(cImg, 0, 0);
  rough.getContext("2d").putImageData(rImg, 0, 0);
  return { color, roughness: rough };
}
