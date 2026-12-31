
let notificationQueue = [];
let isPlaying = false;
let activeNotificationId = null;
let notificationTimer = null;
let nextTimer = null;
let activePlayer = null;
let seen = new Set();
let audioContext = null;

const DISPLAY_TIME = 8000;

const STYLES = `

#witcher-notification-hud {
  position: fixed;
  top: max(24px, env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  width: calc(100% - 32px);
  max-width: 440px;
  z-index: 10000;
  pointer-events: none;
  font-family: Georgia, serif;
  color: #e6d7b9;
}

.wn-notification {
  position: relative;
  padding: 24px 20px;
  background: linear-gradient(
    180deg,
    rgba(23,21,17,.98),
    rgba(31,27,21,.97)
  );
  border-top: 1px solid #b29a70;
  border-bottom: 1px solid #b29a70;
  box-shadow: 0 12px 40px rgba(0,0,0,.65);
  text-align: center;
  animation: wn-enter .65s ease both;
}

.wn-ornament {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 15px;
  margin-bottom: 18px;
  color: #b29a70;
}

.wn-ornament::before,
.wn-ornament::after {
  content: "";
  height: 1px;
  width: 65px;
  background: linear-gradient(
    90deg,
    transparent,
    #b29a70
  );
}

.wn-ornament::after {
  transform: rotate(180deg);
}

.wn-diamond {
  width: 30px;
  height: 30px;
  border: 1px solid #b29a70;
  transform: rotate(45deg);
  display: grid;
  place-items: center;
}

.wn-diamond span {
  transform: rotate(-45deg);
  font-size: 19px;
}

.wn-eyebrow {
  font-size: 10px;
  letter-spacing: 4px;
  color: #b29a70;
  text-transform: uppercase;
  margin-bottom: 9px;
}

.wn-title {
  font-size: clamp(19px, 5vw, 25px);
  font-weight: 400;
  letter-spacing: 2px;
  line-height: 1.4;
  text-transform: uppercase;
  margin: 0 0 20px;
}

.wn-rewards {
  border-top: 1px solid rgba(178,154,112,.3);
  border-bottom: 1px solid rgba(178,154,112,.3);
  padding: 10px 0;
}

.wn-reward {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  text-align: left;
  padding: 7px 0;
  font-size: 13px;
  animation: wn-reward-in .5s ease both;
}

.wn-reward-value {
  color: #c5ae7c;
  text-align: right;
}

.wn-negative {
  color: #bd7968;
}

.wn-flavor {
  margin-top: 16px;
  color: #a99a80;
  font-size: 12px;
  font-style: italic;
  line-height: 1.6;
}

.wn-next {
  margin-top: 20px;
  padding-top: 15px;
  border-top: 1px solid rgba(178,154,112,.3);
}

.wn-next-title {
  font-size: 16px;
  letter-spacing: 1px;
}

.wn-timer {
  position: absolute;
  bottom: 0;
  left: 0;
  height: 2px;
  width: 100%;
  background: #b29a70;
  transform-origin: left;
  animation: wn-countdown 8s linear forwards;
}

.wn-leaving {
  animation: wn-exit .6s ease both;
}

@keyframes wn-enter {
  from {
    opacity: 0;
    transform: translateY(-15px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes wn-exit {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
    transform: translateY(-10px);
  }
}

@keyframes wn-reward-in {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes wn-countdown {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}

.wn-artefact {
  position: relative;
  padding: 20px 0;
  overflow: hidden;
  background: radial-gradient(
    ellipse at center,
    rgba(178,154,112,.16),
    transparent 70%
  );
}

.wn-sign-image {
  display: block;
  width: 100px;
  height: 100px;
  object-fit: contain;
  margin: 10px auto 24px;
  filter:
    brightness(0)
    saturate(100%)
    invert(75%)
    sepia(25%);
  animation:
    wn-sign-reveal 1.6s ease both,
    wn-sign-glow 3s 1.6s ease-in-out infinite;
}

.wn-sign-name {
  font-size: 30px;
  letter-spacing: 6px;
  color: #e6d7b9;
  margin: 12px 0;
  animation: wn-reward-in .8s .6s both;
}

.wn-sign-quote {
  font-size: 14px;
  font-style: italic;
  line-height: 1.7;
  color: #b29a70;
  animation: wn-reward-in .8s .9s both;
}

.wn-sign-progress {
  border-top: 1px solid rgba(178,154,112,.3);
  padding-top: 18px;
  margin-top: 12px;
}

.wn-sign-diamonds {
  display: flex;
  justify-content: center;
  gap: 14px;
  margin: 18px 0 8px;
}

.wn-sign-diamond {
  width: 10px;
  height: 10px;
  border: 1px solid #74654c;
  transform: rotate(45deg);
}

.wn-sign-diamond.acquired {
  background: #b29a70;
  border-color: #b29a70;
  box-shadow: 0 0 12px #b29a7088;
}

.wn-final-sign {
  margin-top: 20px;
  font-size: 17px;
  letter-spacing: 3px;
  color: #e6d7b9;
  animation: wn-reward-in 1s 1.5s both;
}

@keyframes wn-sign-reveal {
  0% {
    opacity: 0;
    transform: scale(.4) rotate(-15deg);
  }
  65% {
    opacity: 1;
    transform: scale(1.12);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes wn-sign-glow {
  0%, 100% {
    filter:
      brightness(0)
      saturate(100%)
      invert(75%)
      sepia(25%)
      drop-shadow(0 0 5px #b29a7055);
  }
  50% {
    filter:
      brightness(0)
      saturate(100%)
      invert(75%)
      sepia(25%)
      drop-shadow(0 0 22px #d8bd85);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wn-sign-image,
  .wn-sign-name,
  .wn-sign-quote,
  .wn-final-sign {
    animation: none !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .wn-notification,
  .wn-reward,
  .wn-leaving,
  .wn-timer {
    animation: none !important;
  }
}

`;


