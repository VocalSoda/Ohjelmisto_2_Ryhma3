import type { Airport, Level } from "./types";

export async function createGame(fromIcao: string, toIcao: string, playerName: string): Promise<Level> {
    const response = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            from_icao: fromIcao,
            to_icao: toIcao,
            player_name: playerName,
        }),
    });

    if (!response.ok) {
        throw new Error(`Could not create game: ${response.status}`);
    }

    return (await response.json()) as Level;
}

export interface FinishResult {
    score: number;
    status: string;
    best_score: number;
}

export async function finishGame(
    gameId: number,
    row: number,
    hops: number,
    seconds: number,
    batteryLeft: number
): Promise<FinishResult> {
    const response = await fetch(`/api/games/${gameId}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            row,
            hops,
            seconds,
            battery_left: batteryLeft
        }),
    });

    if (!response.ok) {
        throw new Error(`Could not finish game: ${response.status}`);
    }

    return (await response.json()) as FinishResult;
}

export async function sendProgress(
    gameId: number,
    row: number,
    hops: number,
    battery: number
): Promise<void> {
    const response = await fetch(`/api/games/${gameId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row, hops, battery }),
    });

    if (!response.ok) {
        throw new Error(`Could not save progress: ${response.status}`);
    }
}

export async function getAirports(): Promise<Airport[]> {
    const response = await fetch("/api/airports");

    if (!response.ok) {
        throw new Error(`Could not load airports: ${response.status}`);
    }

    return (await response.json()) as Airport[];
}