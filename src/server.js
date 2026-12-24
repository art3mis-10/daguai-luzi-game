import express from 'express';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import { randomUUID } from 'crypto';
import { Server } from 'socket.io';

import {
  createNewDeal,
  sortCards,
} from './game/deck.js';

import {
  validatePlay,
} from './game/rules.js';

/* =========================================================
   PATHS
   ========================================================= */

const __filename =
  fileURLToPath(
    import.meta.url
  );

const __dirname =
  path.dirname(
    __filename
  );

const publicDir =
  path.join(
    __dirname,
    'public'
  );

const gameDir =
  path.join(
    __dirname,
    'game'
  );

const dataDir =
  path.join(
    __dirname,
    '..',
    'data'
  );

/* =========================================================
   GITHUB CONFIG
   ========================================================= */

const GITHUB_TOKEN =
  process.env.GITHUB_TOKEN ||
  '';

const GITHUB_OWNER =
  process.env.GITHUB_OWNER ||
  'art3mis-10';

const GITHUB_REPO =
  process.env.GITHUB_REPO ||
  'daguai-luzi-game';

const GITHUB_BRANCH =
  process.env.GITHUB_BRANCH ||
  'main';

const FROZEN_HISTORY_PATH =
  'data/game-history.json';

const DEFAULT_HISTORY_PATH =
  'data/game-history-2.json';

function normalizeRepoPath(
  value
) {
  return String(
    value ||
    ''
  )
    .trim()
    .replace(
      /\\/g,
      '/'
    )
    .replace(
      /^\/+/, 
      ''
    );
}

const GITHUB_HISTORY_PATH =
  normalizeRepoPath(
    process.env
      .GITHUB_HISTORY_PATH ||
    DEFAULT_HISTORY_PATH
  );

const historyTargetIsFrozen =
  GITHUB_HISTORY_PATH ===
  FROZEN_HISTORY_PATH;

/*
  IMPORTANT:
  The local Render cache follows the active remote
  history filename. Therefore History 2 can never
  accidentally load History 1 from data/game-history.json.
*/
const historyFile =
  path.join(
    dataDir,
    path.basename(
      GITHUB_HISTORY_PATH
    )
  );

const githubSyncConfigured =
  Boolean(
    GITHUB_TOKEN &&
    GITHUB_OWNER &&
    GITHUB_REPO
  );

const githubSyncEnabled =
  githubSyncConfigured &&
  !historyTargetIsFrozen;

const LOGGER_VERSION =
  'compact-v9-history2-isolated';

/* =========================================================
   COMPACT HISTORY STORAGE
   ========================================================= */

if (
  !existsSync(
    dataDir
  )
) {
  mkdirSync(
    dataDir,
    {
      recursive: true,
    }
  );
}

function emptyHistory() {
  return {
    schemaVersion: 7,
    games: [],
  };
}

function loadLocalHistory() {
  if (
    !existsSync(
      historyFile
    )
  ) {
    return emptyHistory();
  }

  try {
    const parsed =
      JSON.parse(
        readFileSync(
          historyFile,
          'utf8'
        )
      );

    if (
      !parsed ||
      !Array.isArray(
        parsed.games
      )
    ) {
      return emptyHistory();
    }

    return parsed;
  } catch (error) {
    console.error(
      'Could not read local history:',
      error
    );

    return emptyHistory();
  }
}

const historyStatus = {
  lastLocalSave:
    null,

  lastGitHubSyncAttempt:
    null,

  lastGitHubSync:
    null,

  lastGitHubSyncSuccess:
    null,

  lastGitHubError:
    null,

  lastRemoteGameCount:
    null,

  lastMergedGameCount:
    null,

  preventedDataLoss:
    false,
};

let gameHistory =
  loadLocalHistory();

let githubSyncChain =
  Promise.resolve();

let githubSyncTimer =
  null;

function writeLocalHistory() {
  gameHistory =
    compactifyHistory(
      gameHistory
    );

  gameHistory.schemaVersion =
    7;

  writeFileSync(
    historyFile,

    JSON.stringify(
      gameHistory,
      null,
      2
    ),

    'utf8'
  );

  historyStatus
    .lastLocalSave =
    new Date()
      .toISOString();
}

/* =========================================================
   GITHUB API
   ========================================================= */

function githubHeaders(
  accept =
    'application/vnd.github+json'
) {
  return {
    Accept:
      accept,

    Authorization:
      `Bearer ${GITHUB_TOKEN}`,

    'X-GitHub-Api-Version':
      '2022-11-28',

    'User-Agent':
      'daguai-luzi-game',
  };
}

function githubReadUrl() {
  return (
    `https://api.github.com/repos/` +
    `${encodeURIComponent(
      GITHUB_OWNER
    )}/` +
    `${encodeURIComponent(
      GITHUB_REPO
    )}/` +
    `contents/` +
    `${GITHUB_HISTORY_PATH}` +
    `?ref=${encodeURIComponent(
      GITHUB_BRANCH
    )}`
  );
}

function githubWriteUrl() {
  return (
    `https://api.github.com/repos/` +
    `${encodeURIComponent(
      GITHUB_OWNER
    )}/` +
    `${encodeURIComponent(
      GITHUB_REPO
    )}/` +
    `contents/` +
    `${GITHUB_HISTORY_PATH}`
  );
}

async function readRemoteHistory() {
  if (
    !githubSyncEnabled
  ) {
    return null;
  }

  /*
    First request metadata/object form so we always get
    the current blob SHA required by the Contents API PUT.
  */
  const response =
    await fetch(
      githubReadUrl(),
      {
        headers:
          githubHeaders(),
      }
    );

  if (
    response.status ===
    404
  ) {
    return null;
  }

  if (
    !response.ok
  ) {
    const body =
      await response.text();

    throw new Error(
      `GitHub GET failed: ` +
      `${response.status} ` +
      `${body}`
    );
  }

  const data =
    await response.json();

  let text = '';

  /*
    For normal-size files GitHub returns Base64 content.
    For larger files the Contents API can return
    encoding:"none" with no inline content. In that case
    request the same file using the raw media type.
  */
  if (
    data?.encoding ===
      'base64' &&
    typeof data?.content ===
      'string' &&
    data.content.length >
      0
  ) {
    text =
      Buffer
        .from(
          data.content,
          'base64'
        )
        .toString(
          'utf8'
        );
  } else {
    const rawResponse =
      await fetch(
        githubReadUrl(),
        {
          headers:
            githubHeaders(
              'application/vnd.github.raw+json'
            ),
        }
      );

    if (
      !rawResponse.ok
    ) {
      const rawBody =
        await rawResponse.text();

      throw new Error(
        `GitHub raw GET failed: ` +
        `${rawResponse.status} ` +
        `${rawBody}`
      );
    }

    text =
      await rawResponse.text();
  }

  if (
    !text ||
    !text.trim()
  ) {
    throw new Error(
      `GitHub history file is empty: ${GITHUB_HISTORY_PATH}`
    );
  }

  let parsed;

  try {
    parsed =
      JSON.parse(
        text
      );
  } catch (error) {
    throw new Error(
      `GitHub history JSON is invalid at ${GITHUB_HISTORY_PATH}: ${error.message}`
    );
  }

  if (
    !parsed ||
    !Array.isArray(
      parsed.games
    )
  ) {
    throw new Error(
      `GitHub history has an invalid schema at ${GITHUB_HISTORY_PATH}.`
    );
  }

  return {
    history:
      parsed,

    sha:
      data.sha ||
      null,
  };
}

function countGameActions(
  game
) {
  if (
    !Array.isArray(
      game?.rounds
    )
  ) {
    return 0;
  }

  return game.rounds.reduce(
    (
      total,
      round
    ) =>
      total +
      (
        Array.isArray(
          round?.actions
        )
          ? round.actions.length
          : 0
      ),
    0
  );
}

function compareGameCompleteness(
  first,
  second
) {
  /*
    Returns:
      > 0 when first is more complete
      < 0 when second is more complete
      0 when they appear equally complete

    For the same gameId, one copy is normally
    a prefix/older snapshot of the other.
  */
  const firstVector = [
    countGameActions(
      first
    ),

    Array.isArray(
      first?.finishOrder
    )
      ? first.finishOrder.length
      : 0,

    first?.ended
      ? 1
      : 0,

    first?.winnerTeam
      ? 1
      : 0,

    Array.isArray(
      first?.rounds
    )
      ? first.rounds.length
      : 0,

    JSON.stringify(
      first ||
      {}
    ).length,
  ];

  const secondVector = [
    countGameActions(
      second
    ),

    Array.isArray(
      second?.finishOrder
    )
      ? second.finishOrder.length
      : 0,

    second?.ended
      ? 1
      : 0,

    second?.winnerTeam
      ? 1
      : 0,

    Array.isArray(
      second?.rounds
    )
      ? second.rounds.length
      : 0,

    JSON.stringify(
      second ||
      {}
    ).length,
  ];

  for (
    let index = 0;
    index < firstVector.length;
    index += 1
  ) {
    if (
      firstVector[index] >
      secondVector[index]
    ) {
      return 1;
    }

    if (
      firstVector[index] <
      secondVector[index]
    ) {
      return -1;
    }
  }

  return 0;
}

function chooseMoreCompleteGame(
  remoteGame,
  incomingGame
) {
  const comparison =
    compareGameCompleteness(
      incomingGame,
      remoteGame
    );

  /*
    If the two versions look equally complete,
    prefer incoming so harmless metadata updates
    from the live server are not discarded.
  */
  return comparison >= 0
    ? incomingGame
    : remoteGame;
}

function mergeHistories(
  remoteHistory,
  incomingHistory
) {
  const remote =
    compactifyHistory(
      remoteHistory ||
      emptyHistory()
    );

  const incoming =
    compactifyHistory(
      incomingHistory ||
      emptyHistory()
    );

  const gamesById =
    new Map();

  const orderedIds =
    [];

  function addGame(
    game,
    source
  ) {
    if (
      !game?.gameId
    ) {
      return;
    }

    if (
      !gamesById.has(
        game.gameId
      )
    ) {
      gamesById.set(
        game.gameId,
        game
      );

      orderedIds.push(
        game.gameId
      );

      return;
    }

    const existing =
      gamesById.get(
        game.gameId
      );

    gamesById.set(
      game.gameId,
      source ===
        'incoming'
        ? chooseMoreCompleteGame(
            existing,
            game
          )
        : chooseMoreCompleteGame(
            game,
            existing
          )
    );
  }

  for (
    const game of
    remote.games
  ) {
    addGame(
      game,
      'remote'
    );
  }

  for (
    const game of
    incoming.games
  ) {
    addGame(
      game,
      'incoming'
    );
  }

  return {
    schemaVersion:
      7,

    games:
      orderedIds.map(
        (gameId) =>
          gamesById.get(
            gameId
          )
      ),
  };
}

