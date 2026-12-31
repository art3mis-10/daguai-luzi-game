import {
  sortCards,
} from '/game/deck.js';

const socket =
  window.io();

let localSeatIndex =
  null;

let roomState =
  null;

let selectedCardIds =
  [];

let lastRevision =
  -1;

/* =========================================================
   APP HTML
   ========================================================= */

document.querySelector(
  '#app'
).innerHTML = `
  <!-- Local vector artwork shared by the seats, picker and moving pieces. -->
  <svg class="winter-art" aria-hidden="true" width="0" height="0" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="winter-red" x1=".25" y1="0" x2=".8" y2="1">
        <stop stop-color="#ff6559"/><stop offset=".5" stop-color="#e82736"/><stop offset="1" stop-color="#9d102c"/>
      </linearGradient>
      <linearGradient id="winter-fur" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".6" stop-color="#fff9ed"/><stop offset="1" stop-color="#ccdeeb"/>
      </linearGradient>
      <symbol id="winter-hat" viewBox="0 0 100 77">
        <path d="M11 56C16 35 24 9 51 6Q69 2 86 31L77 37 62 27 76 57Z" fill="url(#winter-red)" stroke="#88152b" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M19 41Q28 9 53 10 35 15 30 39Z" fill="#ff9690" opacity=".68"/>
        <path d="M54 24Q64 14 77 35L62 28 68 41Z" fill="#9c1130" opacity=".85"/>
        <path d="M10 46Q40 38 73 46C84 48 84 67 73 67Q42 62 12 68C0 69 0 49 10 46Z" fill="url(#winter-fur)" stroke="#dbd3c7" stroke-width="1.5"/>
        <path d="M12 51Q35 44 69 50" fill="none" stroke="white" stroke-width="5" stroke-linecap="round"/>
        <circle cx="85" cy="35" r="13" fill="url(#winter-fur)" stroke="#fffcf7" stroke-width="2"/>
        <path d="M20 49Q7 46 11 36 22 36 20 49M20 49Q20 35 33 38 31 50 20 49Z" fill="#087547"/>
        <circle cx="20" cy="48" r="5" fill="#f43938"/><circle cx="18" cy="46" r="1.5" fill="#fff6ba"/>
      </symbol>
      <linearGradient id="winter-skin" x1=".15" y1=".1" x2=".85" y2=".9">
        <stop stop-color="#fff6b0"/><stop offset=".52" stop-color="#ffcd58"/><stop offset="1" stop-color="#f3942f"/>
      </linearGradient>
      <symbol id="winter-palm" viewBox="0 0 100 100">
        <path d="M38 84C33 76 21 71 17 62L7 45C3 36 14 31 21 39L31 50 24 21Q23 9 35 13L44 38 40 12C39 0 53 0 54 11L58 36 58 15C58 4 72 5 72 15L73 40 77 25C79 16 90 18 90 28L88 59Q87 70 77 82L76 89Z" fill="url(#winter-skin)" stroke="#9e4b1f" stroke-width="3.2" stroke-linejoin="round"/>
        <path d="M18 41 30 55Q45 54 50 66M57 46 75 45" fill="none" stroke="#df852d" stroke-width="3" stroke-linecap="round"/>
        <path d="M29 20 33 35M45 11 47 24M63 15 63 24M82 27 81 33" fill="none" stroke="#fff6c2" stroke-width="4" stroke-linecap="round"/>
        <rect x="34" y="79" width="47" height="20" rx="6" fill="url(#winter-red)" stroke="#8b2131" stroke-width="2.5"/>
        <rect x="31" y="75" width="53" height="13" rx="6" fill="url(#winter-fur)" stroke="#873b2c" stroke-width="2"/>
        <path d="M44 90v6m8-6v6m9-6v6m9-6v6" stroke="#ff8b71" stroke-width="3"/>
      </symbol>
      <!-- A shiny vinyl toy hammer. The lettering has a separate unmirrored layer. -->
      <linearGradient id="mallet-red" x1="0" x2=".08" y2="1">
        <stop stop-color="#ffb8ab"/><stop offset=".13" stop-color="#ff6558"/>
        <stop offset=".38" stop-color="#ff263a"/><stop offset=".71" stop-color="#e60b38"/>
        <stop offset=".93" stop-color="#a6093a"/><stop offset="1" stop-color="#fe4253"/>
      </linearGradient>
      <linearGradient id="mallet-lemon" x1="0" y1="0" x2="1" y2=".09">
        <stop stop-color="#d56d14"/><stop offset=".19" stop-color="#ffc526"/>
        <stop offset=".34" stop-color="#fffaa0"/><stop offset=".58" stop-color="#ffd534"/>
        <stop offset=".94" stop-color="#fb8117"/><stop offset="1" stop-color="#ffd747"/>
      </linearGradient>
      <radialGradient id="mallet-end" cx=".33" cy=".26" r=".8">
        <stop stop-color="#ffae88"/><stop offset=".4" stop-color="#ff4845"/>
        <stop offset=".8" stop-color="#d30b2b"/><stop offset="1" stop-color="#86133b"/>
      </radialGradient>
      <linearGradient id="mallet-band" x1="0" x2="0" y2="1">
        <stop stop-color="#fff99f"/><stop offset=".56" stop-color="#ffca1c"/><stop offset="1" stop-color="#ec7713"/>
      </linearGradient>
      <g id="mallet-rib">
        <rect x="0" y="6" width="10" height="47" rx="5" fill="url(#mallet-red)" stroke="#981138" stroke-width="1.45"/>
        <path d="M2.8 18V12Q2.8 8 6 9" fill="none" stroke="#fff6ef" stroke-width="2.1" stroke-linecap="round" opacity=".9"/>
        <path d="M4 44V48" stroke="#ff5e62" stroke-width="2" stroke-linecap="round"/>
      </g>
      <symbol id="mallet-body" viewBox="0 0 100 100">
        <g stroke="#571532" stroke-width="2" stroke-linejoin="round">
          <rect x="35" y="36" width="19" height="60" rx="8" fill="url(#mallet-lemon)"/>
          <rect x="33" y="85" width="23" height="13" rx="6.5" fill="url(#mallet-red)"/>
          <path d="M33 63Q33 59 38 59H51Q56 59 56 64V83Q56 88 51 88H38Q33 88 33 83Z" fill="url(#mallet-red)"/>
          <path d="M34 71L55 65M34 80L55 74M40 87L55 83" stroke="#8e093a" stroke-width="1.8"/>
          <path d="M37 66L41 65M37 74L41 73M37 83L41 82" stroke="#ffa296" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M6 15Q6 6 18 6H73Q93 8 93 30T73 53H17Q6 52 6 44Z" fill="url(#mallet-red)" stroke-width="2.2"/>
        </g>
        <use href="#mallet-rib" x="1.6"/><use href="#mallet-rib" x="7"/>
        <rect x="12.5" y="4" width="9" height="51" rx="4.5" fill="url(#mallet-band)" stroke="#8f202f" stroke-width="1.6"/>
        <path d="M16 15V9M16 19v1" fill="none" stroke="white" stroke-width="2.6" stroke-linecap="round"/>
        <rect x="19" y="8" width="51" height="43" rx="8" fill="url(#mallet-red)"/>
        <path d="M24 14Q29 10 36 11H56M60 11H62" fill="none" stroke="#fff4e3" stroke-width="3" stroke-linecap="round" opacity=".8"/>
        <path d="M27 46Q45 49 64 45" fill="none" stroke="#ff586b" stroke-width="2.2" stroke-linecap="round"/>
        <rect x="66" y="4" width="9.5" height="51" rx="4.5" fill="url(#mallet-band)" stroke="#8f202f" stroke-width="1.6"/>
        <path d="M69.5 15V9M69.5 19v1" stroke="white" stroke-width="2.6" stroke-linecap="round"/>
        <use href="#mallet-rib" x="72"/><use href="#mallet-rib" x="77"/>
        <ellipse cx="88" cy="29.5" rx="11" ry="23.3" fill="url(#mallet-end)" stroke="#82102d" stroke-width="1.7"/>
        <ellipse cx="88.3" cy="29.5" rx="8.8" ry="19" fill="none" stroke="#ff7f75" stroke-width=".85"/>
        <path d="M82 25Q83 14 88 12" stroke="#fff3c1" stroke-width="2.5" stroke-linecap="round" opacity=".87" fill="none"/>
        <path d="M89 19L90.5 26 95 23 92 31 94 36 90 35 87 41 87 34 82 36 85 29 83 23 87.5 26Z" fill="#ffe455"/>
      </symbol>
      <g id="mallet-print">
        <path d="M-29 -10L-22 -9 -23 -15 -10 -12 -5 -16 4 -12 15 -15 14 -11 27 -13 24 -6 29 -4 25 2 28 11 15 10 13 15 1 12 -8 16 -14 12 -27 14 -24 7 -30 4 -26 -2Z"
          fill="#351634" stroke="#83112d" stroke-linejoin="round" stroke-width=".7"/>
        <text font-family="Arial Black, Arial, sans-serif" font-weight="1000" font-style="italic"
          x="0" y="5.5" font-size="16.5" fill="#fff39d" stroke="#ffe749" stroke-width=".6"
          text-anchor="middle" textLength="50" lengthAdjust="spacingAndGlyphs">1000<tspan font-size="12" fill="#fff" stroke="#fff">ton</tspan></text>
      </g>
      <symbol id="winter-hammer" viewBox="0 0 100 100">
        <use href="#mallet-body" width="100" height="100"/>
        <use href="#mallet-print" transform="translate(44 29) rotate(-6) scale(.87 1)"/>
      </symbol>
      <symbol id="winter-hammer-left" viewBox="0 0 100 100">
        <use href="#mallet-body" width="100" height="100" transform="translate(100 0) scale(-1 1)"/>
        <use href="#mallet-print" transform="translate(56 29) rotate(-6) scale(.87 1)"/>
      </symbol>
      <radialGradient id="winter-fruit" cx=".34" cy=".3" r=".72">
        <stop stop-color="#ff8760"/><stop offset=".43" stop-color="#fd3f2c"/><stop offset=".83" stop-color="#d81d28"/><stop offset="1" stop-color="#98122a"/>
      </radialGradient>
      <symbol id="winter-tomato" viewBox="0 0 100 100">
        <path d="M48 23C13 10 -1 42 9 67Q19 95 51 92C80 91 98 72 94 46Q89 17 60 22Z" fill="url(#winter-fruit)" stroke="#982029" stroke-width="3"/>
        <path d="M19 55Q19 42 30 37" stroke="#ffceaf" stroke-width="7" fill="none" stroke-linecap="round"/>
        <circle cx="21" cy="66" r="3.2" fill="#ffa087"/>
        <path d="M47 25Q34 14 20 19L39 27Q28 30 27 35L48 32Q50 43 63 44L56 31 80 33Q75 25 61 24L72 14Q57 13 52 22L48 7 41 7Z" fill="#55a440" stroke="#216031" stroke-width="2" stroke-linejoin="round"/>
        <path d="M51 26 45 9M47 27 35 32M52 26 65 20" stroke="#acda62" fill="none" stroke-width="3" stroke-linecap="round"/>
      </symbol>
      <symbol id="winter-highfive" viewBox="0 0 100 100">
        <use href="#winter-palm" x="-7" y="24" width="62" height="65" transform="rotate(10 30 55)"/>
        <use href="#winter-palm" x="-7" y="24" width="62" height="65" transform="translate(100 0) scale(-1 1) rotate(10 30 55)"/>
        <path d="M50 5V18M32 12L39 21M68 12 61 21" stroke="#ffe096" stroke-width="5" stroke-linecap="round"/>
      </symbol>
    </defs>
  </svg>

  <!-- ===================================================
       LOBBY
       =================================================== -->

  <div
    id="room-modal"
    class="modal-backdrop"
  >
    <div
      class="modal lobby-modal"
    >
      <div class="modal-header">
        <h2>
          Daguai Luzi Online Lobby
        </h2>
      </div>

      <p>
        Create a room as Player 1,
        or join an existing room.
      </p>

      <label
        class="field-label"
        for="player-name-input"
      >
        Player name
      </label>

      <input
        class="text-input"
        type="text"
        id="player-name-input"
        placeholder="Your name"
        maxlength="24"
      />

      <button
        class="primary-button full-width"
        id="create-room-btn"
      >
        Create Room
      </button>

      <div class="lobby-divider">
        <span>
          or join
        </span>
      </div>

      <div class="join-grid">
        <div>
          <label
            class="field-label"
            for="room-code-input"
          >
            Room code
          </label>

          <input
            class="text-input uppercase"
            type="text"
            id="room-code-input"
            placeholder="ABC123"
            maxlength="6"
          />
        </div>

        <div>
          <label
            class="field-label"
            for="seat-select"
          >
            Seat
          </label>

          <select
            class="text-input"
            id="seat-select"
          >
            <option value="1">
              Player 2 · Team B
            </option>

            <option value="2">
              Player 3 · Team A
            </option>

            <option value="3">
              Player 4 · Team B
            </option>

            <option value="4">
              Player 5 · Team A
            </option>

            <option value="5">
              Player 6 · Team B
            </option>
          </select>
        </div>
      </div>

      <button
        class="secondary-button full-width"
        id="join-room-btn"
      >
        Join Room
      </button>

      <div
        id="connection-status"
        class="connection-status"
      >
        Connecting…
      </div>
    </div>
  </div>

  <!-- ===================================================
       GAME
       =================================================== -->

  <div class="game-shell">
    <header class="top-bar">
      <div class="brand">
        <div class="brand-mark">
          怪
        </div>

        <div>
          <h1>
            Daguai Luzi
          </h1>

          <p>
            Online Card Room
          </p>
        </div>
        <button class="music-button" id="music-toggle" type="button"
          title="Play music · 吃饭真香.mp3" aria-label="Background music" aria-pressed="false">
          <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M9 5.5 20 3v12.6a3.8 3.1 -20 1 1-2-2.7V8.1L11 9.7V18a3.8 3.1 -20 1 1-2-2.7Z"/>
            <path class="music-slash" d="M3 3 21 21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
          </svg>
        </button>
        <audio id="table-music" preload="none" src="/吃饭真香.mp3"></audio>
      </div>

      <div class="game-info">
        <div class="info-item">
          <span>
            Room
          </span>

          <strong
            id="room-code-display"
          >
            ------
          </strong>
        </div>

        <div class="info-item">
          <span>
            Trump
          </span>

          <strong
            class="trump-rank"
            id="trump-rank-display"
          >
            2
          </strong>
        </div>

        <div class="info-item">
          <span>
            Dealt
          </span>

          <strong
            id="deal-time-display"
          >
            Not dealt
          </strong>
        </div>
      </div>

      <div class="top-actions">
        <label
          class="record-toggle"
          id="random-record-control"
          title="Choose whether the next random Deal is saved to research history"
        >
          <input
            type="checkbox"
            id="record-game-checkbox"
            checked
          />

          <span class="record-toggle-copy">
            <strong>
              Record
            </strong>

            <small>
              next game
            </small>
          </span>
        </label>

        <div
          class="recording-badge idle"
          id="recording-status"
        >
          No game
        </div>

        <button
          class="deal-button"
          id="deal-button"
        >
          Deal
        </button>

        <button
          class="deal-button"
          id="custom-deal-button"
        >
          Custom Deal
        </button>

        <button
          class="icon-button"
          id="menu-button"
          aria-label="Menu"
        >
          ☰
        </button>
      </div>
    </header>

    <main class="game-area">
      <section class="table-panel">
        <div class="table-surface">
          <div
            id="player-seats"
          >
          </div>

          <div id="table-emotes" aria-hidden="true"></div>
          <div id="emote-labels" role="status" aria-live="polite"></div>
          <div id="emote-picker" role="group" aria-label="Send an emote" hidden></div>

          <div class="center-zone">
            <div
              class="turn-indicator"
              id="turn-indicator"
            >
              Waiting to deal
            </div>

            <div class="current-play-label">
              Current Play
            </div>

            <div
              class="current-play"
              id="current-play"
            >
              <div class="empty-play">
                <span>
                  No active play
                </span>
              </div>
            </div>

            <div
              class="last-player"
              id="last-player"
            >
              No previous play
            </div>
          </div>

          <div
            class="direction-ring"
            aria-hidden="true"
          >
            <span>
              ↺
            </span>
          </div>
        </div>
      </section>

      <section class="bottom-panel">
        <div class="self-row">
          <div class="self-profile">
            <div
              class="player-avatar team-a current"
              id="active-player-avatar"
            >
              1
            </div>

            <div class="self-details">
              <strong
                id="active-player-name"
              >
                Player 1
              </strong>

              <span
                id="active-player-team"
              >
                Team A
              </span>
            </div>
          </div>

          <div class="hand-meta">
            <span>
              Current hand
            </span>

            <strong
              id="own-card-count"
            >
              0 cards
            </strong>
          </div>

          <div class="communication-controls">
            <button
              class="secondary-button"
              id="ask-button"
            >
              Ask
            </button>
          </div>
        </div>

        <div class="hand-scroll">
          <div
            class="player-hand"
            id="player-hand"
          >
            <div class="empty-hand">
              Create or join a room to begin.
            </div>
          </div>
        </div>

        <div class="action-bar">
          <div class="selection-info">
            Selected

            <strong
              id="selected-count"
            >
              0
            </strong>

            cards
          </div>

          <div class="main-actions">
            <button
              class="action-button pass-button"
              id="pass-button"
              disabled
            >
              Pass
            </button>

            <button
              class="action-button play-button"
              id="play-button"
              disabled
            >
              Play
            </button>
          </div>

          <button
            class="sort-button"
            id="sort-button"
            disabled
          >
            Sort
          </button>
        </div>
      </section>
    </main>

    <div
      class="toast"
      id="toast"
    >
    </div>
  </div>

  <!-- ===================================================
       ASK MODAL
       =================================================== -->

  <div
    class="modal-backdrop hidden"
    id="ask-modal"
  >
    <div
      class="modal"
      style="width: min(480px, 96vw);"
    >
      <div class="modal-header">
        <h2>
          Ask Card Count
        </h2>

        <button
          class="close-button"
          id="close-ask-modal"
          aria-label="Close"
        >
          ×
        </button>
      </div>

      <p>
        You may ask any other player at any time.
        A player with 10 cards or fewer reports
        the exact number. Otherwise the public
        response is "Not reported".
      </p>

      <div
        id="ask-player-list"
      >
      </div>
    </div>
  </div>

  <!-- ===================================================
       CUSTOM DEAL MODAL
       =================================================== -->

  <div
    class="modal-backdrop hidden"
    id="custom-deal-modal"
  >
    <div
      class="modal"
      style="
        width: min(820px, 96vw);
        max-height: 92vh;
        overflow-y: auto;
      "
    >
      <div class="modal-header">
        <h2>
          Custom Deal
        </h2>

        <button
          class="close-button"
          id="close-custom-deal-modal"
          aria-label="Close"
        >
          ×
        </button>
      </div>

      <p>
        Enter each player's hand manually.
        Use card codes such as
        AS, KH, 10D, QC, BJ and SJ.
        Repeat a code to use another copy
        from the three decks.
      </p>

      <div
        style="
          padding: 10px 12px;
          border: 1px solid rgba(255,255,255,0.09);
          border-radius: 10px;
          background: rgba(255,255,255,0.035);
          color: #a6b2ac;
          font-size: 11px;
          line-height: 1.7;
          margin-bottom: 14px;
        "
      >
        <strong style="color:#f1c86f;">
          Card notation
        </strong>
        <br />
        S = Spades · H = Hearts ·
        C = Clubs · D = Diamonds
        <br />
        BJ = Big Joker · SJ = Small Joker
        <br />
        Example:
        AS AS 10H 10H QC BJ
      </div>

      <div
        id="custom-hand-fields"
        style="
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          gap: 10px;
        "
      >
      </div>

      <div
        style="
          display: grid;
          grid-template-columns:
            repeat(3, minmax(0, 1fr));
          gap: 10px;
          margin-top: 16px;
        "
      >
        <div>
          <label
            class="field-label"
            for="custom-trump-rank"
          >
            Trump rank
          </label>

          <select
            class="text-input"
            id="custom-trump-rank"
          >
            <option>2</option>
            <option>3</option>
            <option>4</option>
            <option>5</option>
            <option>6</option>
            <option>7</option>
            <option>8</option>
            <option>9</option>
            <option>10</option>
            <option>J</option>
            <option>Q</option>
            <option>K</option>
            <option>A</option>
          </select>
        </div>

        <div>
          <label
            class="field-label"
            for="custom-start-player"
          >
            Starting player
          </label>

          <select
            class="text-input"
            id="custom-start-player"
          >
          </select>
        </div>

        <div>
          <label
            class="field-label"
            for="custom-finish-order"
          >
            Finished order
          </label>

          <input
            class="text-input"
            id="custom-finish-order"
            placeholder="e.g. 3, 1"
          />
        </div>
      </div>

      <p
        style="
          margin-top: 12px;
          margin-bottom: 10px;
        "
      >
        If a player has already finished,
        leave their hand empty and list their
        player number in Finished order.
        Example: <strong>3, 1</strong> means
        Player 3 finished first and Player 1
        finished second.
      </p>

      <label
        class="custom-record-option"
        for="custom-record-game-checkbox"
      >
        <input
          type="checkbox"
          id="custom-record-game-checkbox"
          checked
        />

        <span>
          <strong>
            Record this custom game
          </strong>

          <small>
            Save hands, actions, finish order and result to research history.
          </small>
        </span>
      </label>

      <button
        class="primary-button full-width"
        id="start-custom-deal-button"
      >
        Start Custom Game
      </button>
    </div>
  </div>
`;