// INITIALIZE HUD

function initializeHUD() {

  if (!document.getElementById(
    "witcher-notification-styles"
  )) {

    const style = document.createElement("style");

    style.id = "witcher-notification-styles";
    style.textContent = STYLES;

    document.head.appendChild(style);

  }

  let hud = document.getElementById(
    "witcher-notification-hud"
  );

  if (!hud) {

    hud = document.createElement("div");

    hud.id = "witcher-notification-hud";

    hud.setAttribute("aria-live", "polite");

    document.body.appendChild(hud);

  }

  return hud;

}


// ORIGINAL SOUND EFFECT

export function enableQuestSound() {

  try {

    const AudioClass =
      window.AudioContext ||
      window.webkitAudioContext;

    if (!AudioClass) return;

    if (!audioContext) {

      audioContext = new AudioClass();

    }

    audioContext.resume().catch(() => {});

  } catch (error) {

    // Sound is optional.

  }

}


function playQuestSound() {

  if (
    !audioContext ||
    audioContext.state !== "running"
  ) return;

  const now = audioContext.currentTime;

  [220, 329.63, 440].forEach(
    (frequency, index) => {

      const oscillator =
        audioContext.createOscillator();

      const gain =
        audioContext.createGain();

      const start = now + index * .12;

      oscillator.type = "sine";

      oscillator.frequency.value = frequency;

      gain.gain.setValueAtTime(.001, start);

      gain.gain.exponentialRampToValueAtTime(
        .035,
        start + .08
      );

      gain.gain.exponentialRampToValueAtTime(
        .001,
        start + 1.2
      );

      oscillator.connect(gain);

      gain.connect(audioContext.destination);

      oscillator.start(start);

      oscillator.stop(start + 1.3);

    }
  );

}


// SAFE HTML ELEMENTS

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


// SESSION MANAGEMENT

export function connectQuestNotifications(
  playerId
) {

  disconnectQuestNotifications();

  activePlayer = playerId;

  try {

    const stored = JSON.parse(
      localStorage.getItem(
        `witcher_quest_notifications_${playerId}`
      ) || "[]"
    );

    seen = new Set(
      Array.isArray(stored) ? stored : []
    );

  } catch {

    seen = new Set();

  }

  initializeHUD();

}


export function disconnectQuestNotifications() {

  clearTimeout(notificationTimer);

  clearTimeout(nextTimer);

  notificationQueue = [];

  isPlaying = false;
activeNotificationId = null;
  activePlayer = null;

  seen = new Set();

  const hud = document.getElementById(
    "witcher-notification-hud"
  );

  if (hud) {

    hud.replaceChildren();

  }

}


