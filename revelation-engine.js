
import {
  auth,
  db,
  USERS,
  doc,
  runTransaction,
  serverTimestamp
} from "./firebase.js";

const REQUIRED_QUESTS = [
  "quest1",
  "quest2",
  "quest3",
  "quest4",
  "quest5"
];

const REQUIRED_CONTRACTS = [
  "contract1",
  "contract2",
  "contract3",
  "contract4",
  "contract5"
];

const REQUIRED_SIGNS = [
  "QUEN",
  "YRDEN",
  "AXII",
  "IGNI",
  "AARD"
];

export function isRevelationEligible(player) {

  if (!player || player.gameStarted !== true) {
    return false;
  }

  const quests = player.completedQuests || [];
  const contracts = player.completedContracts || [];

  const signs = (player.signs || []).map(
    sign => String(sign).toUpperCase()
  );

  return (
    player.mainQuestsCompleted === true &&

    REQUIRED_QUESTS.every(
      id => quests.includes(id)
    ) &&

    REQUIRED_CONTRACTS.every(
      id => contracts.includes(id)
    ) &&

    REQUIRED_SIGNS.every(
      sign => signs.includes(sign)
    )
  );

}

export async function activateFinalRevelation(
  playerId
) {

  if (auth.currentUser?.uid !== USERS.admin) {
    return false;
  }

  if (
    playerId !== USERS.test &&
    playerId !== USERS.witcher
  ) {
    return false;
  }

  const playerRef = doc(
    db,
    "players",
    playerId
  );

  const controlRef = doc(
    db,
    "players",
    playerId,
    "controls",
    "game"
  );

  return runTransaction(
    db,
    async transaction => {

      const playerSnapshot =
        await transaction.get(playerRef);

      const controlSnapshot =
        await transaction.get(controlRef);

      if (!playerSnapshot.exists()) {
        return false;
      }

      if (
        !isRevelationEligible(
          playerSnapshot.data()
        )
      ) {
        return false;
      }

      if (
        controlSnapshot.data()?.revealActive === true
      ) {
        return false;
      }

      transaction.set(
        controlRef,
        {
          revealActive: true,
          revealedAt: serverTimestamp()
        },
        {
          merge: true
        }
      );

      return true;

    }
  );

}