/* =========================================================
   DOM REFERENCES
   ========================================================= */

const roomModal =
  document.querySelector(
    '#room-modal'
  );

const createRoomBtn =
  document.querySelector(
    '#create-room-btn'
  );

const joinRoomBtn =
  document.querySelector(
    '#join-room-btn'
  );

const playerNameInput =
  document.querySelector(
    '#player-name-input'
  );

const roomCodeInput =
  document.querySelector(
    '#room-code-input'
  );

const seatSelect =
  document.querySelector(
    '#seat-select'
  );

const connectionStatus =
  document.querySelector(
    '#connection-status'
  );

const roomCodeDisplay =
  document.querySelector(
    '#room-code-display'
  );

const trumpRankDisplay =
  document.querySelector(
    '#trump-rank-display'
  );

const dealTimeDisplay =
  document.querySelector(
    '#deal-time-display'
  );

const playerSeatsElement =
  document.querySelector(
    '#player-seats'
  );

const playerHandElement =
  document.querySelector(
    '#player-hand'
  );

const selectedCountElement =
  document.querySelector(
    '#selected-count'
  );

const dealButton =
  document.querySelector(
    '#deal-button'
  );

const customDealButton =
  document.querySelector(
    '#custom-deal-button'
  );

const randomRecordControl =
  document.querySelector(
    '#random-record-control'
  );

