(() => {
  if (window.__dshTextCapture) return;
  window.__dshTextCapture = [];
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
    try {
      window.__dshTextCapture.push({
        t: String(text),
        x: Number(x),
        y: Number(y),
        font: this.font,
        fill: String(this.fillStyle)
      });
    } catch (e) {}
    return orig.apply(this, arguments);
  };
})();
