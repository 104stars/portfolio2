// Imágenes de la interfaz (portadas, logos): cada una se carga una sola vez. Al terminar avisa
// para que la pantalla se redibuje con ella.

export class ImageCache {
  /** @param {() => void} onLoad */
  constructor(onLoad) {
    this.onLoad = onLoad;
    this.entries = new Map();
  }

  /** @returns {{ img: HTMLImageElement, ready: boolean, color?: string | null }} */
  get(src) {
    if (this.entries.has(src)) return this.entries.get(src);
    const entry = { img: new Image(), ready: false };
    entry.img.decoding = "async";
    entry.img.onload = () => {
      entry.ready = true;
      this.onLoad();
    };
    entry.img.src = src;
    this.entries.set(src, entry);
    return entry;
  }
}
