import { createGame, getAirports, finishGame, sendProgress } from "./api";
import { createGame as createRendererGame } from "./game";
import { attachInput } from "./input";
import type { Airport, Level } from "./types";

//  Sounds
const collisionSound = new Audio("/sounds/collision.wav");
const gameOverSound = new Audio("/sounds/game-over.wav");
const winSound = new Audio("/sounds/game-start.wav");
winSound.volume = 0.4;

//  Game state
let currentGameId: number | null = null;
let gameStartTime = 0;

let airports: Airport[] = [];
let currentFrom: Airport | null = null;
let currentTo: Airport | null = null;

//  Renderer
const container = document.querySelector<HTMLElement>("#game");
if (!container) throw new Error("Missing #game container");

export const game = createRendererGame(container);

//  DOM elements
const menu = document.querySelector<HTMLElement>("#main-menu");
const nameInput = document.querySelector<HTMLInputElement>("#player-name");
const fromInput = document.querySelector<HTMLInputElement>("#from-airport");
const toInput = document.querySelector<HTMLInputElement>("#to-airport");
const fromCountry = document.querySelector<HTMLSelectElement>("#from-country");
const toCountry = document.querySelector<HTMLSelectElement>("#to-country");
const fromSuggestions = document.querySelector<HTMLElement>("#from-suggestions");
const toSuggestions = document.querySelector<HTMLElement>("#to-suggestions");
const fromBrowseButton = document.querySelector<HTMLButtonElement>("#from-browse");
const toBrowseButton = document.querySelector<HTMLButtonElement>("#to-browse");
const menuError = document.querySelector<HTMLElement>("#menu-error");
const startButton = document.querySelector<HTMLButtonElement>("#start-button");

const currentRowDisplay = document.querySelector<HTMLElement>("#current-row");
const totalHopsDisplay = document.querySelector<HTMLElement>("#total-hops");
const gameStatusDisplay = document.querySelector<HTMLElement>("#game-status");
const arrivalDisplay = document.querySelector<HTMLElement>("#airport-name");
const departureDisplay = document.querySelector<HTMLElement>("#departure-name");

if (
    !menu ||
    !nameInput ||
    !fromInput ||
    !toInput ||
    !fromCountry ||
    !toCountry ||
    !fromSuggestions ||
    !toSuggestions ||
    !fromBrowseButton ||
    !toBrowseButton ||
    !menuError ||
    !startButton ||
    !currentRowDisplay ||
    !totalHopsDisplay ||
    !gameStatusDisplay ||
    !arrivalDisplay ||
    !departureDisplay
) {
    throw new Error("Missing menu elements");
}

//  Airport helpers
const airportLabel = (a: Airport): string => `${a.icao} - ${a.name}`;
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function getCountryName(code: string): string {
    return countryNames.of(code) ?? code;
}

async function loadAirports(): Promise<void> {
    airports = await getAirports();

    const countries = [...new Set(
        airports
            .map((airport) => airport.country_code)
            .filter((code): code is string => Boolean(code)),
    )].sort((a, b) => getCountryName(a).localeCompare(getCountryName(b)));

    for (const select of [fromCountry!, toCountry!]) {
        select.replaceChildren(new Option("All countries", ""));
        for (const code of countries) {
            select.add(new Option(`${getCountryName(code)} (${code})`, code));
        }
    }

    document.querySelectorAll<HTMLElement>(".airport-picker").forEach((picker) => {
        picker.dispatchEvent(new CustomEvent("airports-loaded"));
    });
}

function findAirport(text: string): Airport | undefined {
    const t = text.trim().toLowerCase();
    if (!t) return undefined;

    return airports.find(
        (a) =>
            airportLabel(a).toLowerCase() === t ||
            a.icao.toLowerCase() === t,
    );
}