function missingGameIds(
  expectedHistory,
  actualHistory
) {
  const actualIds =
    new Set(
      (
        actualHistory?.games ||
        []
      )
        .map(
          (game) =>
            game?.gameId
        )
        .filter(
          Boolean
        )
    );

  return (
    expectedHistory?.games ||
    []
  )
    .map(
      (game) =>
        game?.gameId
    )
    .filter(
      Boolean
    )
    .filter(
      (gameId) =>
        !actualIds.has(
          gameId
        )
    );
}

async function pushHistorySnapshot(
  snapshot,
  verifyGameId = null
) {
  if (
    !githubSyncEnabled
  ) {
    return true;
  }

  historyStatus
    .lastGitHubSyncAttempt =
    new Date()
      .toISOString();

  try {
    /*
      A Contents API write can conflict if another writer
      updates the file between our GET and PUT. Retry by
      fetching the newest remote file and merging again.
    */
    for (
      let attempt = 1;
      attempt <= 3;
      attempt += 1
    ) {
      const remote =
        await readRemoteHistory();

      const remoteHistory =
        remote?.history ||
        emptyHistory();

      const mergedHistory =
        mergeHistories(
          remoteHistory,
          snapshot
        );

      historyStatus
        .lastRemoteGameCount =
        remoteHistory
          .games
          .length;

      historyStatus
        .lastMergedGameCount =
        mergedHistory
          .games
          .length;

      const missingBeforeWrite =
        missingGameIds(
          remoteHistory,
          mergedHistory
        );

      if (
        missingBeforeWrite.length >
          0 ||
        mergedHistory.games.length <
          remoteHistory.games.length
      ) {
        historyStatus
          .preventedDataLoss =
          true;

        throw new Error(
          `REFUSING HISTORY WRITE: ` +
          `the merged file would remove remote games. ` +
          `Missing gameIds: ` +
          `${missingBeforeWrite.join(', ')}`
        );
      }

      const body = {
        message:
          `Update compact Daguai history ` +
          new Date()
            .toISOString(),

        branch:
          GITHUB_BRANCH,

        content:
          Buffer
            .from(
              JSON.stringify(
                mergedHistory,
                null,
                2
              ),

              'utf8'
            )
            .toString(
              'base64'
            ),
      };

      if (
        remote?.sha
      ) {
        body.sha =
          remote.sha;
      }

      const response =
        await fetch(
          githubWriteUrl(),
          {
            method:
              'PUT',

            headers: {
              ...githubHeaders(),

              'Content-Type':
                'application/json',
            },

            body:
              JSON.stringify(
                body
              ),
          }
        );

      if (
        !response.ok
      ) {
        const responseBody =
          await response.text();

        if (
          (
            response.status ===
              409 ||
            response.status ===
              422
          ) &&
          attempt < 3
        ) {
          console.warn(
            `GitHub history write conflict on attempt ${attempt}; retrying with latest remote history.`
          );

          continue;
        }

        throw new Error(
          `GitHub PUT failed: ` +
          `${response.status} ` +
          `${responseBody}`
        );
      }

      /*
        Read the file back immediately.

        We verify not only the newly created gameId,
        but EVERY gameId that existed in the merged
        history. A silent rollback therefore cannot be
        reported as a successful save.
      */
      const verifiedRemote =
        await readRemoteHistory();

      if (
        !verifiedRemote?.history
      ) {
        throw new Error(
          'GitHub write succeeded but the history file could not be read back.'
        );
      }

      const missingAfterWrite =
        missingGameIds(
          mergedHistory,
          verifiedRemote.history
        );

      if (
        missingAfterWrite.length >
        0
      ) {
        historyStatus
          .preventedDataLoss =
          true;

        throw new Error(
          `GitHub verification failed: ` +
          `${missingAfterWrite.length} game(s) disappeared after write. ` +
          `Missing gameIds: ` +
          `${missingAfterWrite.join(', ')}`
        );
      }

      if (
        verifyGameId
      ) {
        const exists =
          verifiedRemote
            .history
            .games
            .some(
              (game) =>
                game.gameId ===
                verifyGameId
            );

        if (!exists) {
          throw new Error(
            `GitHub write succeeded but game ` +
            `${verifyGameId} was not found when read back.`
          );
        }
      }

      /*
        Absorb remote-only games into the live in-memory
        history WITHOUT losing any actions that may have
        been added locally while the network request was
        in progress.
      */
      gameHistory =
        mergeHistories(
          verifiedRemote.history,
          gameHistory
        );

      writeLocalHistory();

      historyStatus
        .lastGitHubSync =
        new Date()
          .toISOString();

      historyStatus
        .lastGitHubSyncSuccess =
        true;

      historyStatus
        .lastGitHubError =
        null;

      historyStatus
        .lastRemoteGameCount =
        verifiedRemote
          .history
          .games
          .length;

      historyStatus
        .lastMergedGameCount =
        gameHistory
          .games
          .length;

      return true;
    }

    throw new Error(
      'GitHub history write failed after 3 merge retries.'
    );
  } catch (error) {
    historyStatus
      .lastGitHubSyncSuccess =
      false;

    historyStatus
      .lastGitHubError =
      error.message;

    console.error(
      'Could not sync history to GitHub:',
      error
    );

    return false;
  }
}

function enqueueGitHubSync(
  {
    verifyGameId =
      null,
  } = {}
) {
  if (
    !githubSyncEnabled
  ) {
    return Promise.resolve(
      true
    );
  }

  const snapshot =
    JSON.parse(
      JSON.stringify(
        gameHistory
      )
    );

  githubSyncChain =
    githubSyncChain
      .then(
        () =>
          pushHistorySnapshot(
            snapshot,
            verifyGameId
          )
      );

  return githubSyncChain;
}

function queueGitHubSync() {
  if (
    !githubSyncEnabled
  ) {
    return;
  }

  clearTimeout(
    githubSyncTimer
  );

  githubSyncTimer =
    setTimeout(
      () => {
        githubSyncTimer =
          null;

        void enqueueGitHubSync();
      },

      600
    );
}

async function saveHistory(
  {
    immediate =
      false,

    verifyGameId =
      null,
  } = {}
) {
  writeLocalHistory();

  if (
    !githubSyncEnabled
  ) {
    return true;
  }

  if (
    immediate
  ) {
    if (
      githubSyncTimer
    ) {
      clearTimeout(
        githubSyncTimer
      );

      githubSyncTimer =
        null;
    }

    return enqueueGitHubSync({
      verifyGameId,
    });
  }

  queueGitHubSync();

  return true;
}

/* =========================================================
   HISTORY INITIALIZATION + AUTOMATIC MIGRATION
   ========================================================= */

async function initializeHistory() {
  /*
    gameHistory already contains the local file loaded at
    process startup. Never throw that copy away blindly.
  */
  const localAtStartup =
    compactifyHistory(
      gameHistory
    );

  if (
    !githubSyncEnabled
  ) {
    gameHistory =
      localAtStartup;

    writeLocalHistory();

    return;
  }

  try {
    const remote =
      await readRemoteHistory();

    if (
      remote?.history
    ) {
      const needsMigration =
        historyNeedsCompaction(
          remote.history
        );

      const remoteCount =
        remote.history
          .games
          .length;

      gameHistory =
        mergeHistories(
          remote.history,
          localAtStartup
        );

      writeLocalHistory();

      historyStatus
        .lastRemoteGameCount =
        remoteCount;

      historyStatus
        .lastMergedGameCount =
        gameHistory
          .games
          .length;

      /*
        If local startup data contains games missing from
        GitHub, restore them by pushing the MERGED history.
        This is safe because pushHistorySnapshot() performs
        another fresh remote merge before writing.
      */
      const localAddedGames =
        gameHistory
          .games
          .length >
        remoteCount;

      if (
        needsMigration ||
        localAddedGames
      ) {
        console.log(
          localAddedGames
            ? `Startup merge recovered ${gameHistory.games.length - remoteCount} game(s) missing from remote history.`
            : 'Migrating old game history to compact schema...'
        );

        const merged =
          await saveHistory({
            immediate:
              true,
          });

        if (
          !merged
        ) {
          console.error(
            'Merged history could not be pushed to GitHub.'
          );
        }
      }

      console.log(
        `Loaded/merged ${gameHistory.games.length} compact game(s).`
      );
    } else {
      /*
        Remote file does not exist.
        Preserve any local history and create the remote
        file from that local copy rather than starting empty.
      */
      gameHistory =
        localAtStartup;

      writeLocalHistory();

      const created =
        await saveHistory({
          immediate:
            true,
        });

      if (
        !created
      ) {
        console.error(
          'Could not create GitHub history from local startup data.'
        );
      }
    }
  } catch (error) {
    historyStatus
      .lastGitHubSyncSuccess =
      false;

    historyStatus
      .lastGitHubError =
      error.message;

    console.error(
      'Could not initialize history from GitHub:',
      error
    );

    /*
      Keep the local startup copy.
      Never replace it with empty history on a network error.
    */
    gameHistory =
      localAtStartup;

    writeLocalHistory();
  }
}

/* =========================================================
   COMPACT CARD CODES
   ========================================================= */

function jokerText(
  card
) {
  return [
    card?.rank,
    card?.displayRank,
    card?.jokerType,
    card?.id,
  ]
    .filter(
      Boolean
    )
    .join(
      ' '
    )
    .toLowerCase();
}

function cardCode(
  card
) {
  if (
    card?.isJoker ||
    card?.rank ===
      'small-joker' ||
    card?.rank ===
      'big-joker'
  ) {
    const text =
      jokerText(
        card
      );

    if (
      card?.rank ===
        'big-joker' ||
      card?.jokerType ===
        'big' ||
      text.includes(
        'big'
      ) ||
      text.includes(
        '大怪'
      ) ||
      text.includes(
        'bj'
      )
    ) {
      return 'BJ';
    }

    return 'SJ';
  }

  const suitMap = {
    spades:
      'S',

    hearts:
      'H',

    diamonds:
      'D',

    clubs:
      'C',
  };

  const suit =
    suitMap[
      String(
        card?.suit ||
        ''
      )
        .toLowerCase()
    ] ||
    '?';

  const rank =
    String(
      card?.rank ??
      card?.displayRank ??
      '?'
    )
      .toUpperCase();

  /*
    Historically ordinary cards were stored as
    suit + rank, for example S3 and H10.

    That creates one collision:

      Spade Jack = SJ
      Small Joker = SJ

    Keep the existing compact format for every
    ordinary card EXCEPT Jack of Spades, which is
    stored as JS. This avoids corrupting the rest
    of the research-history format while making
    the two cards unambiguous from now on.
  */
  if (
    suit === 'S' &&
    rank === 'J'
  ) {
    return 'JS';
  }

  return (
    `${suit}${rank}`
  );
}

