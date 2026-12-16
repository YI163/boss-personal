// Serialized by page.mjs and installed only in the selected candidate's frame.
// Keep rendered text in that frame. No clipboard, message RPC, storage or network.
export function installReader() {
  'use strict';
  if (location.origin !== 'https://www.zhipin.com' || !/^\/web\/frame\/c-resume\//.test(location.pathname)) return;
  const proto = window.CanvasRenderingContext2D?.prototype;
  if (!proto) return;
  const { fillText, clearRect, drawImage } = proto;
  let entries = new Map();
  let buffers = new WeakMap();

  function layer(canvas) {
    if (canvas.id === 'resume') return entries;
    if (!buffers.has(canvas)) buffers.set(canvas, new Map());
    return buffers.get(canvas);
  }

  function point(ctx, x, y) {
    const t = ctx.getTransform?.();
    const px = t ? t.a * x + t.c * y + t.e : x;
    const py = t ? t.b * x + t.d * y + t.f : y;
    const canvas = ctx.canvas;
    const rect = canvas.getBoundingClientRect?.();
    const scale = rect?.width && canvas.width ? rect.width / canvas.width : 1;
    let offset = rect?.top || 0;
    if (canvas.id === 'resume') {
      const frame = window.frameElement;
      const parent = frame?.closest('.resume-detail-wrap');
      if (parent) offset += frame.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop;
    }
    return { x: px * scale, y: py * scale + offset, scale };
  }

  function put(ctx, text, p, width) {
    const items = layer(ctx.canvas);
    if (items.size < 80000) items.set(Math.round(p.x * 2) + ':' + Math.round(p.y * 2), { text, x: p.x, y: p.y, width });
  }

  // Always let the page draw first. A measurement failure must not prevent rendering.
  proto.fillText = function (text, x, y, ...rest) {
    const result = Reflect.apply(fillText, this, [text, x, y, ...rest]);
    try {
      if (this.canvas && typeof text === 'string' && text && !text.includes('Boss-TraceID test')) {
        const p = point(this, x, y);
        put(this, text, p, (this.measureText?.(text)?.width ?? 0) * p.scale);
      }
    } catch { /* incomplete rendering is checked before review */ }
    return result;
  };

  proto.clearRect = function (x, y, w, h) {
    const result = Reflect.apply(clearRect, this, [x, y, w, h]);
    try {
      if (this.canvas && w > 0 && h > 0) {
        const a = point(this, x, y), b = point(this, x + w, y + h);
        const items = layer(this.canvas);
        for (const [key, v] of items)
          if (v.y >= a.y - 2 && v.y <= b.y + 2 && v.x >= a.x - 2 && v.x <= b.x + 2) items.delete(key);
      }
    } catch { /* keep the original canvas operation intact */ }
    return result;
  };

  if (typeof drawImage === 'function') proto.drawImage = function (image, ...args) {
    const result = Reflect.apply(drawImage, this, [image, ...args]);
    try {
      const source = buffers.get(image);
      if (!source?.size || image === this.canvas) return result;
      let sx = 0, sy = 0, sw = image.width, sh = image.height, dx, dy, dw = sw, dh = sh;
      if (args.length === 2) [dx, dy] = args;
      else if (args.length === 4) [dx, dy, dw, dh] = args;
      else if (args.length === 8) [sx, sy, sw, sh, dx, dy, dw, dh] = args;
      if (sw && sh && Number.isFinite(dx) && Number.isFinite(dy)) {
        for (const v of source.values()) {
          if (v.x < sx || v.x >= sx + sw || v.y < sy || v.y >= sy + sh) continue;
          const p = point(this, dx + (v.x - sx) * dw / sw, dy + (v.y - sy) * dh / sh);
          put(this, v.text, p, v.width * dw / sw * p.scale);
        }
      }
    } catch { /* skip unreadable layers */ }
    return result;
  };

  window.addEventListener('message', event => {
    if (event.origin === location.origin && event.source === window.parent && event.data?.type === 'SET_RESUME') {
      entries = new Map();
      buffers = new WeakMap();
    }
  });

  return function readRendered() {
    const rows = [];
    for (const item of [...entries.values()].sort((a, b) => a.y - b.y || a.x - b.x)) {
      let row = rows.at(-1);
      if (!row || Math.abs(row.y - item.y) > 2) {
        row = { y: item.y, items: [] };
        rows.push(row);
      }
      row.items.push(item);
    }
    // Only a standalone link to the platform's analytics can be ignored.
    // A resume expansion anywhere else must still block review.
    const analysisLink = /^查看全部\d+项分析[>＞›〉→❯]?$/u;
    const lines = rows.map(row => {
      let line = '', end = null;
      for (const item of row.items.sort((a, b) => a.x - b.x)) {
        if (end !== null && item.x - end > 5 && [...item.text].length > 1 &&
            line && !/[\s\u3400-\u9fff]$/.test(line) && !/^[\s\u3400-\u9fff]/.test(item.text)) line += ' ';
        line += item.text;
        end = item.x + item.width;
      }
      return line.trim();
    }).filter(line => !analysisLink.test(line.replace(/\s/g, '')));
    return {
      text: lines.map(line => line.replace(/查看全部|收起/g, '').trim()).filter(Boolean).join('\n'),
      collapsed: lines.some(line => line.includes('查看全部'))
    };
  };
}
