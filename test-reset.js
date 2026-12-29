
import {
  auth,
  db,
  USERS,
  doc,
  collection,
  serverTimestamp
} from "./firebase.js";

import {
  getDocsFromServer,
  getDocFromServer,
  writeBatch
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
  getCharacterStats
} from "./character-stats.js";


// THE SARAJEVO CHRONICLES
// TEST RESET ENGINE


let resetInProgress = false;


const RESET_COLLECTIONS = [
  "quests",
  "questProgress",
  "questAnswers",
  "hintRequests",
  "messages",
  "chat",
  "receipts",
  "activity",
  "controls",
  "contracts",
  "contractDiscoveries",
  "contractAnswers"
];


export async function resetTestGame() {

  // SECURITY CHECKS

  if (auth.currentUser?.uid !== USERS.admin) {

    throw new Error(
      "Sorceress access required."
    );

  }

  if (
    !USERS.test ||
    USERS.test === USERS.witcher ||
    USERS.test === USERS.admin
  ) {

    throw new Error(
      "Invalid test player configuration."
    );

  }

  if (resetInProgress) {

    throw new Error(
      "A reset is already in progress."
    );

  }

  resetInProgress = true;

  try {

    const playerId = USERS.test;

    const playerReference = doc(
      db, "players", playerId
    );

    const playerSnapshot =
      await getDocFromServer(playerReference);

    if (!playerSnapshot.exists()) {

      throw new Error(
        "Test Witcher record not found."
      );

    }

    const player = playerSnapshot.data();


    // COLLECT TEST GAME DOCUMENTS

    const documents = [];

    for (const collectionName of RESET_COLLECTIONS) {

      const snapshot = await getDocsFromServer(

        collection(
          db,
          "players",
          playerId,
          collectionName
        )

      );

      snapshot.docs.forEach(item => {

        documents.push(item.ref);

      });

    }


    // KEEP RESET ATOMIC

    if (documents.length > 450) {

      throw new Error(
        "Too many test records for a single reset."
      );

    }


    // VERIFY ADMIN SESSION AGAIN

    if (auth.currentUser?.uid !== USERS.admin) {

      throw new Error(
        "Sorceress session expired."
      );

    }


    // PREPARE RESET

    const batch = writeBatch(db);

    documents.forEach(reference => {

      batch.delete(reference);

    });


    // RESTORE INITIAL CHARACTER STATE

    batch.set(

      playerReference,

      {

        name: player.name || "Test",

        homeland: "Doglodi",

        level: 27,

        xp: 0,

        crowns: 0,

        signs: [],

        items: [],

        completedQuests: [],

        completedContracts: [],

        currentQuestId: null,

        currentQuest: "No active quest yet.",

        gameStarted: false,

        gameStartedAt: null,

        mainQuestsCompleted: false,

        awaitingManualUnlock: null,

        lastQuestCompletedAt: null,
lastContractCompletedAt: null,
        ...getCharacterStats([]),

        createdAt:
          player.createdAt || serverTimestamp(),

        resetAt: serverTimestamp()

      }

    );


    // LOCK FINAL REVELATION

    batch.set(

      doc(
        db,
        "players",
        playerId,
        "controls",
        "game"
      ),

      {

        revealActive: false,

        revealedAt: null

      }

    );


    // EXECUTE RESET

    await batch.commit();


    // RETURN RESULT

    return {

      status: "reset-complete",

      deletedDocuments: documents.length,

      playerId: playerId

    };

  } finally {

    resetInProgress = false;

  }

}
