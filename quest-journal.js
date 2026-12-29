
import {
  auth,
  db,
  USERS,
  doc,
  collection,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "./firebase.js";

export function mountQuestJournal() {

  const $ = id => document.getElementById(id);

  const container = $("questList");

  const questIds = [
    "quest1",
    "quest2",
    "quest3",
    "quest4",
    "quest5"
  ];

  const numerals = ["I", "II", "III", "IV", "V"];

  let playerId = null;
  let player = null;
  let quests = {};
  let progress = {};
  let answers = {};
  let hint = null;

  let listeners = [];
  let version = 0;
  let ready = false;
  let busy = false;
  let loaded = new Set();
  let feedback = "";
  let drafts = {};

  // QUEST JOURNAL STYLES

  const style = document.createElement("style");

  style.textContent = `
    .qj-active {
      border: 1px solid #b29a70;
      background: rgba(20,17,12,.25);
      padding: 20px 15px;
      margin: 18px 0;
    }

    .qj-title {
      text-align: center;
      line-height: 1.4;
      font-size: 25px;
    }

    .qj-poem {
      white-space: pre-line;
      text-align: center;
      font-style: italic;
      font-size: 16px;
      line-height: 1.9;
      color: #e6d7b9;
      margin: 24px 0;
    }

    .qj-objective {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 0;
      font-size: 14px;
      line-height: 1.5;
      letter-spacing: 0;
      text-transform: none;
      cursor: pointer;
    }

    .qj-objective input {
      width: 19px;
      height: 19px;
      min-width: 19px;
      margin: 0;
      accent-color: #b29a70;
    }

    .qj-objective.done {
      color: #a8c995;
    }

    .qj-objective.done span {
      text-decoration: line-through;
    }

    .qj-progress {
      height: 5px;
      background: #211d17;
      margin-top: 16px;
    }

    .qj-progress-fill {
      height: 100%;
      background: #b29a70;
      transition: width .25s ease;
    }

    .qj-reward {
      color: #b29a70;
      text-align: center;
      font-size: 15px;
      line-height: 1.6;
      margin: 20px 0;
    }

    .qj-hint {
      border: none;
      background: transparent;
      color: #b29a70;
      font-size: 11px;
      letter-spacing: 1px;
      margin-top: 12px;
    }

    .qj-completed {
      border-color: rgba(168,201,149,.35);
    }

    .qj-completed h3 {
      color: #a8c995;
    }

    .qj-status {
      text-align: center;
      color: #b29a70;
      font-style: italic;
      font-size: 13px;
      line-height: 1.6;
    }

    .qj-answer {
      margin: 15px 0;
    }

    .qj-active button {
      margin-top: 10px;
    }

    @media(prefers-reduced-motion: reduce) {
      .qj-progress-fill {
        transition: none;
      }
    }
  `;

  document.head.append(style);


  // DOM HELPERS

  function element(tag, text, className) {

    const node = document.createElement(tag);

    if (text !== undefined) {
      node.textContent = text;
    }

    if (className) {
      node.className = className;
    }

    return node;

  }

  function button(text, disabled, action, className) {

    const node = element(
      "button",
      text,
      className
    );

    node.type = "button";
    node.disabled = disabled;

    node.addEventListener("click", action);

    return node;

  }

  function divider(parent) {
    parent.append(document.createElement("hr"));
  }

  function authorized() {

    return !!playerId
      && auth.currentUser?.uid === playerId
      && (
        playerId === USERS.test
        || playerId === USERS.witcher
      );

  }

  function activeQuest() {

    const quest = quests[player?.currentQuestId];

    return quest?.status === "active"
      ? quest
      : null;

  }

  function recordRef(group, id) {

    return doc(
      db,
      "players",
      playerId,
      group,
      id
    );

  }

  function selectedObjectives(quest) {

    const selected = progress[quest.id]?.objectives;

    return Array.isArray(selected)
      ? selected
      : [];

  }

  function allDone(quest) {

    const selected = selectedObjectives(quest);

    return quest.objectiveIds.every(
      id => selected.includes(id)
    );

  }


  // SAFE FIREBASE WRITES

  async function perform(action, successMessage) {

    if (!authorized() || !ready || busy) return;

    const currentVersion = version;

    busy = true;
    feedback = "Recording your progress...";

    render();

    try {

      await action();

      if (currentVersion !== version) return;

      feedback = successMessage || "";

    } catch (error) {

      if (currentVersion !== version) return;

      feedback =
        "The chronicles could not be updated. "
        + "Please try again.";

      console.error(error.code || error.message);

    } finally {

      if (currentVersion === version) {

        busy = false;

        render();

      }

    }

  }


  // OBJECTIVE PROGRESS

  function toggleObjective(quest, objectiveId, checked) {

    if (
      !authorized()
      || !ready
      || busy
      || activeQuest()?.id !== quest.id
      || progress[quest.id]?.submitted
    ) return;

    const selected = new Set(
      selectedObjectives(quest)
    );

    if (checked) {
      selected.add(objectiveId);
    } else {
      selected.delete(objectiveId);
    }

    const reference = recordRef(
      "questProgress",
      quest.id
    );

    perform(

      () => setDoc(reference, {

        objectives: [...selected],
        submitted: false,
        updatedAt: serverTimestamp()

      }),

      ""

    );

  }


  // COMPLETE QUEST

  function submitQuest(quest) {

    if (
      !authorized()
      || activeQuest()?.id !== quest.id
      || !allDone(quest)
      || progress[quest.id]?.submitted
    ) return;

    const reference = recordRef(
      "questProgress",
      quest.id
    );

    perform(

      () => setDoc(reference, {

        objectives: [...quest.objectiveIds],
        submitted: true,
        updatedAt: serverTimestamp()

      }),

      quest.completionMode === "manual"
        ? "Awaiting the Sorceress's approval."
        : "Quest submitted. Awaiting confirmation."

    );

  }


  // ENCRYPTED ANSWER

  function submitAnswer(quest) {

    if (
      !authorized()
      || activeQuest()?.id !== quest.id
      || quest.completionMode !== "answer"
    ) return;

    const answer = String(
      drafts[quest.id] || ""
    ).trim();

    if (!answer || answer.length > 100) return;

    const reference = recordRef(
      "questAnswers",
      quest.id
    );

    perform(

      () => setDoc(reference, {

        answer: answer,
        submittedAt: serverTimestamp()

      }),

      "Answer submitted to the Sorceress."

    );

  }


  // OFFICIAL HINT

  function requestHint(quest) {

    if (
      !authorized()
      || !ready
      || busy
      || hint
      || activeQuest()?.id !== quest.id
    ) return;

    const confirmed = confirm(

      "You have only one official hint "
      + "for your entire journey. Use it now?"

    );

    if (!confirmed) return;

    const reference = recordRef(
      "hintRequests",
      "officialHint"
    );

    perform(

      () => setDoc(reference, {

        questId: quest.id,
        createdAt: serverTimestamp()

      }),

      "Your request has reached the Sorceress."

    );

  }


  // ACTIVE QUEST CARD

  function renderActiveQuest(quest) {

    const card = element(
      "article",
      undefined,
      "qj-active"
    );

    const submitted =
      progress[quest.id]?.submitted === true;

    const selected = selectedObjectives(quest);

    const disabled =
      busy || !ready || submitted;

    const heading = element(

      "p",

      "Main Quest · " + quest.numeral,

      "eyebrow"

    );

    heading.style.textAlign = "center";

    card.append(

      heading,

      element("h2", quest.title, "qj-title"),

      element(
        "p",
        "Active quest",
        "qj-status"
      )

    );

    divider(card);

    card.append(

      element(
        "p",
        quest.description,
        "qj-poem"
      )

    );

    divider(card);


    // ANSWER-BASED QUEST

    if (quest.completionMode === "answer") {

      card.append(

        element("p", "Objective", "eyebrow"),

        element(
          "p",
          quest.objectives[0] || "Solve the puzzle"
        )

      );

      const input = document.createElement("input");

      input.className = "qj-answer";

      input.placeholder =
        quest.answerPlaceholder
        || "Enter your answer";

      input.maxLength = 100;
      input.autocomplete = "off";
      input.disabled = busy || !ready;

      input.setAttribute(
        "aria-label",
        "Encrypted answer"
      );

      input.value =
        drafts[quest.id]
        ?? answers[quest.id]?.answer
        ?? "";

      const submit = button(

        "Submit Answer",

        busy || !ready || !input.value.trim(),

        () => submitAnswer(quest)

      );

      drafts[quest.id] = input.value;

      input.addEventListener("input", () => {

        drafts[quest.id] = input.value;

        submit.disabled =
          busy || !ready || !input.value.trim();

      });

      input.addEventListener("keydown", event => {

        if (
          event.key === "Enter"
          && !submit.disabled
        ) {

          event.preventDefault();

          submitAnswer(quest);

        }

      });

      card.append(input, submit);

      if (answers[quest.id]?.answer) {

        card.append(

          element(

            "p",

            "An answer has been submitted. "
            + "You may try again if needed.",

            "qj-status"

          )

        );

      }

    } else {


      // OBJECTIVE CHECKLIST

      card.append(

        element("p", "Objectives", "eyebrow")

      );

      quest.objectives.forEach((objective, index) => {

        const objectiveId =
          quest.objectiveIds[index];

        const checked =
          selected.includes(objectiveId);

        const label = element(

          "label",

          undefined,

          "qj-objective"
          + (checked ? " done" : "")

        );

        const checkbox =
          document.createElement("input");

        checkbox.type = "checkbox";
        checkbox.checked = checked;
        checkbox.disabled = disabled;

        checkbox.addEventListener("change", () => {

          toggleObjective(
            quest,
            objectiveId,
            checkbox.checked
          );

        });

        label.append(

          checkbox,

          element("span", objective)

        );

        card.append(label);

      });

      const total = quest.objectiveIds.length;

      const completed = quest.objectiveIds.filter(
        id => selected.includes(id)
      ).length;

      const track = element(
        "div",
        undefined,
        "qj-progress"
      );

      const fill = element(
        "div",
        undefined,
        "qj-progress-fill"
      );

      fill.style.width =
        (total ? completed / total * 100 : 0) + "%";

      track.append(fill);

      card.append(

        track,

        element(

          "p",

          completed + "/" + total
          + " objectives completed",

          "qj-status"

        )

      );

      divider(card);

      card.append(

        element("p", "Quest Reward", "eyebrow"),

        element(
          "p",
          quest.rewardLabel,
          "qj-reward"
        )

      );

      let submitLabel = "Complete Quest";

      if (quest.completionMode === "manual") {

        submitLabel = "Request Approval";

      }

      if (submitted) {

        submitLabel =
          quest.completionMode === "manual"
            ? "Awaiting Approval"
            : "Quest Submitted";

      }

      card.append(

        button(

          submitLabel,

          disabled || !allDone(quest),

          () => submitQuest(quest)

        )

      );

    }


    // ANSWER QUEST REWARD

    if (quest.completionMode === "answer") {

      divider(card);

      card.append(

        element("p", "Quest Reward", "eyebrow"),

        element(
          "p",
          quest.rewardLabel,
          "qj-reward"
        )

      );

    }


    // HINT BUTTON

    card.append(

      button(

        hint
          ? "Official hint used · 0 remaining"
          : "Request a hint · 1 remaining",

        busy || !ready || !!hint || submitted,

        () => requestHint(quest),

        "qj-hint"

      )

    );

    if (feedback) {

      const status = element(
        "p",
        feedback,
        "qj-status"
      );

      status.setAttribute("role", "status");

      card.append(status);

    }

    return card;

  }


  // COMPLETED QUEST

  function renderCompletedQuest(quest) {

    const card = element(

      "article",

      undefined,

      "quest-card qj-completed"

    );

    card.append(

      element(

        "p",

        "Main Quest · " + quest.numeral,

        "eyebrow"

      ),

      element("h3", "✓ " + quest.title),

      element(
        "p",
        "Quest completed",
        "subtitle"
      ),

      element(
        "p",
        quest.rewardLabel,
        "qj-reward"
      )

    );

    return card;

  }


  // LOCKED QUEST

  function renderLockedQuest(index) {

    const card = element(

      "article",

      undefined,

      "quest-card locked"

    );

    card.append(

      element(

        "p",

        "Main Quest · " + numerals[index],

        "eyebrow"

      ),

      element("h3", "Undiscovered"),

      element("p", "Locked", "subtitle")

    );

    return card;

  }


  // RENDER JOURNAL

  function render() {

    container.replaceChildren();

    const completed = questIds.filter(

      id => quests[id]?.status === "completed"

    ).length;

    $("questProgress").textContent =
      "Completed · " + completed + "/5";

    if (!playerId) return;

    if (!ready) {

      container.append(

        element(

          "p",

          feedback || "Consulting the chronicles...",

          "subtitle"

        )

      );

      return;

    }

    if (!player?.gameStarted) {

      container.append(

        element(

          "p",

          "Your contract has not yet begun. "
          + "Await the Sorceress's command.",

          "subtitle"

        )

      );

    } else if (player.mainQuestsCompleted) {

      container.append(

        element(

          "p",

          "Your main quests are complete. "
          + "Destiny awaits.",

          "subtitle"

        )

      );

    } else if (player.awaitingManualUnlock) {

      container.append(

        element(

          "p",

          "Your next contract awaits. "
          + "Seek the Sorceress.",

          "subtitle"

        )

      );

    }

    const current = activeQuest();

    if (current) {

      container.append(
        renderActiveQuest(current)
      );

    }

    questIds.forEach((id, index) => {

      const quest = quests[id];

      if (quest?.status === "active") return;

      if (quest?.status === "completed") {

        container.append(
          renderCompletedQuest(quest)
        );

      } else {

        container.append(
          renderLockedQuest(index)
        );

      }

    });

  }


  // FIREBASE CONNECTION

  function disconnect() {

    version++;

    listeners.forEach(stop => stop());

    listeners = [];

    playerId = null;
    player = null;
    quests = {};
    progress = {};
    answers = {};
    hint = null;

    ready = false;
    busy = false;
    loaded = new Set();
    feedback = "";
    drafts = {};

    render();

  }

  function connect(uid) {

    disconnect();

    if (
      auth.currentUser?.uid !== uid
      || (
        uid !== USERS.test
        && uid !== USERS.witcher
      )
    ) return;

    playerId = uid;

    const currentVersion = version;

    render();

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

          },

          error => {

            if (currentVersion !== version) return;

            loaded.delete(name);

            ready = false;

            feedback =
              "The chronicles are unavailable. "
              + "Refresh the journal.";

            console.error(error.code);

            render();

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

      doc(db, "players", uid),

      snapshot => {

        const previousQuest =
          player?.currentQuestId;

        player = snapshot.exists()
          ? snapshot.data()
          : null;

        if (
          previousQuest !== player?.currentQuestId
        ) {

          feedback = "";

        }

      }

    );

    listen(

      "quests",

      collection(db, "players", uid, "quests"),

      snapshot => {

        quests = collectionData(snapshot);

      }

    );

    listen(

      "progress",

      collection(
        db, "players", uid, "questProgress"
      ),

      snapshot => {

        progress = collectionData(snapshot);

      }

    );

    listen(

      "answers",

      collection(
        db, "players", uid, "questAnswers"
      ),

      snapshot => {

        answers = collectionData(snapshot);

      }

    );

    listen(

      "hint",

      doc(
        db, "players", uid,
        "hintRequests", "officialHint"
      ),

      snapshot => {

        hint = snapshot.exists()
          ? snapshot.data()
          : null;

      }

    );

  }

  return {

    connect,
    disconnect

  };

}
