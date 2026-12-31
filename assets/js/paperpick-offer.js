// A public, short-lived offer. Never send identity or referral data for this check.
(() => {
  const hint = document.querySelector('[data-paperpick-offer]');
  const card = hint?.closest('a');
  if (!card) return;
  // The .app landing page can redirect by region. Fetch the public JSON directly.
  const url = 'https://paperpick.cn/campus-offer.json';
  let timer, pending;

  function setOffer(message = '') {
    hint.hidden = !message;
    hint.textContent = message;
    if (!hint.id || !card.hasAttribute('aria-label')) return;
    const ids = new Set(card.getAttribute('aria-describedby')?.match(/\S+/g));
    if (message) ids.add(hint.id);
    else ids.delete(hint.id);
    if (ids.size) card.setAttribute('aria-describedby', [...ids].join(' '));
    else card.removeAttribute('aria-describedby');
  }

  function stop() {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
    setOffer();
  }

  async function refresh() {
    stop();
    if (document.hidden) return;
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 4000);
    const start = performance.now();
    let delay = 300000;
    try {
      const response = await fetch(url, {
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        redirect: 'error', signal: request.signal
      });
      if (!response.ok || response.redirected) return;
      const { active, newDays, validFor } = await response.json();
      if (request !== pending || request.signal.aborted || document.hidden || active !== true ||
          !Number.isInteger(newDays) || newDays < 1 || newDays > 365 ||
          !Number.isFinite(validFor) || validFor <= 0) return;
      delay = Math.min(delay, validFor * 1000) - (performance.now() - start);
      if (delay <= 0) { delay = 1000; return; }
      let template = hint.dataset.paperpickOffer;
      if (newDays === 1) template = template.replace('{days} days', '{days} day');
      setOffer(template.replace('{days}', String(newDays)));
    } catch {
      // The card works without the optional offer.
    } finally {
      clearTimeout(timeout);
      if (request === pending && !document.hidden) timer = setTimeout(refresh, delay);
    }
  }

  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  refresh();
})();