/*
  Converts a compact card code
  back into the same basic card
  shape used by sortCards().

  This is used for old compact
  histories whose hands are already
  strings but may not be sorted.
*/
function cardFromCode(
  code,
  index = 0
) {
  const normalized =
    String(
      code ||
      ''
    )
      .trim()
      .toUpperCase();

  if (
    normalized ===
    'BJ'
  ) {
    return {
      id:
        `compact-big-${index}`,

      deckNumber:
        1,

      rank:
        'big-joker',

      displayRank:
        'BJ',

      suit:
        null,

      symbol:
        '★',

      color:
        'red',

      isJoker:
        true,

      jokerType:
        'big',
    };
  }

  if (
    normalized ===
    'SJ'
  ) {
    return {
      id:
        `compact-small-${index}`,

      deckNumber:
        1,

      rank:
        'small-joker',

      displayRank:
        'SJ',

      suit:
        null,

      symbol:
        '★',

      color:
        'black',

      isJoker:
        true,

      jokerType:
        'small',
    };
  }

  /*
    Safe v2 code for Jack of Spades.
  */
  if (
    normalized ===
    'JS'
  ) {
    return {
      id:
        `compact-${index}-JS`,

      deckNumber:
        1,

      rank:
        'J',

      displayRank:
        null,

      suit:
        'spades',

      symbol:
        '♠',

      color:
        'black',

      isJoker:
        false,

      jokerType:
        null,
    };
  }

  const suitMap = {
    S:
      'spades',

    H:
      'hearts',

    D:
      'diamonds',

    C:
      'clubs',
  };

  const symbolMap = {
    S:
      '♠',

    H:
      '♥',

    D:
      '♦',

    C:
      '♣',
  };

  const colorMap = {
    S:
      'black',

    H:
      'red',

    D:
      'red',

    C:
      'black',
  };

  /*
    Existing compact history uses suit + rank.
    Example: S3, H10, DQ, CA.
  */
  let match =
    normalized.match(
      /^([SHCD])(10|[2-9JQKA])$/
    );

  if (
    match
  ) {
    const suitCode =
      match[1];

    const rank =
      match[2];

    return {
      id:
        `compact-${index}-${normalized}`,

      deckNumber:
        1,

      rank,

      displayRank:
        null,

      suit:
        suitMap[
          suitCode
        ],

      symbol:
        symbolMap[
          suitCode
        ],

      color:
        colorMap[
          suitCode
        ],

      isJoker:
        false,

      jokerType:
        null,
    };
  }

  /*
    Also accept rank + suit codes for compatibility
    with Custom Deal input and any manually edited data.
  */
  match =
    normalized.match(
      /^(10|[2-9JQKA])([SHCD])$/
    );

  if (
    match
  ) {
    const rank =
      match[1];

    const suitCode =
      match[2];

    return {
      id:
        `compact-${index}-${normalized}`,

      deckNumber:
        1,

      rank,

      displayRank:
        null,

      suit:
        suitMap[
          suitCode
        ],

      symbol:
        symbolMap[
          suitCode
        ],

      color:
        colorMap[
          suitCode
        ],

      isJoker:
        false,

      jokerType:
        null,
    };
  }

  throw new Error(
    `Unknown compact card code: ${normalized}`
  );
}

function sortCompactHand(
  value
) {
  const codes =
    Array.isArray(
      value
    )
      ? value
      : String(
          value ||
          ''
        )
          .split(',');

  const cards =
    codes
      .map(
        (code) =>
          String(
            code
          )
            .trim()
      )
      .filter(
        Boolean
      )
      .map(
        (
          code,
          index
        ) =>
          cardFromCode(
            code,
            index
          )
      );

  return sortCards(
    cards
  )
    .map(
      cardCode
    )
    .join(',');
}

function playerKeyFromSeat(
  seatIndex
) {
  return (
    `P${seatIndex + 1}`
  );
}

/* =========================================================
   HISTORY MIGRATION
   ========================================================= */

function playerKeyFromId(
  playerId
) {
  const numeric =
    Number(
      playerId
    );

  if (
    Number.isInteger(
      numeric
    ) &&
    numeric >= 1 &&
    numeric <= 6
  ) {
    return `P${numeric}`;
  }

  return null;
}

function normalizePlayerKey(
  value,
  seatIndex = null
) {
  if (
    typeof value ===
      'string' &&
    /^P[1-6]$/.test(
      value
    )
  ) {
    return value;
  }

  const fromId =
    playerKeyFromId(
      value
    );

  if (
    fromId
  ) {
    return fromId;
  }

  if (
    Number.isInteger(
      seatIndex
    ) &&
    seatIndex >= 0 &&
    seatIndex < 6
  ) {
    return playerKeyFromSeat(
      seatIndex
    );
  }

  return null;
}

function compactStarterReason(
  value
) {
  const reason =
    String(
      value ||
      ''
    );

  if (
    reason ===
      'first_game_spade_tiebreak' ||
    reason ===
      'spade-tiebreak'
  ) {
    return 'spade-tiebreak';
  }

  if (
    reason ===
      'previous_head_player' ||
    reason ===
      'previous-head'
  ) {
    return 'previous-head';
  }

  if (
    reason ===
      'custom_selected' ||
    reason ===
      'custom'
  ) {
    return 'custom';
  }

  return (
    reason ||
    'unknown'
  );
}

function compactPlayers(
  game
) {
  if (
    game.players &&
    !Array.isArray(
      game.players
    )
  ) {
    return game.players;
  }

  const players = {};

  if (
    Array.isArray(
      game.players
    )
  ) {
    game.players.forEach(
      (
        player,
        index
      ) => {
        const key =
          normalizePlayerKey(
            player?.playerId,
            player?.seatIndex ??
              index
          );

        if (
          !key
        ) {
          return;
        }

        players[key] = {
          name:
            player?.name ||
            key,

          team:
            player?.team ||
            null,
        };
      }
    );
  }

  return players;
}

/*
  IMPORTANT:

  New compact games use the safe card-code format:
  - ordinary cards remain S3 / H10 / DQ / CA
  - Jack of Spades is JS
  - Small Joker is SJ
  - Big Joker is BJ

  Old compact histories may contain the legacy collision
  where both Jack of Spades and Small Joker were written
  as SJ. Those old compact strings must NOT be reparsed
  and rewritten, because the original meaning cannot be
  recovered reliably from the string alone.
*/
function preserveCompactHands(
  source
) {
  const hands = {
    P1: '',
    P2: '',
    P3: '',
    P4: '',
    P5: '',
    P6: '',
  };

  for (
    const playerKey of
    [
      'P1',
      'P2',
      'P3',
      'P4',
      'P5',
      'P6',
    ]
  ) {
    const value =
      source?.[
        playerKey
      ];

    hands[
      playerKey
    ] =
      Array.isArray(
        value
      )
        ? value
            .map(
              (item) =>
                String(
                  item
                )
                  .trim()
            )
            .filter(
              Boolean
            )
            .join(',')
        : String(
            value ||
            ''
          );
  }

  return hands;
}

function compactHands(
  game
) {
  const hands = {
    P1: '',
    P2: '',
    P3: '',
    P4: '',
    P5: '',
    P6: '',
  };

  if (
    game.hands &&
    !Array.isArray(
      game.hands
    )
  ) {
    /*
      Safe-format games can be reparsed and sorted.
      Legacy compact games are preserved exactly.
    */
    if (
      game.cardCodeFormat ===
      'safe-v2'
    ) {
      for (
        const playerKey of
        [
          'P1',
          'P2',
          'P3',
          'P4',
          'P5',
          'P6',
        ]
      ) {
        hands[
          playerKey
        ] =
          sortCompactHand(
            game.hands[
              playerKey
            ]
          );
      }

      return hands;
    }

    return preserveCompactHands(
      game.hands
    );
  }

  /*
    Old verbose schemas still contain real card objects,
    so they can be converted safely without ambiguity.
  */
  if (
    Array.isArray(
      game.initialHands
    )
  ) {
    game.initialHands.forEach(
      (
        entry,
        index
      ) => {
        const key =
          normalizePlayerKey(
            entry?.playerId,
            entry?.seatIndex ??
              index
          );

        if (
          !key
        ) {
          return;
        }

        hands[key] =
          Array.isArray(
            entry?.cards
          )
            ? sortCards(
                [
                  ...entry.cards,
                ]
              )
                .map(
                  cardCode
                )
                .join(',')
            : '';
      }
    );
  }

  return hands;
}

function compactFinishOrder(
  order
) {
  if (
    !Array.isArray(
      order
    )
  ) {
    return [];
  }

  return order
    .map(
      (
        value
      ) => {
        if (
          typeof value ===
            'string' &&
          /^P[1-6]$/.test(
            value
          )
        ) {
          return value;
        }

        return playerKeyFromId(
          value
        );
      }
    )
    .filter(
      Boolean
    );
}

function compactPublicResponse(
  event
) {
  if (
    event.publicResponse ===
      'not-reported' ||
    event.publicResponse ===
      'NR'
  ) {
    return 'NR';
  }

  if (
    Number.isFinite(
      Number(
        event.publicResponse
      )
    )
  ) {
    return Number(
      event.publicResponse
    );
  }

  if (
    Number.isFinite(
      Number(
        event.actualCount
      )
    ) &&
    Number(
      event.actualCount
    ) <= 10
  ) {
    return Number(
      event.actualCount
    );
  }

  return 'NR';
}

function compactRoundsFromEvents(
  game
) {
  if (
    Array.isArray(
      game.rounds
    )
  ) {
    return game.rounds;
  }

  if (
    !Array.isArray(
      game.events
    )
  ) {
    return [];
  }

  const rounds = [];

  let currentRound =
    null;

  let lastPlayPlayer =
    null;

  function ensureRound() {
    if (
      !currentRound
    ) {
      currentRound = {
        r:
          rounds.length +
          1,

        actions:
          [],
      };

      rounds.push(
        currentRound
      );
    }

    return currentRound;
  }

  function finishRound(
    winner = null
  ) {
    if (
      !currentRound
    ) {
      return;
    }

    if (
      winner
    ) {
      currentRound.winner =
        winner;
    }

    currentRound =
      null;

    lastPlayPlayer =
      null;
  }

  for (
    const event of
    game.events
  ) {
    if (
      !event ||
      typeof event !==
        'object'
    ) {
      continue;
    }

    if (
      event.type ===
      'play'
    ) {
      const player =
        normalizePlayerKey(
          event.playerId,
          event.seatIndex
        );

      if (
        !player
      ) {
        continue;
      }

      const cards =
        Array.isArray(
          event.cards
        )
          ? event.cards
              .map(
                (card) =>
                  typeof card ===
                    'string'
                    ? card
                    : cardCode(
                        card
                      )
              )
              .join(',')
          : '';

      ensureRound()
        .actions
        .push(
          [
            player,
            'play',
            cards,
          ]
        );

      lastPlayPlayer =
        player;

      if (
        event.finished
      ) {
        ensureRound()
          .actions
          .push(
            [
              player,
              'out',
            ]
          );
      }

      continue;
    }

    if (
      event.type ===
      'pass'
    ) {
      const player =
        normalizePlayerKey(
          event.playerId,
          event.seatIndex
        );

      if (
        player
      ) {
        ensureRound()
          .actions
          .push(
            [
              player,
              'pass',
            ]
          );
      }

      if (
        event.trickEnded
      ) {
        const leadSeat =
          event
            ?.leadAtPass
            ?.playerIndex;

        const winner =
          Number.isInteger(
            leadSeat
          )
            ? playerKeyFromSeat(
                leadSeat
              )
            : lastPlayPlayer;

        finishRound(
          winner
        );
      }

      continue;
    }

    if (
      event.type ===
      'ask_card_count'
    ) {
      const requester =
        normalizePlayerKey(
          event.requesterPlayerId,
          event.requesterSeatIndex
        );

      const target =
        normalizePlayerKey(
          event.targetPlayerId,
          event.targetSeatIndex
        );

      if (
        requester &&
        target
      ) {
        ensureRound()
          .actions
          .push(
            [
              requester,
              'ask',
              target,
              compactPublicResponse(
                event
              ),
            ]
          );
      }

      continue;
    }
  }

  return rounds;
}

