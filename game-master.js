
import {
  auth,
  db,
  USERS,
  doc,
  collection,
  onSnapshot
} from "./firebase.js";

import {
  startQuestGame,
  completeQuest,
  unlockNextQuest
} from "./quest-engine.js";
import { resetTestGame } from "./test-reset.js";
export function mountGameMaster({
  isContractBusy = () => false,
  beforeReset = () => {},
  afterReset = () => {}
} = {}) {
  const $ = id => document.getElementById(id);

  const section = document.createElement("section");

  section.className = "frame admin-section";

  section.innerHTML = `
    <h3 class="admin-heading">
      Game Master Controls
    </h3>

    <p id="gmMode" class="eyebrow">
      TEST MODE
    </p>

    <p id="gmStatus" class="subtitle">
      Awaiting the Witcher...
    </p>

    <button id="gmStart" disabled>
      Start Game
    </button>

    <hr>

    <p class="eyebrow">Active Quest</p>

    <h2 id="gmQuest">
      No active quest
    </h2>

    <div id="gmObjectives"></div>

    <p id="gmAnswer"></p>

    <button id="gmApprove" disabled>
      Approve Quest
    </button>

    <button id="gmUnlock" disabled>
      Unlock Next Quest
    </button>

    <button id="gmRetry" disabled>
      Retry Automatic Processing
    </button>

    <hr>

    <p class="eyebrow">
      Official Hint Requests
    </p>

    <p id="gmHint" class="subtitle">
      No official hint requested.
    </p>
<div id="gmResetSection" hidden>

  <hr>

  <p class="eyebrow">
    Test Player Management
  </p>

  <button id="gmReset"
          style="
            background:#38241e;
            border-color:#a65d4e;
            color:#d49b8b;
          "
          disabled>
    ↻ Reset Test Game
  </button>

  <p class="footer-note">
    Return the Test Witcher to
    the beginning of his Path.
  </p>

</div>
    <p id="gmFeedback"
       class="feedback"
       role="status"></p>

    <p class="footer-note">
      Automatic processing requires
      an active Sorceress connection.
    </p>
  `;

  $("currentQuest")
    .closest("section")
    .after(section);

  let playerId = USERS.test;
  let mode = "test";

  let player = null;
  let quests = {};
  let progress = {};
  let answers = {};
  let hint = null;

  let listeners = [];
  let version = 0;
  let busy = false;
  let resetting = false;
  let ready = false;
  let pending = false;

  let loaded = new Set();
  let lastAttempt = "";

  function authorized() {

    return auth.currentUser?.uid === USERS.admin;

  }

  function clearListeners() {

    listeners.forEach(stop => stop());

    listeners = [];

  }

  function activeQuest() {

    return quests[player?.currentQuestId] || null;

  }

  function objectivesComplete(quest) {

    const record = progress[quest.id];

    return record?.submitted === true
      && Array.isArray(record.objectives)
      && quest.objectiveIds.every(
        id => record.objectives.includes(id)
      );

  }

  function feedback(message) {

    $("gmFeedback").textContent = message;

  }

  function render() {

    const quest = activeQuest();

   const available =
  authorized()
  && ready
  && !busy
  && !resetting
  && !!player;

$("gmResetSection").hidden =
  mode !== "test";

$("gmReset").disabled =
  !available
  || mode !== "test"
  || playerId !== USERS.test
  || isContractBusy();

$("testMode").disabled =
  resetting || busy || isContractBusy();

$("liveMode").disabled =
  resetting || busy || isContractBusy();

$("adminLogout").disabled =
  resetting || busy || isContractBusy();

    $("gmMode").textContent =
      mode.toUpperCase() + " MODE";

    $("gmStatus").textContent = !ready
      ? "Connecting to the chronicles..."
      : !player
        ? "The Witcher has not entered the journal."
        : player.mainQuestsCompleted
          ? "All main quests completed."
          : player.gameStarted
            ? "The Path is active."
            : "Awaiting your command.";

    $("gmStart").disabled =
      !available || !!player?.gameStarted;

    $("gmApprove").disabled =
      !available
      || quest?.completionMode !== "manual"
      || !objectivesComplete(quest);

    $("gmUnlock").disabled =
      !available
      || !player?.awaitingManualUnlock
      || !!player?.currentQuestId;

    $("gmRetry").disabled =
      !available
      || !quest
      || quest.completionMode === "manual";

    $("gmQuest").textContent = quest
      ? quest.numeral + " · " + quest.title
      : player?.awaitingManualUnlock
        ? "Awaiting manual unlock"
        : "No active quest";

    $("gmObjectives").replaceChildren();

    if (quest) {

      const completed =
        progress[quest.id]?.objectives || [];

      quest.objectives.forEach((objective, index) => {

        const line = document.createElement("p");

        line.style.fontSize = "14px";

        const done = completed.includes(
          quest.objectiveIds[index]
        );

        line.style.color = done
          ? "#a8c995"
          : "#c6b18a";

        line.textContent =
          (done ? "✓ " : "☐ ") + objective;

        $("gmObjectives").append(line);

      });

    }

    const answer = quest
      ? answers[quest.id]?.answer
      : null;

    $("gmAnswer").textContent = answer
      ? "Submitted answer: " + answer
      : "";

    $("gmHint").textContent = hint
      ? "Official hint requested for "
        + (quests[hint.questId]?.title || hint.questId)
        + "."
      : "No official hint requested.";

  }

  function describeResult(result) {

    const messages = {

      "started":
        "The Path has begun.",

      "completed":
        "Quest completed. Rewards granted.",

      "unlocked":
        "The next quest has been unlocked.",

      "already-started":
        "The game has already started.",

      "already-completed":
        "This quest is already completed.",

      "incorrect-answer":
        "Incorrect answer. Awaiting another attempt.",

      "awaiting-answer":
        "Awaiting the Witcher's answer.",

      "awaiting-objectives":
        "Awaiting completed objectives.",

      "awaiting-approval":
        "Awaiting your approval.",

      "nothing-to-unlock":
        "No quest is awaiting manual unlock.",

      "not-active":
        "This quest is no longer active."

    };

    return messages[result.status]
      || result.status;

  }

  async function execute(action, confirmation) {

    if (!authorized() || !ready || busy) return;

    if (
      mode === "live"
      && confirmation
      && !confirm(confirmation)
    ) return;

    const currentVersion = version;

    busy = true;

    render();

    feedback("Working...");

    try {

      const result = await action();

      if (currentVersion !== version) return;

      feedback(describeResult(result));

    } catch (error) {

      if (currentVersion !== version) return;

      feedback(
        "Unable to process: "
        + (error.code || error.message)
      );

      console.error(error);

    } finally {

      busy = false;

      render();

      if (pending) {

        pending = false;

        queueMicrotask(processAutomatically);

      }

    }

  }

  async function processAutomatically() {

    if (!authorized() || !ready) return;

    if (busy) {

      pending = true;

      return;

    }

    const quest = activeQuest();

    if (!quest || quest.status !== "active") return;

    let signature = "";

    if (quest.completionMode === "automatic") {

      if (!objectivesComplete(quest)) return;

      signature = playerId + ":" + quest.id;

    } else if (quest.completionMode === "answer") {

      const record = answers[quest.id];

      if (!record?.answer) return;

      signature = playerId
        + ":" + quest.id
        + ":" + record.answer
        + ":" + (
          record.submittedAt?.toMillis?.() || 0
        );

    } else {

      return;

    }

    if (signature === lastAttempt) return;

    lastAttempt = signature;

    const target = playerId;
    const questId = quest.id;

    await execute(
      () => completeQuest(target, questId)
    );

  }

  function connect(nextMode) {

    clearListeners();

    const currentVersion = ++version;

    mode = nextMode;

    playerId = mode === "test"
      ? USERS.test
      : USERS.witcher;

    player = null;
    quests = {};
    progress = {};
    answers = {};
    hint = null;

    ready = false;
    loaded = new Set();
    lastAttempt = "";

    feedback("");

    render();

    if (!authorized()) return;

    function listen(name, reference, receive) {

      listeners.push(

        onSnapshot(

          reference,

          snapshot => {

            if (currentVersion !== version) return;

            receive(snapshot);

            loaded.add(name);

            ready = loaded.size === 5;

            render();

            processAutomatically();

          },

          error => {

            if (currentVersion !== version) return;

            loaded.delete(name);

            ready = false;

            render();

            feedback(
              "Connection error: "
              + (error.code || error.message)
            );

          }

        )

      );

    }

    function collectionData(snapshot) {

      return Object.fromEntries(

        snapshot.docs.map(item => [
          item.id,
          item.data()
        ])

      );

    }

    listen(

      "player",

      doc(db, "players", playerId),

      snapshot => {

        player = snapshot.exists()
          ? snapshot.data()
          : null;

      }

    );

    listen(

      "quests",

      collection(
        db, "players", playerId, "quests"
      ),

      snapshot => {

        quests = collectionData(snapshot);

      }

    );

    listen(

      "progress",

      collection(
        db, "players", playerId, "questProgress"
      ),

      snapshot => {

        progress = collectionData(snapshot);

      }

    );

    listen(

      "answers",

      collection(
        db, "players", playerId, "questAnswers"
      ),

      snapshot => {

        answers = collectionData(snapshot);

      }

    );

    listen(

      "hint",

      doc(
        db, "players", playerId,
        "hintRequests", "officialHint"
      ),

      snapshot => {

        hint = snapshot.exists()
          ? snapshot.data()
          : null;

      }

    );

  }

  $("gmStart").addEventListener(

    "click",

    () => {

      const target = playerId;

      execute(
        () => startQuestGame(target),
        "Start the LIVE GAME for Lord Tare?"
      );

    }

  );

  $("gmApprove").addEventListener(

    "click",

    () => {

      const quest = activeQuest();

      if (!quest) return;

      const target = playerId;

      execute(

        () => completeQuest(
          target,
          quest.id,
          { manualApproval: true }
        ),

        "Approve this quest for Lord Tare?"

      );

    }

  );

  $("gmUnlock").addEventListener(

    "click",

    () => {

      const target = playerId;

      execute(
        () => unlockNextQuest(target),
        "Unlock the next quest for Lord Tare?"
      );

    }

  );

$("gmReset").addEventListener(

  "click",

  async () => {

    if (
      !authorized()
      || mode !== "test"
      || playerId !== USERS.test
      || !ready
      || busy
|| resetting
|| isContractBusy()
) return;


    const confirmation = prompt(

      "RESET TEST GAME\n\n"
      + "Close the Test Witcher's journal "
      + "and any other admin tabs before continuing.\n\n"
      + "All test progress, rewards, messages "
      + "and acquired Signs will be lost.\n\n"
      + "Lord Tare's live game will remain untouched.\n\n"
      + "Type RESET to confirm."

    );

    if (confirmation !== "RESET") return;
if (isContractBusy()) {
  feedback("Wait for automatic processing to finish.");
  return;
}

   resetting = true;

beforeReset();

version++;

    clearListeners();

    ready = false;

    pending = false;

    lastAttempt = "";

    render();

    $("adminDashboard").inert = true;

    feedback(
      "Returning the Witcher "
      + "to the beginning of his Path..."
    );


    try {

      await resetTestGame();

      resetting = false;

      connect("test");

      feedback(
        "Test game reset successfully. "
        + "A new adventure awaits."
      );

    } catch (error) {

      console.error(error);

      resetting = false;

      connect("test");

      feedback(
        "Reset failed: "
        + (error.code || error.message)
      );

  } finally {

  resetting = false;

  afterReset();

  $("adminDashboard").inert = false;

  render();

}

  }

);

  $("gmRetry").addEventListener(

    "click",

    () => {

      lastAttempt = "";

      processAutomatically();

    }

  );

 return {

  connect,

  isBusy: () => busy || resetting,

  refresh: render,

  disconnect() {

      version++;

      clearListeners();

      ready = false;

      pending = false;

      render();

    }

  };

}