function setupAirportPicker(
    input: HTMLInputElement,
    country: HTMLSelectElement,
    suggestions: HTMLElement,
    browseButton: HTMLButtonElement,
): void {
    const picker = input.closest<HTMLElement>(".airport-picker");
    if (!picker) throw new Error("Missing airport picker container");

    let filteredAirports: Airport[] = [];
    let renderedCount = 0;
    const pageSize = 50;

    function renderMore(): void {
        const nextAirports = filteredAirports.slice(renderedCount, renderedCount + pageSize);
        for (const airport of nextAirports) {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "airport-option";
            option.setAttribute("role", "option");

            const title = document.createElement("strong");
            title.textContent = airport.name;
            const details = document.createElement("span");
            details.textContent = [
                airport.icao,
                airport.city,
                airport.country_code ? getCountryName(airport.country_code) : undefined,
            ].filter(Boolean).join(" | ");
            option.append(title, details);

            option.addEventListener("click", () => {
                if (airport.country_code) country.value = airport.country_code;
                input.value = airportLabel(airport);
                suggestions.hidden = true;
                input.focus();
            });
            suggestions.append(option);
        }
        renderedCount += nextAirports.length;

        if (renderedCount === 0) {
            const empty = document.createElement("p");
            empty.className = "airport-empty";
            empty.textContent = "No matching airports.";
            suggestions.append(empty);
        }
    }

    function updateSuggestions(): void {
        const query = input.value.trim().toLocaleLowerCase();
        const selectedCountry = country.value;
        filteredAirports = airports.filter((airport) => {
            if (selectedCountry && airport.country_code !== selectedCountry) return false;
            if (!query) return true;

            const searchable = [
                airport.name,
                airport.icao,
                airport.city,
                airport.country_code,
                airport.country_code ? getCountryName(airport.country_code) : undefined,
            ].filter(Boolean).join(" ").toLocaleLowerCase();
            return searchable.includes(query);
        });

        suggestions.replaceChildren();
        renderedCount = 0;
        suggestions.hidden = false;
        renderMore();
    }

    input.addEventListener("input", updateSuggestions);
    input.addEventListener("focus", () => {
        if (input.value) updateSuggestions();
    });
    input.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            if (suggestions.hidden) updateSuggestions();
            suggestions.querySelector<HTMLButtonElement>(".airport-option")?.focus();
        } else if (event.key === "Escape") {
            suggestions.hidden = true;
        }
    });
    country.addEventListener("change", () => {
        input.value = "";
        updateSuggestions();
    });
    browseButton.addEventListener("click", () => {
        if (suggestions.hidden) {
            input.value = "";
            updateSuggestions();
            input.focus();
        } else {
            suggestions.hidden = true;
        }
    });
    suggestions.addEventListener("scroll", () => {
        if (
            suggestions.scrollTop + suggestions.clientHeight >= suggestions.scrollHeight - 24 &&
            renderedCount < filteredAirports.length
        ) {
            renderMore();
        }
    });
    document.addEventListener("click", (event) => {
        if (!picker.contains(event.target as Node)) suggestions.hidden = true;
    });
    picker.addEventListener("airports-loaded", () => {
        if (!suggestions.hidden) updateSuggestions();
    });
}

function showAirportBox(el: HTMLElement, tag: string, airport: Airport): void {
    const tagEl = document.createElement("span");
    tagEl.className = "airport-tag";
    tagEl.textContent = tag;

    el.replaceChildren(tagEl, `${airport.name} (${airport.icao})`);
}

function showMenuError(message: string): void {
    menuError!.textContent = message;
    menuError!.hidden = false;
}

function showMenu(): void {
    menu!.style.display = "flex";
    menu!.style.zIndex = "9999";
}

//  Game flow
function startLevel(level: Level): void {
    game.load(level);
    game.start();

    currentRowDisplay!.textContent = String(game.state.row);
    totalHopsDisplay!.textContent = String(game.state.hops);
    gameStatusDisplay!.textContent = "PLAYING";
}

async function startGame(): Promise<void> {
    if (!currentFrom || !currentTo) {
        throw new Error("No airports selected");
    }

    const playerName = nameInput!.value.trim() || "Player";

    // The destination airport generates the level and is used for scores.
    const level = await createGame(currentTo.icao, playerName);
    currentGameId = level.game_id ?? null;
    gameStartTime = Date.now();
    startLevel(level);

    showAirportBox(arrivalDisplay!, "To", currentTo);
    showAirportBox(departureDisplay!, "From", currentFrom);

    menu!.style.display = "none";
}

attachInput(game);

setupAirportPicker(fromInput, fromCountry, fromSuggestions, fromBrowseButton);
setupAirportPicker(toInput, toCountry, toSuggestions, toBrowseButton);

