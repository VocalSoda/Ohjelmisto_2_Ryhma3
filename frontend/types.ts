export type Direction = "up" | "down" | "left" | "right";

export type GameStatus = "idle" | "playing" | "won" | "stranded";

export type FinishReason = "out_of_view" | "collision" | "win";

export interface LevelObstacle {
    x: number;
    w: number;
}

export interface Airport {
    icao: string;
    name: string;
    city?: string | null;
    country_code?: string | null;
    completed?: boolean;
    best_score?: number;
}

export interface LevelBlocker {
    x: number;
    w: number;
    kind: "tree" | "building1" | "building2";
}

export interface LevelLane {
    row: number;
    type: string;
    dir: number;
    speed: number;
    obstacles: LevelObstacle[];
    blockers?: LevelBlocker[];
    shuttle?: boolean;
    range?: number;
}

export interface Level {
    game_id?: number;
    airport?: {
        icao: string;
        name: string;
    };
    origin_code?: string;
    airport_code?: string;
    player_name?: string;
    seed?: string | number;
    rows?: number;
    lanes: LevelLane[];
}

export interface GameState {
    row: number;
    maxRow: number;
    hops: number;
    status: GameStatus;
}

export interface FinishInfo {
    status: GameStatus;
    reason: FinishReason;
    row: number;
    maxRow: number;
    hops: number;
}

export type RowChangeHandler = (row: number) => void;

export type FinishHandler = (info: FinishInfo) => void;

export interface Game {
    state: GameState;
    hop: (direction: Direction) => void;
    start: () => void;
    load: (level: Level) => void;
    onRowChange: RowChangeHandler | null;
    onFinish: FinishHandler | null;
}