function markAsSeen(id) {

  seen.add(id);

  if (!activePlayer) return;

  try {

    localStorage.setItem(
      `witcher_quest_notifications_${activePlayer}`,
      JSON.stringify([...seen])
    );

  } catch {

    // In-memory deduplication remains active.

  }

}

export function isQuestNotificationBusy() {

  return isPlaying || notificationQueue.length > 0;

}

export function hasQuestNotificationFinished(id) {

  return Boolean(
    activePlayer &&
    id &&
    seen.has(id) &&
    activeNotificationId !== id
  );

}

export function resumeQuestNotifications() {

  showNextNotification();

}
// NOTIFICATION QUEUE

export function queueQuestNotification(
  id,
  data
) {

  if (!activePlayer || !id || !data) return;

  const supported = [
  "quest_completed",
  "quest_unlocked",
  "quest_updated",
  "item_acquired",
  "contract_discovered",
  "contract_completed"
];

  if (!supported.includes(data.category)) {

    return;

  }

  if (
  seen.has(id) ||
  activeNotificationId === id
) return;

  if (
    notificationQueue.some(
      item => item.id === id
    )
  ) return;

  notificationQueue.push({
    id,
    data
  });

  showNextNotification();

}


// REWARD ROW

function rewardRow(label, value, negative) {

  const row = element(
    "div",
    "wn-reward"
  );

  row.appendChild(
    element("span", "", label)
  );

  row.appendChild(
    element(
      "span",
      negative
        ? "wn-reward-value wn-negative"
        : "wn-reward-value",
      value
    )
  );

  return row;

}

function renderContractReward(data) {

  const validSigns = [
    "aard",
    "axii",
    "igni",
    "quen",
    "yrden"
  ];

  const sign = String(
    data.sign || ""
  ).toLowerCase();

  const artefact = element(
    "div",
    "wn-artefact"
  );

  if (validSigns.includes(sign)) {

    const image = element(
      "img",
      "wn-sign-image"
    );

    image.src = "assets/" + sign + ".png";
    image.alt = sign.toUpperCase();

    artefact.appendChild(image);

  }

  artefact.appendChild(
    element(
      "div",
      "wn-eyebrow",
      "Ancient Artefact Acquired"
    )
  );

  artefact.appendChild(
    element(
      "div",
      "wn-sign-name",
      sign.toUpperCase()
    )
  );

  if (data.quote) {

    artefact.appendChild(
      element(
        "div",
        "wn-sign-quote",
        data.quote
      )
    );

  }

  const collected = Math.min(
    5,
    Math.max(
      0,
      Number(data.signsCollected) || 0
    )
  );

  const progress = element(
    "div",
    "wn-sign-progress"
  );

  progress.appendChild(
    element(
      "div",
      "wn-eyebrow",
      "Signs Collected · " + collected + "/5"
    )
  );

  const diamonds = element(
    "div",
    "wn-sign-diamonds"
  );

  for (let i = 0; i < 5; i++) {

    const diamond = element(
      "span",
      "wn-sign-diamond"
      + (i < collected ? " acquired" : "")
    );

    diamonds.appendChild(diamond);

  }

  progress.appendChild(diamonds);

  artefact.appendChild(progress);

  if (collected === 5) {

    artefact.appendChild(
      element(
        "div",
        "wn-final-sign",
        "Destiny awaits."
      )
    );

    artefact.appendChild(
      element(
        "div",
        "wn-flavor",
        "Five Signs. One mystery remains."
      )
    );

  }

  return artefact;

}


// RENDER NOTIFICATION