function compactGameRecord(
  game
) {
  /*
    Already compact.

    New safe-v2 games may be reparsed and sorted.
    Older compact games are preserved without attempting
    to reinterpret legacy SJ values, because legacy SJ
    could mean either Small Joker or Jack of Spades.
  */
  if (
    game &&
    game.hands &&
    game.rounds &&
    !game.initialHands
  ) {
    return {
      ...game,

      hands:
        compactHands(
          game
        ),

      starterReason:
        compactStarterReason(
          game.starterReason
        ),

      finishOrder:
        compactFinishOrder(
          game.finishOrder
        ),
    };
  }

  const starter =
    normalizePlayerKey(
      game?.startingPlayerId,
      game?.startingPlayerSeatIndex
    ) ||
    normalizePlayerKey(
      game?.starter
    ) ||
    'P1';

  const compact = {
    gameId:
      game?.gameId ||
      randomUUID(),

    time:
      game?.time ||
      game?.dealtAt ||
      new Date()
        .toISOString(),

    deal:
      game?.deal ||
      game?.dealSource ||
      'unknown',

    trump:
      game?.trump ||
      game?.trumpRank ||
      null,

    cardCodeFormat:
      'safe-v2',

    starter,

    starterReason:
      compactStarterReason(
        game?.starterReason ||
        game?.startingPlayerMethod
      ),

    players:
      compactPlayers(
        game ||
        {}
      ),

    hands:
      compactHands(
        game ||
        {}
      ),

    rounds:
      compactRoundsFromEvents(
        game ||
        {}
      ),

    finishOrder:
      compactFinishOrder(
        game?.finishOrder
      ),
  };

  const startingFinishOrder =
    compactFinishOrder(
      game?.startingFinishOrder
    );

  if (
    startingFinishOrder.length >
      0
  ) {
    compact
      .startingFinishOrder =
      startingFinishOrder;
  }

  const ended =
    game?.ended ||
    game?.endedAt;

  if (
    ended
  ) {
    compact.ended =
      ended;
  }

  const endReason =
    game?.endReason ||
    game?.endedReason;

  if (
    endReason
  ) {
    compact.endReason =
      endReason;
  }

  if (
    game?.winnerTeam
  ) {
    compact.winnerTeam =
      game.winnerTeam;
  }

  return compact;
}

function compactifyHistory(
  history
) {
  const games =
    Array.isArray(
      history?.games
    )
      ? history.games.map(
          compactGameRecord
        )
      : [];

  return {
    schemaVersion:
      7,

    games,
  };
}

function historyNeedsCompaction(
  history
) {
  if (
    Number(
      history?.schemaVersion
    ) !== 7
  ) {
    return true;
  }

  if (
    !Array.isArray(
      history?.games
    )
  ) {
    return true;
  }

  return history.games.some(
    (game) =>
      Boolean(
        game?.initialHands ||
        game?.events ||
        game?.startingPlayerComparison ||
        game?.dealtAtMinute
      )
  );
}

/* =========================================================
   COMPACT ROUND LOGGING
   ========================================================= */

function getCompactGame(
  room
) {
  if (
    !room.state.gameId
  ) {
    return null;
  }

  return (
    gameHistory.games.find(
      (game) =>
        game.gameId ===
        room.state.gameId
    ) ||
    null
  );
}

function ensureOpenRound(
  game
) {
  let round =
    game.rounds[
      game.rounds.length -
      1
    ];

  if (
    !round ||
    round.winner
  ) {
    round = {
      r:
        game.rounds.length +
        1,

      actions:
        [],
    };

    game.rounds.push(
      round
    );
  }

  return round;
}

function addRoundAction(
  room,
  action
) {
  const game =
    getCompactGame(
      room
    );

  if (!game) {
    return;
  }

  const round =
    ensureOpenRound(
      game
    );

  round.actions.push(
    action
  );

  game.finishOrder =
    room.state
      .finishOrder
      .map(
        (id) =>
          `P${id}`
      );

  void saveHistory();
}

function closeCurrentRound(
  room,
  winnerSeatIndex
) {
  const game =
    getCompactGame(
      room
    );

  if (
    !game ||
    game.rounds.length ===
      0
  ) {
    return;
  }

  const round =
    game.rounds[
      game.rounds.length -
      1
    ];

  if (
    !round ||
    round.winner
  ) {
    return;
  }

  round.winner =
    playerKeyFromSeat(
      winnerSeatIndex
    );

  game.finishOrder =
    room.state
      .finishOrder
      .map(
        (id) =>
          `P${id}`
      );

  void saveHistory();
}

function updateCompactGameFinishOrder(
  room
) {
  const game =
    getCompactGame(
      room
    );

  if (!game) {
    return;
  }

  game.finishOrder =
    room.state
      .finishOrder
      .map(
        (id) =>
          `P${id}`
      );

  void saveHistory();
}

/* =========================================================
   NEW COMPACT GAME RECORD
   ========================================================= */

function buildCompactGameRecord({
  room,
  dealSource,
  startingPlayerIndex,
  startingReason,
  hands,
  trumpRank,
  startingFinishOrder = [],
}) {
  const gameId =
    `${room.code}-` +
    randomUUID();

  const time =
    new Date()
      .toISOString();

  const players =
    {};

  const compactHands =
    {};

  room.players.forEach(
    (
      player,
      seatIndex
    ) => {
      const key =
        playerKeyFromSeat(
          seatIndex
        );

      players[key] = {
        name:
          player.name,

        team:
          player.team,
      };

      compactHands[key] =
        sortCards(
          [
            ...hands[
              seatIndex
            ],
          ]
        )
          .map(
            cardCode
          )
          .join(',');
    }
  );

  const record = {
    gameId,

    time,

    deal:
      dealSource,

    trump:
      trumpRank,

    cardCodeFormat:
      'safe-v2',

    starter:
      playerKeyFromSeat(
        startingPlayerIndex
      ),

    starterReason:
      startingReason,

    players,

    hands:
      compactHands,

    rounds:
      [],

    finishOrder:
      startingFinishOrder
        .map(
          (id) =>
            `P${id}`
        ),
  };

  if (
    startingFinishOrder
      .length > 0
  ) {
    record
      .startingFinishOrder =
      startingFinishOrder
        .map(
          (id) =>
            `P${id}`
        );
  }

  return record;
}

async function registerNewCompactGame({
  room,
  dealSource,
  startingPlayerIndex,
  startingReason,
  hands,
  trumpRank,
  startingFinishOrder = [],
}) {
  /*
    Recorded games are fail-closed.
    If GitHub sync is unavailable, do not pretend that
    a local-only Render file is a safely recorded game.
  */
  if (
    !githubSyncEnabled
  ) {
    historyStatus
      .lastGitHubSyncSuccess =
      false;

    historyStatus
      .lastGitHubError =
      historyTargetIsFrozen
        ? `Recording refused: ${FROZEN_HISTORY_PATH} is frozen. Set GITHUB_HISTORY_PATH=${DEFAULT_HISTORY_PATH}.`
        : 'GitHub history sync is disabled. Check the Render GitHub environment variables.';

    return null;
  }

  const record =
    buildCompactGameRecord({
      room,

      dealSource,

      startingPlayerIndex,

      startingReason,

      hands,

      trumpRank,

      startingFinishOrder,
    });

  gameHistory.games.push(
    record
  );

  writeLocalHistory();

  const ok =
    await saveHistory({
      immediate:
        true,

      verifyGameId:
        record.gameId,
    });

  if (!ok) {
    gameHistory.games =
      gameHistory.games
        .filter(
          (game) =>
            game.gameId !==
            record.gameId
        );

    writeLocalHistory();

    return null;
  }

  return record;
}

function markGameEnded(
  room,
  reason,
  winnerTeam = null
) {
  const game =
    getCompactGame(
      room
    );

  if (!game) {
    return;
  }

  game.finishOrder =
    room.state
      .finishOrder
      .map(
        (id) =>
          `P${id}`
      );

  game.ended =
    new Date()
      .toISOString();

  game.endReason =
    reason;

  if (
    winnerTeam
  ) {
    game.winnerTeam =
      winnerTeam;
  }

  void saveHistory();
}

/* =========================================================
   EXPRESS / SOCKET.IO
   ========================================================= */

const app =
  express();

const httpServer =
  createServer(
    app
  );

const io =
  new Server(
    httpServer,
    {
      cors: {
        origin:
          '*',
      },
    }
  );

app.use(
  express.static(
    publicDir
  )
);

app.use(
  '/game',
  express.static(
    gameDir
  )
);

app.get(
  '/',
  (
    _req,
    res
  ) => {
    res.sendFile(
      path.join(
        publicDir,
        'index.html'
      )
    );
  }
);

/* =========================================================
   HISTORY STATUS
   ========================================================= */

app.get(
  '/api/history-status',
  (
    _req,
    res
  ) => {
    res.json({
      logging:
        true,

      loggerVersion:
        LOGGER_VERSION,

      schemaVersion:
        gameHistory
          .schemaVersion,

      githubSync:
        githubSyncEnabled,

      githubSyncConfigured:
        githubSyncConfigured,

      recordingReady:
        githubSyncEnabled,

      historyTargetIsFrozen,

      activeHistory:
        GITHUB_HISTORY_PATH,

      frozenHistory:
        FROZEN_HISTORY_PATH,

      localHistoryFile:
        path.basename(
          historyFile
        ),

      gameCount:
        gameHistory
          .games
          .length,

      lastLocalSave:
        historyStatus
          .lastLocalSave,

      lastGitHubSyncAttempt:
        historyStatus
          .lastGitHubSyncAttempt,

      lastGitHubSync:
        historyStatus
          .lastGitHubSync,

      lastGitHubSyncSuccess:
        historyStatus
          .lastGitHubSyncSuccess,

      lastGitHubError:
        historyStatus
          .lastGitHubError,

      lastRemoteGameCount:
        historyStatus
          .lastRemoteGameCount,

      lastMergedGameCount:
        historyStatus
          .lastMergedGameCount,

      preventedDataLoss:
        historyStatus
          .preventedDataLoss,

      mergeProtection:
        true,

      githubRepository:
        `${GITHUB_OWNER}/${GITHUB_REPO}`,

      githubBranch:
        GITHUB_BRANCH,

      githubPath:
        GITHUB_HISTORY_PATH,
    });
  }
);

