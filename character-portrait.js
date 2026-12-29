import {
  auth,
  db,
  USERS,
  doc,
  getDoc
} from "./firebase.js";

export function mountCharacterPortrait() {

  const nameElement =
    document.getElementById("characterName");

  let version = 0;

  const style = document.createElement("style");

  style.textContent = `
    .character-portrait {
      width: 100%;
      max-width: 240px;
      margin: 24px auto 28px;
      padding: 5px;
      border: 1px solid #b29a70;
      background: #211d17;
      box-shadow:
        0 0 25px rgba(0,0,0,.35),
        0 0 12px rgba(178,154,112,.08);
      position: relative;
      animation: portraitReveal 1.4s ease both;
    }

    .character-portrait img {
      display: block;
      width: 100%;
      height: auto;
      border: 1px solid rgba(178,154,112,.3);
    }

    .character-portrait::before,
    .character-portrait::after {
      content: "";
      position: absolute;
      width: 7px;
      height: 7px;
      background: #b29a70;
      transform: rotate(45deg);
      left: calc(50% - 3.5px);
    }

    .character-portrait::before {
      top: -4px;
    }

    .character-portrait::after {
      bottom: -4px;
    }

    @keyframes portraitReveal {
      from {
        opacity: 0;
        transform: translateY(8px);
      }

      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .character-portrait {
        animation: none;
      }
    }
  `;

  document.head.append(style);

  const frame = document.createElement("figure");

  frame.className = "character-portrait";
  frame.hidden = true;

  const image = document.createElement("img");

  image.alt = "Witcher character portrait";
  image.decoding = "async";

  frame.append(image);

  nameElement?.insertAdjacentElement(
    "afterend",
    frame
  );

  function disconnect() {

    version++;

    frame.hidden = true;

    image.removeAttribute("src");

  }

  async function connect(playerId) {

    disconnect();

    const currentVersion = version;

    if (
      playerId !== USERS.witcher &&
      playerId !== USERS.test
    ) return;

    if (auth.currentUser?.uid !== playerId) return;

    try {

      const snapshot = await getDoc(
        doc(db, "privateAssets", "characterPortrait")
      );

      if (
        currentVersion !== version ||
        auth.currentUser?.uid !== playerId
      ) return;

      if (!snapshot.exists()) return;

      const data = snapshot.data();

      const imageData = data.imageData;

      if (
        typeof imageData !== "string" ||
        !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(
          imageData
        )
      ) return;

      const preview = new Image();

      preview.src = imageData;

      await preview.decode();

      if (
        currentVersion !== version ||
        auth.currentUser?.uid !== playerId
      ) return;

      image.src = imageData;

      frame.hidden = false;

    } catch (error) {

      if (currentVersion !== version) return;

      frame.hidden = true;

      console.warn(
        "Character portrait unavailable.",
        error.code || error.name
      );

    }

  }

  return {
    connect,
    disconnect
  };

}
