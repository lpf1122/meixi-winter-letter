import { createMusic } from './music.js';

const $ = (selector) => document.querySelector(selector);
const main = $('main');
const stage = $('#stage');
const button = $('#toggle');
const statusLine = $('#status');
const letterPanel = $('#letter');
const readButton = $('#read-letter');
const reader = $('#letterReader');
const readerBody = $('#readerBody');
const readerGreeting = $('#readerGreeting');
const readerText = $('#readerText');
const readerSignature = $('#readerSignature');
const readerClose = $('#readerClose');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let scene;
let music = { start() {} };
let open = false;
let cardData = null;
let readerOpen = false;
let readerFocus = null;

const ORBIT_PER_PX = { yaw: 0.0065, pitch: 0.005 };
const TAP_MOVE_PX = 7;
const TAP_MAX_MS = 600;

function syncToggleButton() {
  button.setAttribute('aria-label', open ? '合上贺卡' : '翻开贺卡');
  button.setAttribute('title', open ? '合上' : '翻开');
  button.setAttribute('aria-expanded', String(open));
}

function getLetterParagraphs(card) {
  if (!card) return [];
  if (Array.isArray(card.letter)) {
    return card.letter.filter((paragraph) => typeof paragraph === 'string' && paragraph.trim());
  }
  if (typeof card.letter === 'string') {
    return card.letter
      .split(/\r?\n\s*\r?\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);
  }
  return [];
}

function signatureText(raw) {
  const core = (raw || '').trim().replace(/^\s*[—–-]+\s*/, '');
  return core ? `— ${core}` : '';
}

function syncReadButton() {
  if (!readButton) return;
  readButton.hidden = !open || getLetterParagraphs(cardData).length === 0;
}

function openReader() {
  if (!open || readerOpen || !reader) return;
  const paragraphs = getLetterParagraphs(cardData);
  if (!paragraphs.length) return;
  readerFocus = document.activeElement;
  readerOpen = true;
  reader.hidden = false;
  readerBody.scrollTop = 0;
  readerClose?.focus({ preventScroll: true });
}

function closeReader(restoreFocus = true) {
  if (!readerOpen || !reader) return;
  readerOpen = false;
  reader.hidden = true;
  if (!restoreFocus) return;
  const target = readButton && !readButton.hidden ? readButton : readerFocus;
  if (target && typeof target.focus === 'function') {
    target.focus({ preventScroll: true });
  }
}

function flip() {
  if (button.disabled) return;
  if (readerOpen) closeReader(false);
  open = !open;
  main.dataset.open = String(open);
  letterPanel.hidden = !open;
  syncToggleButton();
  syncReadButton();
  scene?.setOpen(open);
  if (open) music.start();
}