/* =========================================================
   ROOM HELPERS
   ========================================================= */

const rooms =
  new Map();

function generateRoomCode() {
  let code;

  do {
    code =
      Math
        .random()
        .toString(
          36
        )
        .slice(
          2,
          8
        )
        .toUpperCase();
  } while (
    rooms.has(
      code
    )
  );

  return code;
}

function createEmptyPublicReports() {
  return [
    null,
    null,
    null,
    null,
    null,
    null,
  ];
}

function makeReportedCount(
  count,
  askedByPlayerId = null
) {
  return {
    status:
      'reported',

    count,

    askedAt:
      new Date()
        .toISOString(),

    askedByPlayerId,
  };
}

/* Christmas reactions are transient. Nothing here goes in state, the game
   revision, the turn timer, or the research history. Indices are zero-based. */
const EMOTE_COOLDOWN = 3000;
const EMOTE_TYPES = new Set(['highfive', 'hammer', 'tomato']);

function createEmoteState() {
  return {
    readyAt: Array(6).fill(0),
    lanes: Array.from({ length: 6 }, () => ({ pending: [], timer: null })),
  };
}

function maySendEmote(room, from) {
  const { gameId, winnerTeam } = room.state;
  // A pause or the two-second play display must never unlock the table.
  return !gameId || !!winnerTeam || room.players[from].hasFinished === true;
}

function clearEmotes(room, leaving = null) {
  room.emotes.lanes.forEach((lane, target) => {
    if (leaving === null || target === leaving) {
      clearTimeout(lane.timer);
      lane.timer = null;
      lane.pending.length = 0;
    } else {
      lane.pending = lane.pending.filter(item => item.from !== leaving);
    }
  });
  // The seat's 3-second cooldown survives a redeal or a quick reconnect.
}

function playNextEmote(room, to) {
  const lane = room.emotes.lanes[to];
  if (lane.timer !== null || rooms.get(room.code) !== room) return;

  while (lane.pending.length) {
    const { from, kind, gameId, senderId, receiverId } = lane.pending.shift();
    if (room.state.gameId !== gameId ||
        room.players[from].socketId !== senderId ||
        room.players[to].socketId !== receiverId ||
        !maySendEmote(room, from)) continue;

    // Five possible senders, each at most once per 3 s. Shorten only a
    // crowded queue so even sustained play cannot build a long backlog.
    const durationMs = lane.pending.length >= 3 ? 550 : 1000;
    io.to(room.code).emit('tableEmote', {
      code: room.code, gameId, from, to, kind, durationMs,
    });
    lane.timer = setTimeout(() => {
      lane.timer = null;
      playNextEmote(room, to);
    }, durationMs);
    return;
  }
}

function requestEmote(room, from, socketId, payload) {
  const { to, kind, gameId } = payload ?? {};
  if (!room || !Number.isInteger(from) || room.players[from]?.socketId !== socketId) {
    return { success: false, message: 'Join a seat first.' };
  }
  if (gameId !== room.state.gameId || !maySendEmote(room, from)) {
    return { success: false, message: 'Finish your hand to send emotes.' };
  }
  if (!EMOTE_TYPES.has(kind) || !Number.isInteger(to) || from === to ||
      !room.players[to]?.socketId || room.players[to].socketId === socketId) {
    return { success: false, message: 'Choose another connected player.' };
  }

  const now = Date.now();
  const { readyAt, lanes } = room.emotes;
  if (readyAt[from] > now) {
    return { success: false, retryAfterMs: readyAt[from] - now };
  }

  readyAt[from] = now + EMOTE_COOLDOWN;
  lanes[to].pending.push({
    from, to, kind, gameId, senderId: socketId, receiverId: room.players[to].socketId,
  });
  playNextEmote(room, to);
  return { success: true, retryAfterMs: EMOTE_COOLDOWN };
}

function createRoom(
  roomCode,
  hostName,
  hostSocketId
) {
  return {
    code:
      roomCode,

    emotes: createEmoteState(),

    advanceTimer:
      null,

    previousHeadPlayerIndex:
      null,

    players: [
      {
        id: 1,

        name:
          hostName ||
          'Player 1',

        team:
          'A',

        socketId:
          hostSocketId,

        hasFinished:
          false,
      },

      {
        id: 2,
        name: 'Empty',
        team: 'B',
        socketId: null,
        hasFinished: false,
      },

      {
        id: 3,
        name: 'Empty',
        team: 'A',
        socketId: null,
        hasFinished: false,
      },

      {
        id: 4,
        name: 'Empty',
        team: 'B',
        socketId: null,
        hasFinished: false,
      },

      {
        id: 5,
        name: 'Empty',
        team: 'A',
        socketId: null,
        hasFinished: false,
      },

      {
        id: 6,
        name: 'Empty',
        team: 'B',
        socketId: null,
        hasFinished: false,
      },
    ],

    state: {
      hands: [
        [],
        [],
        [],
        [],
        [],
        [],
      ],

      currentPlayerIndex:
        0,

      trumpRank:
        '2',

      currentLead:
        null,

      lastSuccessfulPlayerIndex:
        null,

      consecutivePasses:
        0,

      finishOrder:
        [],

      hasStarted:
        false,

      paused:
        false,

      phase:
        'waiting',

      turnLockedUntil:
        null,

      revision:
        0,

      gameId:
        null,

      dealtAt:
        null,

      dealSource:
        null,

      recordGame:
        true,

      winnerTeam:
        null,

      publicReports:
        createEmptyPublicReports(),
    },
  };
}

function touchRoom(
  room
) {
  room.state.revision +=
    1;
}

function connectedCount(
  room
) {
  return (
    room.players
      .filter(
        (player) =>
          Boolean(
            player.socketId
          )
      )
      .length
  );
}

function activeCount(
  room
) {
  return (
    room.players
      .filter(
        (player) =>
          Boolean(
            player.socketId
          ) &&
          !player.hasFinished
      )
      .length
  );
}

/* =========================================================
   TEAM COMPLETION
   ========================================================= */

function getCompletedTeam(
  room
) {
  const completedTeams =
    ['A', 'B']
      .filter(
        (team) => {
          const members =
            room.players
              .filter(
                (player) =>
                  player.team ===
                  team
              );

          return (
            members.length ===
              3 &&
            members.every(
              (player) =>
                player.hasFinished
            )
          );
        }
      );

  if (
    completedTeams.length ===
    0
  ) {
    return null;
  }

  if (
    completedTeams.length ===
    1
  ) {
    return completedTeams[0];
  }

  const counts = {
    A: 0,
    B: 0,
  };

  for (
    const playerId of
    room.state.finishOrder
  ) {
    const player =
      room.players.find(
        (candidate) =>
          candidate.id ===
          playerId
      );

    if (
      !player
    ) {
      continue;
    }

    counts[
      player.team
    ] += 1;

    if (
      counts[
        player.team
      ] === 3
    ) {
      return player.team;
    }
  }

  return completedTeams[0];
}

function nextActivePlayer(
  room,
  fromIndex
) {
  for (
    let offset = 1;
    offset <= 6;
    offset += 1
  ) {
    const index =
      (
        fromIndex +
        offset
      ) % 6;

    const player =
      room.players[
        index
      ];

    if (
      player.socketId &&
      !player.hasFinished
    ) {
      return index;
    }
  }

  return null;
}

function passesNeeded(
  room
) {
  if (
    !room.state.currentLead
  ) {
    return 0;
  }

  const leaderIndex =
    room.state
      .currentLead
      .playerIndex;

  const leader =
    room.players[
      leaderIndex
    ];

  const leaderStillActive =
    Boolean(
      leader.socketId
    ) &&
    !leader.hasFinished;

  return Math.max(
    1,

    activeCount(
      room
    ) -
      (
        leaderStillActive
          ? 1
          : 0
      )
  );
}

/* =========================================================
   STARTING PLAYER RULE
   ========================================================= */

const openingSpadeRanks = [
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
  '2',
];

function isSpade(
  card
) {
  return (
    String(
      card?.suit ||
      ''
    )
      .toLowerCase() ===
      'spades' ||

    String(
      card?.symbol ||
      ''
    ) ===
      '♠'
  );
}

function countSpadeRank(
  hand,
  rank
) {
  return (
    hand.filter(
      (card) =>
        isSpade(
          card
        ) &&

        String(
          card.rank
        )
          .toUpperCase() ===
          rank
    )
      .length
  );
}

function determineFirstGameStarter(
  hands
) {
  let candidates = [
    0,
    1,
    2,
    3,
    4,
    5,
  ];

  for (
    const rank of
    openingSpadeRanks
  ) {
    const counts =
      hands.map(
        (hand) =>
          countSpadeRank(
            hand,
            rank
          )
      );

    const max =
      Math.max(
        ...candidates
          .map(
            (seat) =>
              counts[
                seat
              ]
          )
      );

    candidates =
      candidates
        .filter(
          (seat) =>
            counts[
              seat
            ] ===
            max
        );

    if (
      candidates.length ===
      1
    ) {
      break;
    }
  }

  return candidates[0];
}

function determineRandomStarter(
  room,
  hands
) {
  if (
    Number.isInteger(
      room
        .previousHeadPlayerIndex
    )
  ) {
    return {
      seatIndex:
        room
          .previousHeadPlayerIndex,

      reason:
        'previous-head',
    };
  }

  return {
    seatIndex:
      determineFirstGameStarter(
        hands
      ),

    reason:
      'spade-tiebreak',
  };
}

/* =========================================================
   CUSTOM DEAL PARSING
   ========================================================= */

function normalizeCardToken(
  rawToken
) {
  let token =
    String(
      rawToken ||
      ''
    )
      .trim()
      .toUpperCase()
      .replaceAll(
        '♠',
        'S'
      )
      .replaceAll(
        '♥',
        'H'
      )
      .replaceAll(
        '♣',
        'C'
      )
      .replaceAll(
        '♦',
        'D'
      )
      .replaceAll(
        '-',
        ''
      )
      .replaceAll(
        '_',
        ''
      );

  if (
    [
      'BIGJOKER',
      'BIG',
      '大怪',
    ].includes(
      token
    )
  ) {
    return 'BJ';
  }

  if (
    [
      'SMALLJOKER',
      'SMALL',
      '小怪',
    ].includes(
      token
    )
  ) {
    return 'SJ';
  }

  return token;
}

function tokenizeHandText(
  text
) {
  return (
    String(
      text ||
      ''
    )
      .replace(
        /BIG\s+JOKER/gi,
        'BJ'
      )
      .replace(
        /SMALL\s+JOKER/gi,
        'SJ'
      )
      .replace(
        /[,;\n\r\t]+/g,
        ' '
      )
      .split(
        /\s+/
      )
      .map(
        normalizeCardToken
      )
      .filter(
        Boolean
      )
  );
}