const recordGameCheckbox =
  document.querySelector(
    '#record-game-checkbox'
  );

const recordingStatus =
  document.querySelector(
    '#recording-status'
  );

const ownCardCountElement =
  document.querySelector(
    '#own-card-count'
  );

const playButton =
  document.querySelector(
    '#play-button'
  );

const passButton =
  document.querySelector(
    '#pass-button'
  );

const sortButton =
  document.querySelector(
    '#sort-button'
  );

const askButton =
  document.querySelector(
    '#ask-button'
  );

const currentPlayElement =
  document.querySelector(
    '#current-play'
  );

const lastPlayerElement =
  document.querySelector(
    '#last-player'
  );

const turnIndicatorElement =
  document.querySelector(
    '#turn-indicator'
  );

const toastElement =
  document.querySelector(
    '#toast'
  );

const activePlayerNameElement =
  document.querySelector(
    '#active-player-name'
  );

const activePlayerTeamElement =
  document.querySelector(
    '#active-player-team'
  );

const activePlayerAvatarElement =
  document.querySelector(
    '#active-player-avatar'
  );

/* Ask modal */

const askModal =
  document.querySelector(
    '#ask-modal'
  );

const closeAskModalButton =
  document.querySelector(
    '#close-ask-modal'
  );

const askPlayerList =
  document.querySelector(
    '#ask-player-list'
  );

/* Custom modal */

const customDealModal =
  document.querySelector(
    '#custom-deal-modal'
  );

const closeCustomDealModalButton =
  document.querySelector(
    '#close-custom-deal-modal'
  );

const customHandFields =
  document.querySelector(
    '#custom-hand-fields'
  );

const customTrumpRank =
  document.querySelector(
    '#custom-trump-rank'
  );

const customStartPlayer =
  document.querySelector(
    '#custom-start-player'
  );

const customFinishOrder =
  document.querySelector(
    '#custom-finish-order'
  );

const customRecordGameCheckbox =
  document.querySelector(
    '#custom-record-game-checkbox'
  );

const startCustomDealButton =
  document.querySelector(
    '#start-custom-deal-button'
  );

/* =========================================================
   CHRISTMAS • seat controls
   ========================================================= */
const emoteNames = { highfive: 'High five', hammer: 'Hammer', tomato: 'Tomato' };
const tableSurface = document.querySelector('.table-surface');
const picker = document.querySelector('#emote-picker');
const fxLayer = document.querySelector('#table-emotes');
const fxLabels = document.querySelector('#emote-labels');
const hat = '<svg class="santa-hat" aria-hidden="true" viewBox="0 0 100 77"><use href="#winter-hat"/></svg>';
const icon = kind => '<svg aria-hidden="true" viewBox="0 0 100 100"><use href="#winter-' + kind + '"/></svg>';
const seatButton = index => playerSeatsElement.querySelector('[data-player-index="' + index + '"]');
const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let pickedSeat = null;
let readyAt = 0;
let pendingRequest = null;
let pickerTimer = 0;

picker.innerHTML = `
  <div class="emote-heading">
    <strong></strong><span class="emote-wait"></span>
    <button type="button" aria-label="Close" class="emote-close">×</button>
  </div>
  <div class="emote-choices">
    ${Object.entries(emoteNames).map(([kind, name]) => `
      <button type="button" data-kind="${kind}">${icon(kind)}<span>${name}</span></button>
    `).join('')}
  </div>`;

function canReact(from, to) {
  if (!roomState || !socket.connected || from === to) return false;
  const { state, players } = roomState;
  return players[from]?.connected && players[to]?.connected &&
    (!state.gameId || !!state.winnerTeam || players[from].hasFinished === true);
}

function closePicker(restoreFocus = false) {
  if (pickedSeat === null) return;
  const trigger = seatButton(pickedSeat);
  trigger?.setAttribute('aria-expanded', 'false');
  pickedSeat = null;
  picker.hidden = true;
  window.clearTimeout(pickerTimer);
  if (restoreFocus) trigger?.focus({ preventScroll: true });
}

function positionPicker() {
  if (pickedSeat === null) return;
  const seat = seatButton(pickedSeat);
  if (!seat || !canReact(localSeatIndex, pickedSeat)) return closePicker();
  const box = seat.getBoundingClientRect();
  const bounds = tableSurface.getBoundingClientRect();
  const width = picker.offsetWidth, height = picker.offsetHeight;
  const center = box.left - bounds.left - tableSurface.clientLeft + box.width / 2;
  const y = box.top - bounds.top - tableSurface.clientTop;
  const x = clamp(center - width / 2, 6, tableSurface.clientWidth - width - 6);
  const below = y + box.height + height + 12 <= tableSurface.clientHeight;
  picker.style.left = x + 'px';
  picker.style.top = (below ? y + box.height + 8 : y - height - 8) + 'px';
  picker.style.setProperty('--tip', clamp(center - x, 16, width - 16) + 'px');
  picker.classList.toggle('above', !below);
  seat.setAttribute('aria-expanded', 'true');
}

function updatePicker() {
  window.clearTimeout(pickerTimer);
  if (pickedSeat === null) return;
  const ms = Math.max(0, readyAt - performance.now());
  picker.querySelector('.emote-wait').textContent =
    pendingRequest ? 'Sending…' : ms > 0 ? Math.ceil(ms / 100) / 10 + 's' : '';
  for (const btn of picker.querySelectorAll('[data-kind]')) {
    btn.disabled = !!pendingRequest || ms > 0;
  }
  if (ms > 0) pickerTimer = window.setTimeout(updatePicker, Math.min(ms + 1, 100));
}

