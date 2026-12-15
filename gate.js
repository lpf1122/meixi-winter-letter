const UNLOCK_AT = Date.UTC(2026, 11, 24, 16, 0, 0);
const params = new URLSearchParams(window.location.search);
const previewMode = params.get("preview") === "1" || window.location.hash === "#preview";
const gate = document.querySelector("#timeGate");
const cardApp = document.querySelector("#cardApp");
const countdown = document.querySelector("#gateCountdown");
const unit = {
  days: document.querySelector("#gateDays"),
  hours: document.querySelector("#gateHours"),
  minutes: document.querySelector("#gateMinutes"),
  seconds: document.querySelector("#gateSeconds"),
};

let clockOffset = 0;
let clockReady = false;
let launched = false;
let timer = 0;

function now() {
  return Date.now() + clockOffset;
}

function renderUnit(element, value) {
  element.textContent = String(value).padStart(2, "0");
}

function renderRemaining(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  renderUnit(unit.days, Math.floor(totalSeconds / 86400));
  renderUnit(unit.hours, Math.floor((totalSeconds % 86400) / 3600));
  renderUnit(unit.minutes, Math.floor((totalSeconds % 3600) / 60));
  renderUnit(unit.seconds, totalSeconds % 60);
  countdown.setAttribute(
    "aria-label",
    `距离开启还有 ${Math.floor(totalSeconds / 86400)} 天 ${Math.floor((totalSeconds % 86400) / 3600)} 小时 ${Math.floor((totalSeconds % 3600) / 60)} 分 ${totalSeconds % 60} 秒`,
  );
}

async function unlockCard() {
  if (launched) return;
  launched = true;
  gate.hidden = true;
  cardApp.hidden = false;
  try {
    await import("./app.js");
  } catch (error) {
    launched = false;
    cardApp.hidden = true;
    gate.hidden = false;
    const note = gate.querySelector(".gate-note");
    if (note) note.textContent = "贺卡加载失败，请刷新页面重试。";
    console.error(error);
  }
}

function tick() {
  const remaining = UNLOCK_AT - now();
  renderRemaining(remaining);
  if (clockReady && remaining <= 0) {
    window.clearInterval(timer);
    unlockCard();
  }
}

async function syncClock() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch("./index.html?gate=clock", {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    const serverNow = Date.parse(response.headers.get("date") || "");
    if (Number.isFinite(serverNow)) {
      clockOffset = serverNow - Date.now();
    }
  } catch {
    // Fall back to the device clock if the server time header is unavailable.
  } finally {
    window.clearTimeout(timeout);
    clockReady = true;
    tick();
  }
}

if (previewMode) {
  unlockCard();
} else {
  timer = window.setInterval(tick, 250);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tick();
  });
  tick();
  syncClock();
}