function parseCardToken(
  token
) {
  if (
    token ===
    'BJ'
  ) {
    return {
      kind:
        'big-joker',
    };
  }

  if (
    token ===
    'SJ'
  ) {
    return {
      kind:
        'small-joker',
    };
  }

  let match =
    token.match(
      /^(10|[2-9JQKA])([SHCD])$/
    );

  if (
    match
  ) {
    return {
      kind:
        'ordinary',

      rank:
        match[1],

      suitCode:
        match[2],
    };
  }

  match =
    token.match(
      /^([SHCD])(10|[2-9JQKA])$/
    );

  if (
    match
  ) {
    return {
      kind:
        'ordinary',

      rank:
        match[2],

      suitCode:
        match[1],
    };
  }

  throw new Error(
    `Invalid card token "${token}". ` +
    `Use S3/3S, H10/10H, JS for Jack of Spades, BJ for Big Joker, or SJ for Small Joker.`
  );
}

function suitCodeToName(
  code
) {
  return {
    S:
      'spades',

    H:
      'hearts',

    D:
      'diamonds',

    C:
      'clubs',
  }[code];
}

function requestToCardCode(
  request
) {
  if (
    request.kind ===
    'big-joker'
  ) {
    return 'BJ';
  }

  if (
    request.kind ===
    'small-joker'
  ) {
    return 'SJ';
  }

  if (
    request.kind !==
    'ordinary'
  ) {
    throw new Error(
      'Unknown Custom Deal card request.'
    );
  }

  if (
    request.rank === 'J' &&
    request.suitCode === 'S'
  ) {
    return 'JS';
  }

  return (
    `${request.suitCode}${request.rank}`
  );
}

function describeCardRequest(
  request
) {
  if (
    request.kind ===
    'big-joker'
  ) {
    return 'Big Joker';
  }

  if (
    request.kind ===
    'small-joker'
  ) {
    return 'Small Joker';
  }

  const suitName = {
    S: 'Spades',
    H: 'Hearts',
    C: 'Clubs',
    D: 'Diamonds',
  }[
    request.suitCode
  ];

  const rankName = {
    J: 'Jack',
    Q: 'Queen',
    K: 'King',
    A: 'Ace',
  }[
    request.rank
  ] ||
    request.rank;

  return (
    `${rankName} of ${suitName}`
  );
}

function buildCustomHands(
  handTexts
) {
  if (
    !Array.isArray(
      handTexts
    ) ||
    handTexts.length !==
      6
  ) {
    throw new Error(
      'Custom deal must contain exactly six hands.'
    );
  }

  /*
    Use the COMPLETE physical 162-card deck directly.
  */
  const pool =
    createNewDeal()
      .deck;

  const inventory =
    new Map();

  for (
    const card of
    pool
  ) {
    const code =
      cardCode(
        card
      );

    if (
      !inventory.has(
        code
      )
    ) {
      inventory.set(
        code,
        []
      );
    }

    inventory
      .get(
        code
      )
      .push(
        card
      );
  }

  const hands =
    Array.from(
      {
        length:
          6,
      },

      () =>
        []
    );

  const requestedCounts =
    new Map();

  for (
    let seatIndex = 0;
    seatIndex < 6;
    seatIndex += 1
  ) {
    for (
      const token of
      tokenizeHandText(
        handTexts[
          seatIndex
        ]
      )
    ) {
      const request =
        parseCardToken(
          token
        );

      const code =
        requestToCardCode(
          request
        );

      const nextRequestedCount =
        (
          requestedCounts.get(
            code
          ) ||
          0
        ) + 1;

      requestedCounts.set(
        code,
        nextRequestedCount
      );

      const availableCards =
        inventory.get(
          code
        ) ||
        [];

      if (
        availableCards.length ===
        0
      ) {
        throw new Error(
          `Player ${seatIndex + 1}: ` +
          `${token} (${describeCardRequest(request)}) exceeds the 3 available copies. ` +
          `Requested ${nextRequestedCount} total across all six hands.`
        );
      }

      const card =
        availableCards.shift();

      hands[
        seatIndex
      ].push(
        card
      );
    }
  }

  return {
    hands:
      hands.map(
        (hand) =>
          sortCards(
            hand
          )
      ),
  };
}

function parseFinishOrder(
  raw
) {
  const text =
    String(
      raw ||
      ''
    )
      .trim();

  if (!text) {
    return [];
  }

  const values =
    text
      .split(
        /[\s,;]+/
      )
      .filter(
        Boolean
      )
      .map(
        Number
      );

  if (
    values.some(
      (value) =>
        !Number.isInteger(
          value
        ) ||
        value < 1 ||
        value > 6
    )
  ) {
    throw new Error(
      'Finished order may only contain player numbers 1-6.'
    );
  }

  if (
    new Set(
      values
    ).size !==
    values.length
  ) {
    throw new Error(
      'A player cannot appear twice in Finished order.'
    );
  }

  return values;
}

/* =========================================================
   CLIENT-SAFE STATE
   ========================================================= */

function buildClientRoomState(
  room,
  viewerSeatIndex
) {
  return {
    code:
      room.code,

    players:
      room.players.map(
        (player) => ({
          id:
            player.id,

          name:
            player.name,

          team:
            player.team,

          connected:
            Boolean(
              player.socketId
            ),

          hasFinished:
            player.hasFinished,
        })
      ),

    state: {
      hands:
        room.state
          .hands
          .map(
            (
              hand,
              index
            ) =>
              index ===
              viewerSeatIndex
                ? hand
                : []
          ),

      currentPlayerIndex:
        room.state
          .currentPlayerIndex,

      trumpRank:
        room.state
          .trumpRank,

      currentLead:
        room.state
          .currentLead,

      lastSuccessfulPlayerIndex:
        room.state
          .lastSuccessfulPlayerIndex,

      consecutivePasses:
        room.state
          .consecutivePasses,

      finishOrder:
        [
          ...room.state
            .finishOrder,
        ],

      hasStarted:
        room.state
          .hasStarted,

      paused:
        room.state
          .paused,

      phase:
        room.state
          .phase,

      turnLockedUntil:
        room.state
          .turnLockedUntil,

      revision:
        room.state
          .revision,

      gameId:
        room.state
          .gameId,

      dealtAt:
        room.state
          .dealtAt,

      dealSource:
        room.state
          .dealSource,

      recordGame:
        room.state
          .recordGame,

      winnerTeam:
        room.state
          .winnerTeam,

      publicReports:
        room.state
          .publicReports
          .map(
            (report) =>
              report
                ? {
                    ...report,
                  }
                : null
          ),
    },
  };
}

function emitRoomState(
  room,
  eventName =
    'roomStateUpdate'
) {
  room.players.forEach(
    (
      player,
      seatIndex
    ) => {
      if (
        !player.socketId
      ) {
        return;
      }

      io
        .to(
          player.socketId
        )
        .emit(
          eventName,

          buildClientRoomState(
            room,
            seatIndex
          )
        );
    }
  );
}

/* =========================================================
   START GAME
   ========================================================= */

async function startGame({
  room,
  hands,
  trumpRank,
  startingPlayerIndex,
  startingReason,
  finishOrder = [],
  dealSource,
  recordGame = true,
}) {
  const shouldRecord =
    recordGame !== false;

  let record;

  if (
    shouldRecord
  ) {
    record =
      await registerNewCompactGame({
        room,

        dealSource,

        startingPlayerIndex,

        startingReason,

        hands,

        trumpRank,

        startingFinishOrder:
          finishOrder,
      });

    if (!record) {
      return {
        success:
          false,

        message:
          'Game not started: recording is ON, but the GitHub history write could not be verified. ' +
          'Check /api/history-status.',
      };
    }
  } else {
    record = {
      gameId:
        `${room.code}-` +
        randomUUID(),

      time:
        new Date()
          .toISOString(),
    };
  }

  if (
    room.state.hasStarted
  ) {
    abortCurrentGame(
      room,
      dealSource === 'custom'
        ? 'host-custom-redeal'
        : 'host-redeal'
    );
  }

  clearEmotes(room);

  room.state.hands =
    hands.map(
      (hand) =>
        sortCards(
          hand
        )
    );

  room.state.trumpRank =
    trumpRank;

  room.state.currentPlayerIndex =
    startingPlayerIndex;

  room.state.currentLead =
    null;

  room.state.lastSuccessfulPlayerIndex =
    null;

  room.state.consecutivePasses =
    0;

  room.state.finishOrder =
    [
      ...finishOrder,
    ];

  room.state.hasStarted =
    true;

  room.state.paused =
    false;

  room.state.phase =
    'turn';

  room.state.turnLockedUntil =
    null;

  room.state.gameId =
    record.gameId;

  room.state.dealtAt =
    record.time;

  room.state.dealSource =
    dealSource;

  room.state.recordGame =
    shouldRecord;

  room.state.winnerTeam =
    null;

  room.state.publicReports =
    createEmptyPublicReports();

  room.players.forEach(
    (player) => {
      player.hasFinished =
        finishOrder.includes(
          player.id
        );
    }
  );

  /*
    If a Custom Deal checkpoint already has a first
    finisher, that player is the head player for the
    next normal game.
  */
  if (
    finishOrder.length >
    0
  ) {
    const headPlayerId =
      finishOrder[0];

    const headIndex =
      room.players.findIndex(
        (player) =>
          player.id ===
          headPlayerId
      );

    if (
      headIndex >= 0
    ) {
      room.previousHeadPlayerIndex =
        headIndex;
    }
  }

  const completedTeam =
    getCompletedTeam(
      room
    );

  if (
    completedTeam
  ) {
    room.state.hasStarted =
      false;

    room.state.paused =
      false;

    room.state.phase =
      'finished';

    room.state.turnLockedUntil =
      null;

    room.state.winnerTeam =
      completedTeam;

    markGameEnded(
      room,
      'team-finished-at-start',
      completedTeam
    );

    touchRoom(
      room
    );

    emitRoomState(
      room,
      'gameStateUpdate'
    );

    return {
      success:
        true,

      gameId:
        record.gameId,

      dealtAt:
        record.time,

      recorded:
        shouldRecord,

      ended:
        true,

      winnerTeam:
        completedTeam,
    };
  }

  touchRoom(
    room
  );

  emitRoomState(
    room,
    'gameStateUpdate'
  );

  return {
    success:
      true,

    gameId:
      record.gameId,

    dealtAt:
      record.time,

    recorded:
      shouldRecord,
  };
}

function stopAdvanceTimer(
  room
) {
  if (
    room.advanceTimer
  ) {
    clearTimeout(
      room.advanceTimer
    );

    room.advanceTimer =
      null;
  }
}