function attachControls() {
  let down = null;
  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  let vx = 0;
  let vy = 0;

  button.addEventListener('click', flip);
  readButton?.addEventListener('click', openReader);
  readerClose?.addEventListener('click', () => closeReader());
  reader?.addEventListener('click', (event) => {
    if (event.target === reader) closeReader();
  });
  letterPanel?.addEventListener('click', () => {
    if (open) openReader();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && readerOpen) closeReader();
  });

  stage.addEventListener('pointerdown', (event) => {
    const onWriting = Boolean(event.target.closest('.writing'));
    if (!event.isPrimary || event.button !== 0) return;
    if (onWriting && main.dataset.renderer !== 'webgl') return;
    const base = scene?.getOrbit ? scene.getOrbit() : { x: 0, y: 0 };
    down = {
      x0: event.clientX,
      y0: event.clientY,
      t0: performance.now(),
      moved: 0,
      baseX: base.x,
      baseY: base.y,
      onWriting,
    };
    lastX = event.clientX;
    lastY = event.clientY;
    lastT = down.t0;
    vx = 0;
    vy = 0;
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener('pointermove', (event) => {
    const now = performance.now();
    const dt = Math.max(0.004, (now - lastT) / 1000);
    const dxStep = event.clientX - lastX;
    const dyStep = event.clientY - lastY;
    vx = vx * 0.4 + (dxStep / dt) * 0.6;
    vy = vy * 0.4 + (dyStep / dt) * 0.6;
    lastX = event.clientX;
    lastY = event.clientY;
    lastT = now;

    if (down) {
      down.moved = Math.max(down.moved, Math.hypot(event.clientX - down.x0, event.clientY - down.y0));
      if (!reduced.matches && down.moved >= TAP_MOVE_PX) {
        const dx = event.clientX - down.x0;
        const dy = event.clientY - down.y0;
        scene?.setOrbit(
          down.baseX + dy * ORBIT_PER_PX.pitch,
          down.baseY + dx * ORBIT_PER_PX.yaw,
          true,
        );
      }
      if (!reduced.matches && !open) {
        scene?.setPointer(event.clientX, event.clientY, true, vx, vy);
      }
      return;
    }

    if (event.pointerType !== 'mouse' || reduced.matches || open) return;
    scene?.setPointer(event.clientX, event.clientY, true, vx, vy);
  });

  stage.addEventListener('pointerup', (event) => {
    if (!down) return;
    const heldMs = performance.now() - down.t0;
    const isTap = down.moved < TAP_MOVE_PX && heldMs < TAP_MAX_MS;
    const onWriting = down.onWriting;
    down = null;
    if (isTap) {
      if (onWriting) {
        if (open) openReader();
        return;
      }
      // Match ChristmasCard3D.tsx: clicking the card toggles open/close directly.
      const onCard = scene?.hitCard ? scene.hitCard(event.clientX, event.clientY) : true;
      if (onCard) flip();
    } else if (!reduced.matches) {
      scene?.releaseOrbit(vx, vy);
    }
    if (event.pointerType !== 'mouse' || open) {
      scene?.setPointer(0, 0, false, 0, 0);
    }
  });

  stage.addEventListener('pointercancel', () => {
    down = null;
    scene?.releaseOrbit(0, 0);
    scene?.setPointer(0, 0, false, 0, 0);
  });

  stage.addEventListener('pointerleave', () => {
    if (!down) scene?.setPointer(0, 0, false, 0, 0);
  });
}

async function load() {
  statusLine.textContent = '';
  const response = await fetch('./card.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`card.json: HTTP ${response.status}`);
  const card = await response.json();
  cardData = card;
  for (const key of ['title', 'greeting', 'message', 'signature']) {
    if (typeof card?.[key] !== 'string') throw new Error(`card.json：${key} 必须是文本`);
    $(key === 'title' ? 'h1' : `#${key}`).textContent = card[key];
  }
  if (
    card.letter !== undefined &&
    typeof card.letter !== 'string' &&
    !(Array.isArray(card.letter) && card.letter.every((paragraph) => typeof paragraph === 'string'))
  ) {
    throw new Error('card.json：letter 必须是文本或文本数组');
  }
  document.title = card.title;
  if (card.credit === false) $('#credit')?.remove();
  const paragraphs = getLetterParagraphs(card);
  if (readerGreeting) readerGreeting.textContent = card.greeting || '';
  if (readerText) {
    readerText.replaceChildren(
      ...paragraphs.map((text) => {
        const paragraph = document.createElement('p');
        paragraph.textContent = text;
        return paragraph;
      }),
    );
  }
  if (readerSignature) readerSignature.textContent = signatureText(card.signature);
  music = createMusic(card.music, $('#bgm'), $('#music-toggle'));
  button.disabled = false;
  syncToggleButton();
  syncReadButton();
  attachControls();
  try {
    const { createScene } = await import('./scene.js');
    scene = await createScene($('canvas'), card);
    scene.setOpen(open);
    main.dataset.renderer = 'webgl';
    statusLine.textContent = '';
  } catch (error) {
    main.dataset.renderer = 'flat';
    statusLine.textContent = '3D 未能载入，已切换为平面预览，仍可翻页。';
    console.warn('3D preview unavailable:', error);
  }
}
if (location.protocol !== 'file:') {
  load().catch((error) => {
    statusLine.textContent = `无法读取贺卡，请检查本地服务和配置。${error.message}`;
  });
}
