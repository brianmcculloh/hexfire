/**
 * Batched sprite layer: draws thousands of small textured quads in one WebGL2 instanced call
 * into a transparent canvas, which the 2D renderer then composites with a single drawImage.
 *
 * Canvas 2D has no batching, so each particle used to cost a globalAlpha set plus a drawImage
 * on the main thread and another op for the GPU process to decode. Source-over is associative,
 * so drawing the same sprites in the same order into a premultiplied layer and compositing the
 * layer once gives the same image.
 *
 * Sprites are the renderer's existing baked canvases, copied into an atlas on first use.
 *
 * Inside a run, 'lighter' sprites are written as premultiplied color with zero alpha. Source-over
 * with zero source alpha is plain addition, so one layer can hold both modes in order and still
 * composite exactly with a single source-over drawImage.
 */

const ATLAS_SIZE = 2048;
// Transparent gap around each sprite so bilinear sampling never reaches a neighbor.
const PAD = 2;
// tx, ty, cos, sin | x, y, w, h | alpha | u0, v0, u1, v1
// The quad (x, y, w, h) is in the sprite's local space, rotated by (cos, sin) and moved to
// (tx, ty) — the same as ctx.translate(tx, ty); ctx.rotate(a); ctx.drawImage(s, x, y, w, h).
const FLOATS_PER_INSTANCE = 13;

