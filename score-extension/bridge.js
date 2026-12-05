/* Relays a read request from the background worker to capture-v3.js inside the c-resume frame. */
(() => {
  'use strict';
  if (!/\/web\/frame\/c-resume\//.test(location.pathname)) return;

  const waiting = new Map();

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== window) return;
    const data = event.data;
    if (!data || data.type !== 'BOSS_COPY_RENDERED_RESULT') return;
    const callback = waiting.get(data.id);
    if (!callback) return;
    waiting.delete(data.id);
    callback({
      text: typeof data.text === 'string' ? data.text : '',
      collapsed: !!data.collapsed
    });
  });

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message?.type !== 'BOSS_SCORE_FRAME_READ') return;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      waiting.delete(id);
      reply({ text: '', collapsed: false });
    }, 1200);
    waiting.set(id, (result) => {
      clearTimeout(timer);
      reply(result);
    });
    window.postMessage({ type: 'BOSS_COPY_RENDERED_READ', id }, location.origin);
    return true;
  });
})();
