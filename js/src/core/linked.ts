// Focus on one thing: the marks joined to the mark under the pointer (or the one a click
// keeps) stay, the rest of its layer dims. An event's route; a bar's ancestors and
// descendants (parent=) and the bars before and after it along its links (depends=).
// Events of a layer sent as levels: those of the window shown, along their routes there.
// Bars sent as levels have no focus: a window has no tree.

/** Neighbors as compressed rows: node i's are at[start[i] .. start[i + 1]). */
interface Adjacency {
  start: Uint32Array;
  at: Uint32Array;
}

/** The adjacency of `pairs` (a → b, k of them) over n nodes: forward, or `backward`. */
function adjacency(n: number, pairs: ArrayLike<number>, k: number, backward: boolean): Adjacency {
  const start = new Uint32Array(n + 1);
  const from = backward ? 1 : 0;
  for (let p = 0; p < k; p++) {
    const a = pairs[2 * p + from];
    if (a < n) start[a + 1]++;
  }
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const fill = start.slice(0, n);
  const at = new Uint32Array(start[n]);
  for (let p = 0; p < k; p++) {
    const a = pairs[2 * p + from];
    const b = pairs[2 * p + 1 - from];
    if (a < n && b < n) at[fill[a]++] = b;
  }
  return { start, at };
}

/** Mark every node reached from `i` (itself included) in `mask`; how many were new. (Its
 * own record of what it went through: a node another walk marked still leads on.) */
function reach(adj: Adjacency, i: number, mask: Uint8Array): number {
  const seen = new Set<number>([i]);
  const stack = [i];
  let added = 0;
  if (!mask[i]) {
    mask[i] = 1;
    added++;
  }
  while (stack.length) {
    const a = stack.pop() as number;
    for (let p = adj.start[a]; p < adj.start[a + 1]; p++) {
      const b = adj.at[p];
      if (seen.has(b)) continue;
      seen.add(b);
      if (!mask[b]) {
        mask[b] = 1;
        added++;
      }
      stack.push(b);
    }
  }
  return added;
}

/** What a layer's marks are joined by: segments of a route (both ways), parents, links. */
export interface Joins {
  count: number;
  /** Pairs (a, b) of a route: a and b are on the same route. */
  route?: ArrayLike<number> | null;
  routeCount?: number;
  /** Each mark's parent (0xFFFFFFFF or out of range: none). */
  parents?: ArrayLike<number> | null;
  /** Pairs (from, to): an arrow from the end of `from` to the start of `to`. */
  links?: ArrayLike<number> | null;
  linkCount?: number;
}

/** The graphs of a layer's joins, made once (per data). */
export class Linked {
  private readonly n: number;
  private readonly route: Adjacency | null;
  private readonly up: ArrayLike<number> | null;
  private readonly down: Adjacency | null;
  private readonly next: Adjacency | null;
  private readonly prev: Adjacency | null;

  constructor(j: Joins) {
    const n = (this.n = j.count);
    const routeCount = j.route ? (j.routeCount ?? j.route.length / 2) : 0;
    if (j.route && routeCount) {
      // a route both ways: every event of it reaches every other
      const both = new Uint32Array(4 * routeCount);
      for (let p = 0; p < routeCount; p++) {
        both[4 * p] = both[4 * p + 3] = j.route[2 * p];
        both[4 * p + 1] = both[4 * p + 2] = j.route[2 * p + 1];
      }
      this.route = adjacency(n, both, 2 * routeCount, false);
    } else this.route = null;
    let any = false;
    if (j.parents) for (let i = 0; i < n && !any; i++) any = j.parents[i] < n;
    this.up = any ? j.parents ?? null : null;
    if (this.up) {
      const pairs: number[] = [];
      for (let i = 0; i < n; i++) if (this.up[i] < n) pairs.push(this.up[i], i);
      this.down = adjacency(n, pairs, pairs.length / 2, false);
    } else this.down = null;
    const linkCount = j.links ? (j.linkCount ?? j.links.length / 2) : 0;
    this.next = j.links && linkCount ? adjacency(n, j.links, linkCount, false) : null;
    this.prev = j.links && linkCount ? adjacency(n, j.links, linkCount, true) : null;
  }

  /** Whether any mark is joined to another. */
  get joins(): boolean {
    return !!(this.route || this.up || this.next);
  }

  /** The marks joined to mark `i` (1: joined, itself included); null when it joins none. */
  of(i: number): Uint8Array | null {
    const n = this.n;
    if (!(i >= 0 && i < n) || !this.joins) return null;
    const mask = new Uint8Array(n);
    let added = 0;
    if (this.route) added += reach(this.route, i, mask);
    if (this.up) {
      // ancestors, up to the root
      for (let a = this.up[i], guard = 0; a < n && guard < n; a = this.up[a], guard++) {
        if (!mask[a]) added++;
        mask[a] = 1;
      }
    }
    if (this.down) added += reach(this.down, i, mask);
    // before it and after it along the arrows (not the branches of those)
    if (this.prev) added += reach(this.prev, i, mask);
    if (this.next) added += reach(this.next, i, mask);
    return added > 1 ? mask : null;
  }
}
