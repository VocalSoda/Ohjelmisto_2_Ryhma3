import { createGame, getRandomAirport } from "./api";
import { createGame as createRendererGame } from "./game";
import { attachInput } from "./input";
import type { Level } from "./types";

const collisionSound = new Audio("/sounds/collision.wav");
const gameOverSound = new Audio("/sounds/game-over.wav");

const winSound = new Audio("/sounds/game-start.wav");
winSound.volume = 0.4;

export { createGame, getRandomAirport };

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
};

game.onFinish = (info) => {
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