function showNextNotification() {

  if (
    isPlaying ||
    !notificationQueue.length ||
    !activePlayer
  ) return;

  const overlay = document.getElementById(
    "notificationOverlay"
  );

  if (overlay && !overlay.hidden) return;
  if (document.body.classList.contains("fr-active")) return;

  const { id, data } =
  notificationQueue.shift();

isPlaying = true;
activeNotificationId = id;

  const hud = initializeHUD();

  const notification = element(
    "div",
    "wn-notification"
  );

  const completed =
    data.category === "quest_completed";
  const contractCompleted =
  data.category === "contract_completed";

const contractDiscovered =
  data.category === "contract_discovered";

  const titles = {
  quest_completed: "Quest Completed",
  quest_unlocked: "New Quest",
  quest_updated: "Quest Updated",
  item_acquired: "Item Acquired",
  contract_discovered: "New Contract Discovered",
  contract_completed: "Hidden Contract Completed"
};


  // ORNAMENT

  const ornament = element(
    "div",
    "wn-ornament"
  );

  const diamond = element(
    "div",
    "wn-diamond"
  );

  diamond.appendChild(
    element(
      "span",
      "",
(completed || contractCompleted) ? "✓" : "✦"    )
  );

  ornament.appendChild(diamond);

  notification.appendChild(ornament);


  // TITLE

  notification.appendChild(
    element(
      "div",
      "wn-eyebrow",
      titles[data.category]
    )
  );

  notification.appendChild(
    element(
      "div",
      "wn-title",
      data.questTitle ||
      data.contractTitle ||
      data.itemTitle ||
      data.text ||
      ""
    )
  );
// HIDDEN CONTRACT REWARDS

if (contractCompleted) {

  notification.appendChild(
    renderContractReward(data)
  );

}

if (contractDiscovered) {

  notification.appendChild(
    element(
      "div",
      "wn-flavor",
      "A new mystery awaits."
    )
  );

}

  // COMPLETION REWARDS

  if (completed) {

    const rewards = element(
      "div",
      "wn-rewards"
    );

    if (data.xp > 0) {

      rewards.appendChild(
        rewardRow(
          "Experience",
          `+${data.xp} XP`
        )
      );

    }

    if (data.crowns > 0) {

      rewards.appendChild(
        rewardRow(
          "Crowns",
          `+${data.crowns}`
        )
      );

    }

    if (Array.isArray(data.statChanges)) {

      data.statChanges.forEach(change => {

        const difference =
          Number(change.difference);

        if (!Number.isFinite(difference)) return;

        const sign =
          difference >= 0 ? "+" : "−";

        rewards.appendChild(
          rewardRow(
            change.label,
            sign + Math.abs(difference),
            difference < 0
          )
        );

      });

    }

    if (Array.isArray(data.items)) {

      data.items.forEach(item => {

        rewards.appendChild(
          rewardRow(
            "Reward unlocked",
            typeof item === "string"
              ? item
              : item.name || item.title || "Reward"
          )
        );

      });

    }

    [...rewards.children].forEach(
      (row, index) => {

        row.style.animationDelay =
          `${.25 + index * .15}s`;

      }
    );

    if (rewards.children.length) {

      notification.appendChild(rewards);

    }

  }


  // FLAVOR TEXT

  if (data.flavorText) {

    notification.appendChild(
      element(
        "div",
        "wn-flavor",
        data.flavorText
      )
    );

  }


  // NEXT QUEST

  if (data.nextQuestTitle) {

    const next = element(
      "div",
      "wn-next"
    );

    next.appendChild(
      element(
        "div",
        "wn-eyebrow",
        "New Quest"
      )
    );

    next.appendChild(
      element(
        "div",
        "wn-next-title",
        data.nextQuestTitle
      )
    );

    notification.appendChild(next);

  } else if (data.finalQuest) {

    notification.appendChild(
      element(
        "div",
        "wn-next wn-eyebrow",
        "Awaiting the Final Revelation"
      )
    );

  }


  // DISPLAY

  notification.appendChild(
    element("div", "wn-timer")
  );

hud.replaceChildren(notification);

 if (completed || contractCompleted) {

  playQuestSound();

}


  // AUTOMATIC DISMISSAL

  notificationTimer = setTimeout(() => {

    notification.classList.add("wn-leaving");

    nextTimer = setTimeout(() => {

     notification.remove();

markAsSeen(id);

activeNotificationId = null;
isPlaying = false;

showNextNotification();

if (!isQuestNotificationBusy()) {

  document.dispatchEvent(
    new CustomEvent(
      "witcher:notifications-idle"
    )
  );

}

    }, 600);

  }, DISPLAY_TIME);

}
