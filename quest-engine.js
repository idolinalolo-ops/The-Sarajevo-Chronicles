
import {
  auth,
  db,
  USERS,
  doc,
  serverTimestamp
} from "./firebase.js";

import {
  runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";


// QUEST ENGINE
// The Sarajevo Chronicles

const QUEST_IDS = [
  "quest1",
  "quest2",
  "quest3",
  "quest4",
  "quest5"
];


// SECURITY

function requireSorceress(playerId) {

  if (auth.currentUser?.uid !== USERS.admin) {
    throw new Error("Sorceress access required.");
  }

  if (
    playerId !== USERS.test &&
    playerId !== USERS.witcher
  ) {
    throw new Error("Invalid Witcher.");
  }

}


// REFERENCES

function playerRef(playerId) {
  return doc(db, "players", playerId);
}

function libraryRef(questId) {
  return doc(db, "questLibrary", questId);
}

function questRef(playerId, questId) {
  return doc(
    db, "players", playerId,
    "quests", questId
  );
}

function progressRef(playerId, questId) {
  return doc(
    db, "players", playerId,
    "questProgress", questId
  );
}

function answerRef(playerId, questId) {
  return doc(
    db, "players", playerId,
    "questAnswers", questId
  );
}


// SAFE QUEST DATA
// Only explicitly permitted fields
// are copied into the player's journal.

function publicQuest(quest) {

  return {

    id: quest.id,
    order: quest.order,
    numeral: quest.numeral,
    title: quest.title,
    description: quest.description,

    objectives: quest.objectives,
    objectiveIds: quest.objectiveIds,

    completionMode: quest.completionMode,

    rewardLabel: quest.rewardLabel,

    answerPlaceholder:
      quest.answerPlaceholder || "",

    status: "active",

    unlockedAt: serverTimestamp()

  };

}


// ANSWER NORMALIZATION

function normalizeAnswer(answer) {

  return String(answer || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

}


// OBJECTIVE VALIDATION

function allObjectivesCompleted(
  quest,
  progress
) {

  if (!Array.isArray(progress?.objectives)) {
    return false;
  }

  return quest.objectiveIds.every(
    id => progress.objectives.includes(id)
  );

}


// REWARD HELPERS

function numberOr(value, fallback = 0) {

  return Number.isFinite(value)
    ? value
    : fallback;

}

function restoreStat(current, reward) {

  return Math.min(
    100,
    Math.max(
      0,
      numberOr(current) + numberOr(reward)
    )
  );

}

function calculateRewards(player, quest) {

  const rewards = quest.rewards || {};

  const inventory = Array.isArray(player.items)
    ? player.items
    : [];

  const rewardItems = Array.isArray(rewards.items)
    ? rewards.items
    : [];

  return {

    xp:
      numberOr(player.xp)
      + numberOr(rewards.xp),

    crowns:
      numberOr(player.crowns)
      + numberOr(rewards.crowns),

    vitality: restoreStat(
      numberOr(player.vitality, 100),
      rewards.vitality
    ),

    stamina: restoreStat(
      numberOr(player.stamina, 80),
      rewards.stamina
    ),

    items: [
      ...new Set([
        ...inventory,
        ...rewardItems
      ])
    ]

  };

}


// INITIALIZE GAME
// Unlocks only the first quest.

export async function startQuestGame(playerId) {

  requireSorceress(playerId);

  return runTransaction(db, async transaction => {

    const playerSnapshot = await transaction.get(
      playerRef(playerId)
    );

    const firstQuestSnapshot = await transaction.get(
      libraryRef("quest1")
    );

    const existingQuest = await transaction.get(
      questRef(playerId, "quest1")
    );

    if (!playerSnapshot.exists()) {
      throw new Error(
        "The Witcher must enter the journal first."
      );
    }

    if (!firstQuestSnapshot.exists()) {
      throw new Error(
        "Quest Library is unavailable."
      );
    }

    const player = playerSnapshot.data();

    if (player.gameStarted || existingQuest.exists()) {

      return {
        status: "already-started"
      };

    }

    const quest = firstQuestSnapshot.data();

    transaction.set(
      questRef(playerId, "quest1"),
      publicQuest(quest)
    );

    transaction.update(
      playerRef(playerId),
      {

        gameStarted: true,
        gameStartedAt: serverTimestamp(),

        currentQuestId: quest.id,
        currentQuest: quest.title,

        vitality: 100,
        stamina: 80,

        awaitingManualUnlock: null,

        items: Array.isArray(player.items)
          ? player.items
          : []

      }
    );

    return {

      status: "started",
      questId: quest.id,
      title: quest.title

    };

  });

}


// COMPLETE QUEST
// Supports automatic, manual
// and answer-based progression.

export async function completeQuest(
  playerId,
  questId,
  options = {}
) {

  requireSorceress(playerId);

  if (!QUEST_IDS.includes(questId)) {
    throw new Error("Invalid quest.");
  }

  const manualApproval =
    options.manualApproval === true;

  return runTransaction(db, async transaction => {

    const playerSnapshot = await transaction.get(
      playerRef(playerId)
    );

    const questSnapshot = await transaction.get(
      questRef(playerId, questId)
    );

    const privateSnapshot = await transaction.get(
      libraryRef(questId)
    );

    const progressSnapshot = await transaction.get(
      progressRef(playerId, questId)
    );

    if (
      !playerSnapshot.exists() ||
      !questSnapshot.exists() ||
      !privateSnapshot.exists()
    ) {
      throw new Error(
        "Required quest records are missing."
      );
    }

    const player = playerSnapshot.data();
    const activeQuest = questSnapshot.data();
    const quest = privateSnapshot.data();

    const progress = progressSnapshot.exists()
      ? progressSnapshot.data()
      : null;

    const completed = Array.isArray(
      player.completedQuests
    )
      ? player.completedQuests
      : [];

    // Prevent duplicate rewards.

    if (
      completed.includes(questId) ||
      activeQuest.status === "completed"
    ) {

      return {
        status: "already-completed"
      };

    }

    if (
      activeQuest.status !== "active" ||
      player.currentQuestId !== questId
    ) {

      return {
        status: "not-active"
      };

    }


    // ANSWER-BASED QUEST

    if (quest.completionMode === "answer") {

      const answerSnapshot = await transaction.get(
        answerRef(playerId, questId)
      );

      if (!answerSnapshot.exists()) {

        return {
          status: "awaiting-answer"
        };

      }

      const submittedAnswer = normalizeAnswer(
        answerSnapshot.data().answer
      );

      const acceptedAnswers = (
        quest.acceptedAnswers || []
      ).map(normalizeAnswer);

      if (
        !submittedAnswer ||
        !acceptedAnswers.includes(submittedAnswer)
      ) {

        return {
          status: "incorrect-answer"
        };

      }

    } else {

      // OBJECTIVE-BASED QUEST

      if (
        !progress?.submitted ||
        !allObjectivesCompleted(quest, progress)
      ) {

        return {
          status: "awaiting-objectives"
        };

      }

      if (
        quest.completionMode === "manual" &&
        !manualApproval
      ) {

        return {
          status: "awaiting-approval"
        };

      }

      if (
        quest.completionMode !== "manual" &&
        quest.completionMode !== "automatic"
      ) {

        throw new Error(
          "Unknown completion mode."
        );

      }

    }


    // PREPARE NEXT QUEST

    let nextQuest = null;

    const autoUnlock =
      quest.nextQuest &&
      quest.nextUnlockMode === "automatic";

    if (autoUnlock) {

      const nextSnapshot = await transaction.get(
        libraryRef(quest.nextQuest)
      );

      const existingNext = await transaction.get(
        questRef(playerId, quest.nextQuest)
      );

      if (!nextSnapshot.exists()) {
        throw new Error("Next quest is missing.");
      }

      if (existingNext.exists()) {
        throw new Error(
          "Next quest already exists. Check game state."
        );
      }

      nextQuest = nextSnapshot.data();

    }


    // AWARD REWARDS

    const rewards = calculateRewards(
      player,
      quest
    );

    const playerUpdate = {

      ...rewards,

      completedQuests: [
        ...completed,
        questId
      ],

      currentQuestId: null,
      currentQuest: "Awaiting your next contract",

      awaitingManualUnlock: null,

      lastQuestCompletedAt:
        serverTimestamp()

    };


    // AUTOMATIC NEXT QUEST

    if (nextQuest) {

      transaction.set(
        questRef(playerId, nextQuest.id),
        publicQuest(nextQuest)
      );

      playerUpdate.currentQuestId =
        nextQuest.id;

      playerUpdate.currentQuest =
        nextQuest.title;

    } else if (quest.nextQuest) {

      // Wait for the Sorceress.

      playerUpdate.awaitingManualUnlock =
        quest.nextQuest;

      playerUpdate.currentQuest =
        "Awaiting the Sorceress";

    } else {

      playerUpdate.mainQuestsCompleted = true;

      playerUpdate.currentQuest =
        "Awaiting the Final Revelation";

    }


    // ATOMIC COMPLETION
    // Rewards and quest state change together.

    transaction.update(
      questRef(playerId, questId),
      {

        status: "completed",
        completedAt: serverTimestamp()

      }
    );

    transaction.update(
      playerRef(playerId),
      playerUpdate
    );

    return {

      status: "completed",

      questId: questId,
      title: quest.title,

      rewardLabel: quest.rewardLabel,

      nextQuestUnlocked:
        nextQuest?.id || null,

      awaitingManualUnlock:
        playerUpdate.awaitingManualUnlock,

      mainQuestsCompleted:
        playerUpdate.mainQuestsCompleted === true

    };

  });

}


// MANUAL QUEST UNLOCK
// Used when the Sorceress meets the Witcher.

export async function unlockNextQuest(playerId) {

  requireSorceress(playerId);

  return runTransaction(db, async transaction => {

    const playerSnapshot = await transaction.get(
      playerRef(playerId)
    );

    if (!playerSnapshot.exists()) {
      throw new Error("Witcher record missing.");
    }

    const player = playerSnapshot.data();

    const questId = player.awaitingManualUnlock;

    if (!QUEST_IDS.includes(questId)) {

      return {
        status: "nothing-to-unlock"
      };

    }

    if (player.currentQuestId) {

      return {
        status: "quest-already-active"
      };

    }

    const privateSnapshot = await transaction.get(
      libraryRef(questId)
    );

    const existingQuest = await transaction.get(
      questRef(playerId, questId)
    );

    if (!privateSnapshot.exists()) {
      throw new Error("Quest Library entry missing.");
    }

    if (existingQuest.exists()) {

      return {
        status: "already-unlocked"
      };

    }

    const quest = privateSnapshot.data();

    transaction.set(
      questRef(playerId, questId),
      publicQuest(quest)
    );

    transaction.update(
      playerRef(playerId),
      {

        currentQuestId: quest.id,
        currentQuest: quest.title,

        awaitingManualUnlock: null

      }
    );

    return {

      status: "unlocked",
      questId: quest.id,
      title: quest.title

    };

  });

}
