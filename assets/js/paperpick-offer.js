// A public, short-lived offer. Never send identity or referral data for this check.
(() => {
  const hint = document.querySelector('[data-paperpick-offer]');
  const card = hint?.closest('a');
  if (!card) return;
  const url = new URL('/campus-offer.json', card.href);
  let timer, pending;

  function hide() {
    hint.hidden = true;
    if (card.getAttribute('aria-describedby') === hint.id) card.removeAttribute('aria-describedby');
  }

  function stop() {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
    hide();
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
      if (!response.ok) return;
      const { active, newDays, validFor } = await response.json();
      if (request !== pending || request.signal.aborted || active !== true ||
          !Number.isInteger(newDays) || newDays < 1 || newDays > 365 ||
          !Number.isFinite(validFor) || validFor <= 0) return;
      delay = Math.min(delay, validFor * 1000) - (performance.now() - start);
      if (delay <= 0) { delay = 1000; return; }
      hint.textContent = hint.dataset.paperpickOffer.replace('{days}', String(newDays));
      hint.hidden = false;
      if (card.hasAttribute('aria-label')) card.setAttribute('aria-describedby', hint.id);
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