game.onRowChange = (row: number) => {
    currentRowDisplay!.textContent = String(row);
    totalHopsDisplay!.textContent = String(game.state.hops);

    if (currentGameId !== null && row % 5 === 0) {
        sendProgress(currentGameId, row, game.state.hops, 0).catch(console.error);
    }
};

game.onFinish = (info) => {
    if (currentGameId !== null) {
        const seconds = Math.floor((Date.now() - gameStartTime) / 1000);

        finishGame(currentGameId, info.maxRow, info.hops, seconds, 0)
            .then((result) => {
                console.log("Final score:", result.score);
                console.log("Best score:", result.best_score);

                ["final-score", "win-final-score"].forEach((id) => {
                    const element = document.getElementById(id);
                    if (element) element.textContent = String(result.score);
                });

                ["best-score", "win-best-score"].forEach((id) => {
                    const element = document.getElementById(id);
                    if (element) element.textContent = String(result.best_score);
                });
            })
            .catch((error) => console.error("Could not save final result:", error));
    }

    gameStatusDisplay!.textContent = info.status.toUpperCase();
    console.log("Game status:", info.status);

    if (info.status === "won") {
        winSound.currentTime = 0;
        winSound.play().catch(() => {});

        const winModal = document.getElementById("win-modal");
        if (winModal) {
            winModal.removeAttribute("hidden");
            winModal.style.display = "flex";
        }
    }

    if (info.status === "stranded") {
        collisionSound.currentTime = 0;
        collisionSound.play().catch(() => {});

        gameOverSound.currentTime = 0;
        gameOverSound
            .play()
            .then(() => console.log("Game Over sound playing"))
            .catch((error) => console.error("Game Over sound error:", error));

        document.querySelector<HTMLElement>("#game-over-modal")!.hidden = false;
    }
};

//  Start button
startButton.addEventListener("click", () => {
    const from = findAirport(fromInput.value);
    const to = findAirport(toInput.value);

    if (!from || !to) {
        showMenuError("Please pick both airports from the list.");
        return;
    }

    if (from.icao === to.icao) {
        showMenuError("Departure and destination must be different.");
        return;
    }

    menuError.hidden = true;
    currentFrom = from;
    currentTo = to;

    startButton.disabled = true;
    startButton.textContent = "LOADING...";

    startGame()
        .catch((error: unknown) => {
            console.error(error);
            alert("Could not start the game. Please try again.");
        })
        .finally(() => {
            startButton.disabled = false;
            startButton.textContent = "LET'S FLY!";
        });
});

//  Play again (lose)
document
    .querySelector<HTMLButtonElement>("#play-again-button")
    ?.addEventListener("click", async () => {
        const modal = document.querySelector<HTMLElement>("#game-over-modal");
        if (modal) modal.hidden = true;

        try {
            await startGame();
        } catch (error) {
            console.error(error);
            alert("Could not restart the game. Please try again.");
        }
    });

//  Play again (win)
document
    .querySelector<HTMLButtonElement>("#win-play-again-button")
    ?.addEventListener("click", async () => {
        const winModal = document.querySelector<HTMLElement>("#win-modal");
        if (winModal) winModal.hidden = true;

        try {
            await startGame();
        } catch (error) {
            console.error(error);
            alert("Could not restart the game. Please try again.");
        }
    });

//  Back to menu
document.getElementById("back-to-menu-button")?.addEventListener("click", () => {
    document.getElementById("game-over-modal")!.hidden = true;
    showMenu();
});

document.getElementById("win-back-to-menu-button")?.addEventListener("click", () => {
    document.getElementById("win-modal")!.hidden = true;
    showMenu();
});

//  Save progress when leaving the page
window.addEventListener("pagehide", () => {
    if (currentGameId === null) return;

    const data = JSON.stringify({
        row: game.state.maxRow,
        hops: game.state.hops,
        battery: 0,
    });

    const blob = new Blob([data], { type: "application/json" });

    navigator.sendBeacon(`/api/games/${currentGameId}/progress`, blob);
});

//  Init
loadAirports().catch((error: unknown) => {
    console.error(error);
    showMenuError("Could not load the airport list.");
});