playerSeatsElement.addEventListener('click', event => {
  const button = event.target.closest('.player-seat');
  if (!button || button.disabled) return;
  const to = Number(button.dataset.playerIndex);
  const wasOpen = pickedSeat === to;
  closePicker();
  if (wasOpen || !canReact(localSeatIndex, to)) return;
  pickedSeat = to;
  const player = roomState.players[to];
  picker.querySelector('strong').textContent = '#' + player.id + ' · ' + player.name;
  picker.hidden = false;
  updatePicker();
  positionPicker();
  if (event.detail === 0) {
    (picker.querySelector('[data-kind]:enabled') || picker.querySelector('.emote-close')).focus();
  }
});

function sendEmote(to, kind) {
  if (!canReact(localSeatIndex, to) || pendingRequest || performance.now() < readyAt) return;
  const started = performance.now();
  const request = {};
  pendingRequest = request;
  function finish(result) {
    if (pendingRequest !== request) return;
    window.clearTimeout(request.timer);
    pendingRequest = null;
    if (result?.retryAfterMs > 0) {
      readyAt = (result.success ? started : performance.now()) + result.retryAfterMs;
    } else if (!result?.success) {
      tableNote(result?.message || 'Emote unavailable.');
    }
    updatePicker();
  }
  request.timer = window.setTimeout(finish, 4500);
  // Wait for the same broadcast as the other five players, even for our own tap.
  socket.emit('sendEmote', { to, kind, gameId: roomState.state.gameId }, finish);
}

picker.addEventListener('click', event => {
  const choice = event.target.closest('[data-kind]');
  if (choice && !choice.disabled) {
    sendEmote(pickedSeat, choice.dataset.kind);
    closePicker(event.detail === 0);
  } else if (event.target.closest('.emote-close')) closePicker(true);
});
document.addEventListener('pointerdown', event => {
  if (!picker.contains(event.target) && !event.target.closest('.player-seat')) closePicker();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closePicker(true);
});
document.addEventListener('focusin', event => {
  if (!picker.contains(event.target) && !event.target.closest('.player-seat')) closePicker();
});
new ResizeObserver(positionPicker).observe(tableSurface);

function tableNote(message) {
  const note = document.createElement('span');
  note.textContent = message;
  fxLabels.append(note);
  window.setTimeout(() => note.remove(), 1400);
}

/* =========================================================
   CHRISTMAS • felt-only animation. All coordinates are local
   to the felt. The local seat sits just above Current hand.
   ========================================================= */