function abortCurrentGame(
  room,
  reason
) {
  if (
    !room.state.gameId
  ) {
    return;
  }

  stopAdvanceTimer(
    room
  );

  if (
    room.state.phase ===
    'finished'
  ) {
    return;
  }

  markGameEnded(
    room,
    reason,
    room.state.winnerTeam
  );
}

function destroyRoom(
  room,
  reason
) {
  clearEmotes(room);

  abortCurrentGame(
    room,
    reason
  );

  io
    .to(
      room.code
    )
    .emit(
      'roomClosed',
      {
        reason,
      }
    );

  io
    .in(
      room.code
    )
    .socketsLeave(
      room.code
    );

  rooms.delete(
    room.code
  );
}

/* =========================================================
   TWO SECOND PLAY DISPLAY
   ========================================================= */

function scheduleAdvanceAfterPlay(
  room,
  playerSeatIndex
) {
  stopAdvanceTimer(
    room
  );

  const gameId =
    room.state
      .gameId;

  room.advanceTimer =
    setTimeout(
      () => {
        const currentRoom =
          rooms.get(
            room.code
          );

        if (
          !currentRoom ||
          currentRoom.state
            .gameId !==
            gameId
        ) {
          return;
        }

        currentRoom.advanceTimer =
          null;

        currentRoom.state
          .turnLockedUntil =
          null;

        const completedTeam =
          getCompletedTeam(
            currentRoom
          );

        if (
          completedTeam
        ) {
          closeCurrentRound(
            currentRoom,
            playerSeatIndex
          );

          currentRoom.state
            .hasStarted =
            false;

          currentRoom.state
            .paused =
            false;

          currentRoom.state
            .phase =
            'finished';

          currentRoom.state
            .turnLockedUntil =
            null;

          currentRoom.state
            .winnerTeam =
            completedTeam;

          markGameEnded(
            currentRoom,
            'team-finished',
            completedTeam
          );

          touchRoom(
            currentRoom
          );

          emitRoomState(
            currentRoom,
            'gameStateUpdate'
          );

          io
            .to(
              currentRoom.code
            )
            .emit(
              'publicMessage',
              `Team ${completedTeam} has finished all three players. Game over.`
            );

          return;
        }

        /*
          Safety fallback only.
          Normal games should already end above when
          one team has all three finishers.
        */
        if (
          activeCount(
            currentRoom
          ) <= 1
        ) {
          closeCurrentRound(
            currentRoom,
            playerSeatIndex
          );

          currentRoom.state
            .hasStarted =
            false;

          currentRoom.state
            .phase =
            'finished';

          markGameEnded(
            currentRoom,
            'one-player-remaining',
            currentRoom.state
              .winnerTeam
          );

          touchRoom(
            currentRoom
          );

          emitRoomState(
            currentRoom,
            'gameStateUpdate'
          );

          return;
        }

        const nextIndex =
          nextActivePlayer(
            currentRoom,
            playerSeatIndex
          );

        if (
          nextIndex ===
          null
        ) {
          const fallbackWinnerTeam =
            getCompletedTeam(
              currentRoom
            );

          currentRoom.state
            .hasStarted =
            false;

          currentRoom.state
            .phase =
            'finished';

          currentRoom.state
            .winnerTeam =
            fallbackWinnerTeam;

          markGameEnded(
            currentRoom,
            fallbackWinnerTeam
              ? 'team-finished'
              : 'no-active-next-player',
            fallbackWinnerTeam
          );

          touchRoom(
            currentRoom
          );

          emitRoomState(
            currentRoom,
            'gameStateUpdate'
          );

          return;
        }

        currentRoom.state
          .currentPlayerIndex =
          nextIndex;

        currentRoom.state
          .phase =
          'turn';

        touchRoom(
          currentRoom
        );

        emitRoomState(
          currentRoom,
          'gameStateUpdate'
        );
      },

      2000
    );
}

/* =========================================================
   SOCKET CONNECTION
   ========================================================= */

