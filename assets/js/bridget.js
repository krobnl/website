(function () {
  var THRESHOLDS = [
    { threshold: 20, trailLength: 20 },
    { threshold: 40, trailLength: 10 },
    { threshold: 80, trailLength: 5 },
    { threshold: 140, trailLength: 5 },
    { threshold: 200, trailLength: 5 }
  ];
  var THRESHOLD_STORAGE_KEY = 'thresholdsIndex';
  var PRELOAD_AHEAD = 5;

  function pad4(num) {
    return String(Math.max(0, num)).padStart(4, '0');
  }

  function capitalizeFirst(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function readGalleryData() {
    var scriptEl = document.getElementById('bridget-gallery-data');
    if (!scriptEl) return [];
    try {
      var parsed = JSON.parse(scriptEl.textContent || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function wrapIndex(next, length) {
    return ((next % length) + length) % length;
  }

  function getRandomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function getEdgeSpacingPx() {
    var raw = getComputedStyle(document.documentElement).getPropertyValue('--space-standard').trim();
    if (!raw) return 10;
    if (raw.endsWith('rem')) {
      var rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      return (parseFloat(raw) || 0.625) * rootSize;
    }
    var px = parseFloat(raw);
    return Number.isFinite(px) ? px : 10;
  }

  var container = document.querySelector('.container');
  if (!container) return;

  /* =========================================================
   * SYNC DYNAMIC NAV HEIGHT
   * ========================================================= */
  (function syncNavHeight() {
    var navEl = document.querySelector('nav');
    if (!navEl) return;

    var lastNavH = 0;
    var update = function () {
      document.documentElement.style.removeProperty('--nav-height');
      var h = Math.ceil(navEl.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--nav-height', h + 'px');
        if (h !== lastNavH) {
          lastNavH = h;
          window.dispatchEvent(new CustomEvent('bridget:navresize', { detail: { height: h } }));
        }
      }
    };

    update();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(update);
    }
    var logoImg = navEl.querySelector('.navArtist img');
    if (logoImg && !logoImg.complete) {
      logoImg.addEventListener('load', update, { once: true });
    }
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('bridget:layoutchange', update);
  })();

  /* =========================================================
   * SUBMENUS (Desktop Inline Horizontal / Mobile Dropdown)
   * ========================================================= */
  (function initSubmenus() {
    var navEl = document.querySelector('nav');
    if (!navEl) return;

    var parentItems = Array.from(navEl.querySelectorAll('.menu-item.has-children'));
    if (!parentItems.length) return;

    function isDesktopLayout() {
      return document.documentElement.dataset.layout === 'desktop';
    }

    function isActiveBranch(item) {
      return Boolean(item.querySelector('.current, .current-parent'));
    }

    function alignSubmenu(item) {
      if (isDesktopLayout()) return;
      var sub = item.querySelector(':scope > .submenu');
      if (!sub) return;
      sub.classList.remove('align-right');
      var rect = sub.getBoundingClientRect();
      if (rect.right > window.innerWidth - 8) {
        sub.classList.add('align-right');
      }
    }

    function syncActiveSubmenus() {
      var desktop = isDesktopLayout();
      parentItems.forEach(function (item) {
        var btn = item.querySelector(':scope > .submenu-toggle, :scope > .menu-label');
        if (desktop && isActiveBranch(item) && !item.classList.contains('is-collapsed')) {
          item.classList.add('is-open');
          if (btn) btn.setAttribute('aria-expanded', 'true');
        } else if (!desktop) {
          item.classList.remove('is-open');
          if (btn) btn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    function closeAllSubmenus(exceptItem) {
      var desktop = isDesktopLayout();
      parentItems.forEach(function (item) {
        if (exceptItem && item.contains(exceptItem)) return;
        if (desktop && isActiveBranch(item) && !item.classList.contains('is-collapsed')) {
          return;
        }
        var wasOpen = item.classList.contains('is-open');
        item.classList.remove('is-open');
        var btn = item.querySelector(':scope > .submenu-toggle, :scope > .menu-label');
        if (btn) {
          btn.setAttribute('aria-expanded', 'false');
          if (wasOpen && document.activeElement === btn) {
            btn.blur();
          }
        }
      });
    }

    syncActiveSubmenus();
    window.addEventListener('bridget:layoutchange', syncActiveSubmenus);

    parentItems.forEach(function (item) {
      var btn = item.querySelector(':scope > .submenu-toggle, :scope > .menu-label');
      var link = item.querySelector(':scope > a');

      if (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          var willOpen = !item.classList.contains('is-open');
          closeAllSubmenus(item);
          if (isDesktopLayout() && isActiveBranch(item)) {
            item.classList.toggle('is-collapsed', !willOpen);
          }
          item.classList.toggle('is-open', willOpen);
          btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
          if (willOpen) {
            alignSubmenu(item);
          } else {
            btn.blur();
          }
        });
      }

      if (link) {
        link.addEventListener('click', function (e) {
          if (isDesktopLayout()) return;
          if (!item.classList.contains('is-open')) {
            e.preventDefault();
            e.stopPropagation();
            closeAllSubmenus(item);
            item.classList.add('is-open');
            if (btn) btn.setAttribute('aria-expanded', 'true');
            alignSubmenu(item);
          }
        });
      }

      item.addEventListener('mouseenter', function () {
        alignSubmenu(item);
      });
    });

    document.addEventListener('click', function (e) {
      if (!navEl.contains(e.target)) {
        closeAllSubmenus(null);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeAllSubmenus(null);
      }
    });
  })();

  /* =========================================================
   * MOBILE HAMBURGER MENU
   * ========================================================= */
  var closeMobileMenu = function () {};
  (function initMobileMenu() {
    var navEl = document.querySelector('nav');
    var toggle = navEl && navEl.querySelector('.navToggle');
    var linksEl = navEl && navEl.querySelector('.links');
    if (!navEl || !toggle) return;

    function setOpen(open) {
      navEl.classList.toggle('is-menu-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    closeMobileMenu = function () {
      if (navEl.classList.contains('is-menu-open')) {
        setOpen(false);
      }
    };

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!navEl.classList.contains('is-menu-open'));
    });

    if (linksEl) {
      linksEl.addEventListener('click', function (e) {
        if (!e.defaultPrevented && e.target.closest('a')) {
          setOpen(false);
        }
      });
    }

    document.addEventListener('click', function (e) {
      if (navEl.classList.contains('is-menu-open') && !navEl.contains(e.target)) {
        setOpen(false);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && navEl.classList.contains('is-menu-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    window.addEventListener('bridget:layoutchange', function (e) {
      if (e.detail && e.detail.layout === 'desktop') {
        setOpen(false);
      }
    });
  })();

  /* =========================================================
   * GALLERY STATE & NAV CONTROLS
   * ========================================================= */
  var hideThreshold = container.dataset.hideThreshold === 'true';
  var hideCounter = container.dataset.hideCounter === 'true';
  var showCaptions = container.dataset.showCaptions === 'true';
  var showFirstOnLoad = container.dataset.showFirst === 'true';
  var galleryMode = container.dataset.galleryMode === 'stack' ? 'stack' : 'trail';

  var trailScale = parseFloat(container.dataset.trailScale || '0.6');
  if (!Number.isFinite(trailScale) || trailScale < 0.2 || trailScale > 1) {
    trailScale = 0.6;
  }

  var defaultThresholdVal = parseInt(container.dataset.defaultThreshold || '80', 10);
  var defaultThresholdIndex = THRESHOLDS.findIndex(function (t) {
    return t.threshold === defaultThresholdVal;
  });
  if (defaultThresholdIndex === -1) defaultThresholdIndex = 2;

  function getInitialThresholdIndex() {
    if (hideThreshold) return defaultThresholdIndex;
    try {
      var stored = sessionStorage.getItem(THRESHOLD_STORAGE_KEY);
      if (stored !== null) {
        var idx = parseInt(stored, 10);
        if (idx >= 0 && idx < THRESHOLDS.length) return idx;
      }
    } catch (_) {}
    return defaultThresholdIndex;
  }

  var images = readGalleryData();
  var length = images.length;
  var labels = {
    prev: container.dataset.prev || 'Prev',
    close: container.dataset.close || 'Close',
    next: container.dataset.next || 'Next',
    loading: container.dataset.loading || 'Loading...'
  };

  var thresholdIndex = getInitialThresholdIndex();
  var thresholdDiv = document.querySelector('.threshold');
  var indexDiv = document.querySelector('.index');
  var thresholdNums = thresholdDiv ? Array.from(thresholdDiv.querySelectorAll('.num')) : [];
  var indexNums = indexDiv ? Array.from(indexDiv.querySelectorAll('.num')) : [];
  var decBtn = thresholdDiv ? thresholdDiv.querySelector('.dec') : null;
  var incBtn = thresholdDiv ? thresholdDiv.querySelector('.inc') : null;

  function renderThreshold() {
    if (!thresholdNums.length) return;
    var val = pad4(THRESHOLDS[thresholdIndex].threshold);
    thresholdNums.forEach(function (el, i) {
      el.textContent = val[i];
    });
  }

  function renderNavIndex(currentIdx) {
    if (!indexNums.length) return;
    var currentStr = pad4(currentIdx >= 0 ? currentIdx + 1 : 0);
    var totalStr = pad4(length);
    indexNums.forEach(function (el, i) {
      el.textContent = i < 4 ? currentStr[i] : totalStr[i - 4];
    });
  }

  function updateThreshold(stride) {
    if (hideThreshold) return;
    var next = thresholdIndex + stride;
    if (next < 0 || next >= THRESHOLDS.length) return;
    thresholdIndex = next;
    try {
      sessionStorage.setItem(THRESHOLD_STORAGE_KEY, String(thresholdIndex));
    } catch (_) {}
    renderThreshold();
  }

  renderThreshold();
  renderNavIndex(-1);

  if (decBtn && incBtn && !hideThreshold) {
    decBtn.disabled = false;
    incBtn.disabled = false;
    decBtn.addEventListener('click', function () {
      updateThreshold(-1);
    });
    incBtn.addEventListener('click', function () {
      updateThreshold(1);
    });
  }

  if (length === 0) return;
  container.classList.add('has-gallery');
  if (galleryMode === 'stack') {
    container.classList.add('is-stack');
  }

  var activeCleanup = null;

  function buildStackGallery(signal, onOpenIndex) {
    var stackEl = document.createElement('div');
    stackEl.className = 'stackGallery';

    var stackBtns = [];
    var stackImgs = [];

    images.forEach(function (ij, idx) {
      var item = document.createElement('figure');
      item.className = 'stackItem';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', ij.alt ? 'View ' + ij.alt : 'View image ' + (idx + 1));

      var img = document.createElement('img');
      img.draggable = false;
      img.height = ij.loImgH;
      img.width = ij.loImgW;
      img.loading = idx === 0 ? 'eager' : 'lazy';
      img.alt = ij.alt || '';
      if (idx < PRELOAD_AHEAD) {
        img.src = ij.loUrl;
      }

      btn.appendChild(img);
      item.appendChild(btn);

      if (showCaptions && ij.caption) {
        var cap = document.createElement('figcaption');
        cap.className = 'stackCaption';
        cap.textContent = ij.caption;
        item.appendChild(cap);
      }

      stackEl.appendChild(item);
      stackBtns.push(btn);
      stackImgs.push(img);

      btn.addEventListener(
        'click',
        function () {
          onOpenIndex(idx, btn);
        },
        { signal: signal }
      );
    });

    var io = null;
    if ('IntersectionObserver' in window) {
      var imgMap = new Map();
      io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            var idx = imgMap.get(entry.target);
            if (idx === undefined) return;
            if (!entry.target.getAttribute('src')) {
              entry.target.src = images[idx].loUrl;
            }
            var ahead = idx + PRELOAD_AHEAD;
            if (ahead < stackImgs.length && !stackImgs[ahead].getAttribute('src')) {
              stackImgs[ahead].src = images[ahead].loUrl;
            }
            renderNavIndex(idx);
          });
        },
        { threshold: 0.35 }
      );
      stackImgs.forEach(function (img, idx) {
        imgMap.set(img, idx);
        io.observe(img);
      });
    } else {
      stackImgs.forEach(function (img, idx) {
        img.src = images[idx].loUrl;
      });
    }

    container.appendChild(stackEl);
    renderNavIndex(0);

    return {
      el: stackEl,
      buttons: stackBtns,
      destroy: function () {
        if (io) io.disconnect();
        stackEl.remove();
      }
    };
  }

  /* =========================================================
   * DESKTOP MODE (Trail OR Stack + Fullscreen Lightbox)
   * ========================================================= */
  function initDesktop() {
    var controller = new AbortController();
    var signal = controller.signal;
    var isStack = galleryMode === 'stack';

    var stage = document.createElement('div');
    stage.className = 'stage';
    if (!isStack) {
      stage.setAttribute('tabindex', '0');
      stage.setAttribute('role', 'button');
      stage.setAttribute('aria-label', 'Open gallery viewer');
    }

    var imgEls = images.map(function (ij, i) {
      var img = document.createElement('img');
      img.draggable = false;
      img.height = ij.loImgH;
      img.width = ij.loImgW;
      img.alt = ij.alt || '';
      img.dataset.loUrl = ij.loUrl;
      img.dataset.hiUrl = ij.hiUrl;
      img.style.opacity = '0';
      img.style.transform = 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(' + trailScale + ')';
      if (!isStack && i < PRELOAD_AHEAD) {
        img.src = ij.loUrl;
      }
      stage.appendChild(img);
      return img;
    });

    var stageCaption = null;
    if (showCaptions) {
      stageCaption = document.createElement('div');
      stageCaption.className = 'stageCaption';
      stageCaption.setAttribute('aria-live', 'polite');
    }

    var cursor = document.createElement('div');
    cursor.className = 'cursor';
    var cursorInner = document.createElement('div');
    cursorInner.className = 'cursorInner';
    cursor.appendChild(cursorInner);

    var navOverlay = document.createElement('div');
    navOverlay.className = 'navOverlay';
    var navItems = [
      { action: 'prev', text: labels.prev },
      { action: 'close', text: labels.close },
      { action: 'next', text: labels.next }
    ];
    var overlayZones = navItems.map(function (item) {
      var zone = document.createElement('div');
      zone.className = 'overlay';
      zone.tabIndex = -1;
      zone.setAttribute('role', 'button');
      zone.setAttribute('aria-label', item.text);
      zone.dataset.action = item.action;
      zone.dataset.text = item.text;
      navOverlay.appendChild(zone);
      return zone;
    });

    container.appendChild(stage);
    if (stageCaption) container.appendChild(stageCaption);
    container.appendChild(cursor);
    container.appendChild(navOverlay);

    var last = { x: 0, y: 0 };
    var cordHist = [];
    var currentIndex = -1;
    var isOpen = false;
    var isAnimating = false;
    var isLoading = false;
    var pendingBackClose = false;
    var activeHistoryId = null;
    var historyCounter = 0;
    var hoverText = labels.close;
    var hiLoadToken = 0;

    function fitDesktopImage(img, ij, expanded) {
      var rect = stage.getBoundingClientRect();
      var pad = expanded ? getEdgeSpacingPx() : 0;
      var availW = Math.max(1, rect.width - 2 * pad);
      var availH = Math.max(1, rect.height - 2 * pad);
      var imgRatio = (ij.hiImgW || 1600) / (ij.hiImgH || 1200);
      var boxRatio = availW / availH;

      if (imgRatio >= boxRatio) {
        img.style.width = availW + 'px';
        img.style.height = 'auto';
      } else {
        img.style.width = 'auto';
        img.style.height = availH + 'px';
      }
    }

    function fitAllDesktopImages() {
      imgEls.forEach(function (img, idx) {
        fitDesktopImage(img, images[idx], isOpen && idx === currentIndex);
      });
    }

    fitAllDesktopImages();
    window.addEventListener('resize', fitAllDesktopImages, { passive: true, signal: signal });
    window.addEventListener(
      'bridget:navresize',
      function () {
        fitAllDesktopImages();
        if (!isOpen && !isAnimating) {
          renderTrail();
        }
      },
      { signal: signal }
    );

    function syncCaption() {
      if (!stageCaption) return;
      var cap = isOpen && currentIndex >= 0 ? images[currentIndex].caption : '';
      stageCaption.textContent = cap || '';
      stageCaption.classList.toggle('active', Boolean(isOpen && !isAnimating && cap));
    }

    function syncCursor() {
      var active = isOpen && !isAnimating;
      cursor.classList.toggle('active', active);
      navOverlay.classList.toggle('active', active);
      cursorInner.textContent = isLoading ? labels.loading : hoverText;
      syncCaption();
    }

    function preloadAhead(idx) {
      var target = idx + PRELOAD_AHEAD;
      if (target < imgEls.length && !imgEls[target].getAttribute('src')) {
        imgEls[target].src = imgEls[target].dataset.loUrl;
      }
    }

    function revealTrailImg(img, idx) {
      preloadAhead(idx);
      if (img.complete && img.naturalWidth > 0) {
        img.style.opacity = '1';
        return;
      }
      if (!img.getAttribute('src')) {
        img.src = img.dataset.loUrl;
      }
      var onDone = function () {
        if (!isOpen) img.style.opacity = '1';
      };
      img.addEventListener('load', onDone, { once: true, signal: signal });
      img.addEventListener('error', onDone, { once: true, signal: signal });
    }

    function getStageCenterOffset(x, y) {
      var rect = stage.getBoundingClientRect();
      return {
        tx: x - (rect.left + rect.width / 2),
        ty: y - (rect.top + rect.height / 2)
      };
    }

    function seedInitialPhoto() {
      if (length <= 0) return;
      var rect = stage.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      currentIndex = 0;
      cordHist = [{ i: 0, x: cx, y: cy }];
      renderNavIndex(0);
      renderTrail();
    }

    function renderTrail() {
      if (isStack) return;
      var trailLen = THRESHOLDS[thresholdIndex].trailLength;
      var visibleSlice = cordHist.slice(-trailLen);
      var visibleMap = new Map();

      visibleSlice.forEach(function (entry, rank) {
        visibleMap.set(entry.i, { entry: entry, rank: rank });
      });

      imgEls.forEach(function (img, idx) {
        var info = visibleMap.get(idx);
        if (!info) {
          img.style.opacity = '0';
          img.style.zIndex = '0';
          return;
        }
        var offset = getStageCenterOffset(info.entry.x, info.entry.y);
        img.style.transform =
          'translate3d(-50%, -50%, 0) translate3d(' +
          offset.tx +
          'px, ' +
          offset.ty +
          'px, 0) scale(' +
          trailScale +
          ')';
        img.style.zIndex = String(10 + info.rank);
        revealTrailImg(img, idx);
      });
    }

    if (!isStack && showFirstOnLoad && length > 0) {
      seedInitialPhoto();
    }

    function loadHighResForIndex(idx) {
      var img = imgEls[idx];
      var ij = images[idx];
      if (!img || !ij) return;

      var token = ++hiLoadToken;
      if (img.getAttribute('src') === ij.hiUrl && img.complete && img.naturalWidth > 0) {
        isLoading = false;
        syncCursor();
        return;
      }

      if (!img.getAttribute('src')) {
        img.src = ij.loUrl;
      }

      isLoading = true;
      syncCursor();

      var loader = new Image();
      loader.src = ij.hiUrl;
      var done = function (success) {
        if (token !== hiLoadToken) return;
        if (success) {
          img.src = ij.hiUrl;
        }
        isLoading = false;
        syncCursor();
      };

      if (typeof loader.decode === 'function') {
        loader.decode().then(function () { done(true); }, function () { done(false); });
      } else {
        loader.onload = function () { done(true); };
        loader.onerror = function () { done(false); };
      }
    }

    function openStage(forcedIndex) {
      if (typeof forcedIndex === 'number') {
        currentIndex = forcedIndex;
        renderNavIndex(currentIndex);
      } else if (currentIndex < 0 && length > 0) {
        seedInitialPhoto();
      }
      if (isOpen || isAnimating || currentIndex < 0) return;

      isOpen = true;
      isAnimating = true;
      pendingBackClose = false;
      activeHistoryId = ++historyCounter;
      try {
        history.pushState({ bridgetLightboxId: activeHistoryId }, '', window.location.href);
      } catch (_) {
        activeHistoryId = null;
      }

      stage.classList.add('is-open');
      syncCursor();

      var activeImg = imgEls[currentIndex];
      var fromTransform = isStack
        ? 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(0.95)'
        : activeImg.style.transform ||
          'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(' + trailScale + ')';

      imgEls.forEach(function (img, idx) {
        if (idx !== currentIndex) {
          img.style.opacity = '0';
          img.style.zIndex = '0';
        }
      });

      activeImg.classList.add('is-expanded');
      fitDesktopImage(activeImg, images[currentIndex], true);
      activeImg.style.zIndex = '50';
      activeImg.style.opacity = '1';
      activeImg.style.transform = 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(1)';

      loadHighResForIndex(currentIndex);

      var finishOpen = function () {
        isAnimating = false;
        if (pendingBackClose) {
          pendingBackClose = false;
          closeStage(true);
          return;
        }
        syncCursor();
      };

      var duration = prefersReducedMotion() ? 0 : isStack ? 260 : 420;
      if (duration > 0 && typeof activeImg.animate === 'function') {
        var keyframes = isStack
          ? [
              { opacity: 0, transform: fromTransform },
              { opacity: 1, transform: 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(1)' }
            ]
          : [
              { transform: fromTransform },
              { transform: 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(1)' }
            ];
        var anim = activeImg.animate(keyframes, {
          duration: duration,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
        });
        anim.onfinish = finishOpen;
      } else {
        finishOpen();
      }
    }

    function closeStage(fromPopState) {
      if (!isOpen || isAnimating) return;
      isAnimating = true;
      isOpen = false;
      pendingBackClose = false;

      if (!fromPopState && activeHistoryId !== null) {
        activeHistoryId = null;
        try {
          history.back();
        } catch (_) {}
      } else {
        activeHistoryId = null;
      }

      stage.classList.remove('is-open');
      isLoading = false;
      hiLoadToken++;
      syncCursor();

      var activeImg = imgEls[currentIndex];
      var targetTransform;

      if (isStack) {
        targetTransform = 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(0.95)';
      } else {
        var lastEntry = null;
        for (var k = cordHist.length - 1; k >= 0; k--) {
          if (cordHist[k].i === currentIndex) {
            lastEntry = cordHist[k];
            break;
          }
        }
        var offset = lastEntry
          ? getStageCenterOffset(lastEntry.x, lastEntry.y)
          : { tx: 0, ty: 0 };
        targetTransform =
          'translate3d(-50%, -50%, 0) translate3d(' +
          offset.tx +
          'px, ' +
          offset.ty +
          'px, 0) scale(' +
          trailScale +
          ')';
      }

      var finish = function () {
        activeImg.classList.remove('is-expanded');
        fitDesktopImage(activeImg, images[currentIndex], false);
        activeImg.style.transform = targetTransform;
        if (isStack) {
          activeImg.style.opacity = '0';
          activeImg.style.zIndex = '0';
        }
        isAnimating = false;
        renderTrail();
      };

      var duration = prefersReducedMotion() ? 0 : isStack ? 220 : 350;
      if (duration > 0 && typeof activeImg.animate === 'function') {
        var keyframes = isStack
          ? [
              { opacity: 1, transform: 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(1)' },
              { opacity: 0, transform: targetTransform }
            ]
          : [
              { transform: 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(1)' },
              { transform: targetTransform }
            ];
        var anim = activeImg.animate(keyframes, {
          duration: duration,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
        });
        anim.onfinish = finish;
      } else {
        finish();
      }
    }

    function stepStage(direction) {
      if (!isOpen || isAnimating) return;
      var prevIdx = currentIndex;
      currentIndex = wrapIndex(currentIndex + (direction === 'next' ? 1 : -1), length);
      renderNavIndex(currentIndex);

      if (prevIdx !== currentIndex && imgEls[prevIdx]) {
        imgEls[prevIdx].style.opacity = '0';
        imgEls[prevIdx].style.zIndex = '0';
        imgEls[prevIdx].classList.remove('is-expanded');
        fitDesktopImage(imgEls[prevIdx], images[prevIdx], false);
      }

      var nextImg = imgEls[currentIndex];
      nextImg.classList.add('is-expanded');
      fitDesktopImage(nextImg, images[currentIndex], true);
      nextImg.style.transform = 'translate3d(-50%, -50%, 0) translate3d(0px, 0px, 0) scale(1)';
      nextImg.style.zIndex = '50';
      nextImg.style.opacity = '1';

      preloadAhead(currentIndex);
      loadHighResForIndex(currentIndex);
      syncCursor();
    }

    var stackController = null;
    if (isStack) {
      stackController = buildStackGallery(signal, function (idx) {
        openStage(idx);
      });
      window.addEventListener(
        'mousemove',
        function (e) {
          cursor.style.transform = 'translate3d(' + e.clientX + 'px, ' + e.clientY + 'px, 0)';
        },
        { passive: true, signal: signal }
      );
    } else {
      window.addEventListener(
        'mousemove',
        function (e) {
          cursor.style.transform = 'translate3d(' + e.clientX + 'px, ' + e.clientY + 'px, 0)';
          if (isOpen || isAnimating) return;

          var dist = Math.hypot(e.clientX - last.x, e.clientY - last.y);
          if (dist > THRESHOLDS[thresholdIndex].threshold) {
            currentIndex = wrapIndex(currentIndex + 1, length);
            last = { x: e.clientX, y: e.clientY };
            cordHist.push({ i: currentIndex, x: e.clientX, y: e.clientY });
            if (cordHist.length > length) {
              cordHist = cordHist.slice(-length);
            }
            renderNavIndex(currentIndex);
            renderTrail();
          }
        },
        { passive: true, signal: signal }
      );

      stage.addEventListener(
        'click',
        function () {
          openStage();
        },
        { signal: signal }
      );

      stage.addEventListener(
        'keydown',
        function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openStage();
          }
        },
        { signal: signal }
      );
    }

    var lastWheelTime = 0;
    navOverlay.addEventListener(
      'wheel',
      function (e) {
        if (!isOpen || isAnimating) return;
        var delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(delta) < 20) return;
        e.preventDefault();
        var now = Date.now();
        if (now - lastWheelTime < 300) return;
        lastWheelTime = now;
        stepStage(delta > 0 ? 'next' : 'prev');
      },
      { passive: false, signal: signal }
    );

    overlayZones.forEach(function (zone) {
      zone.addEventListener(
        'mouseenter',
        function () {
          hoverText = zone.dataset.text || '';
          syncCursor();
        },
        { signal: signal }
      );
      zone.addEventListener(
        'click',
        function () {
          var action = zone.dataset.action;
          if (action === 'close') closeStage(false);
          else stepStage(action);
        },
        { signal: signal }
      );
    });

    window.addEventListener(
      'keydown',
      function (e) {
        if (!isOpen) return;
        if (e.key === 'ArrowLeft') stepStage('prev');
        else if (e.key === 'ArrowRight') stepStage('next');
        else if (e.key === 'Escape') closeStage(false);
      },
      { signal: signal }
    );

    window.addEventListener(
      'popstate',
      function (e) {
        if (activeHistoryId !== null && (!e.state || e.state.bridgetLightboxId !== activeHistoryId)) {
          activeHistoryId = null;
          if (isAnimating && isOpen) {
            pendingBackClose = true;
          } else if (isOpen) {
            closeStage(true);
          }
        }
      },
      { signal: signal }
    );

    return function cleanupDesktop() {
      controller.abort();
      if (activeHistoryId !== null) {
        activeHistoryId = null;
        try {
          history.back();
        } catch (_) {}
      }
      if (stackController) stackController.destroy();
      stage.remove();
      if (stageCaption) stageCaption.remove();
      cursor.remove();
      navOverlay.remove();
    };
  }

  /* =========================================================
   * MOBILE MODE (Staggered Collection OR Stack + Swipe Sheet)
   * ========================================================= */
  function initMobile() {
    var controller = new AbortController();
    var signal = controller.signal;
    var isStack = galleryMode === 'stack';

    var thumbButtons = [];
    var stackController = null;
    var collection = null;
    var io = null;

    if (isStack) {
      stackController = buildStackGallery(signal, function (idx, btn) {
        openGallery(idx, btn.matches(':focus-visible'));
      });
      thumbButtons = stackController.buttons;
    } else {
      collection = document.createElement('div');
      collection.className = 'collection';
      var thumbImgs = [];

      images.forEach(function (ij, i) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', ij.alt ? 'View ' + ij.alt : 'View image ' + (i + 1));
        btn.style.transform =
          i === 0
            ? 'translate3d(0%, 0%, 0)'
            : 'translate3d(' + getRandomInt(-5, 5) + '%, ' + getRandomInt(-15, 15) + '%, 0)';

        var img = document.createElement('img');
        img.draggable = false;
        img.height = ij.loImgH;
        img.width = ij.loImgW;
        img.loading = i === 0 ? 'eager' : 'lazy';
        img.alt = ij.alt || '';

        btn.appendChild(img);
        collection.appendChild(btn);
        thumbButtons.push(btn);
        thumbImgs.push(img);

        btn.addEventListener(
          'click',
          function () {
            openGallery(i, btn.matches(':focus-visible'));
          },
          { signal: signal }
        );
      });

      container.appendChild(collection);

      var articleEl = container.querySelector('article');
      var navEl = document.querySelector('nav');
      var syncCollectionTop = function () {
        var navH = navEl ? Math.ceil(navEl.getBoundingClientRect().height) : 0;
        var articleH = articleEl ? Math.ceil(articleEl.getBoundingClientRect().height) : 0;
        var articleBottom = articleEl ? Math.ceil(articleEl.getBoundingClientRect().bottom) : 0;
        var topOffset = articleH > 0
          ? Math.max(navH + articleH, articleBottom)
          : navH + Math.max(12, getEdgeSpacingPx());
        collection.style.paddingTop = topOffset + 'px';
      };

      syncCollectionTop();
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(syncCollectionTop);
      }
      window.addEventListener('resize', syncCollectionTop, { passive: true, signal: signal });
      window.addEventListener('bridget:navresize', syncCollectionTop, { signal: signal });
      if (articleEl && 'ResizeObserver' in window) {
        var articleRo = new ResizeObserver(syncCollectionTop);
        articleRo.observe(articleEl);
        signal.addEventListener('abort', function () {
          articleRo.disconnect();
        });
      }

      var loadCollectionThumb = function (idx) {
        var img = thumbImgs[idx];
        if (img && !img.getAttribute('src')) {
          img.src = images[idx].loUrl;
        }
      };

      for (var k = 0; k < Math.min(PRELOAD_AHEAD, length); k++) {
        loadCollectionThumb(k);
      }

      if ('IntersectionObserver' in window) {
        var imgIndexMap = new Map();
        io = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.intersectionRatio <= 0) return;
            var idx = imgIndexMap.get(entry.target);
            if (idx === undefined) return;
            loadCollectionThumb(idx);
            loadCollectionThumb(idx + PRELOAD_AHEAD);
            io.unobserve(entry.target);
            imgIndexMap.delete(entry.target);
          });
        });
        thumbImgs.forEach(function (img, idx) {
          imgIndexMap.set(img, idx);
          io.observe(img);
        });
      } else {
        thumbImgs.forEach(function (_, idx) {
          loadCollectionThumb(idx);
        });
      }
    }

    var gallery = document.createElement('div');
    gallery.className = 'gallery';
    gallery.inert = true;

    var galleryInner = document.createElement('div');
    galleryInner.className = 'galleryInner';

    var slides = [];
    var slideLoaded = new Array(length).fill(false);

    images.forEach(function (ij) {
      var slide = document.createElement('div');
      slide.className = 'gallerySlide';

      var slideContainer = document.createElement('div');
      slideContainer.className = 'slideContainer';

      var slideImage = document.createElement('div');
      slideImage.className = 'slideImage unrevealed';

      var fullImg = document.createElement('img');
      fullImg.draggable = false;
      fullImg.className = 'fullImage unrevealed';
      fullImg.hidden = true;
      fullImg.style.display = 'none';
      var imgW = ij.hiImgW > 0 ? ij.hiImgW : ij.loImgW;
      var imgH = ij.hiImgH > 0 ? ij.hiImgH : ij.loImgH;
      if (imgW > 0 && imgH > 0) {
        fullImg.width = imgW;
        fullImg.height = imgH;
      }
      fullImg.alt = ij.alt || '';

      var thumbImg = document.createElement('img');
      thumbImg.draggable = false;
      thumbImg.className = 'thumbnail';
      thumbImg.alt = '';
      thumbImg.hidden = true;
      thumbImg.style.display = 'none';

      var loadingDiv = document.createElement('div');
      loadingDiv.className = 'loadingText';
      loadingDiv.textContent = capitalizeFirst(labels.loading);

      slideImage.appendChild(fullImg);
      slideImage.appendChild(thumbImg);
      slideContainer.appendChild(slideImage);
      slideContainer.appendChild(loadingDiv);

      if (showCaptions && ij.caption) {
        var slideCap = document.createElement('div');
        slideCap.className = 'slideCaption';
        slideCap.textContent = ij.caption;
        slideContainer.appendChild(slideCap);
      }

      slide.appendChild(slideContainer);
      galleryInner.appendChild(slide);

      slides.push({
        el: slide,
        container: slideContainer,
        imageWrap: slideImage,
        full: fullImg,
        thumb: thumbImg,
        loading: loadingDiv
      });
    });

    var galleryNav = document.createElement('div');
    galleryNav.className = 'nav';
    var counterWrap = document.createElement('div');
    if (hideCounter) {
      counterWrap.style.visibility = 'hidden';
    }
    var navCounterNums = [];
    for (var d = 0; d < 4; d++) {
      var s1 = document.createElement('span');
      s1.className = 'num';
      s1.textContent = '0';
      counterWrap.appendChild(s1);
      navCounterNums.push(s1);
    }
    var slash = document.createElement('span');
    slash.textContent = '/';
    counterWrap.appendChild(slash);
    var totalStr = pad4(length);
    for (var d2 = 0; d2 < 4; d2++) {
      var s2 = document.createElement('span');
      s2.className = 'num';
      s2.textContent = totalStr[d2];
      counterWrap.appendChild(s2);
    }

    var closeBtn = document.createElement('button');
    closeBtn.className = 'navClose';
    closeBtn.type = 'button';
    closeBtn.textContent = capitalizeFirst(labels.close);

    galleryNav.appendChild(counterWrap);
    galleryNav.appendChild(closeBtn);
    gallery.appendChild(galleryInner);
    gallery.appendChild(galleryNav);

    var curtain = document.createElement('div');
    curtain.className = 'curtain';

    container.appendChild(gallery);
    container.appendChild(curtain);

    function loadSlide(idx) {
      if (idx < 0 || idx >= length || slideLoaded[idx]) return;
      slideLoaded[idx] = true;

      var s = slides[idx];
      var ij = images[idx];
      var thumbReady = false;
      var fullReady = false;
      var thumbFailed = false;
      var fullFailed = false;

      function syncSlideState() {
        var visible = fullReady ? 'full' : thumbReady ? 'thumbnail' : fullFailed && thumbFailed ? 'error' : 'none';
        var ready = visible === 'full' || visible === 'thumbnail';
        s.container.classList.toggle('imageReady', ready);
        s.imageWrap.classList.toggle('unrevealed', visible === 'none');
        s.full.hidden = visible !== 'full';
        s.full.style.display = visible === 'full' ? 'block' : 'none';
        s.full.classList.toggle('unrevealed', visible !== 'full');
        s.thumb.hidden = visible !== 'thumbnail';
        s.thumb.style.display = visible === 'thumbnail' ? 'block' : 'none';
        s.loading.hidden = ready || visible === 'error';
        s.loading.style.display = (ready || visible === 'error') ? 'none' : '';
        if (ready) {
          s.loading.setAttribute('aria-hidden', 'true');
        } else {
          s.loading.removeAttribute('aria-hidden');
        }
      }

      function watchImg(el, src, onOk, onErr) {
        if (!src) {
          onErr();
          return;
        }
        var settled = false;
        var ok = function () {
          if (settled) return;
          settled = true;
          onOk();
        };
        var err = function () {
          if (settled) return;
          settled = true;
          onErr();
        };
        el.addEventListener('load', ok, { once: true, signal: signal });
        el.addEventListener('error', err, { once: true, signal: signal });
        el.src = src;
        if (el.complete && el.naturalWidth > 0) {
          ok();
        }
      }

      watchImg(
        s.thumb,
        ij.loUrl,
        function () { thumbReady = true; syncSlideState(); },
        function () { thumbFailed = true; syncSlideState(); }
      );
      watchImg(
        s.full,
        ij.hiUrl || ij.loUrl,
        function () { fullReady = true; syncSlideState(); },
        function () { fullFailed = true; syncSlideState(); }
      );
    }

    var phase = 'closed';
    var activeIndex = 0;
    var openingIndex = 0;
    var restoreFocus = false;
    var pendingBackClose = false;
    var activeHistoryId = null;
    var historyCounter = 0;
    var activeGalleryAnim = null;
    var activeCurtainAnim = null;

    function cancelAnimations() {
      if (activeGalleryAnim) {
        try { activeGalleryAnim.cancel(); } catch (_) {}
        activeGalleryAnim = null;
      }
      if (activeCurtainAnim) {
        try { activeCurtainAnim.cancel(); } catch (_) {}
        activeCurtainAnim = null;
      }
    }

    function updateMobileCounter(idx) {
      var val = pad4(phase === 'closed' ? 0 : idx + 1);
      navCounterNums.forEach(function (el, i) {
        el.textContent = val[i];
      });
    }

    function positionSlide(idx) {
      if (!slides[idx]) return;
      galleryInner.scrollLeft = slides[idx].el.offsetLeft - slides[0].el.offsetLeft;
    }

    function syncActiveSlides(idx) {
      loadSlide(idx);
      if (idx + 1 < length) loadSlide(idx + 1);
      if (idx - 1 >= 0) loadSlide(idx - 1);
    }

    function setThumbTabIndex(focusable) {
      thumbButtons.forEach(function (btn) {
        if (focusable) btn.removeAttribute('tabindex');
        else btn.setAttribute('tabindex', '-1');
      });
    }

    function openGallery(idx, shouldRestoreFocus) {
      if (phase !== 'closed') return;
      closeMobileMenu();
      cancelAnimations();

      phase = 'opening';
      activeIndex = idx;
      openingIndex = idx;
      restoreFocus = shouldRestoreFocus;
      pendingBackClose = false;

      activeHistoryId = ++historyCounter;
      try {
        history.pushState({ bridgetLightboxId: activeHistoryId }, '', window.location.href);
      } catch (_) {
        activeHistoryId = null;
      }

      container.classList.add('disableScroll');
      setThumbTabIndex(false);
      gallery.inert = false;
      updateMobileCounter(idx);
      syncActiveSlides(idx);
      positionSlide(idx);

      var finished = false;
      var finishOpen = function () {
        if (finished) return;
        finished = true;
        cancelAnimations();
        curtain.classList.add('is-open');
        gallery.classList.add('is-open');
        curtain.style.opacity = '1';
        gallery.style.transform = 'translate3d(0, 0, 0)';
        phase = 'open';
        if (pendingBackClose) {
          pendingBackClose = false;
          closeGallery(true);
          return;
        }
        if (restoreFocus) closeBtn.focus({ preventScroll: true });
      };

      var duration = prefersReducedMotion() ? 0 : 380;
      if (duration > 0 && typeof gallery.animate === 'function') {
        activeCurtainAnim = curtain.animate(
          [{ opacity: 0 }, { opacity: 1 }],
          { duration: duration, fill: 'forwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        activeGalleryAnim = gallery.animate(
          [{ transform: 'translate3d(0, 100%, 0)' }, { transform: 'translate3d(0, 0, 0)' }],
          { duration: duration, fill: 'forwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        activeGalleryAnim.onfinish = finishOpen;
        setTimeout(finishOpen, duration + 60);
      } else {
        finishOpen();
      }
    }

    function closeGallery(fromPopState) {
      if (phase !== 'open') return;
      cancelAnimations();

      phase = 'closing';
      pendingBackClose = false;
      gallery.inert = true;

      if (!fromPopState && activeHistoryId !== null) {
        activeHistoryId = null;
        try {
          history.back();
        } catch (_) {}
      } else {
        activeHistoryId = null;
      }

      if (activeIndex !== openingIndex && thumbButtons[activeIndex]) {
        thumbButtons[activeIndex].scrollIntoView({ behavior: 'auto', block: 'center' });
      }

      var duration = prefersReducedMotion() ? 0 : 320;
      var finished = false;
      var finishClose = function () {
        if (finished) return;
        finished = true;
        cancelAnimations();
        curtain.classList.remove('is-open');
        gallery.classList.remove('is-open');
        curtain.style.opacity = '0';
        gallery.style.transform = 'translate3d(0, 100%, 0)';
        container.classList.remove('disableScroll');
        setThumbTabIndex(true);
        phase = 'closed';
        updateMobileCounter(0);
        if (restoreFocus && thumbButtons[activeIndex]) {
          thumbButtons[activeIndex].focus({ preventScroll: true });
        }
      };

      if (duration > 0 && typeof gallery.animate === 'function') {
        activeCurtainAnim = curtain.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration: duration, fill: 'forwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        activeGalleryAnim = gallery.animate(
          [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 100%, 0)' }],
          { duration: duration, fill: 'forwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        activeGalleryAnim.onfinish = finishClose;
        setTimeout(finishClose, duration + 60);
      } else {
        finishClose();
      }
    }

    closeBtn.addEventListener(
      'click',
      function () {
        closeGallery(false);
      },
      { signal: signal }
    );

    window.addEventListener(
      'popstate',
      function (e) {
        if (activeHistoryId !== null && (!e.state || e.state.bridgetLightboxId !== activeHistoryId)) {
          activeHistoryId = null;
          if (phase === 'opening') {
            pendingBackClose = true;
          } else if (phase === 'open') {
            closeGallery(true);
          }
        }
      },
      { signal: signal }
    );

    galleryInner.addEventListener(
      'scroll',
      function () {
        if (phase !== 'open' || slides.length === 0) return;
        var stride = slides.length > 1 ? slides[1].el.offsetLeft - slides[0].el.offsetLeft : galleryInner.clientWidth;
        if (stride <= 0) return;
        var nextIdx = Math.max(0, Math.min(slides.length - 1, Math.round(galleryInner.scrollLeft / stride)));
        if (nextIdx !== activeIndex) {
          activeIndex = nextIdx;
          updateMobileCounter(activeIndex);
          syncActiveSlides(activeIndex);
        }
      },
      { passive: true, signal: signal }
    );

    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(function () {
        if (phase === 'opening' || phase === 'open') {
          positionSlide(activeIndex);
        }
      });
      ro.observe(galleryInner);
      signal.addEventListener('abort', function () {
        ro.disconnect();
      });
    }

    return function cleanupMobile() {
      controller.abort();
      cancelAnimations();
      if (activeHistoryId !== null) {
        activeHistoryId = null;
        try {
          history.back();
        } catch (_) {}
      }
      if (io) io.disconnect();
      container.classList.remove('disableScroll');
      if (stackController) stackController.destroy();
      if (collection) collection.remove();
      gallery.remove();
      curtain.remove();
    };
  }

  function mountCurrentLayout() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
    var layout = document.documentElement.dataset.layout;
    activeCleanup = layout === 'desktop' ? initDesktop() : initMobile();
  }

  mountCurrentLayout();
  window.addEventListener('bridget:layoutchange', mountCurrentLayout);
})();