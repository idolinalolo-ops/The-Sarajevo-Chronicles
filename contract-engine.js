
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
  runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";


// CONTRACT ENGINE

const CONTRACT_IDS = [
  "contract1",
  "contract2",
  "contract3",
  "contract4",
  "contract5"
];

const VALID_SIGNS = [
  "QUEN",
  "IGNI",
  "YRDEN",
  "AXII",
  "AARD"
];


// AUTHORIZATION

function requireSorceress(playerId) {

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== USERS.admin
  ) {

    throw new Error(
      "Only the Sorceress may execute contract operations."
    );

  }

  if (
    playerId !== USERS.test &&
    playerId !== USERS.witcher
  ) {

    throw new Error("Invalid Witcher identity.");

  }

}


// FIRESTORE REFERENCES

function playerRef(playerId) {

  return doc(db, "players", playerId);

}

function libraryRef(contractId) {

  return doc(db, "contractLibrary", contractId);

}

function contractRef(playerId, contractId) {

  return doc(
    db,
    "players",
    playerId,
    "contracts",
    contractId
  );

}

function discoveryRef(playerId, discoveryId) {

  return doc(
    db,
    "players",
    playerId,
    "contractDiscoveries",
    discoveryId
  );

}

function answerRef(playerId, contractId) {

  return doc(
    db,
    "players",
    playerId,
    "contractAnswers",
    contractId
  );

}

function messageRef(playerId, messageId) {

  return doc(
    db,
    "players",
    playerId,
    "messages",
    messageId
  );

}


// ANSWER NORMALIZATION

export function normalizeContractText(value) {

  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/&/g, " i ")
    .replace(/[^a-z0-9]/g, "");

}


// SAFE PLAYER CONTRACT

// Private answers and rewards must never
// be copied into a discovered contract.

function publicContract(contract) {

  return {

    id: contract.id,

    order: contract.order,

    numeral: contract.numeral,

    title: contract.title,

    description: contract.description,

    objectives: contract.objectives,

    objectiveIds: contract.objectiveIds,

    answerPlaceholder:
      contract.answerPlaceholder ||
      "Trust your memory...",

    rewardLabel: "Reward classified",

    status: "discovered",

    answerStatus: "awaiting_answer",

    discoveredAt: serverTimestamp()

  };

}


// TIMESTAMP COMPARISON

function timestampKey(timestamp) {

  if (!timestamp) return "";

  return (
    timestamp.seconds +
    "_" +
    timestamp.nanoseconds
  );

}


// OBJECTIVE VALIDATION

function allObjectivesCompleted(
  contract,
  submittedObjectives
) {

  if (!Array.isArray(submittedObjectives)) {

    return false;

  }

  const required = contract.objectiveIds || [];

  const submitted = new Set(
    submittedObjectives
  );

  return (

    submitted.size === required.length &&

    submittedObjectives.length ===
      submitted.size &&

    required.every(
      objective => submitted.has(objective)
    )

  );

}


// DISCOVER A HIDDEN CONTRACT

export async function discoverContract(
  playerId,
  discoveryId
) {

  requireSorceress(playerId);

  const librarySnapshot =
    await getDocsFromServer(
      collection(db, "contractLibrary")
    );

  const library = librarySnapshot.docs

    .filter(snapshot =>
      CONTRACT_IDS.includes(snapshot.id)
    )

    .map(snapshot => ({
      ...snapshot.data(),
      id: snapshot.id
    }));

  if (library.length !== CONTRACT_IDS.length) {

    throw new Error(
      "Private Contract Library is incomplete."
    );

  }

  return runTransaction(
    db,
    async transaction => {

      requireSorceress(playerId);

      const requestReference =
        discoveryRef(playerId, discoveryId);

      const requestSnapshot =
        await transaction.get(requestReference);

      const playerSnapshot =
        await transaction.get(
          playerRef(playerId)
        );

      if (!requestSnapshot.exists()) {

        return {
          status: "missing-request"
        };

      }

      const requestData =
        requestSnapshot.data();

      if (requestData.status) {

        return {
          status: "already-processed"
        };

      }

      if (
        !playerSnapshot.exists() ||
        playerSnapshot.data().gameStarted !== true
      ) {

        return {
          status: "game-not-started"
        };

      }

      const normalizedTitle =
        normalizeContractText(
          requestData.title
        );

      const matchedContract = library.find(
        contract =>

          normalizeContractText(
            contract.title
          ) === normalizedTitle

      );

      if (!matchedContract) {

        transaction.update(
          requestReference,
          {
            status: "incorrect",

            feedback:
              "No such contract, Witcher. Check the notice again.",

            processedAt: serverTimestamp()
          }
        );

        return {
          status: "incorrect"
        };

      }

      const discoveredReference =
        contractRef(
          playerId,
          matchedContract.id
        );

      const discoveredSnapshot =
        await transaction.get(
          discoveredReference
        );

      if (discoveredSnapshot.exists()) {

        transaction.update(
          requestReference,
          {

            status: "already-discovered",

            contractId: matchedContract.id,

            feedback:
              "This contract is already in your journal.",

            processedAt: serverTimestamp()

          }
        );

        return {

          status: "already-discovered",

          contractId: matchedContract.id

        };

      }

      transaction.set(
        discoveredReference,
        publicContract(matchedContract)
      );

      transaction.update(
        requestReference,
        {

          status: "discovered",

          contractId: matchedContract.id,

          feedback:
            "A hidden contract has been discovered.",

          processedAt: serverTimestamp()

        }
      );

      transaction.set(
        messageRef(
          playerId,
          "discovered_" + matchedContract.id
        ),
        {

          category: "contract_discovered",

          sender: "The Path",

          text:
            "Hidden Contract Discovered: " +
            matchedContract.title,

          contractId: matchedContract.id,

          contractTitle: matchedContract.title,

          createdAt: serverTimestamp()

        }
      );

      return {

        status: "discovered",

        contractId: matchedContract.id,

        title: matchedContract.title

      };

    }
  );

}


