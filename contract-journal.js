
import {
  auth,
  db,
  USERS,
  doc,
  collection,
  addDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "./firebase.js";

export function mountContractJournal() {

  const list = document.getElementById("contractList");
  const counter = document.getElementById("contractProgress");

  const style = document.createElement("style");

  style.textContent = `
    .hc-card {
      position: relative;
      overflow: hidden;
      border: 1px solid rgba(178,154,112,.4);
      background: rgba(20,17,12,.35);
      padding: 18px;
      margin: 14px 0;
    }

    .hc-locked {
      opacity: .48;
      display: flex;
      align-items: center;
      gap: 15px;
    }

    .hc-locked img {
      width: 32px;
      opacity: .45;
      filter: brightness(0) invert(80%);
    }

    .hc-card h3 {
      color: #e6d7b9;
      font-size: 19px;
      line-height: 1.4;
    }

    .hc-poem {
      white-space: pre-line;
      font-style: italic;
      line-height: 1.8;
      font-size: 15px;
      color: #e6d7b9;
      margin: 20px 0;
    }

    .hc-objective {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      margin: 14px 0;
      font-size: 14px;
      line-height: 1.5;
    }

    .hc-objective input {
      width: 18px;
      height: 18px;
      flex-shrink: 0;
      accent-color: #b29a70;
    }

    .hc-input {
      width: 100%;
      box-sizing: border-box;
      background: #211d17;
      color: #e6d7b9;
      border: 1px solid #74654c;
      font: inherit;
      font-size: 16px;
      padding: 13px;
      margin: 12px 0;
    }

    .hc-feedback {
      font-size: 13px;
      line-height: 1.5;
      color: #b29a70;
    }

    .hc-progress {
      height: 4px;
      background: #30291f;
      margin: 14px 0 24px;
    }

    .hc-progress-fill {
      height: 100%;
      background: #b29a70;
      transition: width .8s ease;
    }

    .hc-completed {
      border-color: #b29a70;
      text-align: center;
      background:
        radial-gradient(
          ellipse at center,
          rgba(178,154,112,.12),
          transparent 75%
        ),
        rgba(20,17,12,.35);
    }

    .hc-sign {
      display: block;
      width: 80px;
      height: 80px;
      object-fit: contain;
      margin: 22px auto;
      filter:
        brightness(0)
        saturate(100%)
        invert(75%)
        sepia(25%);
    }

    .hc-quote {
      font-style: italic;
      line-height: 1.6;
      color: #b29a70;
      font-size: 14px;
    }

    .hc-discover-animation {
      animation: hcDiscover 1.1s ease both;
    }

    .hc-complete-animation {
      animation: hcComplete 1.8s ease both;
    }

    .hc-complete-animation .hc-sign {
      animation: hcSignReveal 1.8s ease both;
    }

    .hc-error-animation {
      animation: hcError .65s ease;
    }

    @keyframes hcDiscover {
      from {
        opacity: 0;
        transform: translateY(12px);
        box-shadow: 0 0 30px #b29a7055;
      }
      to {
        opacity: 1;
        transform: translateY(0);
        box-shadow: 0 0 0 transparent;
      }
    }

    @keyframes hcComplete {
      0% {
        opacity: .5;
        box-shadow: 0 0 0 transparent;
      }
      45% {
        opacity: 1;
        box-shadow: 0 0 35px #b29a7077;
      }
      100% {
        box-shadow: 0 0 8px #b29a7022;
      }
    }

    @keyframes hcSignReveal {
      0% {
        opacity: 0;
        transform: scale(.5) rotate(-12deg);
      }
      65% {
        opacity: 1;
        transform: scale(1.15);
      }
      100% {
        transform: scale(1);
      }
    }

    @keyframes hcError {
      50% {
        border-color: #a65d4e;
        box-shadow: 0 0 15px #a65d4e55;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .hc-card,
      .hc-sign,
      .hc-progress-fill {
        animation: none !important;
        transition: none !important;
      }
    }
  `;

  document.head.append(style);

  let playerId = null;
  let player = null;
  let contracts = {};
  let discoveries = {};
  let answers = {};

  let listeners = [];
  let loaded = new Set();
  let version = 0;

  let discoveryDraft = "";
  let discoveryBusy = false;
  let pendingDiscoveryId = null;
  let discoveryFeedback = "";

  let drafts = new Map();
  let busyAnswers = new Set();
  let previousStates = new Map();

  let connectionError = "";

  const validSigns = new Set([
    "aard", "axii", "igni", "quen", "yrden"
  ]);

  function element(tag, className, text) {

    const node = document.createElement(tag);

    if (className) node.className = className;

    if (text !== undefined) {
      node.textContent = text;
    }

    return node;
  }

  function authorized() {

    return !!playerId
      && auth.currentUser?.uid === playerId
      && [USERS.test, USERS.witcher].includes(playerId);
  }

  function ready() {
    return loaded.size === 4 && !connectionError;
  }

  function canPlay() {

    return authorized()
      && ready()
      && player?.gameStarted === true;
  }

  function emitGameEvent(type, detail = {}) {

    document.dispatchEvent(
      new CustomEvent("witcher:game-event", {
        detail: { type, ...detail }
      })
    );
  }

  function getDraft(contract) {

    if (!drafts.has(contract.id)) {

      const saved = answers[contract.id];

      drafts.set(contract.id, {
        answer: saved?.answer || "",
        objectives: new Set(saved?.objectives || [])
      });
    }

    return drafts.get(contract.id);
  }

  function renderDiscovery() {

    const card = element("div", "hc-card");

    card.append(
      element("p", "eyebrow", "Discover a Contract"),
      element(
        "p",
        "",
        "Found the wolf's mark? Enter the title of the hidden contract."
      )
    );

    const form = element("form");

    const input = element("input", "hc-input");

    input.placeholder = "Enter contract title...";
    input.setAttribute("aria-label", "Contract title");
    input.maxLength = 150;
    input.required = true;
    input.value = discoveryDraft;

    const waiting =
      !!pendingDiscoveryId
      && !discoveries[pendingDiscoveryId]?.status;

    input.disabled =
      !canPlay() || discoveryBusy || waiting;

    input.addEventListener("input", () => {
      discoveryDraft = input.value;
    });

    const button = element(
      "button",
      "",
      discoveryBusy || waiting
        ? "Consulting the chronicles..."
        : "Discover Contract"
    );

    button.type = "submit";
    button.disabled = input.disabled;

    form.append(input, button);

    form.addEventListener("submit", async event => {

      event.preventDefault();

      if (!canPlay() || discoveryBusy || waiting) return;

      const title = discoveryDraft.trim();

      if (!title || title.length > 150) return;

      const currentVersion = version;
      const target = playerId;

      discoveryBusy = true;
      discoveryFeedback = "";

      render();

      try {

        const reference = await addDoc(
          collection(
            db,
            "players",
            target,
            "contractDiscoveries"
          ),
          {
            title,
            submittedAt: serverTimestamp()
          }
        );

        if (currentVersion !== version) return;

        pendingDiscoveryId = reference.id;

      } catch (error) {

        if (currentVersion !== version) return;

        discoveryFeedback =
          "The chronicles could not be reached. Try again.";

        console.error(error);

      } finally {

        if (currentVersion === version) {

          discoveryBusy = false;
          render();
        }
      }
    });

    card.append(form);

    if (discoveryFeedback) {

      const feedback = element(
        "p",
        "hc-feedback",
        discoveryFeedback
      );

      feedback.setAttribute("role", "status");

      card.append(feedback);
    }

    return card;
  }

  function renderLocked() {

    const card = element(
      "div",
      "hc-card hc-locked"
    );

    const image = element("img");

    image.src = "assets/wolf.png";
    image.alt = "";

    const content = element("div");

    content.append(
      element("p", "eyebrow", "Hidden Contract"),
      element("h3", "", "Undiscovered Contract"),
      element("p", "subtitle", "Reward classified")
    );

    card.append(image, content);

    return card;
  }

  function renderCompleted(contract, animate) {

    const card = element(
      "div",
      "hc-card hc-completed"
      + (animate ? " hc-complete-animation" : "")
    );

    const sign = String(
      contract.reward?.sign || ""
    ).toLowerCase();

    card.append(
      element("p", "eyebrow", "Contract Completed"),
      element("h3", "", contract.title)
    );

    if (validSigns.has(sign)) {

      const image = element("img", "hc-sign");

      image.src = "assets/" + sign + ".png";
      image.alt = sign.toUpperCase();

      card.append(
        image,
        element(
          "p",
          "eyebrow",
          "Ancient Artefact Acquired"
        ),
        element("h2", "", sign.toUpperCase()),
        element(
          "p",
          "hc-quote",
          contract.reward?.quote || ""
        )
      );
    }

    return card;
  }

  function renderContract(contract, animation) {

    if (contract.status === "completed") {

      return renderCompleted(
        contract,
        animation === "completed"
      );
    }

    const card = element(
      "div",
      "hc-card"
      + (
        animation === "discovered"
          ? " hc-discover-animation"
          : animation === "incorrect"
            ? " hc-error-animation"
            : ""
      )
    );

    const draft = getDraft(contract);

    const waitingForQuest =
      contract.answerStatus ===
      "awaiting_quest_completion";

    const savedAnswer = answers[contract.id];

    const timestamp = savedAnswer?.submittedAt;

    const submissionKey = timestamp
      ? timestamp.seconds + "_" + timestamp.nanoseconds
      : null;

    const awaitingProcessing =
      !!savedAnswer
      && (
        !submissionKey
        || contract.lastProcessedSubmission !== submissionKey
      );

    const locked =
      !canPlay()
      || busyAnswers.has(contract.id)
      || awaitingProcessing
      || waitingForQuest;

    card.append(
      element("p", "eyebrow", "Contract Discovered"),
      element("h3", "", contract.title),
      element("p", "hc-poem", contract.description),
      element("hr"),
      element("p", "eyebrow", "Objectives")
    );

    const form = element("form");

    const objectives = contract.objectives || [];
    const objectiveIds = contract.objectiveIds || [];

    objectives.forEach((objective, index) => {

      const id = objectiveIds[index];

      const label = element("label", "hc-objective");

      const checkbox = element("input");

      checkbox.type = "checkbox";
      checkbox.checked = draft.objectives.has(id);
      checkbox.disabled = locked;

      checkbox.addEventListener("change", () => {

        if (checkbox.checked) {
          draft.objectives.add(id);
        } else {
          draft.objectives.delete(id);
        }

        updateButton();
      });

      label.append(
        checkbox,
        element("span", "", objective)
      );

      form.append(label);
    });

    const input = element("input", "hc-input");

    input.placeholder =
      contract.answerPlaceholder || "Enter your answer...";

    input.setAttribute("aria-label", "Contract answer");

    input.maxLength = 150;
    input.required = true;
    input.value = draft.answer;
    input.disabled = locked;

    const button = element(
      "button",
      "",
      waitingForQuest
        ? "Awaiting the final quest"
        : awaitingProcessing || busyAnswers.has(contract.id)
          ? "Awaiting verification..."
          : "Submit Answer"
    );

    button.type = "submit";

    function updateButton() {

      button.disabled =
        locked
        || !draft.answer.trim()
        || !objectiveIds.every(
          id => draft.objectives.has(id)
        );
    }

    input.addEventListener("input", () => {

      draft.answer = input.value;

      updateButton();
    });

    updateButton();

    form.append(input, button);

    form.addEventListener("submit", async event => {

      event.preventDefault();

      if (button.disabled || !canPlay()) return;

      const currentVersion = version;
      const target = playerId;

      busyAnswers.add(contract.id);

      render();

      try {

        await setDoc(
          doc(
            db,
            "players",
            target,
            "contractAnswers",
            contract.id
          ),
          {
            answer: draft.answer.trim(),
            objectives: objectiveIds.filter(
              id => draft.objectives.has(id)
            ),
            submittedAt: serverTimestamp()
          }
        );

      } catch (error) {

        if (currentVersion !== version) return;

        discoveryFeedback =
          "Your answer could not be submitted. Try again.";

        console.error(error);

      } finally {

        if (currentVersion === version) {

          busyAnswers.delete(contract.id);

          render();
        }
      }
    });

    card.append(form);

    if (contract.feedback) {

      const feedback = element(
        "p",
        "hc-feedback",
        contract.feedback
      );

      feedback.setAttribute("role", "status");

      card.append(feedback);
    }

    card.append(
      element(
        "p",
        "footer-note",
        "Reward classified"
      )
    );

    return card;
  }

  function render() {

    const focused = document.activeElement;

    const focusIndex = list.contains(focused)
      ? [...list.querySelectorAll("input")].indexOf(focused)
      : -1;

    const selectionStart = focused?.type === "text"
      ? focused.selectionStart
      : null;

    const selectionEnd = focused?.type === "text"
      ? focused.selectionEnd
      : null;

    list.replaceChildren();

    if (connectionError) {

      list.append(
        element("p", "hc-feedback", connectionError)
      );

      return;
    }

    if (!ready()) {

      list.append(
        element(
          "p",
          "subtitle",
          "Consulting the ancient records..."
        )
      );

      return;
    }

    const records = Object.values(contracts)
      .sort((a, b) => a.order - b.order);

    const completed = records.filter(
      contract => contract.status === "completed"
    ).length;

    counter.textContent =
      "Completed · " + completed + "/5";

    const track = element("div", "hc-progress");

    const fill = element("div", "hc-progress-fill");

    fill.style.width = completed / 5 * 100 + "%";

    track.append(fill);
    list.append(track);

    if (!player?.gameStarted) {

      list.append(
        element(
          "p",
          "subtitle",
          "Your contract begins when the Path opens."
        )
      );

    } else if (records.length < 5) {

      list.append(renderDiscovery());
    }

    records.forEach(contract => {

      const old = previousStates.get(contract.id);

      let animation = "";

      if (!old && contract.status === "discovered") {

        animation = "discovered";

      } else if (
        old
        && old.status !== "completed"
        && contract.status === "completed"
      ) {

        animation = "completed";

      } else if (
        old
        && contract.answerStatus === "incorrect"
        && old.submission !== contract.lastProcessedSubmission
      ) {

        animation = "incorrect";
      }

      previousStates.set(contract.id, {
        status: contract.status,
        submission: contract.lastProcessedSubmission
      });

      list.append(
        renderContract(contract, animation)
      );

      if (animation) {

        emitGameEvent(
          "contract_" + animation,
          { contractId: contract.id }
        );
      }
    });

    for (let i = records.length; i < 5; i++) {

      list.append(renderLocked());
    }

    if (focusIndex >= 0) {

      const replacement =
        list.querySelectorAll("input")[focusIndex];

      if (replacement && !replacement.disabled) {

        replacement.focus({ preventScroll: true });

        if (
          replacement.type === "text"
          && selectionStart !== null
        ) {

          replacement.setSelectionRange(
            selectionStart,
            selectionEnd
          );
        }
      }
    }
  }

  function processDiscoveryFeedback() {

    if (!pendingDiscoveryId) return;

    const result = discoveries[pendingDiscoveryId];

    if (!result?.status) return;

    discoveryFeedback = result.feedback || "";

    if (result.status === "discovered") {

      discoveryDraft = "";
    }

    pendingDiscoveryId = null;
  }

  function disconnect() {

    version++;

    listeners.forEach(stop => stop());

    listeners = [];
    loaded = new Set();

    playerId = null;
    player = null;

    contracts = {};
    discoveries = {};
    answers = {};

    drafts.clear();
    busyAnswers.clear();
    previousStates.clear();

    discoveryDraft = "";
    discoveryFeedback = "";
    discoveryBusy = false;
    pendingDiscoveryId = null;

    connectionError = "";

    list.replaceChildren();

    counter.textContent = "Completed · 0/5";
  }

  function connect(uid) {

    disconnect();

    playerId = uid;

    if (!authorized()) return;

    const currentVersion = version;

    function listen(name, reference, receive) {

      listeners.push(
        onSnapshot(
          reference,
          snapshot => {

            if (currentVersion !== version) return;

            receive(snapshot);

            loaded.add(name);

            processDiscoveryFeedback();

            render();
          },
          error => {

            if (currentVersion !== version) return;

            connectionError =
              "The hidden chronicles could not be reached.";

            console.error(error);

            render();
          }
        )
      );
    }

    function collectionData(snapshot) {

      return Object.fromEntries(
        snapshot.docs.map(item => [
          item.id,
          { ...item.data(), id: item.id }
        ])
      );
    }

    listen(
      "player",
      doc(db, "players", uid),
      snapshot => {

        player = snapshot.exists()
          ? snapshot.data()
          : null;
      }
    );

    listen(
      "contracts",
      collection(db, "players", uid, "contracts"),
      snapshot => {
        contracts = collectionData(snapshot);
      }
    );

    listen(
      "discoveries",
      collection(
        db, "players", uid, "contractDiscoveries"
      ),
      snapshot => {
        discoveries = collectionData(snapshot);
      }
    );

    listen(
      "answers",
      collection(
        db, "players", uid, "contractAnswers"
      ),
      snapshot => {
        answers = collectionData(snapshot);
      }
    );

    render();
  }

  return {
    connect,
    disconnect
  };
}