io.on(
  'connection',
  (
    socket
  ) => {
    let currentRoomCode =
      null;

    let playerSeatIndex =
      null;

    socket.on('sendEmote', (payload, reply) => {
      // Never accept a source seat or a room code from the browser.
      const result = requestEmote(rooms.get(currentRoomCode), playerSeatIndex, socket.id, payload);
      if (typeof reply === 'function') reply(result);
    });

    /* =====================================================
       CREATE ROOM
       ===================================================== */

    socket.on(
      'createRoom',

      (
        {
          name,
        } = {},

        callback =
          () => {}
      ) => {
        const roomCode =
          generateRoomCode();

        const cleanName =
          typeof name ===
          'string'
            ? name
                .trim()
                .slice(
                  0,
                  24
                )
            : '';

        const room =
          createRoom(
            roomCode,
            cleanName,
            socket.id
          );

        rooms.set(
          roomCode,
          room
        );

        currentRoomCode =
          roomCode;

        playerSeatIndex =
          0;

        socket.join(
          roomCode
        );

        touchRoom(
          room
        );

        callback({
          success:
            true,

          roomCode,

          seatIndex:
            0,
        });

        emitRoomState(
          room
        );
      }
    );

    /* =====================================================
       JOIN ROOM
       ===================================================== */

    socket.on(
      'joinRoom',

      (
        {
          roomCode,
          seatIndex,
          name,
        } = {},

        callback =
          () => {}
      ) => {
        const code =
          String(
            roomCode ||
            ''
          )
            .trim()
            .toUpperCase();

        const parsedSeatIndex =
          Number(
            seatIndex
          );

        const room =
          rooms.get(
            code
          );

        if (!room) {
          callback({
            success:
              false,

            message:
              'Room not found.',
          });

          return;
        }

        if (
          !Number.isInteger(
            parsedSeatIndex
          ) ||
          parsedSeatIndex < 1 ||
          parsedSeatIndex > 5
        ) {
          callback({
            success:
              false,

            message:
              'Choose Player 2 to Player 6.',
          });

          return;
        }

        const seat =
          room.players[
            parsedSeatIndex
          ];

        if (
          seat.socketId
        ) {
          callback({
            success:
              false,

            message:
              'That seat is already occupied.',
          });

          return;
        }

        const cleanName =
          typeof name ===
          'string'
            ? name
                .trim()
                .slice(
                  0,
                  24
                )
            : '';

        seat.name =
          cleanName ||
          `Player ${parsedSeatIndex + 1}`;

        seat.socketId =
          socket.id;

        currentRoomCode =
          code;

        playerSeatIndex =
          parsedSeatIndex;

        socket.join(
          code
        );

        if (
          room.state
            .hasStarted &&
          connectedCount(
            room
          ) === 6
        ) {
          room.state.paused =
            false;
        }

        touchRoom(
          room
        );

        callback({
          success:
            true,

          roomCode:
            code,

          seatIndex:
            parsedSeatIndex,
        });

        emitRoomState(
          room
        );
      }
    );

    /* =====================================================
       RANDOM DEAL
       ===================================================== */

    socket.on(
      'dealCards',

      async (
        optionsOrCallback = {},
        maybeCallback =
          () => {}
      ) => {
        const options =
          typeof optionsOrCallback ===
          'function'
            ? {}
            : (
                optionsOrCallback ||
                {}
              );

        const callback =
          typeof optionsOrCallback ===
          'function'
            ? optionsOrCallback
            : maybeCallback;

        if (
          !currentRoomCode ||
          playerSeatIndex !==
            0
        ) {
          callback({
            success:
              false,

            message:
              'Only Player 1 can deal.',
          });

          return;
        }

        const room =
          rooms.get(
            currentRoomCode
          );

        if (!room) {
          callback({
            success:
              false,

            message:
              'Room not found.',
          });

          return;
        }

        if (
          connectedCount(
            room
          ) !== 6
        ) {
          callback({
            success:
              false,

            message:
              'All 6 players must be connected before dealing.',
          });

          return;
        }

        const shouldRecord =
          options.recordGame !==
          false;

        if (
          shouldRecord &&
          !githubSyncEnabled
        ) {
          callback({
            success:
              false,

            message:
              'Game not started: recording is ON, but GitHub history sync is unavailable. Check /api/history-status.',
          });

          return;
        }

        const deal =
          createNewDeal();

        const starter =
          determineRandomStarter(
            room,
            deal.hands
          );

        const result =
          await startGame({
            room,

            hands:
              deal.hands,

            trumpRank:
              room.state
                .trumpRank ||
              '2',

            startingPlayerIndex:
              starter
                .seatIndex,

            startingReason:
              starter
                .reason,

            finishOrder:
              [],

            dealSource:
              'random',

            recordGame:
              shouldRecord,
          });

        callback(
          result
        );
      }
    );

    /* =====================================================
       CUSTOM DEAL
       ===================================================== */

    socket.on(
      'customDeal',

      async (
        {
          handTexts,
          trumpRank,
          startingPlayerIndex,
          finishOrderText,
          recordGame,
        } = {},

        callback =
          () => {}
      ) => {
        if (
          !currentRoomCode ||
          playerSeatIndex !==
            0
        ) {
          callback({
            success:
              false,

            message:
              'Only Player 1 can create a custom deal.',
          });

          return;
        }

        const room =
          rooms.get(
            currentRoomCode
          );

        if (!room) {
          callback({
            success:
              false,

            message:
              'Room not found.',
          });

          return;
        }

        if (
          connectedCount(
            room
          ) !== 6
        ) {
          callback({
            success:
              false,

            message:
              'All 6 players must be connected before custom deal.',
          });

          return;
        }

        const shouldRecord =
          recordGame !==
          false;

        if (
          shouldRecord &&
          !githubSyncEnabled
        ) {
          callback({
            success:
              false,

            message:
              'Custom game not started: recording is ON, but GitHub history sync is unavailable. Check /api/history-status.',
          });

          return;
        }

        try {
          const finishOrder =
            parseFinishOrder(
              finishOrderText
            );

          const startIndex =
            Number(
              startingPlayerIndex
            );

          const selectedTrump =
            String(
              trumpRank ||
              '2'
            )
              .toUpperCase();

          const custom =
            buildCustomHands(
              handTexts
            );

          if (
            !Number.isInteger(
              startIndex
            ) ||
            startIndex < 0 ||
            startIndex > 5
          ) {
            throw new Error(
              'Invalid starting player.'
            );
          }

          if (
            finishOrder.includes(
              startIndex + 1
            )
          ) {
            throw new Error(
              'Starting player cannot already be finished.'
            );
          }

          for (
            const playerId of
            finishOrder
          ) {
            if (
              custom.hands[
                playerId - 1
              ].length !==
              0
            ) {
              throw new Error(
                `Player ${playerId} is listed as finished but still has cards.`
              );
            }
          }

          const result =
            await startGame({
              room,

              hands:
                custom.hands,

              trumpRank:
                selectedTrump,

              startingPlayerIndex:
                startIndex,

              startingReason:
                'custom',

              finishOrder,

              dealSource:
                'custom',

              recordGame:
                shouldRecord,
            });

          if (
            result?.success
          ) {
            result.unassignedCardCount =
              162 -
              custom.hands.reduce(
                (
                  total,
                  hand
                ) =>
                  total +
                  hand.length,
                0
              );
          }

          callback(
            result
          );
        } catch (
          error
        ) {
          callback({
            success:
              false,

            message:
              error.message,
          });
        }
      }
    );

    /* =====================================================
       ASK CARD COUNT
       ===================================================== */

    socket.on(
      'askCardCount',

      (
        {
          targetSeatIndex,
        } = {},

        callback =
          () => {}
      ) => {
        const room =
          rooms.get(
            currentRoomCode
          );

        if (
          !room ||
          !room.state
            .gameId
        ) {
          callback({
            success:
              false,

            message:
              'No game has been dealt yet.',
          });

          return;
        }

        if (
          !room.state
            .hasStarted ||
          room.state.phase ===
            'finished'
        ) {
          callback({
            success:
              false,

            message:
              'The game has already finished.',
          });

          return;
        }

        const targetIndex =
          Number(
            targetSeatIndex
          );

        if (
          !Number.isInteger(
            targetIndex
          ) ||
          targetIndex < 0 ||
          targetIndex > 5 ||
          targetIndex ===
            playerSeatIndex
        ) {
          callback({
            success:
              false,

            message:
              'Invalid player.',
          });

          return;
        }

        const requester =
          room.players[
            playerSeatIndex
          ];

        const target =
          room.players[
            targetIndex
          ];

        const actualCount =
          room.state.hands[
            targetIndex
          ].length;

        const response =
          actualCount <= 10
            ? actualCount
            : 'NR';

        if (
          actualCount <= 10
        ) {
          room.state
            .publicReports[
              targetIndex
            ] =
            makeReportedCount(
              actualCount,
              requester.id
            );
        } else {
          room.state
            .publicReports[
              targetIndex
            ] = {
              status:
                'not-reported',

              count:
                null,

              askedAt:
                new Date()
                  .toISOString(),

              askedByPlayerId:
                requester.id,
            };
        }

        addRoundAction(
          room,
          [
            playerKeyFromSeat(
              playerSeatIndex
            ),

            'ask',

            playerKeyFromSeat(
              targetIndex
            ),

            response,
          ]
        );

        touchRoom(
          room
        );

        emitRoomState(
          room,
          'gameStateUpdate'
        );

        io
          .to(
            room.code
          )
          .emit(
            'publicMessage',

            actualCount <= 10
              ? `${requester.name} asked ${target.name}: ${actualCount} cards`
              : `${requester.name} asked ${target.name}: Not reported`
          );

        callback({
          success:
            true,
        });
      }
    );

    /* =====================================================
       PLAY CARDS
       ===================================================== */

    socket.on(
      'playCards',

      (
        {
          cardIds,
        } = {},

        callback =
          () => {}
      ) => {
        const room =
          rooms.get(
            currentRoomCode
          );

        if (
          !room ||
          !room.state
            .hasStarted
        ) {
          callback({
            success:
              false,

            message:
              'No active game.',
          });

          return;
        }

        if (
          room.state.paused
        ) {
          callback({
            success:
              false,

            message:
              'Game is paused.',
          });

          return;
        }

        if (
          room.state.phase !==
            'turn' ||
          room.state
            .currentPlayerIndex !==
            playerSeatIndex
        ) {
          callback({
            success:
              false,

            message:
              "It's not your turn.",
          });

          return;
        }

        if (
          !Array.isArray(
            cardIds
          ) ||
          cardIds.length ===
            0
        ) {
          callback({
            success:
              false,

            message:
              'Select at least one card.',
          });

          return;
        }

        const uniqueIds =
          [
            ...new Set(
              cardIds
            ),
          ];

        const hand =
          room.state.hands[
            playerSeatIndex
          ];

        const selectedCards =
          hand.filter(
            (card) =>
              uniqueIds.includes(
                card.id
              )
          );

        if (
          selectedCards.length !==
          uniqueIds.length
        ) {
          callback({
            success:
              false,

            message:
              'One or more selected cards are not in your hand.',
          });

          return;
        }

        const validation =
          validatePlay(
            selectedCards,

            room.state
              .trumpRank,

            room.state
              .currentLead
              ?.combination ??
              null
          );

        if (
          !validation.valid
        ) {
          callback({
            success:
              false,

            message:
              validation.reason,
          });

          return;
        }

        room.state.hands[
          playerSeatIndex
        ] =
          hand.filter(
            (card) =>
              !uniqueIds
                .includes(
                  card.id
                )
          );

        room.state.currentLead =
          {
            playerIndex:
              playerSeatIndex,

            combination:
              validation
                .combination,

            cards:
              selectedCards,
          };

        room.state
          .lastSuccessfulPlayerIndex =
          playerSeatIndex;

        room.state
          .consecutivePasses =
          0;

        addRoundAction(
          room,
          [
            playerKeyFromSeat(
              playerSeatIndex
            ),

            'play',

            selectedCards
              .map(
                cardCode
              )
              .join(','),
          ]
        );

        const remaining =
          room.state.hands[
            playerSeatIndex
          ].length;

        if (
          remaining === 0
        ) {
          room.players[
            playerSeatIndex
          ].hasFinished =
            true;

          const playerId =
            room.players[
              playerSeatIndex
            ].id;

          if (
            !room.state
              .finishOrder
              .includes(
                playerId
              )
          ) {
            if (
              room.state
                .finishOrder
                .length === 0
            ) {
              room.previousHeadPlayerIndex =
                playerSeatIndex;
            }

            room.state
              .finishOrder
              .push(
                playerId
              );

            addRoundAction(
              room,
              [
                playerKeyFromSeat(
                  playerSeatIndex
                ),

                'out',
              ]
            );

            updateCompactGameFinishOrder(
              room
            );
          }
        }

        const existingReport =
          room.state
            .publicReports[
              playerSeatIndex
            ];

        if (
          existingReport
            ?.status ===
          'reported'
        ) {
          room.state
            .publicReports[
              playerSeatIndex
            ] = {
              ...existingReport,

              count:
                remaining,

              updatedAt:
                new Date()
                  .toISOString(),
            };
        }

        if (
          remaining === 0
        ) {
          room.state
            .publicReports[
              playerSeatIndex
            ] =
            makeReportedCount(
              0
            );
        }

        room.state.phase =
          'showing-play';

        room.state
          .turnLockedUntil =
          Date.now() +
          2000;

        touchRoom(
          room
        );

        callback({
          success:
            true,
        });

        emitRoomState(
          room,
          'gameStateUpdate'
        );

        scheduleAdvanceAfterPlay(
          room,
          playerSeatIndex
        );
      }
    );

    /* =====================================================
       PASS
       ===================================================== */

    socket.on(
      'passTurn',

      (
        callback =
          () => {}
      ) => {
        const room =
          rooms.get(
            currentRoomCode
          );

        if (
          !room ||
          !room.state
            .hasStarted
        ) {
          callback({
            success:
              false,

            message:
              'No active game.',
          });

          return;
        }

        if (
          room.state.paused
        ) {
          callback({
            success:
              false,

            message:
              'Game is paused.',
          });

          return;
        }

        if (
          room.state.phase !==
            'turn' ||
          room.state
            .currentPlayerIndex !==
            playerSeatIndex
        ) {
          callback({
            success:
              false,

            message:
              "It's not your turn.",
          });

          return;
        }

        if (
          !room.state
            .currentLead
        ) {
          callback({
            success:
              false,

            message:
              'The leading player cannot pass.',
          });

          return;
        }

        addRoundAction(
          room,
          [
            playerKeyFromSeat(
              playerSeatIndex
            ),

            'pass',
          ]
        );

        room.state
          .consecutivePasses +=
          1;

        const needed =
          passesNeeded(
            room
          );

        let nextIndex =
          null;

        if (
          room.state
            .consecutivePasses >=
          needed
        ) {
          const winnerSeatIndex =
            room.state
              .lastSuccessfulPlayerIndex;

          closeCurrentRound(
            room,
            winnerSeatIndex
          );

          room.state.currentLead =
            null;

          room.state
            .consecutivePasses =
            0;

          if (
            winnerSeatIndex !==
              null &&
            room.players[
              winnerSeatIndex
            ].socketId &&
            !room.players[
              winnerSeatIndex
            ].hasFinished
          ) {
            nextIndex =
              winnerSeatIndex;
          } else {
            nextIndex =
              nextActivePlayer(
                room,

                winnerSeatIndex ??
                  playerSeatIndex
              );
          }
        } else {
          nextIndex =
            nextActivePlayer(
              room,
              playerSeatIndex
            );
        }

        if (
          nextIndex ===
          null
        ) {
          const completedTeam =
            getCompletedTeam(
              room
            );

          room.state
            .hasStarted =
            false;

          room.state
            .phase =
            'finished';

          room.state
            .winnerTeam =
            completedTeam;

          markGameEnded(
            room,
            completedTeam
              ? 'team-finished'
              : 'no-active-next-player',
            completedTeam
          );
        } else {
          room.state
            .currentPlayerIndex =
            nextIndex;

          room.state.phase =
            'turn';
        }

        touchRoom(
          room
        );

        callback({
          success:
            true,
        });

        emitRoomState(
          room,
          'gameStateUpdate'
        );
      }
    );

    /* =====================================================
       DISCONNECT
       ===================================================== */

    socket.on(
      'disconnect',

      () => {
        if (
          !currentRoomCode ||
          playerSeatIndex ===
            null
        ) {
          return;
        }

        const room =
          rooms.get(
            currentRoomCode
          );

        if (!room) {
          return;
        }

        if (
          playerSeatIndex ===
          0
        ) {
          destroyRoom(
            room,
            'host-disconnected'
          );

          return;
        }

        clearEmotes(room, playerSeatIndex);

        room.players[
          playerSeatIndex
        ].socketId =
          null;

        if (
          room.state
            .hasStarted
        ) {
          room.state.paused =
            true;

          io
            .to(
              room.code
            )
            .emit(
              'toast',

              `${room.players[playerSeatIndex].name} disconnected. Game paused.`
            );
        }

        touchRoom(
          room
        );

        emitRoomState(
          room
        );
      }
    );
  }
);

/* =========================================================
   START SERVER
   ========================================================= */

await initializeHistory();

const PORT =
  Number(
    process.env.PORT
  ) ||
  3000;

httpServer.listen(
  PORT,
  '0.0.0.0',

  () => {
    console.log(
      `Daguai Luzi server running on port ${PORT}`
    );

    console.log(
      `Logger version: ${LOGGER_VERSION}`
    );

    console.log(
      `Compact history: ${historyFile}`
    );

    console.log(
      githubSyncEnabled
        ? `GitHub history sync enabled: ${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_HISTORY_PATH}`
        : historyTargetIsFrozen
          ? `GitHub history sync blocked because ${FROZEN_HISTORY_PATH} is frozen. Set GITHUB_HISTORY_PATH=${DEFAULT_HISTORY_PATH}.`
          : 'GitHub history sync disabled.'
    );
  }
);