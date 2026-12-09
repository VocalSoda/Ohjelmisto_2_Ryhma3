import * as THREE from "three";
import { createLighting } from "./lighting";
import { loadModels } from "./models";
import type { ModelSet } from "./models";
import type { Direction, FinishInfo, FinishReason, Game, GameState, GameStatus, Level } from "./types";
import { blockedByStatic, buildWorld, collides, moveObstacles, PLAYER_MAX_X, PLAYER_MIN_X, toServerX, TRAFFIC_WRAP_HALF_WIDTH } from "./world";
import type { WorldView } from "./world";

const CAMERA_FOV = 50;
const CAMERA_YAW = THREE.MathUtils.degToRad(45);
const CAMERA_PITCH = THREE.MathUtils.degToRad(50);
const CAMERA_DISTANCE = 15;
const MIN_VIEW_WIDTH = 20;
const LOOK_AHEAD = 3;
const CAMERA_DAMPING = 6;
const OUT_OF_VIEW_MARGIN = 1;
const OUT_OF_VIEW_DELAY = 0.25;
const FLOOR_SIZE = 160;
const FOG_COLOR = 0xcfe4f4;
const FOG_NEAR = 16;
const FOG_FAR = 44;
const FLOOR_COLOR = 0x79b862;
const HOP_DURATION = 0.15;
const HOP_HEIGHT = 0.55;
const MAX_QUEUED_MOVES = 4;
const ROW_CULL_BEHIND = 12;
const ROW_CULL_AHEAD = 38;
const TILE_SIZE = 1;

const DIRECTION_HEADINGS: Record<Direction, number> = {
    down: Math.PI,
    left: Math.PI / 2,
    right: -Math.PI / 2,
    up: 0,
};

const hopSound = new Audio("/sounds/hop.wav");
hopSound.volume = 0.4;

