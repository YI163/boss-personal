(() => {
  if (window.__dshWasmPatched) return;
  window.__dshWasmPatched = true;

  if (window.top === window) {
    window.__dshFullDetail = null;
    window.__dshFullDetailSeenAt = null;
    window.addEventListener('message', (event) => {
      const data = event && event.data;
      if (data && data.type === 'DSH_FULL_DETAIL') {
        window.__dshFullDetail = data.data || null;
        window.__dshFullDetailSeenAt = Date.now();
      }
    });
  }

  const patchExports = (ex) => {
    if (!ex || typeof ex.get_export_geek_detail_info !== 'function') return ex;
    if (typeof ex.start === 'function' && !ex.__dshWrappedStart) {
      ex.__dshWrappedStart = true;
      const originalStart = ex.start;
      ex.start = function (...args) {
        try { window.__dshWasmModule = this; } catch (e) {}
        return originalStart.apply(this, args);
      };
    }
    if (!ex.__dshWrappedGet) {
      ex.__dshWrappedGet = true;
      const original = ex.get_export_geek_detail_info;
      ex.get_export_geek_detail_info = function (...args) {
        const result = original.apply(this, args);
        try {
          if (window.top !== window) {
            window.parent.postMessage({ type: 'DSH_FULL_DETAIL', data: result }, '*');
          }
        } catch (e) {}
        return result;
      };
    }
    return ex;
  };

  const wrapInstance = (instance) => {
    try {
      const ex = patchExports(instance && instance.exports);
      if (!ex) return instance;
      const proxy = new Proxy(instance, {
        get(target, prop, receiver) {
          if (prop === 'exports') return ex;
          return Reflect.get(target, prop, receiver);
        }
      });
      return proxy;
    } catch (e) {
      return instance;
    }
  };

  const patch = (original) => async function (...args) {
    const result = await original.apply(this, args);
    if (result && result.instance) {
      result.instance = wrapInstance(result.instance);
      return result;
    }
    return wrapInstance(result);
  };

  try { WebAssembly.instantiate = patch(WebAssembly.instantiate); } catch (e) {}
  try { WebAssembly.instantiateStreaming = patch(WebAssembly.instantiateStreaming); } catch (e) {}
})();
