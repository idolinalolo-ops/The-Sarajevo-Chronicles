
import {
  auth,
  db,
  USERS,
  doc,
  collection,
  onSnapshot,
  serverTimestamp,
  addDoc
} from "./firebase.js";

import {
  getDocsFromServer,
  runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
  discoverContract,
  completeContract
} from "./contract-engine.js";


// HIDDEN CONTRACT MASTER

export function mountContractMaster() {

  const CONTRACT_IDS = [
    "contract1",
    "contract2",
    "contract3",
    "contract4",
    "contract5"
  ];

  let mode = "test";
  let playerId = null;
  let player = {};
  let library = [];
  let contracts = {};
  let discoveries = {};
  let answers = {};

  let listeners = [];
  let loaded = new Set();
  let attempted = new Set();

  let version = 0;
  let ready = false;
  let busy = false;
  let paused = false;
  let feedback = "";

  let processingScheduled = false;


  // ADMIN INTERFACE

  const style = document.createElement("style");

  style.textContent = `
    #contractMaster {
      margin: 24px 0;
      padding: 20px;
      border: 1px solid rgba(178,154,112,.45);
      background: rgba(24,23,20,.55);
    }

    #contractMaster h2 {
      margin: 8px 0 18px;
      font-weight: normal;
      color: #e6d7b9;
    }

    .cm-eyebrow {
      font-size: 10px;
      letter-spacing: 3px;
      color: #b29a70;
      text-transform: uppercase;
    }

    .cm-stats {
      display: grid;
      grid-template-columns: repeat(3,1fr);
      gap: 8px;
      margin: 16px 0;
    }

    .cm-stat {
      padding: 14px 6px;
      text-align: center;
      border: 1px solid rgba(178,154,112,.3);
    }

    .cm-stat strong {
      display: block;
      font-size: 25px;
      font-weight: normal;
      color: #b29a70;
    }

    .cm-stat small {
      font-size: 10px;
      color: #c6b18a;
    }

    .cm-card {
      border: 1px solid rgba(178,154,112,.3);
      padding: 14px;
      margin: 10px 0;
    }

    .cm-card.completed {
      border-color: rgba(164,187,145,.5);
    }

    .cm-card-header {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .cm-sign {
      width: 44px;
      height: 44px;
      object-fit: contain;
      flex-shrink: 0;
    }

    .cm-title {
      font-size: 16px;
      color: #e6d7b9;
    }

    .cm-status {
      font-size: 11px;
      margin-top: 5px;
      color: #b29a70;
    }

    .cm-status.success {
      color: #a4bb91;
    }

    .cm-status.incorrect {
      color: #d49b8b;
    }

    .cm-status.locked {
      opacity: .65;
    }

    .cm-answer {
      padding: 12px;
      margin-top: 12px;
      background: rgba(0,0,0,.25);
      overflow-wrap: anywhere;
    }

    .cm-answer-value {
      margin: 7px 0;
      color: #e6d7b9;
      font-size: 15px;
    }

    .cm-small {
      color: #c6b18a;
      font-size: 11px;
      line-height: 1.6;
    }

    .cm-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }

    #contractMaster button {
      border: 1px solid #b29a70;
      background: transparent;
      color: #e6d7b9;
      font-family: inherit;
      font-size: 11px;
      letter-spacing: .5px;
      padding: 10px 12px;
      cursor: pointer;
    }

    #contractMaster button.cm-primary {
      background: #b29a70;
      color: #211d17;
    }

    #contractMaster button:disabled {
      opacity: .35;
      cursor: not-allowed;
    }

    .cm-activity {
      border-top: 1px solid rgba(178,154,112,.3);
      margin-top: 20px;
      padding-top: 14px;
    }

    .cm-activity-row {
      font-size: 12px;
      line-height: 1.6;
      padding: 7px 0;
      border-bottom: 1px solid rgba(178,154,112,.12);
      overflow-wrap: anywhere;
    }

    #cmFeedback {
      margin-top: 14px;
      color: #c6b18a;
      font-size: 12px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    #cmConnection {
      margin-top: 16px;
      font-size: 11px;
      color: #a4bb91;
    }
  `;

  document.head.appendChild(style);

  const section = document.createElement("section");

  section.id = "contractMaster";
  section.hidden = true;

  section.innerHTML = `
    <div class="cm-eyebrow">
      Ancient Artefacts
    </div>

    <h2>Hidden Contracts</h2>

    <div class="cm-stats">

      <div class="cm-stat">
        <strong id="cmDiscovered">0/5</strong>
        <small>DISCOVERED</small>
      </div>

      <div class="cm-stat">
        <strong id="cmCompleted">0/5</strong>
        <small>COMPLETED</small>
      </div>

      <div class="cm-stat">
        <strong id="cmSigns">0/5</strong>
        <small>SIGNS</small>
      </div>

    </div>

    <div id="cmContractList"></div>

    <div class="cm-activity">

      <div class="cm-eyebrow">
        Recent Contract Activity
      </div>

      <div id="cmActivityList"></div>

    </div>

    <div class="cm-actions">

      <button id="cmRetry">
        RETRY PROCESSING
      </button>

      <button id="cmPause">
        PAUSE ENGINE
      </button>

    </div>

    <div id="cmFeedback"></div>

    <div id="cmConnection">
      Connecting...
    </div>
  `;


  // INSERT INTO ADMIN DASHBOARD

  const dashboard =
    document.getElementById("adminDashboard");

  if (!dashboard) {

    throw new Error(
      "Admin dashboard not found."
    );

  }

  dashboard.appendChild(section);


  // HELPERS

  function element(id) {

    return document.getElementById(id);

  }

  function isSorceress() {

    return auth.currentUser?.uid === USERS.admin;

  }

  function timestampKey(timestamp) {

    if (!timestamp) return "";

    return (
      timestamp.seconds +
      "_" +
      timestamp.nanoseconds
    );

  }

  function formatTime(timestamp) {

    if (!timestamp?.toDate) return "";

    return timestamp.toDate().toLocaleTimeString(
      "en-GB",
      {
        hour: "2-digit",
        minute: "2-digit"
      }
    );

  }

  function makeElement(
    tag,
    className,
    text
  ) {

    const node = document.createElement(tag);

    if (className) {

      node.className = className;

    }

    if (text !== undefined) {

      node.textContent = text;

    }

    return node;

  }

  function makeButton(
    text,
    handler,
    disabled = false,
    primary = false
  ) {

    const button = makeElement(
      "button",
      primary ? "cm-primary" : "",
      text
    );

    button.type = "button";
    button.disabled = disabled;

    button.addEventListener(
      "click",
      handler
    );

    return button;

  }

  function setFeedback(message) {

    feedback = message;

    element("cmFeedback").textContent =
      message;

  }

  function clearListeners() {

    listeners.forEach(
      unsubscribe => unsubscribe()
    );

    listeners = [];

  }

  function collectionData(snapshot) {

    return Object.fromEntries(
      snapshot.docs.map(item => [
        item.id,
        {
          ...item.data(),
          id: item.id
        }
      ])
    );

  }

  function available() {

    return (
      ready &&
      !busy &&
      isSorceress() &&
      player.gameStarted === true
    );

  }


  // CONTRACT STATUS

  function getStatus(contract, answer) {

    if (!contract) {

      return {
        text: "Undiscovered",
        className: "locked"
      };

    }

    if (contract.status === "completed") {

      return {
        text:
          contract.completionMethod === "manual"
            ? "Completed · Sorceress approved"
            : "Completed",

        className: "success"
      };

    }

    const latestKey =
      timestampKey(answer?.submittedAt);

    if (
      latestKey &&
      latestKey !== contract.lastProcessedSubmission
    ) {

      return {
        text: "Answer awaiting validation",
        className: ""
      };

    }

    if (contract.answerStatus === "incorrect") {

      return {
        text: "Incorrect answer",
        className: "incorrect"
      };

    }

    if (
      contract.answerStatus ===
      "awaiting_quest_completion"
    ) {

      return {
        text: "Awaiting required Main Quest",
        className: ""
      };

    }

    if (
      contract.answerStatus ===
      "incomplete_objectives"
    ) {

      return {
        text: "Incomplete objectives",
        className: "incorrect"
      };

    }

    return {
      text: "Discovered · Awaiting answer",
      className: ""
    };

  }


  // RENDER ADMIN PANEL

  function render() {

    const discoveredCount =
      Object.values(contracts).length;

    const completedCount =
      Object.values(contracts).filter(
        contract => contract.status === "completed"
      ).length;

    element("cmDiscovered").textContent =
      discoveredCount + "/5";

    element("cmCompleted").textContent =
      completedCount + "/5";

    element("cmSigns").textContent =
      new Set(
        (player.signs || []).map(
          sign => String(sign).toUpperCase()
        )
      ).size + "/5";

    const list = element("cmContractList");

    list.replaceChildren();

    const sortedLibrary = [...library].sort(
      (a, b) => a.order - b.order
    );

    sortedLibrary.forEach(privateContract => {

      const id = privateContract.id;

      const contract = contracts[id];

      const answer = answers[id];

      const completed =
        contract?.status === "completed";

      const status = getStatus(
        contract,
        answer
      );

      const card = makeElement(
        "div",
        "cm-card" +
          (completed ? " completed" : "")
      );

      const header = makeElement(
        "div",
        "cm-card-header"
      );

      const image = makeElement(
        "img",
        "cm-sign"
      );

      const sign = String(
        privateContract.reward?.sign || ""
      ).toLowerCase();

      image.src = "assets/" + sign + ".png";
      image.alt = sign.toUpperCase();

      const heading = makeElement("div");

      heading.append(
        makeElement(
          "div",
          "cm-title",
          privateContract.title
        ),

        makeElement(
          "div",
          "cm-status " + status.className,
          status.text
        )
      );

      header.append(image, heading);

      card.appendChild(header);


      // DISPLAY THE LATEST ANSWER

      if (answer) {

        const answerBox = makeElement(
          "div",
          "cm-answer"
        );

        answerBox.append(

          makeElement(
            "div",
            "cm-eyebrow",
            "Witcher's latest answer"
          ),

          makeElement(
            "div",
            "cm-answer-value",
            answer.answer
          ),

          makeElement(
            "div",
            "cm-small",
            "Objectives completed · " +
            (answer.objectives || []).length +
            "/" +
            privateContract.objectiveIds.length
          ),

          makeElement(
            "div",
            "cm-small",
            formatTime(answer.submittedAt)
          )

        );

        card.appendChild(answerBox);

      }


      // ADMIN-ONLY EXPECTED ANSWERS

      const details = makeElement("details");

      details.style.marginTop = "10px";

      details.append(

        makeElement(
          "summary",
          "cm-small",
          "Accepted answers"
        ),

        makeElement(
          "div",
          "cm-small",
          (privateContract.acceptedAnswers || [])
            .join(" · ")
        )

      );

      card.appendChild(details);


      // ADMIN CONTROLS

      const actions = makeElement(
        "div",
        "cm-actions"
      );

      if (!contract) {

        actions.appendChild(

          makeButton(
            "DISCOVER CONTRACT",
            () => manuallyDiscover(privateContract),
            !available()
          )

        );

      }

      if (
        contract &&
        !completed &&
        answer
      ) {

        const key =
          timestampKey(answer.submittedAt);

        const alreadyApproved =
          contract.approvedSubmissionKey === key;

        actions.appendChild(

          makeButton(
            alreadyApproved
              ? "ANSWER APPROVED"
              : "APPROVE ANSWER",

            () => manuallyApprove(
              privateContract,
              answer
            ),

            !available() ||
              !key ||
              alreadyApproved,

            true
          )

        );

      }

      if (contract && !completed) {

        actions.appendChild(

          makeButton(
            "SEND A HINT",

            () => sendHint(privateContract),

            !available()
          )

        );

      }

      card.appendChild(actions);

      list.appendChild(card);

    });

    renderActivity();

    element("cmRetry").disabled =
      !available();

    element("cmPause").disabled =
      !ready || busy;

    element("cmPause").textContent =
      paused
        ? "RESUME ENGINE"
        : "PAUSE ENGINE";

    element("cmFeedback").textContent =
      feedback;

    element("cmConnection").textContent =

      !ready
        ? "Connecting Contract Engine..."

        : paused
          ? "Contract Engine paused"

          : busy
            ? "Processing contract..."

            : player.gameStarted !== true
              ? "Connected · Awaiting game start"

              : "Contract Engine connected · " +
                mode.toUpperCase();

  }


  // RECENT CONTRACT ACTIVITY

  function renderActivity() {

    const events = [];

    Object.values(discoveries).forEach(item => {

      if (item.status) {

        events.push({

          timestamp:
            item.processedAt || item.submittedAt,

          text:
            item.title + " · " + item.status

        });

      }

    });

    Object.values(contracts).forEach(item => {

      if (item.discoveredAt) {

        events.push({

          timestamp: item.discoveredAt,

          text: item.title + " discovered."

        });

      }

      if (item.completedAt) {

        events.push({

          timestamp: item.completedAt,

          text:
            (item.reward?.sign || "Sign") +
            " acquired." +
            (
              item.completionMethod === "manual"
                ? " · Sorceress approved"
                : ""
            )

        });

      }

    });

    Object.values(answers).forEach(item => {

      const contract = contracts[item.id];

      events.push({

        timestamp: item.submittedAt,

        text:
          (contract?.title || "Contract") +
          " · Answer: " + item.answer

      });

    });

    events.sort(
      (a, b) =>
        (b.timestamp?.toMillis?.() || 0) -
        (a.timestamp?.toMillis?.() || 0)
    );

    const activityList =
      element("cmActivityList");

    activityList.replaceChildren();

    if (!events.length) {

      activityList.appendChild(

        makeElement(
          "div",
          "cm-small",
          "No contract activity yet."
        )

      );

      return;

    }

    events.slice(0, 12).forEach(event => {

      activityList.appendChild(

        makeElement(
          "div",
          "cm-activity-row",
          formatTime(event.timestamp) +
          " · " +
          event.text
        )

      );

    });

  }


  // SAFE ADMIN OPERATIONS

  async function execute(
    operation,
    successMessage
  ) {

    if (!available()) return;

    const currentVersion = version;

    busy = true;

    render();

    try {

      const result = await operation();

      if (currentVersion !== version) return;

      setFeedback(
        successMessage +
        (
          result?.status
            ? " · " + result.status
            : ""
        )
      );

      return result;

    } catch (error) {

      if (currentVersion !== version) return;

      setFeedback(
        "Contract Engine error: " +
        error.message
      );

    } finally {

      if (currentVersion === version) {

        busy = false;

        render();

        scheduleProcessing();

      }

    }

  }


  // MANUAL CONTRACT DISCOVERY

  async function manuallyDiscover(
    privateContract
  ) {

    if (!available()) return;

    const confirmed = window.confirm(

      "Discover " +
      privateContract.title +
      " for the " +
      mode.toUpperCase() +
      " Witcher?"

    );

    if (!confirmed) return;

    const target = playerId;

    await execute(

      async () => {

        return runTransaction(
          db,
          async transaction => {

            if (!isSorceress()) {

              throw new Error(
                "Sorceress access required."
              );

            }

            const pRef = doc(
              db,
              "players",
              target
            );

            const lRef = doc(
              db,
              "contractLibrary",
              privateContract.id
            );

            const cRef = doc(
              db,
              "players",
              target,
              "contracts",
              privateContract.id
            );

            const pSnapshot =
              await transaction.get(pRef);

            const lSnapshot =
              await transaction.get(lRef);

            const cSnapshot =
              await transaction.get(cRef);

            if (
              !pSnapshot.exists() ||
              pSnapshot.data().gameStarted !== true
            ) {

              throw new Error(
                "The game has not started."
              );

            }

            if (!lSnapshot.exists()) {

              throw new Error(
                "Private contract not found."
              );

            }

            if (cSnapshot.exists()) {

              return {
                status: "already-discovered"
              };

            }

            const data = lSnapshot.data();

            transaction.set(cRef, {

              id: privateContract.id,

              order: data.order,

              numeral: data.numeral,

              title: data.title,

              description: data.description,

              objectives: data.objectives,

              objectiveIds: data.objectiveIds,

              answerPlaceholder:
                data.answerPlaceholder ||
                "Trust your memory...",

              illustrationAssetId:
                data.illustrationAssetId || null,

              rewardLabel: "Reward classified",

              status: "discovered",

              answerStatus: "awaiting_answer",

              discoveredAt: serverTimestamp()

            });

            transaction.set(

              doc(
                db,
                "players",
                target,
                "messages",
                "discovered_" + privateContract.id
              ),

              {

                category: "contract_discovered",

                sender: "The Path",

                text:
                  "Hidden Contract Discovered: " +
                  data.title,

                contractId: privateContract.id,

                contractTitle: data.title,

                createdAt: serverTimestamp()

              }

            );

            return {
              status: "discovered"
            };

          }
        );

      },

      "Manual discovery"

    );

  }


  // SORCERESS OVERRIDE

  async function manuallyApprove(
    privateContract,
    answer
  ) {

    if (!available()) return;

    const key = timestampKey(
      answer.submittedAt
    );

    if (!key) return;

    const confirmed = window.confirm(

      "Approve this answer?\n\n" +

      privateContract.title +

      "\n\nWitcher's answer: " +

      answer.answer +

      "\n\nMode: " +

      mode.toUpperCase() +

      "\n\nRequired objectives and quest conditions still apply."

    );

    if (!confirmed) return;

    const target = playerId;

    await execute(

      () => completeContract(
        target,
        privateContract.id,
        key
      ),

      "Sorceress approval processed"

    );

  }


  // SEND CUSTOM CONTRACT HINT

  async function sendHint(privateContract) {

    if (!available()) return;

    const hint = window.prompt(

      "Send a hint for:\n" +
      privateContract.title

    );

    if (!hint?.trim()) return;

    const text = hint.trim().slice(0, 500);

    if (
      mode === "live" &&
      !window.confirm(
        "Send this hint to Lord Tare?\n\n" +
        text
      )
    ) {

      return;

    }

    const target = playerId;

    await execute(

      () => addDoc(

        collection(
          db,
          "players",
          target,
          "messages"
        ),

        {

          text,

          sender: "The Sorceress",

          category: "hint",

          createdAt: serverTimestamp()

        }

      ),

      "Hint sent"

    );

  }


  // AUTOMATIC CONTRACT PROCESSING

  function scheduleProcessing() {

    if (
      processingScheduled ||
      paused ||
      !available()
    ) {

      return;

    }

    processingScheduled = true;

    const currentVersion = version;

    queueMicrotask(() => {

      if (currentVersion !== version) return;

      processingScheduled = false;

      processNext();

    });

  }

  async function processNext() {

    if (
      paused ||
      !available()
    ) {

      return;

    }

    const target = playerId;


    // PROCESS UNRESOLVED DISCOVERY REQUESTS

    const pendingDiscovery =
      Object.values(discoveries).find(item => {

        return (

          !item.status &&

          !!timestampKey(item.submittedAt) &&

          !attempted.has(
            "discovery:" + item.id
          )

        );

      });

    if (pendingDiscovery) {

      attempted.add(
        "discovery:" + pendingDiscovery.id
      );

      await execute(

        () => discoverContract(
          target,
          pendingDiscovery.id
        ),

        "Discovery processed"

      );

      return;

    }


    // PROCESS NEW ANSWERS

    for (const id of CONTRACT_IDS) {

      const contract = contracts[id];

      const answer = answers[id];

      if (
        !contract ||
        contract.status !== "discovered" ||
        !answer
      ) {

        continue;

      }

      const key =
        timestampKey(answer.submittedAt);

      if (!key) continue;

      const privateContract = library.find(
        item => item.id === id
      );

      if (!privateContract) continue;

      const requiredQuest =
        privateContract.requiredCompletedQuest;

      const requirementMet =

        !requiredQuest ||

        (player.completedQuests || [])
          .includes(requiredQuest);

      const waitingForQuest =

        contract.answerStatus ===
          "awaiting_quest_completion";

      const newSubmission =

        contract.lastProcessedSubmission !== key;

      const gateNowOpen =

        waitingForQuest && requirementMet;

      if (
        !newSubmission &&
        !gateNowOpen
      ) {

        continue;

      }

      const signature =

        "answer:" +

        id +

        ":" +

        key +

        ":" +

        String(requirementMet);

      if (attempted.has(signature)) {

        continue;

      }

      attempted.add(signature);

      await execute(

        () => completeContract(
          target,
          id
        ),

        "Answer processed"

      );

      return;

    }

  }


  // RETRY AND PAUSE CONTROLS

  element("cmRetry").addEventListener(
    "click",
    () => {

      if (!available()) return;

      attempted.clear();

      paused = false;

      setFeedback(
        "Retrying pending contract operations..."
      );

      render();

      scheduleProcessing();

    }
  );

  element("cmPause").addEventListener(
    "click",
    () => {

      if (!ready || busy) return;

      paused = !paused;

      setFeedback(

        paused
          ? "Automatic processing paused."
          : "Automatic processing resumed."

      );

      render();

      if (!paused) {

        scheduleProcessing();

      }

    }
  );


  // REAL-TIME FIRESTORE CONNECTION

  function disconnect() {

    version++;

    clearListeners();

    ready = false;

    busy = false;

    paused = false;

    processingScheduled = false;

    playerId = null;

    player = {};

    library = [];

    contracts = {};

    discoveries = {};

    answers = {};

    loaded.clear();

    attempted.clear();

    feedback = "";

    section.hidden = true;

  }

  async function connect(nextMode) {

    disconnect();

    if (!isSorceress()) return;

    if (
      nextMode !== "test" &&
      nextMode !== "live"
    ) {

      throw new Error(
        "Invalid Contract Master mode."
      );

    }

    mode = nextMode;

    playerId =

      mode === "live"
        ? USERS.witcher
        : USERS.test;

    const target = playerId;

    const currentVersion = version;

    section.hidden = false;

    render();

    try {

      const librarySnapshot =
        await getDocsFromServer(
          collection(db, "contractLibrary")
        );

      if (currentVersion !== version) return;

      library = librarySnapshot.docs

        .filter(item =>
          CONTRACT_IDS.includes(item.id)
        )

        .map(item => ({
          ...item.data(),
          id: item.id
        }));

      if (
        library.length !== CONTRACT_IDS.length
      ) {

        throw new Error(
          "Private Contract Library is incomplete."
        );

      }

      function received(name) {

        if (currentVersion !== version) return;

        loaded.add(name);

        ready = loaded.size === 4;

        render();

        scheduleProcessing();

      }

      function subscriptionError(error) {

        if (currentVersion !== version) return;

        ready = false;

        paused = true;

        setFeedback(
          "Connection error: " +
          error.message +
          ". Reconnect by switching mode or refreshing."
        );

        render();

      }

      listeners.push(

        onSnapshot(

          doc(
            db,
            "players",
            target
          ),

          snapshot => {

            if (currentVersion !== version) return;

            player = snapshot.exists()
              ? snapshot.data()
              : {};

            received("player");

          },

          subscriptionError

        )

      );

      listeners.push(

        onSnapshot(

          collection(
            db,
            "players",
            target,
            "contracts"
          ),

          snapshot => {

            if (currentVersion !== version) return;

            contracts =
              collectionData(snapshot);

            received("contracts");

          },

          subscriptionError

        )

      );

      listeners.push(

        onSnapshot(

          collection(
            db,
            "players",
            target,
            "contractDiscoveries"
          ),

          snapshot => {

            if (currentVersion !== version) return;

            discoveries =
              collectionData(snapshot);

            received("discoveries");

          },

          subscriptionError

        )

      );

      listeners.push(

        onSnapshot(

          collection(
            db,
            "players",
            target,
            "contractAnswers"
          ),

          snapshot => {

            if (currentVersion !== version) return;

            answers =
              collectionData(snapshot);

            received("answers");

          },

          subscriptionError

        )

      );

    } catch (error) {

      if (currentVersion !== version) return;

      ready = false;

      setFeedback(
        "Contract Master setup error: " +
        error.message
      );

      render();

    }

  }


  // PUBLIC MODULE INTERFACE

  return {

    connect,

    disconnect,

    isBusy: () => busy

  };

}
