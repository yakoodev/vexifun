(function () {
  const items = document.querySelectorAll('[data-animate]');
  if (items.length) {
    if (!('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('is-visible'));
    } else {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
      items.forEach((item) => observer.observe(item));
    }
  }

  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDesktop = () => window.matchMedia('(min-width: 901px)').matches;
  const premiumScrollEnabled = () => (
    document.body.dataset.premiumScroll === '1' &&
    !document.body.classList.contains('is-preview') &&
    isDesktop() &&
    !prefersReducedMotion()
  );

  const hero = document.getElementById('hero');
  const links = document.getElementById('links');
  let scrollAnimating = false;

  function easeOutQuart(t) {
    return 1 - Math.pow(1 - t, 4);
  }

  function smoothScrollTo(target, duration) {
    if (!target) return;
    const start = window.scrollY || document.documentElement.scrollTop || 0;
    const rect = target.getBoundingClientRect();
    const destination = Math.max(0, start + rect.top - 8);
    const distance = destination - start;
    const startedAt = performance.now();
    if (Math.abs(distance) < 2) return;
    scrollAnimating = true;
    function frame(now) {
      const progress = Math.min(1, (now - startedAt) / duration);
      window.scrollTo(0, start + distance * easeOutQuart(progress));
      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        scrollAnimating = false;
      }
    }
    requestAnimationFrame(frame);
  }

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (event) => {
      const id = anchor.getAttribute('href');
      if (!id || id === '#') return;
      const target = document.querySelector(id);
      if (!target) return;
      event.preventDefault();
      smoothScrollTo(target, premiumScrollEnabled() ? 240 : 300);
      history.replaceState(null, '', id);
    });
  });

  function inHeroZone() {
    if (!hero || !links) return false;
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    return y < Math.max(260, hero.offsetHeight * 0.72);
  }

  window.addEventListener('wheel', (event) => {
    if (!premiumScrollEnabled() || scrollAnimating || !links || !inHeroZone()) return;
    if (event.deltaY <= 8) return;
    event.preventDefault();
    smoothScrollTo(links, 240);
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (!premiumScrollEnabled() || scrollAnimating || !links || !inHeroZone()) return;
    const keys = ['ArrowDown', 'PageDown', ' '];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    smoothScrollTo(links, 240);
  });

  const magnets = document.querySelectorAll('.magnet');
  magnets.forEach((el) => {
    el.addEventListener('pointermove', (event) => {
      if (prefersReducedMotion()) return;
      const rect = el.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width - 0.5) * 8;
      const y = ((event.clientY - rect.top) / rect.height - 0.5) * 8;
      el.style.transform = `translate(${x}px, ${y}px)`;
    });
    el.addEventListener('pointerleave', () => {
      el.style.transform = '';
    });
  });

  const autoHref = document.body.dataset.autoOpenHref;
  if (autoHref && !document.body.classList.contains('is-preview')) {
    const delay = Math.max(0, Math.min(5000, Number(document.body.dataset.autoOpenDelay || 380)));
    const newTab = document.body.dataset.autoOpenNewTab === '1';
    const toast = document.querySelector('[data-auto-open-toast]');
    let cancelled = false;
    const cancelAutoOpen = () => {
      cancelled = true;
      if (toast) toast.classList.add('is-paused');
    };
    document.querySelectorAll('a, button').forEach((el) => {
      el.addEventListener('click', cancelAutoOpen, { once: true });
    });
    window.setTimeout(() => {
      if (cancelled) return;
      if (toast) toast.classList.add('is-opening');
      if (newTab) {
        const opened = window.open(autoHref, '_blank', 'noopener,noreferrer');
        if (!opened) window.location.href = autoHref;
      } else {
        window.location.href = autoHref;
      }
    }, delay);
  }

})();
