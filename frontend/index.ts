import { createGame, getRandomAirport, finishGame, sendProgress } from "./api";
import { createGame as createRendererGame } from "./game";
import { attachInput } from "./input";
import type { Level } from "./types";

const collisionSound = new Audio("/sounds/collision.wav");
const gameOverSound = new Audio("/sounds/game-over.wav");

const winSound = new Audio("/sounds/game-start.wav");
winSound.volume = 0.4;
let currentGameId: number | null = null;
let gameStartTime = 0;


const container = document.querySelector<HTMLElement>("#game");
if (!container) throw new Error("Missing #game container");

export const game = createRendererGame(container);

const params = new URLSearchParams(window.location.search);
const forcedIcao = params.get("icao");

const menu = document.querySelector<HTMLElement>("#main-menu")!;
const nameInput = document.querySelector<HTMLInputElement>("#player-name")!;
const startButton = document.querySelector<HTMLButtonElement>("#start-button")!;

const currentRowDisplay = document.querySelector<HTMLElement>("#current-row")!;
const totalHopsDisplay = document.querySelector<HTMLElement>("#total-hops")!;
const gameStatusDisplay = document.querySelector<HTMLElement>("#game-status")!;

if (
    !menu ||
    !nameInput ||
    !startButton ||
    !currentRowDisplay ||
    !totalHopsDisplay ||
    !gameStatusDisplay 
    
) {
     throw new Error("Missing menu elements");
}

function startLevel(level: Level): void {
    game.load(level);
    game.start();

    currentRowDisplay.textContent = String(game.state.row);
    totalHopsDisplay.textContent = String(game.state.hops);
    gameStatusDisplay.textContent = "PLAYING";
}

async function startGame(): Promise<void> {
    const playerName = nameInput.value.trim() || "Player";

    const airport = forcedIcao
        ? { icao: forcedIcao, name: forcedIcao }
        : await getRandomAirport();

    const level = await createGame(airport.icao, playerName);
    currentGameId = level.game_id ?? null;
    gameStartTime = Date.now();
    startLevel(level);

    const airportNameDisplay =
        document.querySelector<HTMLElement>("#airport-name");

    if (airportNameDisplay) {
        airportNameDisplay.textContent =
            `${airport.name} (${airport.icao})`;
    }

    menu.style.display = "none";
}


attachInput(game);
game.onRowChange = (row: number) => {
    currentRowDisplay.textContent = String(row);
    totalHopsDisplay.textContent = String(game.state.hops);
    if (currentGameId !== null && row % 5 === 0) {
    sendProgress(currentGameId, row, game.state.hops, 0)
        .catch(console.error);
}
};

game.onFinish = (info) => {
    if (currentGameId !== null) {
        const seconds = Math.floor((Date.now() - gameStartTime) / 1000);

        finishGame(currentGameId, info.maxRow, info.hops, seconds, 0)
            .then((result) => {
                console.log("Final score:", result.score);
                console.log("Best score:", result.best_score);

                const scoreIds = ["final-score", "win-final-score"];
                const bestIds = ["best-score", "win-best-score"];

                scoreIds.forEach((id) => {
                    const element = document.getElementById(id);
                    if (element) element.textContent = String(result.score);
                });

                bestIds.forEach((id) => {
                    const element = document.getElementById(id);
                    if (element) element.textContent = String(result.best_score);
                });
            })
            .catch((error) => console.error("Could not save final result:", error));
    }

    gameStatusDisplay.textContent = info.status.toUpperCase();
    if (info.status === "won") {
    winSound.currentTime = 0;
    winSound.play().catch(() => {});

const winModal = document.getElementById("win-modal");

if (winModal) {
    winModal.removeAttribute("hidden");
    winModal.style.display = "flex";
}}
    console.log("Game status:", info.status);
   
    if (info.status === "stranded") {
    collisionSound.currentTime = 0;
    collisionSound.play().catch(() => {});

    gameOverSound.currentTime = 0;
    gameOverSound.play()
    .then(() => console.log("Game Over sound playing"))
    .catch((error) => console.error("Game Over sound error:", error));

    document.querySelector<HTMLElement>("#game-over-modal")!.hidden = false;
}
};


startButton.addEventListener("click", () => {
    startButton.disabled = true;
    startButton.textContent = "LOADING...";

    startGame()
        .catch((error: unknown) => {
            console.error(error);
            alert("Could not start the game. Please try again.");
        })
        .finally(() => {
            startButton.disabled = false;
            startButton.textContent = "START GAME";
        });
});

const playAgainButton = document.querySelector<HTMLButtonElement>("#play-again-button");

playAgainButton?.addEventListener("click", async () => {
    const modal = document.querySelector<HTMLElement>("#game-over-modal");

    if (modal) {
        modal.hidden = true;
    }

    try {
        await startGame();
    } catch (error) {
        console.error(error);
        alert("Could not restart the game. Please try again.");
    }
});
const winPlayAgainButton =
    document.querySelector<HTMLButtonElement>("#win-play-again-button");

winPlayAgainButton?.addEventListener("click", async () => {
    const winModal = document.querySelector<HTMLElement>("#win-modal");

    if (winModal) {
        winModal.hidden = true;
    }

    try {
        await startGame();
    } catch (error) {
        console.error(error);
        alert("Could not restart the game. Please try again.");
    }
});
// Save the latest game progress when the player leaves the page.
window.addEventListener("pagehide", () => {
    if (currentGameId === null) return;

    const data = JSON.stringify({
        row: game.state.maxRow,
        hops: game.state.hops,
        battery: 0,
    });

    const blob = new Blob([data], {
        type: "application/json",
    });

    navigator.sendBeacon(
        `/api/games/${currentGameId}/progress`,
        blob
    );
});

// Return to the main menu after losing.
document.getElementById("back-to-menu-button")?.addEventListener("click", () => {
    document.getElementById("game-over-modal")!.hidden = true;
    menu.style.display = "flex";
    menu.style.zIndex = "9999";
});

// Return to the main menu after winning.
document.getElementById("win-back-to-menu-button")?.addEventListener("click", () => {
    document.getElementById("win-modal")!.hidden = true;
    menu.style.display = "flex";
    menu.style.zIndex = "9999";
});
