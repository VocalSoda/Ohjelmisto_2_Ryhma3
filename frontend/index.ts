import { createGame, getRandomAirport } from "./api";
import { createGame as createRendererGame } from "./game";
import { attachInput } from "./input";
import type { Airport, Level } from "./types";

export { createGame, getRandomAirport };

const container = document.querySelector<HTMLElement>("#game");
if (!container) throw new Error("Missing #game container");

export const game = createRendererGame(container);

const params = new URLSearchParams(window.location.search);
const forcedIcao = params.get("icao");
const playerName = params.get("player") ?? "Player";

function startLevel(level: Level, airport?: Airport): void {
    game.load(airport ? { ...level, airport } : level);
    game.start();
}

async function startGame(): Promise<void> {
    const airport = forcedIcao
        ? { icao: forcedIcao, name: forcedIcao }
        : await getRandomAirport();

    const level = await createGame(airport.icao, playerName);
    startLevel(level, airport);
}

attachInput(game);

startGame().catch((error: unknown) => {
    console.error(error);
});