// VALIDATE AND COMPLETE A CONTRACT

export async function completeContract(
  playerId,
  contractId,
  approvedSubmissionKey = null
) {

  requireSorceress(playerId);

  if (!CONTRACT_IDS.includes(contractId)) {

    throw new Error("Invalid contract ID.");

  }

  return runTransaction(
    db,
    async transaction => {

      requireSorceress(playerId);

      const pRef = playerRef(playerId);

      const cRef = contractRef(
        playerId,
        contractId
      );

      const aRef = answerRef(
        playerId,
        contractId
      );

      const lRef = libraryRef(contractId);
const gameControlRef = doc(
  db,
  "players",
  playerId,
  "controls",
  "game"
);
      

      // READ ALL DOCUMENTS BEFORE WRITING

      const playerSnapshot =
        await transaction.get(pRef);

      const contractSnapshot =
        await transaction.get(cRef);

      const answerSnapshot =
        await transaction.get(aRef);

      const librarySnapshot =
        await transaction.get(lRef);
const gameControlSnapshot =
  await transaction.get(gameControlRef);
      
      if (
        !playerSnapshot.exists() ||
        !contractSnapshot.exists() ||
        !answerSnapshot.exists() ||
        !librarySnapshot.exists()
      ) {

        return {
          status: "missing-data"
        };

      }

      const player = playerSnapshot.data();

      const discoveredContract =
        contractSnapshot.data();

      const submission =
        answerSnapshot.data();

      const privateContract =
        librarySnapshot.data();

      if (player.gameStarted !== true) {

        return {
          status: "game-not-started"
        };

      }

      if (
        discoveredContract.status === "completed" ||
        (player.completedContracts || [])
          .includes(contractId)
      ) {

        return {
          status: "already-completed"
        };

      }

      if (
        discoveredContract.status !== "discovered"
      ) {

        return {
          status: "not-discovered"
        };

      }

      const submissionKey = timestampKey(
        submission.submittedAt
      );

      if (!submissionKey) {

        return {
          status: "pending-submission"
        };

      }

      const requiredQuest =
        privateContract.requiredCompletedQuest;

      const questRequirementMet =

        !requiredQuest ||

        (player.completedQuests || [])
          .includes(requiredQuest);
const manualApproval =
  approvedSubmissionKey !== null &&
  approvedSubmissionKey === submissionKey;

const previouslyApproved =
  discoveredContract.approvedSubmissionKey ===
  submissionKey;

const answerApproved =
  manualApproval || previouslyApproved;

if (
  approvedSubmissionKey !== null &&
  !manualApproval
) {
  return {
    status: "submission-changed"
  };
}
      const previouslyProcessed =

        discoveredContract.lastProcessedSubmission ===
          submissionKey;


if (
  previouslyProcessed &&
  !manualApproval &&
  !(
    discoveredContract.answerStatus ===
      "awaiting_quest_completion" &&
    questRequirementMet
  )
) {

  return {
    status: "already-processed"
  };

}
      // CHECK THE SUBMITTED ANSWER

      const normalizedAnswer =
        normalizeContractText(
          submission.answer
        );

      const acceptedAnswers =

        (privateContract.acceptedAnswers || [])

          .map(normalizeContractText);

     if (
  !answerApproved &&
  (
    !normalizedAnswer ||
    !acceptedAnswers.includes(
      normalizedAnswer
    )
  )
) {

        transaction.update(
          cRef,
          {

            answerStatus: "incorrect",

            feedback:
              "Not quite, Witcher. Think again.",

            lastProcessedSubmission:
              submissionKey,

            updatedAt: serverTimestamp()

          }
        );

        return {
          status: "incorrect"
        };

      }


      // CHECK PHYSICAL OBJECTIVES

      if (
        !allObjectivesCompleted(
          privateContract,
          submission.objectives
        )
      ) {

        transaction.update(
          cRef,
          {

            answerStatus: "incomplete_objectives",

            feedback:
              "Your work is not yet done, Witcher.",

            lastProcessedSubmission:
              submissionKey,

            updatedAt: serverTimestamp()

          }
        );

        return {
          status: "incomplete-objectives"
        };

      }


      // CHECK SPECIAL QUEST REQUIREMENTS

      if (!questRequirementMet) {

        transaction.update(
          cRef,
          {

            answerStatus:
              "awaiting_quest_completion",
approvedSubmissionKey:
  answerApproved ? submissionKey : null,
            feedback:
              privateContract.waitingMessage ||
              "Another task must be completed first.",

            lastProcessedSubmission:
              submissionKey,

            updatedAt: serverTimestamp()

          }
        );

        return {
          status: "awaiting-quest-completion"
        };

      }


      // VALIDATE THE SIGN REWARD

      const reward = privateContract.reward;

      const sign = String(
        reward?.sign || ""
      ).toUpperCase();

      if (!VALID_SIGNS.includes(sign)) {

        throw new Error(
          "Invalid contract reward."
        );

      }

      const currentSigns =

        (player.signs || [])

          .map(value =>
            String(value).toUpperCase()
          );

      if (currentSigns.includes(sign)) {

        throw new Error(
          "This Sign has already been awarded."
        );

      }

      const signs = [

        ...new Set([
          ...currentSigns,
          sign
        ])

      ];

      const completedContracts = [

        ...new Set([
          ...(player.completedContracts || []),
          contractId
        ])

      ];
// AUTOMATIC FINAL REVELATION

const allMainQuestsCompleted = [
  "quest1",
  "quest2",
  "quest3",
  "quest4",
  "quest5"
].every(
  questId =>
    (player.completedQuests || [])
      .includes(questId)
);

const allHiddenContractsCompleted =
  CONTRACT_IDS.every(
    id => completedContracts.includes(id)
  );

const allSignsCollected =
  VALID_SIGNS.every(
    value => signs.includes(value)
  );

const revealAlreadyActive =
  gameControlSnapshot.exists() &&
  gameControlSnapshot.data().revealActive === true;

if (
  allMainQuestsCompleted &&
  allHiddenContractsCompleted &&
  allSignsCollected &&
  !revealAlreadyActive
) {

  transaction.set(
    gameControlRef,
    {
      revealActive: true,
      revealedAt: serverTimestamp()
    },
    {
      merge: true
    }
  );

}

      // AWARD THE SIGN

      transaction.update(
        pRef,
        {

          signs,

          completedContracts,

          lastContractCompletedAt:
            serverTimestamp()

        }
      );

      transaction.update(
        cRef,
        {

          status: "completed",

          answerStatus: "correct",
completionMethod:
  answerApproved ? "manual" : "automatic",

approvedSubmissionKey:
  answerApproved ? submissionKey : null,
          feedback: "Contract fulfilled.",

          reward: {

            sign,

            type: reward.type,

            quote: reward.quote

          },

          rewardLabel: sign + " acquired",

          lastProcessedSubmission:
            submissionKey,

          completedAt: serverTimestamp(),

          updatedAt: serverTimestamp()

        }
      );


      // SIGN ACQUIRED NOTIFICATION

      transaction.set(
        messageRef(
          playerId,
          "completed_" + contractId
        ),
        {

          category: "contract_completed",

          sender: "The Path",

          text:
            "Hidden Contract Completed: " +
            privateContract.title,

          contractId,

          contractTitle:
            privateContract.title,

          sign,

          quote: reward.quote,

          signsCollected: signs.length,

          totalSigns: VALID_SIGNS.length,

          allSignsCollected:
            VALID_SIGNS.every(
              value => signs.includes(value)
            ),

          createdAt: serverTimestamp()

        }
      );


      // CONDITIONAL SORCERESS ALERTS

      const conditionalAlerts =
        privateContract.conditionalAlerts || [];

      conditionalAlerts.forEach(
        (alert, index) => {

          const triggerAnswers =

            (alert.answers || [])

              .map(normalizeContractText);

          if (
            triggerAnswers.includes(
              normalizedAnswer
            )
          ) {

            transaction.set(
              messageRef(
                playerId,
                "contract_alert_" +
                  contractId +
                  "_" +
                  index
              ),
              {

                category:
                  alert.category || "custom",

                sender:
                  alert.sender || "The Sorceress",

                text: alert.text,

                afterNotificationId:
                  "completed_" + contractId,

                timing:
                  alert.timing || "after_reward",

                createdAt: serverTimestamp()

              }
            );

          }

        }
      );


      return {

        status: "completed",

        contractId,

        title: privateContract.title,

        sign,

        signsCollected: signs.length

      };

    }
  );

}
