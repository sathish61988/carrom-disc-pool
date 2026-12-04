(function (global) {
  "use strict";

  const FALLBACK_LOBBY_URL = "https://tapzone-arcade-lobby.vercel.app/";
  const tg = global.Telegram && global.Telegram.WebApp;

  function resolveLobbyUrl() {
    try {
      const params = new URLSearchParams(global.location.search);
      const lobby = params.get("lobby");
      if (lobby && /^https?:\/\//i.test(lobby)) {
        return lobby;
      }
      const uid = params.get("uid");
      if (uid) {
        return FALLBACK_LOBBY_URL + "?uid=" + encodeURIComponent(uid);
      }
    } catch (_) {}
    return FALLBACK_LOBBY_URL;
  }

  const lobbyUrl = resolveLobbyUrl();
  let isNavigatingBack = false;

  function goToLobby() {
    if (isNavigatingBack) return;
    isNavigatingBack = true;
    try {
      tg?.HapticFeedback?.impactOccurred?.("light");
    } catch (_) {}
    global.location.href = lobbyUrl;
  }

  // 1. Enable Telegram WebApp BackButton (shows <- instead of X)
  try {
    if (tg && tg.BackButton) {
      tg.BackButton.show();
      tg.BackButton.onClick(goToLobby);
    }
  } catch (_) {}

  // 2. Android Hardware Back Button (pushState + popstate)
  try {
    global.history.pushState({ tzGame: true }, "", global.location.href);
    global.addEventListener("popstate", function () {
      goToLobby();
    });
  } catch (_) {}

  // 3. Inject Bulletproof Pause Overlay Modal (#tzPauseModal)
  function injectPauseModal() {
    if (document.getElementById("tzPauseModal")) return;

    const style = document.createElement("style");
    style.id = "tz-pause-modal-styles";
    style.textContent = `
      .tz-pause-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9999;
        background: rgba(4, 7, 17, 0.84);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }
      .tz-pause-backdrop.hidden {
        display: none !important;
      }
      .tz-pause-card {
        width: 100%;
        max-width: 340px;
        border-radius: 22px;
        padding: 22px 18px 18px;
        background: linear-gradient(165deg, rgba(19, 29, 61, 0.96), rgba(10, 16, 36, 0.98));
        border: 1.5px solid rgba(0, 240, 255, 0.52);
        box-shadow: 0 22px 48px rgba(0, 0, 0, 0.75), 0 0 24px rgba(0, 240, 255, 0.16);
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        text-align: center;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .tz-pause-title {
        margin: 0;
        font-size: 20px;
        font-weight: 900;
        color: #00f0ff;
        letter-spacing: 0.03em;
      }
      .tz-pause-sub {
        margin: 0 0 4px;
        font-size: 12px;
        color: #94a3b8;
      }
      .tz-pause-btn {
        width: 100%;
        height: 44px;
        border-radius: 12px;
        border: none;
        font-size: 14px;
        font-weight: 900;
        cursor: pointer;
        font-family: inherit;
        color: #fff;
        transition: transform 0.12s ease;
      }
      .tz-pause-btn:active {
        transform: scale(0.97);
      }
      .tz-pause-btn--resume {
        background: linear-gradient(135deg, #10b981, #059669);
        box-shadow: 0 4px 16px rgba(16, 185, 129, 0.4);
      }
      .tz-pause-btn--restart {
        background: linear-gradient(135deg, #f59e0b, #d97706);
        box-shadow: 0 4px 16px rgba(245, 158, 11, 0.35);
      }
      .tz-pause-btn--lobby {
        background: linear-gradient(135deg, #3b82f6, #1d4ed8);
        box-shadow: 0 4px 16px rgba(59, 130, 246, 0.35);
      }
    `;
    document.head.appendChild(style);

    const modal = document.createElement("div");
    modal.id = "tzPauseModal";
    modal.className = "tz-pause-backdrop hidden";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "tzPauseTitle");
    modal.innerHTML = `
      <div class="tz-pause-card">
        <h2 id="tzPauseTitle" class="tz-pause-title">⏸ Game Paused</h2>
        <p class="tz-pause-sub">TapZone Arcade</p>
        <button id="tzPauseResume" class="tz-pause-btn tz-pause-btn--resume" type="button">▶ Resume</button>
        <button id="tzPauseRestart" class="tz-pause-btn tz-pause-btn--restart" type="button">🔄 Restart</button>
        <button id="tzPauseLobby" class="tz-pause-btn tz-pause-btn--lobby" type="button">🏠 Back to Lobby</button>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("tzPauseResume")?.addEventListener("click", handleResume);
    document.getElementById("tzPauseRestart")?.addEventListener("click", handleRestart);
    document.getElementById("tzPauseLobby")?.addEventListener("click", goToLobby);
  }

  let isPausedByOverlay = false;

  function isGameCurrentlyActive() {
    if (global.TapZonePauseHooks && typeof global.TapZonePauseHooks.isActive === "function") {
      return Boolean(global.TapZonePauseHooks.isActive());
    }
    const pauseBtn = document.getElementById("btnPauseGame") || document.getElementById("btn-hud-pause");
    if (pauseBtn && !pauseBtn.classList.contains("hidden")) {
      const screenGame = document.getElementById("screen-game");
      if (!screenGame || screenGame.classList.contains("active") || !screenGame.classList.contains("hidden")) {
        return true;
      }
    }
    const screenGame = document.getElementById("screen-game");
    if (screenGame && (screenGame.classList.contains("active") || !screenGame.classList.contains("hidden"))) {
      return true;
    }
    return false;
  }

  function showTzPauseOverlay(fromMinimize) {
    injectPauseModal();
    if (fromMinimize && !isGameCurrentlyActive() && !isPausedByOverlay) {
      return;
    }
    isPausedByOverlay = true;

    // Trigger game's native pause hook if available
    try {
      if (global.TapZonePauseHooks && typeof global.TapZonePauseHooks.onPause === "function") {
        global.TapZonePauseHooks.onPause();
      } else {
        // Trigger native pause button if not already paused
        const nativeModal = document.getElementById("pauseModal") || document.getElementById("pause-overlay");
        if (nativeModal && nativeModal.classList.contains("hidden")) {
          (document.getElementById("btnPauseGame") || document.getElementById("btn-hud-pause"))?.click();
        }
      }
    } catch (_) {}

    // Hide native #pauseModal / #pause-overlay so only #tzPauseModal is shown cleanly
    const nativeModal = document.getElementById("pauseModal");
    if (nativeModal) nativeModal.classList.add("hidden");
    const nativeOverlay = document.getElementById("pause-overlay");
    if (nativeOverlay) nativeOverlay.classList.add("hidden");

    // Pause any HTML5 audio elements
    try {
      document.querySelectorAll("audio").forEach((a) => {
        if (!a.paused) {
          a.dataset.tzWasPlaying = "1";
          a.pause();
        }
      });
    } catch (_) {}

    document.getElementById("tzPauseModal")?.classList.remove("hidden");
  }

  function handleAppReturn() {
    // Unlock stuck input / animation / dice / pointer flags on return, keep #tzPauseModal visible
    try {
      if (global.TapZonePauseHooks && typeof global.TapZonePauseHooks.onUnlock === "function") {
        global.TapZonePauseHooks.onUnlock();
      }
    } catch (_) {}
  }

  function handleResume() {
    isPausedByOverlay = false;
    document.getElementById("tzPauseModal")?.classList.add("hidden");

    // Resume any HTML5 audio elements
    try {
      document.querySelectorAll("audio").forEach((a) => {
        if (a.dataset.tzWasPlaying === "1") {
          delete a.dataset.tzWasPlaying;
          a.play().catch(() => {});
        }
      });
    } catch (_) {}

    try {
      if (global.TapZonePauseHooks && typeof global.TapZonePauseHooks.onUnlock === "function") {
        global.TapZonePauseHooks.onUnlock();
      }
      if (global.TapZonePauseHooks && typeof global.TapZonePauseHooks.onResume === "function") {
        global.TapZonePauseHooks.onResume();
      } else {
        // Trigger native resume button to restore timers / rAF / AudioContext
        (document.getElementById("btnPauseResume") || document.getElementById("btn-pause-resume"))?.click();
      }
    } catch (_) {}
  }

  function handleRestart() {
    isPausedByOverlay = false;
    document.getElementById("tzPauseModal")?.classList.add("hidden");
    try {
      if (global.TapZonePauseHooks && typeof global.TapZonePauseHooks.onRestart === "function") {
        global.TapZonePauseHooks.onRestart();
        return;
      }
      const nativeRestart = document.getElementById("btnPauseRestart") || document.getElementById("btn-pause-restart");
      if (nativeRestart) {
        nativeRestart.click();
        return;
      }
    } catch (_) {}
    global.location.reload();
  }

  function bindGlobalListeners() {
    injectPauseModal();

    // Intercept #btnPauseGame clicks so #tzPauseModal appears cleanly
    document.addEventListener(
      "click",
      function (e) {
        const pauseBtn = e.target.closest("#btnPauseGame, #btn-hud-pause");
        if (pauseBtn) {
          setTimeout(() => showTzPauseOverlay(false), 10);
          return;
        }
        const lobbyBtn = e.target.closest("#btnPauseLobby, #btn-pause-lobby, #btn-home-arcade, [data-tz-lobby]");
        if (lobbyBtn) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          goToLobby();
        }
      },
      true
    );

    // Pause on minimize / app switch
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        showTzPauseOverlay(true);
      } else {
        handleAppReturn();
      }
    });

    global.addEventListener("blur", function () {
      showTzPauseOverlay(true);
    });

    global.addEventListener("focus", function () {
      handleAppReturn();
    });

    try {
      if (tg && typeof tg.onEvent === "function") {
        tg.onEvent("deactivated", function () {
          showTzPauseOverlay(true);
        });
        tg.onEvent("activated", function () {
          handleAppReturn();
        });
      }
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindGlobalListeners);
  } else {
    bindGlobalListeners();
  }

  global.TapZoneNavPause = {
    goToLobby: goToLobby,
    pause: function () {
      showTzPauseOverlay(false);
    },
    resume: handleResume
  };
})(window);
