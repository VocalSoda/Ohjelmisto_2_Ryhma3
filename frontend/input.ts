import type { Direction, Game } from "./types";

const hopSound = new Audio("/sounds/hop.wav");
hopSound.volume = 0.4;

const KEY_DIRECTIONS: Record<string, Direction> = {
    ArrowUp: "up",
    KeyW: "up",
    ArrowDown: "down",
    KeyS: "down",
    ArrowLeft: "left",
    KeyA: "left",
    ArrowRight: "right",
    KeyD: "right",
};

function isEditable(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;

    return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
    );
}

export function attachInput(game: Game): () => void {
    function onKeyDown(event: KeyboardEvent): void {
        const direction = KEY_DIRECTIONS[event.code];
        
        if (!direction) {
            return;
        }

        if (isEditable(event.target)) {
            return;
        }

        event.preventDefault();

        if (event.repeat) {
            return;
        }

        hopSound.currentTime = 0;
        hopSound.play().catch(() => {});

        game.hop(direction);
    }

    window.addEventListener("keydown", onKeyDown);

    return (): void => {
        window.removeEventListener("keydown", onKeyDown);
    };
}
