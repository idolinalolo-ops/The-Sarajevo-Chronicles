
const QUEST_ORDER = [
  "quest1",
  "quest2",
  "quest3",
  "quest4",
  "quest5"
];

const STAT_PROGRESSION = [

  // Before the adventure
  {
    vitality: 27,
    stamina: 80,
    witcherSenses: 95,
    hungerResistance: 15,
    aleResistance: 15
  },

  // I - A Beast of Ten
  {
    vitality: 45,
    stamina: 80,
    witcherSenses: 95,
    hungerResistance: 67,
    aleResistance: 15
  },

  // II - Echoes of the Past
  {
    vitality: 60,
    stamina: 80,
    witcherSenses: 95,
    hungerResistance: 67,
    aleResistance: 5
  },

  // III - A Familiar Brew
  {
    vitality: 75,
    stamina: 100,
    witcherSenses: 95,
    hungerResistance: 67,
    aleResistance: 5
  },

  // IV - The Encrypted Chronicles
  {
    vitality: 90,
    stamina: 100,
    witcherSenses: 100,
    hungerResistance: 67,
    aleResistance: 5
  },

  // V - The Mysterious Cargo
  {
    vitality: 100,
    stamina: 100,
    witcherSenses: 100,
    hungerResistance: 67,
    aleResistance: 0
  }

];

const STAT_LABELS = {
  vitality: "Vitality",
  stamina: "Stamina",
  witcherSenses: "Witcher Senses",
  hungerResistance: "Resistance to Hunger",
  aleResistance: "Resistance to Good Ale"
};

export function getQuestStage(completedQuests = []) {

  let stage = 0;

  for (const questId of QUEST_ORDER) {

    if (!completedQuests.includes(questId)) {
      break;
    }

    stage++;

  }

  return stage;

}

export function getCharacterStats(completedQuests = []) {

  const stage = getQuestStage(completedQuests);

  return {
    ...STAT_PROGRESSION[stage]
  };

}

export function getStatChanges(questId) {

  const index = QUEST_ORDER.indexOf(questId);

  if (index === -1) return [];

  const before = STAT_PROGRESSION[index];
  const after = STAT_PROGRESSION[index + 1];

  return Object.keys(after)

    .filter(key => before[key] !== after[key])

    .map(key => ({

      key: key,
      label: STAT_LABELS[key],
      before: before[key],
      after: after[key],
      difference: after[key] - before[key]

    }));

}

export function renderCharacterStats(player) {

  const completed = Array.isArray(player?.completedQuests)
    ? player.completedQuests
    : [];

  const stats = getCharacterStats(completed);

  const panel = document.getElementById(
    "panel-character"
  );

  if (!panel) return;

  const statElements = panel.querySelectorAll(".stat");

  statElements.forEach(stat => {

    const label = stat.querySelector(".stat-label");
    const fill = stat.querySelector(".stat-fill");

    if (!label || !fill) return;

    const name = label.firstElementChild
      ?.textContent.trim();

    const key = Object.keys(STAT_LABELS).find(
      item => STAT_LABELS[item].toLowerCase()
        === name?.toLowerCase()
    );

    if (!key) return;

    const value = stats[key];

    const valueElement = label.lastElementChild;

    if (
      valueElement &&
      valueElement !== label.firstElementChild
    ) {

      valueElement.textContent = value + "/100";

    }

    fill.style.width = value + "%";

    fill.style.transition = "width 0.8s ease";

    if (key === "hungerResistance") {

      fill.classList.toggle("red", value < 50);

    }

  });

}