const svgNS = 'http://www.w3.org/2000/svg';
function makeSvg(parent, tag, attrs = {}) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}
function move(node, x, y, scale = 1, angle = 0, flip = 1, alpha = 1) {
  node.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + angle +
    ') scale(' + scale * flip + ' ' + scale + ')');
  node.setAttribute('opacity', clamp(alpha));
}
function piece(svg, id) {
  return makeSvg(svg, 'use', { href: '#winter-' + id, x: -50, y: -50, width: 100, height: 100,
    class: 'emote-piece' });
}
function anchor(index, rect) {
  if (index === localSeatIndex) return { x: rect.width * .5, y: rect.height - 37 };
  const avatar = seatButton(index)?.querySelector('.player-avatar');
  if (!avatar) return null;
  const box = avatar.getBoundingClientRect();
  return { x: box.left - rect.left + box.width / 2, y: box.top - rect.top + box.height / 2 };
}
function lerp(a, b, t) { return a + (b - a) * t; }
function ease(t) { return 1 - (1 - clamp(t)) ** 3; }
function polar(deg, radius) {
  const angle = deg * Math.PI / 180;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

// The burst is drawn once and scaled as a group. There is no page shake.
function sparks(svg, count) {
  const burst = makeSvg(svg, 'g');
  for (let i = 0; i < count; i++) {
    const angle = i * 360 / count;
    const color = ['#fff9d4', '#ffce55', '#fffaf1'][i % 3];
    if (i % 3 === 0) {
      makeSvg(burst, 'path', { d: 'M0 -38 Q2 -50 9 -51 Q2 -52 0 -64 Q-2 -52 -9 -51 Q-2 -50 0 -38',
        fill: color, transform: 'rotate(' + angle + ')' });
    } else {
      makeSvg(burst, 'path', { d: i % 2 ? 'M0 -24V-48' : 'M0 -32V-60',
        stroke: color, 'stroke-width': 4, 'stroke-linecap': 'round', transform: 'rotate(' + angle + ')' });
    }
  }
  return burst;
}

function crackedGlass(svg) {
  const glass = makeSvg(svg, 'g');
  let lines = '', shards = '';
  const joints = [];
  for (let i = 0; i < 15; i++) {
    const a = i * 24 + 6 * Math.sin(i * 17);
    let last = [0, 0];
    lines += 'M0 0';
    for (let j = 1; j <= 8; j++) {
      const r = j * j * (1.65 + .57 * Math.cos(i * 7));
      const next = polar(a + Math.sin(3 * i + j * 7.8) * (11 - j), r);
      lines += 'L' + next;
      if (j === 2 || j === 4) {
        if (joints[j]) lines += 'M' + joints[j] + 'L' + polar(a - 12, r * .86) + 'L' + next;
        joints[j] = next;
      }
      if (j === 3 || (j === 6 && i % 2)) {
        lines += 'L' + polar(a + 10, r * 1.18) + 'L' + polar(a + 16, r * 1.54) + 'M' + next;
      }
      if (j === 2 || (j === 4 && i % 3 === 0)) {
        shards += 'M' + last + 'L' + next + 'L' + polar(a + 13, r * .9) + 'Z';
      }
      last = next;
    }
  }
  makeSvg(glass, 'path', { d: shards, fill: '#e4faff', opacity: .46 });
  for (const [stroke, width] of [['#14314199', 2.9], ['#f1fdff', 1.15]]) {
    makeSvg(glass, 'path', { d: lines, fill: 'none', stroke, 'stroke-width': width,
      'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
  }
  return glass;
}

function tomatoSplash(svg) {
  const splash = makeSvg(svg, 'g');
  // Rounded lobes, thin streaks, juice running down and a few loose seeds.
  const outline = `
    M-37 -17 C-47 -34 -72 -29 -64 -42 S-46 -29 -31 -35
    C-24 -40 -43 -68 -33 -70 S-29 -38 -16 -40
    C-3 -43 -13 -68 0 -55 Q6 -50 8 -42
    C20 -31 30 -78 41 -65 C47 -54 18 -33 34 -30
    C45 -26 47 -40 54 -34 S42 -20 48 -15
    C55 -8 83 -28 89 -18 S60 -12 54 0
    C47 14 75 13 69 22 S43 10 41 28
    C39 38 60 51 51 55 C43 59 44 36 33 39
    C24 42 35 75 23 73 C13 70 28 36 9 43
    C-3 51 -5 29 -15 45 C-23 58 -13 89 -25 86
    C-34 80 -14 38 -31 37 C-41 35 -46 62 -52 52
    S-30 26 -49 24 C-57 23 -84 43 -88 32 S-49 23 -53 9
    C-59 -5 -66 0 -71 -3 C-88 -14 -58 -17 -50 -12 Q-39 -8 -37 -17Z`;
  makeSvg(splash, 'path', { d: outline, fill: 'url(#winter-fruit)', stroke: '#bd1d1d', 'stroke-width': 1.4 });
  makeSvg(splash, 'path', { d: 'M-38 -13 Q-38 -27 -19 -26M43 -6 Q47 -13 61 -15M-26 74L-24 61M27 29Q44 7 34 -8',
    fill: 'none', stroke: '#ffac76', opacity: .76, 'stroke-width': 3.5, 'stroke-linecap': 'round' });
  for (let i = 0; i < 16; i++) {
    const [cx, cy] = polar(22.5 * i + 4, 65 + (i * 17) % 46);
    makeSvg(splash, 'ellipse', { cx, cy, rx: 3 + i % 6, ry: 2 + i % 4, fill: i % 2 ? '#ff482d' : '#e32220',
      transform: 'rotate(' + (i * 22.5) + ' ' + cx + ' ' + cy + ')' });
  }
  for (let i = 0; i < 11; i++) {
    const [cx, cy] = polar(33 * i, 10 + (i * 13) % 27);
    makeSvg(splash, 'ellipse', { cx, cy, rx: 3, ry: 1.48, fill: '#ffcf7d',
      transform: 'rotate(' + (i * 37) + ' ' + cx + ' ' + cy + ')' });
  }
  return splash;
}

function drawFlight(svg, { kind, from, to }) {
  const clap = kind === 'highfive';
  const tomato = kind === 'tomato';
  const incoming = !clap && to === localSeatIndex;
  const rings = [from, to].map(index => makeSvg(svg, 'circle', {
    r: 20, fill: 'none', stroke: roomState.players[index].team === 'A' ? '#a6dcff' : '#ffb5a4',
    'stroke-width': 2.8,
  }));
  const trail = makeSvg(svg, 'path', { fill: 'none', stroke: '#fff3bd',
    'stroke-linecap': 'round', 'stroke-dasharray': '1 9', 'stroke-width': 3 });
  const first = piece(svg, clap ? 'palm' : kind);
  const second = clap ? piece(svg, 'palm') : null;
  const splash = tomato ? tomatoSplash(svg) : incoming ? crackedGlass(svg) : null;
  const burst = sparks(svg, clap ? 14 : 10);

  return t => {
    // Re-read anchors after rotation, resizing, or a normal room-state re-render.
    const rect = svg.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    const a = anchor(from, rect), b = anchor(to, rect);
    if (!a || !b || !w || !h) return;
    const unit = clamp(Math.min(w / 620, h / 350), .68, 1.25);
    const fly = clamp(t / .59);
    const hit = clamp((t - .59) / .41);
    const fade = (1 - clamp((hit - .35) / .65));
    const appear = clamp(t * 14);
    const end = incoming ? { x: w / 2, y: h * .64 } : b;
    const dx = end.x - a.x, dy = end.y - a.y;
    const distance = Math.hypot(dx, dy);
    const dir = dx >= 0 ? 1 : -1;
    const margin = 68 * unit;
    const x = clap ? clamp((a.x + b.x) / 2, margin, w - margin) : end.x;
    const y = clap ? clamp((a.y + b.y) / 2, margin, h - margin) : end.y;
    const arc = clap ? (a.y + b.y) / 2 - y :
      Math.min(74 * unit, distance * .22, Math.max(0, Math.min(a.y, end.y) - 32));
    const alpha = appear * fade;
    const p = fly * fly * (3 - 2 * fly);
    const jump = Math.sin(p * Math.PI) * arc;

    move(rings[0], a.x, a.y, 1 + .44 * ease(t * 4), 0, 1, alpha * (.95 - .5 * fly));
    move(rings[1], b.x, b.y, 1 + .5 * ease(hit * 2), 0, 1, alpha * (clap ? .75 : fly * .88));
    trail.setAttribute('d', 'M' + a.x + ' ' + a.y + 'q' + dx / 2 + ' ' + (dy / 2 - arc * 2) + ' ' + dx + ' ' + dy);
    trail.setAttribute('opacity', alpha * .5);
    trail.setAttribute('stroke-dashoffset', -fly * 36);

    if (clap) {
      // Hands approach from opposite seats, touch palm edges, then recoil.
      const angle = Math.atan2(dy * dir, Math.abs(dx)) * 180 / Math.PI;
      const size = unit * (.35 + .4 * ease(fly) + .07 * Math.sin(hit * Math.PI));
      const gap = size * (36 + 18 * ease(hit) - 3 * Math.sin(hit * Math.PI));
      const [gx, gy] = polar(angle, gap * dir);
      const reach = Math.min(15, distance * .05) * Math.sin(Math.PI * p);
      const tilt = 12 * (1 - p) + 10 * hit;
      move(first, lerp(a.x, x - gx, p), lerp(a.y, y - gy, p) - reach,
        size, angle + dir * tilt, dir, alpha);
      move(second, lerp(b.x, x + gx, p), lerp(b.y, y + gy, p) - reach,
        size, angle - dir * tilt, -dir, alpha);
    } else if (tomato) {
      const size = incoming ? lerp(.38, Math.min(w, h) / 195, fly ** 3) : unit * (.38 + .24 * p);
      move(first, a.x + dx * p, a.y + dy * p - jump, size, dir * 315 * p,
        1, appear * (1 - clamp(hit * 8)));
      move(splash, x, y + hit * hit * (incoming ? 38 : 9),
        (incoming ? Math.min(w, h) / 185 : unit * .51) * (.4 + .6 * ease(hit * 4)),
        dir * 8, 1, fade * clamp(hit * 16));
    } else {
      // Show off the print, cock the mallet, then squash the inflatable
      // head at contact. Use a left-hand sprite to keep "1000ton" legible.
      const side = incoming ? dir : (x < w / 2 ? -1 : 1);
      const href = side === 1 ? '#winter-hammer' : '#winter-hammer-left';
      if (first.getAttribute('href') !== href) first.setAttribute('href', href);
      const swing = clamp((fly - .68) / .32);
      const contact = incoming ? 47 : clamp(12 + (y / h - .12) * 77, 12, 75);
      const windup = 17 * Math.sin(fly * Math.PI) + 14 * Math.sin(swing * Math.PI);
      const recoil = Math.sin(hit * 9) * Math.exp(-hit * 3);
      const angle = -windup + contact * swing ** 2 - 33 * recoil - 12 * hit;
      const size = incoming ? lerp(.5, Math.min(w / 190, h / 129), ease(fly * .94) * fly) :
        unit * (.55 + .64 * p + .15 * Math.sin(fly * Math.PI));
      const squash = Math.sin(hit * 15) * Math.exp(-hit * 6);
      const sx = size * (1 - .24 * squash), sy = size * (1 + .19 * squash);
      const rad = angle * Math.PI / 180;
      const ox = Math.cos(rad) * 38 * sx + Math.sin(rad) * 20.5 * sy;
      const oy = Math.sin(rad) * 38 * sx - Math.cos(rad) * 20.5 * sy;
      const reach = ease(fly);
      const back = (incoming ? 29 : 13) * recoil;
      // Keep the printed head inside the felt, including on portrait phones.
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const headHalfW = Math.abs(cos) * sx * 49 + Math.abs(sin) * sy * 26;
      const headHalfH = Math.abs(sin) * sx * 49 + Math.abs(cos) * sy * 26;
      const headX = side * 20 * sy * sin, headY = -20 * sy * cos;
      const cx = clamp(a.x + dx * reach - side * (ox * reach + back),
        headHalfW - headX + 1, w - headHalfW - headX - 1);
      const cy = clamp(a.y + dy * reach - oy * reach - jump - back,
        headHalfH - headY + 1, h - headHalfH - headY - 1);
      first.setAttribute('transform', 'translate(' + cx + ' ' + cy + ') rotate(' + (side * angle) +
        ') scale(' + sx + ' ' + sy + ')');
      first.setAttribute('opacity', appear * (1 - clamp((hit - .25) / .55)));
      if (splash) move(splash, x, y, Math.hypot(w * .5, h * .64) / 77 * (.28 + .72 * ease(hit * 7)),
        0, 1, fade * clamp(hit * 30));
    }
    const radius = incoming ? Math.min(w, h) / 300 : unit * (clap ? .88 : .68);
    move(burst, x, y, radius * (.35 + ease(hit * 3)), dir * hit * 11, 1, fade * clamp(hit * 22));
  };
}

// Socket.IO preserves message order. A second, local queue per target
// also prevents overlap if multiple packets arrive in the same frame.
const playingEmotes = new Map();
function validEmote(item) {
  return roomState && item.code === roomState.code && item.gameId === roomState.state.gameId &&
    Object.hasOwn(emoteNames, item.kind) && canReact(item.from, item.to);
}
function stopEmote(to) {
  const lane = playingEmotes.get(to);
  if (!lane) return;
  cancelAnimationFrame(lane.frame);
  lane.svg.remove();
  lane.label.remove();
  playingEmotes.delete(to);
}
function playEmote(item, waiting = []) {
  const { from, to, kind, durationMs } = item;
  const label = document.createElement('span');
  const who = seat => seat === localSeatIndex ? 'You' : '#' + (seat + 1);
  label.setAttribute('aria-label', who(from) + ' → ' + who(to) + ' · ' + emoteNames[kind]);
  label.append(who(from));
  label.insertAdjacentHTML('beforeend', icon(kind));
  label.append('→ ' + who(to));
  fxLabels.append(label);
  const svg = makeSvg(fxLayer, 'svg', { class: 'emote-flight', 'data-from': from, 'data-to': to, 'data-kind': kind });
  const draw = reducedMotion.matches ? null : drawFlight(svg, item);
  const lane = { item, waiting, label, svg, frame: 0, elapsedMs: item.elapsedMs };
  playingEmotes.set(to, lane);
  // Start the clock on the first visible animation frame, not during
  // a suspended tab's wall-clock delay. Keep progress across tab switches.
  let firstFrame = null;
  function step(now) {
    if (document.hidden || playingEmotes.get(to) !== lane) return;
    if (firstFrame === null) firstFrame = now;
    lane.elapsedMs = item.elapsedMs + Math.max(0, now - firstFrame);
    const t = clamp(lane.elapsedMs / durationMs);
    if (t < 1) {
      draw?.(t);
      lane.frame = requestAnimationFrame(step);
      return;
    }
    stopEmote(to);
    while (lane.waiting.length) {
      const next = lane.waiting.shift();
      if (validEmote(next)) { playEmote(next, lane.waiting); break; }
    }
  }
  draw?.(clamp(item.elapsedMs / durationMs));
  lane.frame = requestAnimationFrame(step);
}
// The live server still broadcasts once per emote. A background tab may
// stop painting frames. Keep a brief, local backlog without sending it back.
const BACKGROUND_GRACE_MS = 10_000;
let deferredEmotes = [];

function stillRecent(item) {
  return Date.now() - item.receivedAt < BACKGROUND_GRACE_MS && validEmote(item);
}

function enqueueEmote(item) {
  if (!validEmote(item)) return;
  if (document.hidden) {
    deferredEmotes = deferredEmotes.filter(stillRecent);
    deferredEmotes.push(item);
    return;
  }
  const lane = playingEmotes.get(item.to);
  if (lane) lane.waiting.push(item);
  else playEmote(item);
}

socket.on('tableEmote', item => {
  enqueueEmote({ ...item, receivedAt: Date.now(), elapsedMs: 0 });
});

function resetEmotes(resetCooldown = true) {
  closePicker();
  deferredEmotes = [];
  for (const to of playingEmotes.keys()) stopEmote(to);
  fxLabels.replaceChildren();
  if (resetCooldown) {
    window.clearTimeout(pendingRequest?.timer);
    pendingRequest = null;
    readyAt = 0;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    closePicker();
    const interrupted = [];
    for (const [to, lane] of playingEmotes) {
      // Resume interrupted motion at its last frame. The impact happens once.
      interrupted.push({ ...lane.item, elapsedMs: lane.elapsedMs }, ...lane.waiting);
      stopEmote(to);
    }
    deferredEmotes = [...interrupted, ...deferredEmotes].filter(stillRecent);
    return;
  }
  const missed = deferredEmotes;
  deferredEmotes = [];
  for (const item of missed) {
    if (stillRecent(item)) enqueueEmote(item);
  }
});

function refreshEmotes() {
  deferredEmotes = deferredEmotes.filter(stillRecent);
  for (const [to, lane] of playingEmotes) {
    lane.waiting = lane.waiting.filter(validEmote);
    if (!validEmote(lane.item)) {
      stopEmote(to);
      // A departing sender must not cancel another player's queued emote.
      for (const item of lane.waiting) enqueueEmote(item);
    }
  }
  positionPicker();
}

/* =========================================================
   HELPERS
   ========================================================= */

/* Keep the track independent of card play and wait for its actual end. */
const tableMusic = document.querySelector('#table-music');
const musicToggle = document.querySelector('#music-toggle');
const REPLAY_GAP_MS = 2000;
// Avoid double sound between an embedded editor preview and its pop-out.
// A user can still start audio with the note button in either view.
let musicEnabled = window.self === window.top && !!navigator.locks;
let musicStarted = false;
let replayTimer = null;
let playAttempt = 0;
tableMusic.volume = .32;
tableMusic.loop = false;

function showMusicState(on) {
  musicToggle.setAttribute('aria-pressed', String(on));
  musicToggle.title = (on ? 'Pause music' : 'Play music') + ' · 吃饭真香.mp3';
}

// Only one game tab should play the song. Keep the lock during the replay gap.
let releaseMusic;
function pauseMusic() {
  playAttempt++;
  clearTimeout(replayTimer);
  replayTimer = null;
  tableMusic.pause();
  releaseMusic?.();
  releaseMusic = undefined;
  showMusicState(false);
}

async function playMusic() {
  if (!musicEnabled || !musicStarted || replayTimer !== null) return;
  const attempt = ++playAttempt;
  showMusicState(true);
  try {
    if (!releaseMusic && navigator.locks) {
      await navigator.locks.request('daguai-table-music', { ifAvailable: true }, lock => {
        if (attempt !== playAttempt) return;
        if (!lock) {
          showMusicState(false);
          showToast('Music is playing in another tab. Pause it there first.');
          return;
        }
        const held = new Promise(resolve => { releaseMusic = resolve; });
        playMusic();
        return held;
      });
      return;
    }
    await tableMusic.play();
  } catch (error) {
    if (attempt !== playAttempt) return;
    pauseMusic();
    if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
      showToast('Music unavailable. Check 吃饭真香.mp3.');
    }
  }
}

tableMusic.addEventListener('error', pauseMusic);

function enterMusic() {
  if (musicStarted) return;
  musicStarted = true;
  playMusic();
}

function leaveMusic() {
  musicStarted = false;
  pauseMusic();
  if (tableMusic.readyState > 0) tableMusic.currentTime = 0;
}

tableMusic.addEventListener('ended', () => {
  if (!musicStarted || !musicEnabled || replayTimer !== null) return;
  replayTimer = window.setTimeout(() => {
    replayTimer = null;
    if (!musicStarted || !musicEnabled) return;
    tableMusic.currentTime = 0;
    playMusic();
  }, REPLAY_GAP_MS);
});

musicToggle.addEventListener('click', () => {
  musicEnabled = musicToggle.getAttribute('aria-pressed') !== 'true';
  if (!musicEnabled) return pauseMusic();
  musicStarted = true;
  if (tableMusic.ended) tableMusic.currentTime = 0;
  playMusic();
});

function escapeHtml(
  value
) {
  return String(value)
    .replaceAll(
      '&',
      '&amp;'
    )
    .replaceAll(
      '<',
      '&lt;'
    )
    .replaceAll(
      '>',
      '&gt;'
    )
    .replaceAll(
      '"',
      '&quot;'
    )
    .replaceAll(
      "'",
      '&#039;'
    );
}

function showToast(
  message
) {
  toastElement.textContent =
    message;

  toastElement.classList.add(
    'visible'
  );

  window.clearTimeout(
    showToast.timeoutId
  );

  showToast.timeoutId =
    window.setTimeout(
      () => {
        toastElement
          .classList
          .remove(
            'visible'
          );
      },
      2800
    );
}

function formatDealTime(
  timestamp
) {
  if (!timestamp) {
    return 'Not dealt';
  }

  return new Intl.DateTimeFormat(
    undefined,
    {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }
  ).format(
    new Date(timestamp)
  );
}

function getPositionForOffset(
  offset
) {
  const positions = {
    1:
      'bottom-left',

    2:
      'top-left',

    3:
      'top',

    4:
      'top-right',

    5:
      'bottom-right',
  };

  return positions[
    offset
  ];
}

function getLocalHand() {
  if (
    !roomState ||
    localSeatIndex ===
      null
  ) {
    return [];
  }

  return (
    roomState.state.hands[
      localSeatIndex
    ] || []
  );
}

function getPublicReportText(
  seatIndex
) {
  const report =
    roomState?.state
      ?.publicReports?.[
        seatIndex
      ];

  if (!report) {
    return 'Card count unknown';
  }

  if (
    report.status ===
    'not-reported'
  ) {
    return 'Not reported';
  }

  if (
    report.status ===
    'reported'
  ) {
    return `${report.count} card${
      report.count === 1
        ? ''
        : 's'
    }`;
  }

  return 'Card count unknown';
}

/* =========================================================
   REVISION SAFE STATE
   ========================================================= */

function applyRoomState(
  data
) {
  const incomingRevision =
    data?.state
      ?.revision ??
    -1;

  if (
    roomState &&
    data.code ===
      roomState.code &&
    incomingRevision <
      lastRevision
  ) {
    return;
  }

  if (roomState?.code !== data.code) resetEmotes();
  else if (roomState.state.gameId !== data.state.gameId) resetEmotes(false);

  lastRevision =
    incomingRevision;

  roomState =
    data;

  renderGame();

  if (
    !askModal.classList
      .contains(
        'hidden'
      )
  ) {
    renderAskPlayerList();
  }
}

/* =========================================================
   OTHER PLAYERS
   ========================================================= */

function renderPlayerSeats() {
  if (
    !roomState ||
    localSeatIndex ===
      null
  ) {
    playerSeatsElement
      .innerHTML =
      '';

    return;
  }

  const markup =
    [];

  for (
    let offset = 1;
    offset <= 5;
    offset += 1
  ) {
    const playerIndex =
      (
        localSeatIndex +
        offset
      ) % 6;

    const player =
      roomState.players[
        playerIndex
      ];

    const position =
      getPositionForOffset(
        offset
      );

    let statusText =
      getPublicReportText(
        playerIndex
      );

    if (
      !roomState.state
        .gameId
    ) {
      statusText =
        player.connected
          ? 'Ready'
          : 'Empty';
    }

    if (
      !player.connected
    ) {
      statusText =
        roomState.state
          .gameId
          ? `Disconnected · ${statusText}`
          : 'Empty';
    }

    if (
      player.hasFinished
    ) {
      statusText =
        'Finished · 0 cards';
    }

    const enabled = canReact(localSeatIndex, playerIndex);
    const hint = !player.connected ? 'Seat offline' :
      enabled ? 'Send an emote' : 'Finish your hand to send emotes';
    markup.push(`
      <button
        type="button"
        aria-controls="emote-picker"
        aria-expanded="${pickedSeat === playerIndex}"
        title="${hint}"
        ${enabled ? '' : 'disabled'}
        class="player-seat ${position}"
        data-player-index="${playerIndex}"
      >
        <span
          class="player-avatar team-${player.team.toLowerCase()}"
        >
          ${hat}${player.id}
        </span>

        <span class="player-details">
          <strong>
            ${escapeHtml(
              player.name
            )}
          </strong>

          <span
            class="player-status"
          >
            ${statusText}
          </span>
        </span>

        ${
          player.connected &&
          !player.hasFinished
            ? `
              <span
                class="hidden-hand"
                aria-hidden="true"
              >
                <span></span>
                <span></span>
                <span></span>
              </span>
            `
            : ''
        }
      </button>
    `);
  }

  playerSeatsElement
    .innerHTML =
    markup.join('');
  refreshEmotes();
}

/* =========================================================
   LOCAL HAND
   ========================================================= */

function renderHand() {
  if (
    !roomState ||
    localSeatIndex ===
      null
  ) {
    return;
  }

  const player =
    roomState.players[
      localSeatIndex
    ];

  const hand =
    getLocalHand();

  activePlayerNameElement
    .textContent =
    player.name;

  activePlayerTeamElement
    .textContent =
    `Team ${player.team}`;

  activePlayerAvatarElement.innerHTML = hat;
  activePlayerAvatarElement.append(String(player.id));

  activePlayerAvatarElement
    .className =
    `player-avatar team-${player.team.toLowerCase()} current`;

  trumpRankDisplay
    .textContent =
    roomState.state
      .trumpRank;

  dealTimeDisplay
    .textContent =
    formatDealTime(
      roomState.state
        .dealtAt
    );

  const availableIds =
    new Set(
      hand.map(
        (card) =>
          card.id
      )
    );

  selectedCardIds =
    selectedCardIds.filter(
      (id) =>
        availableIds.has(
          id
        )
    );

  if (
    !roomState.state
      .gameId
  ) {
    playerHandElement.innerHTML = `
      <div class="empty-hand">
        Waiting for Player 1 to deal.
      </div>
    `;

    ownCardCountElement
      .textContent =
      '0 cards';

    return;
  }

  ownCardCountElement
    .textContent =
    `${hand.length} cards`;

  if (
    hand.length === 0
  ) {
    playerHandElement.innerHTML = `
      <div class="empty-hand">
        You have finished.
      </div>
    `;

    return;
  }

  playerHandElement
    .innerHTML =
    hand
      .map(
        (card) => {
          const selected =
            selectedCardIds.includes(
              card.id
            );

          const displayedRank =
            card.displayRank ??
            card.rank;

          return `
            <button
              class="
                playing-card
                ${card.color}
                ${
                  selected
                    ? 'selected'
                    : ''
                }
                ${
                  card.isJoker
                    ? 'joker-card'
                    : ''
                }
              "
              data-card-id="${card.id}"
              aria-pressed="${selected}"
            >
              <span
                class="card-rank"
              >
                ${displayedRank}
              </span>

              <span
                class="card-suit"
              >
                ${card.symbol}
              </span>

              <span
                class="card-corner"
              >
                ${displayedRank}${card.symbol}
              </span>
            </button>
          `;
        }
      )
      .join('');

  playerHandElement
    .querySelectorAll(
      '.playing-card'
    )
    .forEach(
      (
        cardElement
      ) => {
        cardElement
          .addEventListener(
            'click',
            () => {
              const cardId =
                cardElement
                  .dataset
                  .cardId;

              if (
                selectedCardIds.includes(
                  cardId
                )
              ) {
                selectedCardIds =
                  selectedCardIds.filter(
                    (id) =>
                      id !==
                      cardId
                  );
              } else {
                selectedCardIds.push(
                  cardId
                );
              }

              renderHand();

              updateActionUI();
            }
          );
      }
    );
}

/* =========================================================
   CENTER
   ========================================================= */

function renderCenter() {
  if (!roomState) {
    return;
  }

  const state =
    roomState.state;

  if (
    !state.gameId
  ) {
    turnIndicatorElement
      .textContent =
      'Waiting to deal';
  } else if (
    !state.hasStarted
  ) {
    turnIndicatorElement
      .textContent =
      state.winnerTeam
        ? `Team ${state.winnerTeam} wins`
        : 'Game finished';
  } else if (
    state.paused
  ) {
    turnIndicatorElement
      .textContent =
      'Game paused — waiting for players';
  } else if (
    state.phase ===
    'showing-play'
  ) {
    const lead =
      state.currentLead;

    if (lead) {
      const player =
        roomState.players[
          lead.playerIndex
        ];

      turnIndicatorElement
        .textContent =
        `${player.name} played`;
    }
  } else {
    const turnPlayer =
      roomState.players[
        state.currentPlayerIndex
      ];

    turnIndicatorElement
      .textContent =
      `${turnPlayer.name}'s Turn`;
  }

  if (
    state.currentLead
  ) {
    const lead =
      state.currentLead;

    const leader =
      roomState.players[
        lead.playerIndex
      ];

    currentPlayElement
      .innerHTML = `
        <div class="played-cards">
          ${lead.cards
            .map(
              (card) => {
                const displayedRank =
                  card.displayRank ??
                  card.rank;

                return `
                  <div
                    class="mini-card ${card.color}"
                  >
                    <strong>
                      ${displayedRank}
                    </strong>

                    <span>
                      ${card.symbol}
                    </span>
                  </div>
                `;
              }
            )
            .join('')}
        </div>
      `;

    lastPlayerElement
      .textContent =
      `${leader.name}: ${lead.combination.label}`;
  } else {
    currentPlayElement
      .innerHTML = `
        <div class="empty-play">
          <span>
            ${
              state.hasStarted
                ? 'New Lead'
                : 'No active play'
            }
          </span>
        </div>
      `;

    lastPlayerElement
      .textContent =
      state.hasStarted
        ? 'Awaiting lead...'
        : 'No previous play';
  }
}

/* =========================================================
   ACTION UI
   ========================================================= */

function updateActionUI() {
  selectedCountElement
    .textContent =
    selectedCardIds.length;

  const state =
    roomState?.state;

  const activeGame =
    Boolean(
      state?.hasStarted
    );

  const normalTurn =
    activeGame &&
    !state.paused &&
    state.phase ===
      'turn';

  const myTurn =
    normalTurn &&
    localSeatIndex !==
      null &&
    state.currentPlayerIndex ===
      localSeatIndex;

  playButton.disabled =
    !myTurn ||
    selectedCardIds.length ===
      0;

  passButton.disabled =
    !myTurn ||
    !state?.currentLead;

  sortButton.disabled =
    !state?.gameId;

  /*
    Ask is independent of turn,
    but only while the game is active.
  */
  askButton.disabled =
    !state?.hasStarted;
}

/* =========================================================
   FULL RENDER
   ========================================================= */

function renderGame() {
  if (
    !roomState ||
    localSeatIndex ===
      null
  ) {
    return;
  }

  roomCodeDisplay
    .textContent =
    roomState.code;

  const isHost =
    localSeatIndex ===
    0;

  document.querySelector('.top-bar').classList.toggle('is-host', isHost);

  dealButton.style.display =
    isHost
      ? ''
      : 'none';

  customDealButton.style.display =
    isHost
      ? ''
      : 'none';

  randomRecordControl.style.display =
    isHost
      ? ''
      : 'none';

  const state =
    roomState.state;

  if (
    !state.gameId
  ) {
    recordingStatus
      .textContent =
      'No game';

    recordingStatus
      .className =
      'recording-badge idle';
  } else if (
    state.recordGame ===
    false
  ) {
    recordingStatus
      .textContent =
      'Not recording';

    recordingStatus
      .className =
      'recording-badge off';
  } else {
    recordingStatus
      .textContent =
      'Recording';

    recordingStatus
      .className =
      'recording-badge on';
  }

  renderPlayerSeats();

  renderHand();

  renderCenter();

  updateActionUI();
}

/* =========================================================
   ASK MODAL
   ========================================================= */

function renderAskPlayerList() {
  if (
    !roomState ||
    localSeatIndex ===
      null
  ) {
    return;
  }

  const rows =
    [];

  roomState.players.forEach(
    (
      player,
      seatIndex
    ) => {
      if (
        seatIndex ===
        localSeatIndex
      ) {
        return;
      }

      const reportText =
        getPublicReportText(
          seatIndex
        );

      rows.push(`
        <div
          style="
            display: grid;
            grid-template-columns: 1fr auto;
            align-items: center;
            gap: 12px;
            padding: 10px 0;
            border-bottom:
              1px solid
              rgba(255,255,255,0.07);
          "
        >
          <div>
            <strong
              style="
                display:block;
                font-size:13px;
              "
            >
              Player ${player.id} ·
              ${escapeHtml(player.name)}
            </strong>

            <span
              style="
                display:block;
                color:#8ea197;
                font-size:11px;
                margin-top:3px;
              "
            >
              Team ${player.team} ·
              ${reportText}
            </span>
          </div>

          <button
            class="secondary-button ask-target-button"
            data-target-seat="${seatIndex}"
          >
            Ask
          </button>
        </div>
      `);
    }
  );

  askPlayerList.innerHTML =
    rows.join('');

  askPlayerList
    .querySelectorAll(
      '.ask-target-button'
    )
    .forEach(
      (button) => {
        button
          .addEventListener(
            'click',
            () => {
              const targetSeatIndex =
                Number(
                  button
                    .dataset
                    .targetSeat
                );

              socket.emit(
                'askCardCount',

                {
                  targetSeatIndex,
                },

                (response) => {
                  if (
                    !response
                      ?.success
                  ) {
                    showToast(
                      response
                        ?.message ||
                      'Could not ask player.'
                    );
                  }
                }
              );
            }
          );
      }
    );
}

askButton
  .addEventListener(
    'click',
    () => {
      if (
        !roomState?.state
          ?.gameId
      ) {
        showToast(
          'Deal the cards first.'
        );

        return;
      }

      renderAskPlayerList();

      askModal
        .classList
        .remove(
          'hidden'
        );
    }
  );

closeAskModalButton
  .addEventListener(
    'click',
    () => {
      askModal
        .classList
        .add(
          'hidden'
        );
    }
  );

askModal
  .addEventListener(
    'click',
    (event) => {
      if (
        event.target ===
        askModal
      ) {
        askModal
          .classList
          .add(
            'hidden'
          );
      }
    }
  );

/* =========================================================
   CUSTOM DEAL MODAL
   ========================================================= */

function populateCustomDealModal() {
  if (!roomState) {
    return;
  }

  customHandFields
    .innerHTML =
    roomState.players
      .map(
        (
          player,
          seatIndex
        ) => `
          <div>
            <label
              class="field-label"
              for="custom-hand-${seatIndex}"
            >
              Player ${player.id} ·
              ${escapeHtml(player.name)} ·
              Team ${player.team}
            </label>

            <textarea
              class="text-input"
              id="custom-hand-${seatIndex}"
              rows="4"
              placeholder="AS KH 10D 10D BJ"
              style="
                resize: vertical;
                min-height: 92px;
                line-height: 1.5;
              "
            ></textarea>
          </div>
        `
      )
      .join('');

  customStartPlayer
    .innerHTML =
    roomState.players
      .map(
        (
          player,
          seatIndex
        ) => `
          <option
            value="${seatIndex}"
          >
            Player ${player.id} ·
            ${escapeHtml(player.name)}
          </option>
        `
      )
      .join('');

  customTrumpRank.value =
    roomState.state
      .trumpRank ||
    '2';

  customStartPlayer.value =
    '0';

  customFinishOrder.value =
    '';

  /*
    Every Custom Deal starts with recording ON.
    A previous game's choice is never inherited.
  */
  customRecordGameCheckbox.checked =
    true;
}

customDealButton
  .addEventListener(
    'click',
    () => {
      if (
        localSeatIndex !==
        0
      ) {
        return;
      }

      populateCustomDealModal();

      customDealModal
        .classList
        .remove(
          'hidden'
        );
    }
  );

closeCustomDealModalButton
  .addEventListener(
    'click',
    () => {
      customDealModal
        .classList
        .add(
          'hidden'
        );
    }
  );

customDealModal
  .addEventListener(
    'click',
    (event) => {
      if (
        event.target ===
        customDealModal
      ) {
        customDealModal
          .classList
          .add(
            'hidden'
          );
      }
    }
  );

startCustomDealButton
  .addEventListener(
    'click',
    () => {
      if (
        localSeatIndex !==
        0
      ) {
        return;
      }

      const handTexts =
        Array.from(
          {
            length: 6,
          },

          (
            _value,
            seatIndex
          ) =>
            document
              .querySelector(
                `#custom-hand-${seatIndex}`
              )
              ?.value ??
            ''
        );

      const confirmed =
        !roomState?.state
          ?.hasStarted ||
        window.confirm(
          'Replace the current game with this custom deal?'
        );

      if (!confirmed) {
        return;
      }

      startCustomDealButton
        .disabled =
        true;

      socket.emit(
        'customDeal',

        {
          handTexts,

          trumpRank:
            customTrumpRank
              .value,

          startingPlayerIndex:
            Number(
              customStartPlayer
                .value
            ),

          finishOrderText:
            customFinishOrder
              .value,

          recordGame:
            customRecordGameCheckbox
              .checked,
        },

        (response) => {
          startCustomDealButton
            .disabled =
            false;

          if (
            !response
              ?.success
          ) {
            showToast(
              response
                ?.message ||
              'Could not start custom game.'
            );

            return;
          }

          selectedCardIds =
            [];

          customDealModal
            .classList
            .add(
              'hidden'
            );

          const recordingText =
            response.recorded ===
            false
              ? 'Not recording.'
              : 'Recording confirmed.';

          showToast(
            `Custom game started. ${response.unassignedCardCount} cards unassigned. ${recordingText}`
          );

          /*
            Default the NEXT Custom Deal back to recording ON.
          */
          customRecordGameCheckbox.checked =
            true;
        }
      );
    }
  );

/* =========================================================
   SOCKET CONNECTION STATUS
   ========================================================= */

socket.on(
  'connect',
  () => {
    connectionStatus
      .textContent =
      'Connected';

    connectionStatus
      .classList
      .add(
        'connected'
      );
  }
);

socket.on(
  'disconnect',
  () => {
    leaveMusic();
    resetEmotes();
    renderPlayerSeats();
    connectionStatus
      .textContent =
      'Disconnected from server';

    connectionStatus
      .classList
      .remove(
        'connected'
      );
  }
);

socket.on(
  'connect_error',
  (error) => {
    connectionStatus
      .textContent =
      `Connection error: ${error.message}`;

    connectionStatus
      .classList
      .remove(
        'connected'
      );
  }
);

/* =========================================================
   SERVER STATE EVENTS
   ========================================================= */

socket.on(
  'roomStateUpdate',
  (data) => {
    applyRoomState(
      data
    );
  }
);

socket.on(
  'gameStateUpdate',
  (data) => {
    applyRoomState(
      data
    );
  }
);

socket.on(
  'toast',
  (message) => {
    showToast(
      message
    );
  }
);

socket.on(
  'publicMessage',
  (message) => {
    showToast(
      message
    );
  }
);

/* =========================================================
   ROOM CLOSED
   ========================================================= */

socket.on(
  'roomClosed',
  (
    {
      reason,
    } = {}
  ) => {
    leaveMusic();
    resetEmotes();
    roomState =
      null;

    localSeatIndex =
      null;

    selectedCardIds =
      [];

    lastRevision =
      -1;

    roomCodeDisplay
      .textContent =
      '------';

    dealTimeDisplay
      .textContent =
      'Not dealt';

    playerSeatsElement
      .innerHTML =
      '';

    playerHandElement
      .innerHTML = `
        <div class="empty-hand">
          Room closed.
        </div>
      `;

    currentPlayElement
      .innerHTML = `
        <div class="empty-play">
          <span>
            No active play
          </span>
        </div>
      `;

    turnIndicatorElement
      .textContent =
      'Room closed';

    lastPlayerElement
      .textContent =
      'No previous play';

    askModal
      .classList
      .add(
        'hidden'
      );

    customDealModal
      .classList
      .add(
        'hidden'
      );

    roomModal
      .classList
      .remove(
        'hidden'
      );

    showToast(
      reason ===
        'host_disconnected'
        ? 'Room closed because the host left.'
        : 'Room closed.'
    );
  }
);

/* =========================================================
   CREATE ROOM
   ========================================================= */

createRoomBtn
  .addEventListener(
    'click',
    () => {
      const name =
        playerNameInput
          .value
          .trim() ||
        'Player 1';

      // Start within the click gesture so mobile browsers permit audio.
      enterMusic();

      socket.emit(
        'createRoom',

        {
          name,
        },

        (response) => {
          if (
            !response
              ?.success
          ) {
            leaveMusic();
            showToast(
              response
                ?.message ||
              'Could not create room.'
            );

            return;
          }

          localSeatIndex =
            response
              .seatIndex;

          lastRevision =
            -1;

          roomCodeDisplay
            .textContent =
            response
              .roomCode;

          roomModal
            .classList
            .add(
              'hidden'
            );
        }
      );
    }
  );

/* =========================================================
   JOIN ROOM
   ========================================================= */

joinRoomBtn
  .addEventListener(
    'click',
    () => {
      const name =
        playerNameInput
          .value
          .trim();

      const roomCode =
        roomCodeInput
          .value
          .trim()
          .toUpperCase();

      const seatIndex =
        Number.parseInt(
          seatSelect.value,
          10
        );

      if (!roomCode) {
        showToast(
          'Enter a room code.'
        );

        return;
      }

      // Start within the click gesture so mobile browsers permit audio.
      enterMusic();

      socket.emit(
        'joinRoom',

        {
          roomCode,
          seatIndex,
          name,
        },

        (response) => {
          if (
            !response
              ?.success
          ) {
            leaveMusic();
            showToast(
              response
                ?.message ||
              'Could not join room.'
            );

            return;
          }

          localSeatIndex =
            response
              .seatIndex;

          lastRevision =
            -1;

          roomCodeDisplay
            .textContent =
            response
              .roomCode;

          roomModal
            .classList
            .add(
              'hidden'
            );
        }
      );
    }
  );

/* =========================================================
   RANDOM DEAL
   ========================================================= */

dealButton
  .addEventListener(
    'click',
    () => {
      const confirmed =
        !roomState?.state
          ?.hasStarted ||
        window.confirm(
          'Start a new random game and reshuffle all cards?'
        );

      if (!confirmed) {
        return;
      }

      const shouldRecord =
        recordGameCheckbox
          .checked;

      dealButton.disabled =
        true;

      socket.emit(
        'dealCards',

        {
          recordGame:
            shouldRecord,
        },

        (response) => {
          dealButton.disabled =
            false;

          if (
            !response
              ?.success
          ) {
            showToast(
              response
                ?.message ||
              'Could not deal cards.'
            );

            return;
          }

          selectedCardIds =
            [];

          showToast(
            response.recorded ===
              false
              ? 'Game started. Not recording.'
              : 'Game started. Recording confirmed.'
          );

          /*
            Every NEXT random Deal defaults back to recording ON.
          */
          recordGameCheckbox.checked =
            true;
        }
      );
    }
  );

/* =========================================================
   PLAY
   ========================================================= */

playButton
  .addEventListener(
    'click',
    () => {
      socket.emit(
        'playCards',

        {
          cardIds:
            selectedCardIds,
        },

        (response) => {
          if (
            !response
              ?.success
          ) {
            showToast(
              response
                ?.message ||
              'Invalid play.'
            );

            return;
          }

          selectedCardIds =
            [];
        }
      );
    }
  );

/* =========================================================
   PASS
   ========================================================= */

passButton
  .addEventListener(
    'click',
    () => {
      socket.emit(
        'passTurn',

        (response) => {
          if (
            !response
              ?.success
          ) {
            showToast(
              response
                ?.message ||
              'Could not pass.'
            );

            return;
          }

          selectedCardIds =
            [];
        }
      );
    }
  );

/* =========================================================
   SORT
   ========================================================= */

sortButton
  .addEventListener(
    'click',
    () => {
      if (
        !roomState?.state
          ?.gameId ||
        localSeatIndex ===
          null
      ) {
        return;
      }

      roomState.state.hands[
        localSeatIndex
      ] =
        sortCards(
          getLocalHand()
        );

      renderHand();

      updateActionUI();
    }
  );

/* =========================================================
   ROOM CODE
   ========================================================= */

roomCodeInput
  .addEventListener(
    'input',
    () => {
      roomCodeInput.value =
        roomCodeInput
          .value
          .toUpperCase();
    }
  );

/* =========================================================
   MENU
   ========================================================= */

document
  .querySelector(
    '#menu-button'
  )
  .addEventListener(
    'click',
    () => {
      showToast(
        'Settings will be added later.'
      );
    }
  );
