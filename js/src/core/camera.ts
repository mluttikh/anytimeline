// The horizontal camera: which part of the time axis the plot shows. Positions are float64
// in the axis's units (ticks, or ranks on the sequence scale).

export class TimeCamera {
  /** The position at the plot's left edge. */
  left = 0;
  /** Pixels per unit. */
  scale = 1;
  /** Plot width in CSS pixels. */
  width = 1;
  private minScale = 1e-300;
  private maxScale = 1e300;
  private extent: [number, number] = [0, 1];
  /** The smallest and largest span the view may show (zoom_min, zoom_max), in units. */
  private spans: [number, number] = [0, Infinity];

  /** The data's extent, as set (`setLimits`). */
  get limits(): [number, number] {
    return this.extent;
  }

  get right(): number {
    return this.left + this.width / this.scale;
  }

  get span(): number {
    return this.width / this.scale;
  }

  /**
   * The data's extent, and the smallest span one pixel may show (e.g. 1 ns as ticks). Zoom
   * out stops at 50× the extent.
   */
  setLimits(extent: [number, number], minUnitsPerPx: number): void {
    this.extent = extent;
    const span = Math.max(extent[1] - extent[0], minUnitsPerPx * 10);
    this.maxScale = 1 / minUnitsPerPx;
    this.minScale = 1 / ((span * 50) / Math.max(1, this.width));
  }

  /** The smallest and largest span the view may show (null: no limit); the view keeps
   * its center when it has to grow or shrink to them. */
  setSpans(min: number | null, max: number | null): void {
    this.spans = [min && min > 0 ? min : 0, max && max > 0 ? max : Infinity];
    this.clamp();
  }

  /** The scales the view may take: its limits, and the spans'. */
  private scales(): [number, number] {
    const hi = Math.min(this.maxScale, this.spans[0] > 0 ? this.width / this.spans[0] : Infinity);
    const lo = Math.min(hi, Math.max(this.minScale, this.width / this.spans[1]));
    return [lo, hi];
  }

  /** The smallest span the view may show (its limits and Timeline.zoom_max). */
  minSpan(): number {
    return this.width / this.scales()[1];
  }

  setWidth(width: number): void {
    if (width <= 0) return;
    // keep the visible range when the plot is resized
    const span = this.span;
    this.width = width;
    this.scale = width / span;
    this.clamp();
  }

  /** Show [a, b] with `margin` (a fraction of the span) on each side. */
  fit(a: number, b: number, margin = 0.03): void {
    let lo = a;
    let hi = b;
    if (!(hi > lo)) {
      const pad = Math.max(Math.abs(lo) * 1e-6, 1 / this.maxScale) * 50;
      lo -= pad;
      hi += pad;
    }
    const pad = (hi - lo) * margin;
    this.left = lo - pad;
    this.scale = this.width / (hi - lo + 2 * pad);
    this.clamp();
  }

  fitExtent(): void {
    this.fit(this.extent[0], this.extent[1]);
  }

  toPx(x: number): number {
    return (x - this.left) * this.scale;
  }

  fromPx(px: number): number {
    return this.left + px / this.scale;
  }

  /** Zoom by `factor` (> 1 zooms in) keeping the position under `px` in place. */
  zoomAt(px: number, factor: number): void {
    const at = this.fromPx(px);
    const [lo, hi] = this.scales();
    this.scale = Math.min(hi, Math.max(lo, this.scale * factor));
    this.left = at - px / this.scale;
    this.clamp();
  }

  pan(dpx: number): void {
    this.left -= dpx / this.scale;
    this.clamp();
  }

  /** Keep part of the data in view: the view may not leave the extent by more than 90%. */
  private clamp(): void {
    const [lo0, hi0] = this.scales();
    const scale = Math.min(hi0, Math.max(lo0, this.scale));
    if (scale !== this.scale) {
      const center = this.left + this.width / (2 * this.scale);
      this.scale = scale;
      this.left = center - this.width / (2 * scale);
    }
    const span = this.span;
    const [a, b] = this.extent;
    const lo = a - span * 0.9;
    const hi = b - span * 0.1;
    if (this.left < lo) this.left = lo;
    if (this.left > hi) this.left = hi;
  }
}