export function createGame(container: HTMLElement): Game {
    const scene = new THREE.Scene();

    scene.background = new THREE.Color(FOG_COLOR);
    scene.fog = new THREE.Fog(FOG_COLOR, FOG_NEAR, FOG_FAR);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 200);
    const lighting = createLighting(scene);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE),
        new THREE.MeshLambertMaterial({ color: FLOOR_COLOR }),
    );
    
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    
    scene.add(floor);

    const player = new THREE.Group();
    player.rotation.y = DIRECTION_HEADINGS.up;
    scene.add(player);

    const state: GameState = {
        row: 0,
        maxRow: 0,
        hops: 0,
        status: "idle",
    };

    const playerPosition = new THREE.Vector3(0, 0, 0);
    const hopFrom = new THREE.Vector3(0, 0, 0);
    const hopTo = new THREE.Vector3(0, 0, 0);
    const focus = new THREE.Vector3(0, 0, -LOOK_AHEAD);

    const desiredFocus = new THREE.Vector3();
    const cameraHorizontal = Math.cos(CAMERA_PITCH) * CAMERA_DISTANCE;
    const cameraOffset = new THREE.Vector3(
        Math.sin(CAMERA_YAW) * cameraHorizontal,
        Math.sin(CAMERA_PITCH) * CAMERA_DISTANCE,
        Math.cos(CAMERA_YAW) * cameraHorizontal,
    );

    const projected = new THREE.Vector3();

    let models: ModelSet | null = null;
    let world: WorldView | null = null;
    let level: Level | null = null;

    const queuedMoves: Direction[] = [];

    let playerX = 0;
    let hopTime = HOP_DURATION;
    let outOfViewTime = 0;
    let shake = 0;

    let wrapHalfWidth = TRAFFIC_WRAP_HALF_WIDTH;

    loadModels().then((loaded) => {
        models = loaded;

        loaded.airplane.traverse((child: THREE.Object3D) => {
            if (child instanceof THREE.Mesh) child.castShadow = true;
        });

        player.add(loaded.airplane);
        
        rebuildWorld();
    }).catch((error: unknown) => {
        console.error(error);
    });

    function rebuildWorld(): void {
        if (!models || !level) {
            return;
        }

        if (world) {
            scene.remove(world.group);
            world = null;
        }

        world = buildWorld(models, level);
        scene.add(world.group);
    }

    function load(nextLevel: Level): void {
        level = nextLevel;
        
        state.row = 0;
        state.maxRow = 0;
        state.hops = 0;
        state.status = "idle";
        
        playerX = 0;
        hopTime = HOP_DURATION;
        
        queuedMoves.length = 0;
        outOfViewTime = 0;
        
        shake = 0;
        
        playerPosition.set(0, 0, 0);
        
        hopFrom.set(0, 0, 0);
        hopTo.set(0, 0, 0);
        
        player.position.copy(playerPosition);
        player.rotation.y = DIRECTION_HEADINGS.up;
        
        focus.set(0, 0, -LOOK_AHEAD);
        camera.position.copy(focus).add(cameraOffset);
        camera.lookAt(focus);

        lighting.reset();
        
        rebuildWorld();
    }

    function start(): void {
        if (!level) {
            return;
        }

        state.status = "playing";
        outOfViewTime = 0;
        shake = 0;
    }

    function hop(direction: Direction): void {
        if (state.status !== "playing" || !world) return;

        if (hopTime < HOP_DURATION) {
            if (queuedMoves.length < MAX_QUEUED_MOVES) {
                queuedMoves.push(direction);
            }

            return;
        }

        startHop(direction);
    }

    function startHop(direction: Direction): void {
        if (state.status !== "playing" || !world || hopTime < HOP_DURATION) return;

        let nextX = playerX;
        let nextRow = state.row;

        if (direction === "left") nextX -= TILE_SIZE;
        if (direction === "right") nextX += TILE_SIZE;
        if (direction === "up") nextRow += TILE_SIZE;
        if (direction === "down") nextRow -= TILE_SIZE;

        nextX = Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, nextX));
        nextRow = Math.max(0, Math.min(world.rows - 1, nextRow));

        if (
            nextX === playerX && 
            nextRow === state.row
        ) {
            return;
        }

        if (blockedByStatic(world, nextRow, toServerX(nextX))) {
            return;
        }

        hopFrom.copy(playerPosition);
        hopTo.set(nextX, 0, -nextRow);
        hopTime = 0;

        playerX = nextX;
        state.row = nextRow;
        state.hops += 1;
        state.maxRow = Math.max(state.maxRow, state.row);
        player.rotation.y = DIRECTION_HEADINGS[direction];

        hopSound.currentTime = 0;
        hopSound.play().catch(() => {});
        
        game.onRowChange?.(state.row);
    }

    function updateQueuedMoves(): void {
        if (state.status !== "playing" || hopTime < HOP_DURATION) return;

        while (queuedMoves.length > 0) {
            const direction = queuedMoves.shift();

            if (!direction) return;

            startHop(direction);

            if (hopTime < HOP_DURATION) {
                return;
            }
        }
    }

    function finish(status: GameStatus, reason: FinishReason): void {
        if (state.status !== "playing") {
            return;
        }

        state.status = status;
        queuedMoves.length = 0;

        if (reason === "collision") {
            shake = 0.35;
        }

        const info: FinishInfo = {
            status: state.status,
            reason,
            row: state.row,
            maxRow: state.maxRow,
            hops: state.hops,
        };

        game.onFinish?.(info);
    }

    function updateHop(delta: number): void {
        if (hopTime >= HOP_DURATION) {
            return;
        }

        if (!world) return;

        hopTime = Math.min(HOP_DURATION, hopTime + delta);

        const t = hopTime / HOP_DURATION;
        const eased = t * t * (3 - 2 * t);

        playerPosition.x = THREE.MathUtils.lerp(hopFrom.x, hopTo.x, eased);
        playerPosition.z = THREE.MathUtils.lerp(hopFrom.z, hopTo.z, eased);
        
        playerPosition.y = Math.sin(Math.PI * t) * HOP_HEIGHT;
        
        player.position.copy(playerPosition);

        if (hopTime < HOP_DURATION) {
            return;
        }

        playerPosition.copy(hopTo);
        playerPosition.y = 0;
        
        player.position.copy(playerPosition);

        if (state.row >= world.rows - 1) {
            finish("won", "win");
        }
    }

    function updateCollision(): void {
        if (state.status !== "playing" || !world) return;
        
        if (hopTime < HOP_DURATION) {
            return;
        }

        if (collides(world, state.row, toServerX(playerX))) {
            finish("stranded", "collision");
        }
    }

    function updateWin(delta: number): void {
        if (state.status !== "won") {
            return;
        }

        playerPosition.y += delta * 1.5;
        playerPosition.z -= delta * 2.5;
        
        player.position.copy(playerPosition);
    }

    function resize(): void {
        const width = container.clientWidth;
        const height = container.clientHeight;
        
        if (width === 0 || height === 0) {
            return;
        }

        renderer.setSize(width, height);

        const aspect = width / height;
        const minFov = 2 * Math.atan(MIN_VIEW_WIDTH / (2 * CAMERA_DISTANCE * aspect));

        camera.aspect = aspect;
        camera.fov = Math.max(CAMERA_FOV, THREE.MathUtils.radToDeg(minFov));
        camera.updateProjectionMatrix();

        const viewWidth = 2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * aspect;
        const visibleHalfX = (viewWidth / 2) * Math.SQRT1_2;

        wrapHalfWidth = Math.max(
            TRAFFIC_WRAP_HALF_WIDTH,
            visibleHalfX + PLAYER_MAX_X + 5,
        );
    }

    function updateCamera(delta: number): void {
        const followX = state.status === "playing" ? playerPosition.x : playerX;
        const followZ = state.status === "playing" ? playerPosition.z : -state.row;

        desiredFocus.set(followX, 0, followZ - LOOK_AHEAD);
        
        focus.lerp(desiredFocus, 1 - Math.exp(-CAMERA_DAMPING * delta));
        camera.position.copy(focus).add(cameraOffset);

        if (shake > 0) {
            shake = Math.max(0, shake - delta);
        
            camera.position.x += (Math.random() - 0.5) * shake;
            camera.position.y += (Math.random() - 0.5) * shake;
        }

        camera.lookAt(focus);
    }

    // EXTREMELY important!!! decuses draw calls per frame from like 900 to 250. -tomi 12/09/26
    function updateRowVisibility(): void {
        if (!world) return;

        const currentRow = -playerPosition.z;
        const minRow = Math.floor(currentRow) - ROW_CULL_BEHIND;
        const maxRow = Math.ceil(currentRow) + ROW_CULL_AHEAD;

        for (const [row, rowGroup] of world.rowGroups) {
            rowGroup.visible = row >= minRow && row <= maxRow;
        }
    }

    function isOutOfView(): boolean {
        camera.updateMatrixWorld();
        
        projected.copy(playerPosition);
        projected.y += 0.4;
        projected.project(camera);

        return (
            projected.x < -OUT_OF_VIEW_MARGIN ||
            projected.x > OUT_OF_VIEW_MARGIN ||
            projected.y < -OUT_OF_VIEW_MARGIN ||
            projected.y > OUT_OF_VIEW_MARGIN
        );
    }

    function updateOutOfView(delta: number): void {
        if (state.status !== "playing") return;

        if (!isOutOfView()) {
            outOfViewTime = 0;
        
            return;
        }

        outOfViewTime += delta;
        
        if (outOfViewTime >= OUT_OF_VIEW_DELAY) {
            finish("stranded", "out_of_view");
        }
    }

    const game: Game = {
        state,
        hop,
        start,
        load,
        onRowChange: null,
        onFinish: null,
    };

    const resizeObserver = new ResizeObserver(resize);

    resizeObserver.observe(container);

    resize();

    const timer = new THREE.Timer();

    function frame(timestamp: number): void {
        timer.update(timestamp);

        const delta = Math.min(timer.getDelta(), 0.05);

        if (world) {
            moveObstacles(world, delta, wrapHalfWidth);
        }

        updateHop(delta);
        updateCollision();
        updateQueuedMoves();
        updateWin(delta);
        updateCamera(delta);
        updateRowVisibility();
        lighting.update(delta, camera, focus);
        updateOutOfView(delta);
        
        renderer.render(scene, camera);
        
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    return game;
}
