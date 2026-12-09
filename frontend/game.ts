import * as THREE from "three";
import { loadModels } from "./models";
import type { ModelSet } from "./models";
import type { Direction, FinishInfo, FinishReason, Game, GameState, GameStatus, Level } from "./types";
import { blockedByStatic, buildWorld, collides, FIELD_WIDTH, moveObstacles, PLAYER_MAX_X, PLAYER_MIN_X, toServerX } from "./world";
import type { WorldView } from "./world";

const VIEW_WIDTH = 21;
const MIN_VIEW_HEIGHT = 9;
const CAMERA_OFFSET_X = -7;
const CAMERA_HEIGHT = 13;
const CAMERA_DISTANCE = 13;
const CAMERA_FOCUS_X = 0;
const LOOK_AHEAD = 4;
const CAMERA_DAMPING = 6;
const OUT_OF_VIEW_MARGIN = 1;
const OUT_OF_VIEW_DELAY = 0.25;
const FLOOR_SIZE = 160;
const SKY_COLOR = 0xcfe4f4;
const FLOOR_COLOR = 0x79b862;
const HOP_DURATION = 0.15;
const HOP_HEIGHT = 0.55;
const TILE_SIZE = 1;

export function createGame(container: HTMLElement): Game {
    const scene = new THREE.Scene();

    scene.background = new THREE.Color(SKY_COLOR);
    scene.fog = new THREE.Fog(SKY_COLOR, 24, 70);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    
    container.appendChild(renderer.domElement);

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    const hemisphere = new THREE.HemisphereLight(0xffffff, 0x6a7a8a, 0.9);
    const sun = new THREE.DirectionalLight(0xfff1d0, 1);
    
    scene.add(hemisphere);
    sun.position.set(6, 12, 4);
    scene.add(sun);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE),
        new THREE.MeshLambertMaterial({ color: FLOOR_COLOR }),
    );
    
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.05;
    
    scene.add(floor);

    const player = new THREE.Group();
    scene.add(player);

    const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 24),
        new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
        }),
    );

    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;

    scene.add(shadow);

    const state: GameState = {
        row: 0,
        maxRow: 0,
        hops: 0,
        status: "idle",
    };

    const playerPosition = new THREE.Vector3(0, 0, 0);
    const hopFrom = new THREE.Vector3(0, 0, 0);
    const hopTo = new THREE.Vector3(0, 0, 0);
    const focus = new THREE.Vector3(CAMERA_FOCUS_X, 0, -LOOK_AHEAD);

    const desiredFocus = new THREE.Vector3();
    const cameraOffset = new THREE.Vector3(CAMERA_OFFSET_X, CAMERA_HEIGHT, CAMERA_DISTANCE);

    const projected = new THREE.Vector3();

    let models: ModelSet | null = null;
    let world: WorldView | null = null;
    let level: Level | null = null;

    let playerX = 0;
    let hopTime = HOP_DURATION;
    let outOfViewTime = 0;
    let shake = 0;

    let wrapHalfWidth = FIELD_WIDTH / 2;
    let lookAhead = LOOK_AHEAD;

    loadModels().then((loaded) => {
        models = loaded;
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
        
        outOfViewTime = 0;
        
        shake = 0;
        
        playerPosition.set(0, 0, 0);
        
        hopFrom.set(0, 0, 0);
        hopTo.set(0, 0, 0);
        
        player.position.copy(playerPosition);
        
        focus.set(CAMERA_FOCUS_X, 0, -lookAhead);
        
        shadow.position.set(0, 0.02, 0);
        shadow.scale.setScalar(1);
        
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
        if (state.status !== "playing") return;
        if (hopTime < HOP_DURATION) return;
        if (!world) return;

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
        
        game.onRowChange?.(state.row);
    }

    function finish(status: GameStatus, reason: FinishReason): void {
        if (state.status !== "playing") {
            return;
        }

        state.status = status;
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

        shadow.position.x = playerPosition.x;
        shadow.position.z = playerPosition.z;
        
        shadow.scale.setScalar(1 - playerPosition.y * 0.3);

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
        
        shadow.scale.setScalar(Math.max(0.2, 1 - playerPosition.y * 0.2));
    }

    function resize(): void {
        const width = container.clientWidth;
        const height = container.clientHeight;
        
        if (width === 0 || height === 0) {
            return;
        }

        renderer.setSize(width, height);

        const aspect = width / height;
        const viewHeight = Math.max(VIEW_WIDTH / aspect, MIN_VIEW_HEIGHT);
        const viewWidth = viewHeight * aspect;
        
        wrapHalfWidth = FIELD_WIDTH / 2 + 2;
        
        lookAhead = Math.max(LOOK_AHEAD, viewHeight / 2 - 2);

        camera.left = -viewWidth / 2;
        camera.right = viewWidth / 2;
        camera.top = viewHeight / 2;
        
        camera.bottom = -viewHeight / 2;
        
        camera.updateProjectionMatrix();
    }

    function updateCamera(delta: number): void {
        const maxFocusRow = world ? 
            Math.max(0, world.rows - 1 - 3) : 
            state.maxRow + LOOK_AHEAD;
        
        const focusRow = Math.min(state.maxRow + lookAhead, maxFocusRow);

        desiredFocus.set(CAMERA_FOCUS_X, 0, -focusRow);
        
        focus.lerp(desiredFocus, 1 - Math.exp(-CAMERA_DAMPING * delta));
        camera.position.copy(focus).add(cameraOffset);

        if (shake > 0) {
            shake = Math.max(0, shake - delta);
        
            camera.position.x += (Math.random() - 0.5) * shake;
            camera.position.y += (Math.random() - 0.5) * shake;
        }

        camera.lookAt(focus);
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
        updateWin(delta);
        updateCamera(delta);
        updateOutOfView(delta);
        
        renderer.render(scene, camera);
        
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    return game;
}
