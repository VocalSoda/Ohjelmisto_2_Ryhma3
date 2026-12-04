import type { Airport, Level } from "./types";

export async function getRandomAirport(): Promise<Airport> {
    const response = await fetch("/api/airport/random");

    if (!response.ok) {
        throw new Error(`Could not pick airport: ${response.status}`);
    }
    
    return (await response.json()) as Airport;
}

export async function createGame(icao: string, playerName: string): Promise<Level> {
    const response = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ icao, player_name: playerName }),
    });

    if (!response.ok) {
        throw new Error(`Could not create game: ${response.status}`);
    }

    return (await response.json()) as Level;
}
