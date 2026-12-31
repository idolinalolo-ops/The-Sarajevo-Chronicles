
import {
  auth,
  db,
  doc,
  getDoc,
  onSnapshot
} from "./firebase.js";

import {
  isQuestNotificationBusy
} from "./quest-notifications.js";


const SIGNS = [
  "yrden",
  "igni",
  "aard",
  "quen",
  "axii"
];


export function mountFinalRevelation({
  areAlertsReady = () => false,
  isFinalRewardFinished = () => false
} = {}) {
  
  let playerId = null;
  let player = null;
  let control = null;

  let listeners = [];
  let timers = [];

  let overlay = null;
  let previousFocus = null;
  let previousInert = false;

  let version = 0;
  let started = false;
  let loading = false;


  // ELEMENT HELPERS

  function element(tag, className, text) {

    const node = document.createElement(tag);

    if (className) {
      node.className = className;
    }

    if (text !== undefined) {
      node.textContent = String(text);
    }

    return node;

  }


  function entrance(node, delay = 0) {

    node.classList.add("fr-enter");

    node.style.setProperty(
      "--fr-delay",
      delay + "s"
    );

    return node;

  }


  function schedule(callback, delay) {

    const currentVersion = version;

    const timer = setTimeout(() => {

      if (currentVersion !== version) return;

      callback();

    }, delay);

    timers.push(timer);

  }


  function clearTimers() {

    timers.forEach(clearTimeout);
    timers = [];

  }


  // REVEAL ELIGIBILITY

  function hasAllSigns() {

    const acquired = new Set(
      (player?.signs || []).map(
        sign => String(sign).toLowerCase()
      )
    );

    return SIGNS.every(
      sign => acquired.has(sign)
    );

  }


  function isAuthorized() {

    return Boolean(
      playerId &&
      auth.currentUser?.uid === playerId &&
      control?.revealActive === true &&
      hasAllSigns()
    );

  }


 

function canStart() {

  if (!isAuthorized()) return false;

  if (!areAlertsReady()) return false;

  if (!isFinalRewardFinished(player)) {
    return false;
  }

  if (isQuestNotificationBusy()) {
    return false;
  }

  const alert = document.getElementById(
    "notificationOverlay"
  );

  if (alert && !alert.hidden) {
    return false;
  }

  return true;

}




  // LOCAL REVEAL STATE

  function storageKey() {

    const timestamp = control?.revealedAt;

    if (!playerId || !timestamp) {
      return null;
    }

    return [
      "witcher_final_revelation",
      playerId,
      timestamp.seconds,
      timestamp.nanoseconds
    ].join("_");

  }


  function wasRevealed() {

    const key = storageKey();

    if (!key) return false;

    try {
      return localStorage.getItem(key) === "revealed";
    } catch {
      return false;
    }

  }


  function rememberReveal() {

    const key = storageKey();

    if (!key) return;

    try {
      localStorage.setItem(key, "revealed");
    } catch {
      // Reveal remains available without storage.
    }

  }


  // OVERLAY

  function createOverlay() {

    if (overlay) return;

    previousFocus = document.activeElement;

    overlay = element("div", "fr-overlay");

    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");

    overlay.setAttribute(
      "aria-label",
      "The Final Revelation"
    );

    overlay.tabIndex = -1;

    const game = document.getElementById(
      "gameScreen"
    );

    if (game) {
      previousInert = game.inert;
      game.inert = true;
    }

    document.body.classList.add("fr-active");
    document.body.appendChild(overlay);

    overlay.focus();

  }


  function createScene(className = "") {

    const scene = element(
      "section",
      "fr-scene " + className
    );

    overlay.replaceChildren(scene);
    overlay.scrollTop = 0;

    return scene;

  }


  function closeOverlay() {

    clearTimers();

    if (!overlay) return;

    overlay.remove();
    overlay = null;

    document.body.classList.remove("fr-active");

    const game = document.getElementById(
      "gameScreen"
    );

    if (game) {
      game.inert = previousInert;
    }

    if (previousFocus?.isConnected) {
      previousFocus.focus();
    }

    previousFocus = null;

  }


  // SCENE I
  // THE SUMMONING

  function showSummoning() {

    const scene = createScene();

    const wolf = element("img", "fr-wolf");

    wolf.src = "assets/wolf.png";
    wolf.alt = "School of the Wolf";

    scene.append(
      wolf,

      entrance(
        element(
          "div",
          "fr-eyebrow",
          "The Final Revelation"
        ),
        .4
      ),

      entrance(
        element(
          "h1",
          "fr-heading",
          "Five Signs collected."
        ),
        1
      ),

      entrance(
        element(
          "p",
          "fr-poem",
          "Five fragments found."
        ),
        1.8
      )
    );

    schedule(showArtefacts, 4500);

  }


  // SCENE II
  // THE ANCIENT ARTEFACTS

  function showArtefacts() {

    const scene = createScene();

    const circle = element(
      "div",
      "fr-circle"
    );

    circle.append(
      element("div", "fr-ring"),
      element("div", "fr-core")
    );

    SIGNS.forEach((sign, index) => {

      const angle =
        index * Math.PI * 2 / 5
        - Math.PI / 2;

      const symbol = element(
        "div",
        "fr-sign"
      );

      symbol.style.left =
        50 + 38 * Math.cos(angle) + "%";

      symbol.style.top =
        50 + 38 * Math.sin(angle) + "%";

      symbol.style.setProperty(
        "--fr-delay",
        index * .65 + "s"
      );

      const image = element("img");

      image.src = "assets/" + sign + ".png";
      image.alt = sign.toUpperCase();

      symbol.appendChild(image);
      circle.appendChild(symbol);

    });

    scene.append(
      entrance(
        element(
          "div",
          "fr-eyebrow",
          "Ancient Artefacts"
        )
      ),

      circle,

      entrance(
        element(
          "p",
          "fr-poem",
          "A secret lies where all are bound."
        ),
        2.8
      )
    );

    schedule(showInstruction, 6000);

  }


  // SCENE III
  // REVEAL THE UNKNOWN

  function showInstruction() {

    const scene = createScene();

    const button = element(
      "button",
      "fr-button",
      "Reveal the Unknown"
    );

    button.type = "button";

    const feedback = element(
      "p",
      "fr-error"
    );

    feedback.setAttribute(
      "aria-live",
      "polite"
    );

    button.addEventListener(
      "click",
      async () => {

        if (loading) return;

        button.disabled = true;

        feedback.textContent = "";

        const success = await loadExpansion();

        if (!success && button.isConnected) {

          button.disabled = false;

          feedback.textContent =
            "The revelation could not be loaded. "
            + "Try again.";

        }

      }
    );

    scene.append(
      entrance(
        element(
          "div",
          "fr-eyebrow",
          "The Final Revelation"
        )
      ),

      element("div", "fr-line"),

      entrance(
        element(
          "h1",
          "fr-heading",
          "Turn them over, let the pieces align."
        ),
        .3
      ),

      entrance(
        element(
          "p",
          "fr-poem",
          "A new adventure awaits beyond the final Sign."
        ),
        1
      ),

      element("div", "fr-line"),

      entrance(button, 1.8),

      feedback
    );

  }


  // PRIVATE ASSET FETCH

  async function loadExpansion() {

    if (loading || !isAuthorized()) {
      return false;
    }

    loading = true;

    const currentVersion = version;

    try {

      const snapshot = await getDoc(
        doc(
          db,
          "privateAssets",
          "finalRevelation"
        )
      );

      if (
        currentVersion !== version ||
        !isAuthorized() ||
        !overlay
      ) {
        return false;
      }

      if (!snapshot.exists()) {
        throw new Error("Missing reveal asset");
      }

      const data = snapshot.data();

      const requiredFields = [
        "eyebrow",
        "title",
        "headliners",
        "supportingActs",
        "destination",
        "tagline",
        "imageData"
      ];

      const valid = requiredFields.every(
        field =>
          typeof data[field] === "string" &&
          data[field].length > 0
      );

      if (!valid) {
        throw new Error("Invalid reveal asset");
      }

      if (
        !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/
          .test(data.imageData)
      ) {
        throw new Error("Invalid reveal image");
      }

      const image = new Image();

      image.src = data.imageData;

      await image.decode();

      if (
        currentVersion !== version ||
        !isAuthorized() ||
        !overlay
      ) {
        return false;
      }

      showExpansion(data, image);

      rememberReveal();

      return true;

    } catch (error) {

      console.error(
        "Final Revelation unavailable:",
        error.code || error.message
      );

      return false;

    } finally {

      if (currentVersion === version) {
        loading = false;
      }

    }

  }


  // SCENE IV
  // EXPANSION UNLOCKED

  function showExpansion(data, image) {

    const scene = createScene(
      "fr-expansion"
    );

    image.className = "fr-artwork";
    image.alt = "";

    scene.appendChild(image);

    const embers = element(
      "div",
      "fr-embers"
    );

    embers.setAttribute(
      "aria-hidden",
      "true"
    );

    for (let i = 0; i < 28; i++) {

      const ember = element(
        "span",
        "fr-ember"
      );

      ember.style.setProperty(
        "--fr-x",
        Math.random() * 100 + "%"
      );

      ember.style.setProperty(
        "--fr-size",
        1 + Math.random() * 3 + "px"
      );

      ember.style.setProperty(
        "--fr-duration",
        5 + Math.random() * 7 + "s"
      );

      ember.style.setProperty(
        "--fr-delay",
        -Math.random() * 10 + "s"
      );

      ember.style.setProperty(
        "--fr-drift",
        Math.random() * 100 - 50 + "px"
      );

      embers.appendChild(ember);

    }

    scene.appendChild(embers);

    const content = element(
      "div",
      "fr-expansion-content"
    );

    const closeButton = element(
      "button",
      "fr-button",
      "Return to Journal"
    );

    closeButton.type = "button";

    closeButton.addEventListener(
  "click",
  () => {

    closeOverlay();

    document.dispatchEvent(
      new CustomEvent(
        "witcher:final-revelation-closed"
      )
    );

  }
);
    content.append(
      entrance(
        element(
          "div",
          "fr-eyebrow",
          data.eyebrow
        ),
        .6
      ),

      entrance(
        element(
          "h1",
          "fr-expansion-title",
          data.title
        ),
        1.4
      ),

      element("div", "fr-line"),

      entrance(
        element(
          "h2",
          "fr-headliners",
          data.headliners
        ),
        2.5
      ),

      entrance(
        element(
          "div",
          "fr-supporting",
          data.supportingActs
        ),
        3.3
      ),

      entrance(
        element(
          "div",
          "fr-destination",
          data.destination
        ),
        4.2
      ),

      element("div", "fr-line"),

      entrance(
        element(
          "div",
          "fr-tagline",
          data.tagline
        ),
        5
      ),

      entrance(closeButton, 7)
    );

    scene.appendChild(content);

    document.dispatchEvent(
      new CustomEvent(
        "witcher:final-revelation"
      )
    );

  }


  // START CINEMATIC

  async function evaluate() {

    if (!isAuthorized()) {

  if (started) {

    version++;
    started = false;
    loading = false;

    const wasActive = Boolean(overlay);

    closeOverlay();

    if (wasActive) {

      document.dispatchEvent(
        new CustomEvent(
          "witcher:final-revelation-closed"
        )
      );

    }

  }

  return;

}

    if (started || !canStart()) return;

    started = true;

    createOverlay();

    if (wasRevealed()) {

      const success = await loadExpansion();

      if (
        !success &&
        overlay &&
        isAuthorized()
      ) {
        showInstruction();
      }

    } else {

      showSummoning();

    }

  }


  // SESSION MANAGEMENT

  function disconnect() {

    version++;

    listeners.forEach(
      unsubscribe => unsubscribe()
    );

    listeners = [];

    document.removeEventListener(
      "witcher:notifications-idle",
      evaluate
    );

    document.removeEventListener(
      "witcher:alerts-idle",
      evaluate
    );

    closeOverlay();

    playerId = null;
    player = null;
    control = null;

    started = false;
    loading = false;

  }


  function connect(uid) {

    disconnect();

    playerId = uid;

    listeners.push(
      onSnapshot(
        doc(db, "players", uid),
        snapshot => {

          if (playerId !== uid) return;

          player = snapshot.exists()
            ? snapshot.data()
            : null;

          evaluate();

        },
        error => {

          console.error(
            "Reveal player listener:",
            error.code
          );

          player = null;
          evaluate();

        }
      )
    );

    listeners.push(
      onSnapshot(
        doc(
          db,
          "players",
          uid,
          "controls",
          "game"
        ),
        snapshot => {

          if (playerId !== uid) return;

          control = snapshot.exists()
            ? snapshot.data()
            : null;

          evaluate();

        },
        error => {

          console.error(
            "Reveal control listener:",
            error.code
          );

          control = null;
          evaluate();

        }
      )
    );

    document.addEventListener(
      "witcher:notifications-idle",
      evaluate
    );

    document.addEventListener(
      "witcher:alerts-idle",
      evaluate
    );

  }


  return {
    connect,
    disconnect,
    evaluate,
    isActive: () => Boolean(overlay)
  };

}