const VERT = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPlace;
layout(location = 2) in vec4 aRect;
layout(location = 3) in float aAlpha;
layout(location = 4) in vec4 aUv;
uniform vec3 uRow0;
uniform vec3 uRow1;
uniform vec2 uViewport;
out vec2 vUv;
out float vAlpha;
out float vKeep;
void main() {
  vec2 l = aRect.xy + aCorner * aRect.zw;
  vec2 p = aPlace.xy + vec2(aPlace.z * l.x - aPlace.w * l.y, aPlace.w * l.x + aPlace.z * l.y);
  vec2 d = vec2(dot(uRow0, vec3(p, 1.0)), dot(uRow1, vec3(p, 1.0)));
  vec2 clip = d / uViewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vUv = mix(aUv.xy, aUv.zw, aCorner);
  // Negative alpha marks an additive sprite (see the header).
  vAlpha = abs(aAlpha);
  vKeep = aAlpha < 0.0 ? 0.0 : 1.0;
}`;

const FRAG = `#version 300 es
precision mediump float;
uniform sampler2D uAtlas;
in vec2 vUv;
in float vAlpha;
in float vKeep;
out vec4 outColor;
void main() {
  vec4 c = texture(uAtlas, vUv) * vAlpha;
  outColor = vec4(c.rgb, c.a * vKeep);
}`;

const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

let layerGeneration = 0;

const RECT_VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform vec2 uViewport;
out vec2 vDevice;
void main() {
  vDevice = aPos;
  vec2 clip = aPos / uViewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

export class GlSpriteLayer {
  /** @returns {GlSpriteLayer|null} null when WebGL2 isn't available */
  static create() {
    try {
      const layer = new GlSpriteLayer();
      return layer.gl ? layer : null;
    } catch (e) {
      return null;
    }
  }

  constructor() {
    const attrs = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    };
    // A plain <canvas>, not an OffscreenCanvas: transferToImageBitmap costs less main-thread
    // time per composite but measured several FPS lower under a heavy wave.
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1;
    this.canvas.height = 1;
    /** @type {WebGL2RenderingContext|null} */
    const gl = this.canvas.getContext('webgl2', attrs);
    this.gl = gl;
    this.lost = false;
    if (!gl) return;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });

    const program = this._link(VERT, FRAG);
    if (!program) {
      this.gl = null;
      return;
    }
    this.program = program;
    this.uRow0 = gl.getUniformLocation(program, 'uRow0');
    this.uRow1 = gl.getUniformLocation(program, 'uRow1');
    this.uViewport = gl.getUniformLocation(program, 'uViewport');
    this.uAtlas = gl.getUniformLocation(program, 'uAtlas');

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.instanceBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuf);
    const stride = FLOATS_PER_INSTANCE * 4;
    const attr = (loc, size, offsetFloats) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offsetFloats * 4);
      gl.vertexAttribDivisor(loc, 1);
    };
    attr(1, 4, 0);
    attr(2, 4, 4);
    attr(3, 1, 8);
    attr(4, 4, 9);
    gl.bindVertexArray(null);

    this.atlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ATLAS_SIZE, ATLAS_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    // Bilinear without mips, like a 2D-canvas drawImage at default smoothing quality.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Sprites remember their slot along with this; it changes whenever existing slots become
    // invalid (atlas reset) and differs between layers.
    this.generation = ++layerGeneration;
    this._nextSlot = 0;
    this._slotUv = new Float32Array(1024 * 4);
    // Shelf packing: rows of similar-height sprites, filled left to right.
    /** @type {{ y: number, h: number, x: number }[]} */
    this._shelves = [];
    this._shelfTop = 0;

    this._data = new Float32Array(FLOATS_PER_INSTANCE * 8192);
    this._count = 0;
    this._drawnThisFrame = false;
    this._row0 = new Float32Array(3);
    this._row1 = new Float32Array(3);
  }

  _link(vsSrc, fsSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[GlSpriteLayer] shader:', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn('[GlSpriteLayer] link:', gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  /** True when the layer can be used this frame. */
  get usable() {
    return !!this.gl && !this.lost && !this.gl.isContextLost();
  }

  /**
   * Start a batch. `transform` maps the caller's user space to target-canvas device pixels
   * (a 2D context's getTransform()). Every sprite in the batch uses `mode`, and the layer is
   * composited with the same operation, which is what makes batching exact.
   * @param {number} width - target canvas width in device pixels
   * @param {number} height
   * @param {DOMMatrix} transform
   * @param {'source-over'|'lighter'} [mode='source-over']
   */
  begin(width, height, transform, mode = 'source-over') {
    const gl = this.gl;
    if (this._run) {
      if (!this._sameTransform(transform)) {
        this._flushDraw();
        this._setTransform(transform);
      }
      this.setMode(mode);
      return;
    }
    this._mode = mode;
    this._additive = false;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this._width = width;
    this._height = height;
    this._setTransform(transform);
    this._count = 0;
    this._drawnThisFrame = false;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** True while a run is open (mode switches are free; see setMode). */
  get inRun() {
    return !!this._run;
  }

  /**
   * Switch the blend mode for the sprites that follow, inside a run. Costs nothing: the queue
   * keeps going and the whole run still composites once.
   * @param {'source-over'|'lighter'} mode
   */
  setMode(mode) {
    this._mode = mode;
    this._additive = !!this._run && mode === 'lighter';
  }

  _sameTransform(t) {
    const m = this._m;
    return !!m && m[0] === t.a && m[1] === t.b && m[2] === t.c && m[3] === t.d && m[4] === t.e && m[5] === t.f;
  }

  _setTransform(transform) {
    const m = this._m || (this._m = [0, 0, 0, 0, 0, 0]);
    m[0] = transform.a;
    m[1] = transform.b;
    m[2] = transform.c;
    m[3] = transform.d;
    m[4] = transform.e;
    m[5] = transform.f;
    this._row0[0] = transform.a;
    this._row0[1] = transform.c;
    this._row0[2] = transform.e;
    this._row1[0] = transform.b;
    this._row1[1] = transform.d;
    this._row1[2] = transform.f;
  }

  /**
   * Hold the layer open across several begin()/end() batches so they share one composite,
   * whatever their modes (see the header). closeRun() composites the rest. Anything drawn
   * with 2D in the middle of a run must call compositePending() first.
   * @param {CanvasRenderingContext2D} ctx
   */
  openRun(ctx) {
    this._run = false;
    this.begin(ctx.canvas.width, ctx.canvas.height, IDENTITY, 'source-over');
    this._runCtx = ctx;
    this._run = true;
  }

  closeRun(ctx) {
    this.compositePending(ctx);
    this._run = false;
    this._runCtx = null;
    this._additive = false;
  }

  /** Composite what's been drawn so far and clear the layer, keeping the current batch state. */
  compositePending(ctx) {
    this._flushDraw();
    if (!this._drawnThisFrame) return;
    this._composite(ctx, this._run ? 'source-over' : this._mode, 1, null);
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this._drawnThisFrame = false;
  }

  /**
   * Atlas slot for a baked sprite canvas (uploaded on first use). -1 if it can't fit the atlas.
   * @param {HTMLCanvasElement} sprite
   * @returns {number}
   */
  slotFor(sprite) {
    // Memoized on the canvas itself: hot loops call this per particle, and a property read
    // is several times cheaper than a WeakMap lookup.
    if (sprite._glSlotGen === this.generation) return sprite._glSlot;
    const w = sprite.width;
    const h = sprite.height;
    if (w === 0 || h === 0 || w + PAD > ATLAS_SIZE || h + PAD > ATLAS_SIZE) return -1;
    let pos = this._allocRect(w + PAD, h + PAD);
    if (!pos) {
      // Atlas full: draw what's queued with the current atlas, then start over.
      this._flushDraw();
      this.generation = ++layerGeneration;
      this._nextSlot = 0;
      this._shelves.length = 0;
      this._shelfTop = 0;
      pos = this._allocRect(w + PAD, h + PAD);
      if (!pos) return -1;
    }
    const slot = this._nextSlot++;
    if (slot * 4 + 4 > this._slotUv.length) {
      const next = new Float32Array(this._slotUv.length * 2);
      next.set(this._slotUv);
      this._slotUv = next;
    }
    const gl = this.gl;
    const x = pos.x;
    const y = pos.y;
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // Clear the rect (with its gap) so nothing from a previous atlas generation shows.
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w + PAD, h + PAD, gl.RGBA, gl.UNSIGNED_BYTE, this._zeros((w + PAD) * (h + PAD) * 4));
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, sprite);
    const uv = this._slotUv;
    uv[slot * 4] = x / ATLAS_SIZE;
    uv[slot * 4 + 1] = y / ATLAS_SIZE;
    uv[slot * 4 + 2] = (x + w) / ATLAS_SIZE;
    uv[slot * 4 + 3] = (y + h) / ATLAS_SIZE;
    sprite._glSlot = slot;
    sprite._glSlotGen = this.generation;
    return slot;
  }

  /** @returns {{ x: number, y: number }|null} */
  _allocRect(w, h) {
    const shelves = this._shelves;
    for (let i = 0; i < shelves.length; i++) {
      const s = shelves[i];
      if (s.h >= h && s.h <= h + 16 && s.x + w <= ATLAS_SIZE) {
        const x = s.x;
        s.x += w;
        return { x, y: s.y };
      }
    }
    if (this._shelfTop + h > ATLAS_SIZE) return null;
    const s = { y: this._shelfTop, h, x: w };
    this._shelfTop += h;
    shelves.push(s);
    return { x: 0, y: s.y };
  }

  _zeros(len) {
    if (!this._zeroBuf || this._zeroBuf.length < len) this._zeroBuf = new Uint8Array(len);
    return this._zeroBuf.length === len ? this._zeroBuf : this._zeroBuf.subarray(0, len);
  }

  /**
   * Queue one sprite, like ctx.drawImage(sprite, x, y, w, h) at globalAlpha = alpha.
   */
  push(slot, x, y, w, h, alpha) {
    this.pushRotated(slot, 0, 0, 1, 0, x, y, w, h, alpha);
  }

  /**
   * Queue one sprite, like ctx.translate(tx, ty); ctx.rotate(angle);
   * ctx.drawImage(sprite, x, y, w, h) at globalAlpha = alpha, with cos/sin of the angle.
   */
  pushRotated(slot, tx, ty, cos, sin, x, y, w, h, alpha) {
    if ((this._count + 1) * FLOATS_PER_INSTANCE > this._data.length) this._grow();
    const d = this._data;
    const uv = this._slotUv;
    let o = this._count * FLOATS_PER_INSTANCE;
    const u = slot * 4;
    d[o++] = tx;
    d[o++] = ty;
    d[o++] = cos;
    d[o++] = sin;
    d[o++] = x;
    d[o++] = y;
    d[o++] = w;
    d[o++] = h;
    d[o++] = this._additive ? -alpha : alpha;
    d[o++] = uv[u];
    d[o++] = uv[u + 1];
    d[o++] = uv[u + 2];
    d[o] = uv[u + 3];
    this._count++;
  }

  _grow() {
    const next = new Float32Array(this._data.length * 2);
    next.set(this._data);
    this._data = next;
  }

  _flushDraw() {
    const n = this._count;
    if (n === 0) return;
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this._data.subarray(0, n * FLOATS_PER_INSTANCE), gl.STREAM_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(this.uAtlas, 0);
    gl.uniform3fv(this.uRow0, this._row0);
    gl.uniform3fv(this.uRow1, this._row1);
    gl.uniform2f(this.uViewport, this._width, this._height);
    gl.enable(gl.BLEND);
    if (this._mode === 'lighter' && !this._run) gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
    this._count = 0;
    this._drawnThisFrame = true;
  }

  /**
   * Draw everything queued since begin() and composite it onto `ctx`. By default the whole
   * layer goes on with the batch mode at full alpha; `opts` can override the operation and
   * alpha, and limit the copy to device-pixel rects [x, y, w, h, ...].
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ mode?: string, alpha?: number, rects?: number[] }} [opts]
   */
  end(ctx, opts) {
    this._flushDraw();
    if (this._run || !this._drawnThisFrame) return;
    this._composite(ctx, opts?.mode || this._mode, opts?.alpha ?? 1, opts?.rects || null);
  }

  _composite(ctx, mode, alpha, rects) {
    const src = this.canvas;
    // Only these fields change; restoring them by hand is cheaper than save()/restore().
    const prevTransform = ctx.getTransform();
    const prevAlpha = ctx.globalAlpha;
    const prevOp = ctx.globalCompositeOperation;
    const prevSmoothing = ctx.imageSmoothingEnabled;
    const prevFilter = ctx.filter;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = mode;
    if (prevFilter !== 'none') ctx.filter = 'none';
    ctx.imageSmoothingEnabled = false;
    if (rects) {
      for (let i = 0; i + 3 < rects.length; i += 4) {
        const w = rects[i + 2];
        const h = rects[i + 3];
        if (w > 0 && h > 0) ctx.drawImage(src, rects[i], rects[i + 1], w, h, rects[i], rects[i + 1], w, h);
      }
    } else {
      ctx.drawImage(src, 0, 0);
    }
    ctx.setTransform(prevTransform);
    ctx.globalAlpha = prevAlpha;
    ctx.globalCompositeOperation = prevOp;
    ctx.imageSmoothingEnabled = prevSmoothing;
    if (prevFilter !== 'none') ctx.filter = prevFilter;
  }

  /**
   * Compile (once per key) a program that fills device-pixel rects with a custom fragment
   * shader. The shader receives `in vec2 vDevice` (pixel position, y down).
   * @param {string} key
   * @param {string} fragSrc
   * @returns {{ program: WebGLProgram, uniform: (name: string) => WebGLUniformLocation|null }|null}
   */
  rectProgram(key, fragSrc) {
    if (!this._rectPrograms) this._rectPrograms = new Map();
    let info = this._rectPrograms.get(key);
    if (info !== undefined) return info;
    const program = this._link(RECT_VERT, fragSrc);
    if (!program) {
      this._rectPrograms.set(key, null);
      return null;
    }
    const gl = this.gl;
    const locs = new Map();
    info = {
      program,
      uniform: (name) => {
        let loc = locs.get(name);
        if (loc === undefined) {
          loc = gl.getUniformLocation(program, name);
          locs.set(name, loc);
        }
        return loc;
      },
    };
    this._rectPrograms.set(key, info);
    return info;
  }

  /**
   * Fill device-pixel rects [x, y, w, h, ...] with a rectProgram, writing straight into the
   * layer (no blending). `setup(gl, info)` binds that program's uniforms and textures.
   */
  drawRects(info, rects, setup) {
    this._flushDraw();
    const gl = this.gl;
    if (!this._rectVao) {
      this._rectVao = gl.createVertexArray();
      this._rectBuf = gl.createBuffer();
      gl.bindVertexArray(this._rectVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._rectBuf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
    }
    const n = Math.floor(rects.length / 4);
    if (!this._rectVerts || this._rectVerts.length < n * 12) this._rectVerts = new Float32Array(n * 12);
    const v = this._rectVerts;
    let o = 0;
    for (let i = 0; i < n; i++) {
      const x0 = rects[i * 4];
      const y0 = rects[i * 4 + 1];
      const x1 = x0 + rects[i * 4 + 2];
      const y1 = y0 + rects[i * 4 + 3];
      v[o++] = x0; v[o++] = y0; v[o++] = x1; v[o++] = y0; v[o++] = x0; v[o++] = y1;
      v[o++] = x0; v[o++] = y1; v[o++] = x1; v[o++] = y0; v[o++] = x1; v[o++] = y1;
    }
    gl.useProgram(info.program);
    gl.uniform2f(info.uniform('uViewport'), this._width, this._height);
    setup(gl, info);
    gl.bindVertexArray(this._rectVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectBuf);
    gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, n * 12), gl.STREAM_DRAW);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6);
    gl.bindVertexArray(null);
    this._drawnThisFrame = true;
  }
}
