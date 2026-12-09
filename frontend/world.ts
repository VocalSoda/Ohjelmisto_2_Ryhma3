import * as THREE from "three";
import { createTraffic } from "./models";

import type { ModelSet } from "./models";
import type { Level, LevelLane } from "./types";

export const WORLD_SCALE = 0.6;
export const FIELD_WIDTH = 24;
export const PLAYER_MIN_X = -5;
export const PLAYER_MAX_X = 5;

// note, we could probably adjust these, these are kinda meh -tomi
const SCENERY_OFFSET = 7.8;
const BUILDING_OFFSET = 7.0;
const PLAYER_HALF_WIDTH = 0.5;
const GRASS_COLOR = 0x79b862;
const MEDIAN_COLOR = 0x8fbf6f;
const START_COLOR = 0xd6dfd0;
const GOAL_COLOR = 0xf2c230;

const LANE_COLORS: Record<string, number> = {
    service: 0x3d4249,
    taxiway: 0x4a5058,
    runway: 0x2c3036,
};

const STRIPE_COLORS: Record<string, number> = {
    service: 0xf2c230,
    taxiway: 0xf2c230,
    runway: 0xf4f1e8,
};

export interface ObstacleView {
    row: number;
    x: number;
    width: number;
    direction: number;
    speed: number;
    mesh: THREE.Group;
}

export interface WorldView {
    group: THREE.Group;
    rows: number;
    obstacles: ObstacleView[];
}

function resolveRows(level: Level): number {
    const maxLaneRow = level.lanes.reduce((max, lane) => Math.max(max, lane.row), 0);

    return Math.max(level.rows ?? 0, maxLaneRow + 2, 2);
}

function createStrip(color: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(FIELD_WIDTH, 1),
        new THREE.MeshLambertMaterial({ color }),
    );

    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.005;

    return mesh;
}

function tintMesh(mesh: THREE.Mesh, color: number): void {
    if (Array.isArray(mesh.material)) return;

    const material = mesh.material.clone();

    if (material instanceof THREE.MeshStandardMaterial) {
        material.color.setHex(color);
    }

    if (material instanceof THREE.MeshLambertMaterial) {
        material.color.setHex(color);
    }

    mesh.material = material;
}

const roadTileWidths = new WeakMap<ModelSet, number>();

function getRoadTileWidth(models: ModelSet): number {
    const cached = roadTileWidths.get(models);

    if (cached !== undefined) {
        return cached;
    }

    const size = new THREE.Box3()
        .setFromObject(models.roadTile)
        .getSize(new THREE.Vector3());

    const width = size.x > 0 ? size.x : FIELD_WIDTH;

    roadTileWidths.set(models, width);

    return width;
}

function createRoadTileTemplate(source: THREE.Group, baseColor: number, stripeColor: number): THREE.Group {
    const template = source.clone(true);

    template.traverse((child: THREE.Object3D) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        // janky, lol
        if (child.name === "group_0_2829873") {
            tintMesh(child, baseColor);
        }
        
        if (child.name === "group_0_16768282") {
            tintMesh(child, stripeColor);
        }
    });

    template.position.y = 0.005;

    return template;
}

function createLaneFloor(models: ModelSet, lane: LevelLane | undefined, row: number, rows: number): THREE.Object3D {
    if (row === 0) {
        return createStrip(START_COLOR);
    }

    if (row === rows - 1) {
        return createStrip(GOAL_COLOR);
    }

    if (!lane) {
        return createStrip(MEDIAN_COLOR);
    }

    const tileWidth = getRoadTileWidth(models);
    const tileCount = Math.ceil(FIELD_WIDTH / tileWidth);
    const totalWidth = tileCount * tileWidth;
    const firstX = -totalWidth / 2 + tileWidth / 2;

    const baseColor = LANE_COLORS[lane.type] ?? LANE_COLORS.service;
    const stripeColor = STRIPE_COLORS[lane.type] ?? STRIPE_COLORS.service;

    const markedTemplate = createRoadTileTemplate(models.roadTile, baseColor, stripeColor);
    const emptyTemplate = createRoadTileTemplate(models.roadTileEmpty, baseColor, stripeColor);

    const floor = new THREE.Group();

    for (let index = 0; index < tileCount; index += 1) {
        const template = index % 2 === 0 ? markedTemplate : emptyTemplate;
        const tile = template.clone(true);

        tile.position.x = firstX + index * tileWidth;
        floor.add(tile);
    }

    return floor;
}

function createTower(): THREE.Group {
    const group = new THREE.Group();

    const baseMaterial = new THREE.MeshLambertMaterial({ color: 0xd8dde2 });
    const glassMaterial = new THREE.MeshLambertMaterial({ color: 0x2f3a45 });

    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.2, 8), baseMaterial);
    
    column.position.y = 1.1;
    
    group.add(column);

    const cabin = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.5, 0.55, 8), glassMaterial);
    
    cabin.position.y = 2.45;
    group.add(cabin);

    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.12, 8), baseMaterial);
    
    roof.position.y = 2.78;
    group.add(roof);

    return group;
}

function createWindsock(): THREE.Group {
    const group = new THREE.Group();

    const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6),
        new THREE.MeshLambertMaterial({ color: 0xd0d5da }),
    );
    
    pole.position.y = 0.75;
    
    group.add(pole);

    const sock = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.18, 0.55, 8),
        new THREE.MeshLambertMaterial({ color: 0xe0702a }),
    );
    
    sock.rotation.z = Math.PI / 2;
    sock.position.set(0.3, 1.5, 0);
    
    group.add(sock);

    return group;
}

function createRandom(seed: string | number | undefined): () => number {
    const text = String(seed ?? "runway-hop");
    let hash = 2166136261;

    for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }

    let state = hash >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) | 0;

        let value = Math.imul(state ^ (state >>> 15), 1 | state);

        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;

        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

function addSideScenery(
    group: THREE.Group,
    models: ModelSet,
    rows: number,
    seed: string | number | undefined,
): void {
    const random = createRandom(seed);
    const sideX = FIELD_WIDTH / 2;
    const buildingRows = new Set<number>();

    for (let row = 0; row < rows; row += 2) {
        const hasNeighbour = [...buildingRows].some((buildingRow) => Math.abs(buildingRow - row) < 4);

        if (!hasNeighbour && random() < 0.14) {
            buildingRows.add(row);
        }
    }

    for (let row = 0; row < rows; row += 2) {
        const z = -row + (random() - 0.5) * 0.6;

        if (buildingRows.has(row)) {
            const building = (random() < 0.5 ? models.obstacle1 : models.obstacle2).clone(true);
            const scale = 0.5 + random() * 0.15;

            building.scale.multiplyScalar(scale);
            building.position.set(sideX + 1.4 + random() * 1.0, 0, z);
            building.rotation.y = (random() - 0.5) * 0.35;

            group.add(building);
            continue;
        }

        const nearBuilding = [...buildingRows].some((buildingRow) => Math.abs(buildingRow - row) <= 2);

        if (nearBuilding) {
            continue;
        }

        const tree = models.sideTrees.clone(true);
        const scale = 0.45 + random() * 0.2;

        tree.scale.multiplyScalar(scale);
        tree.position.set(sideX + 1.4 + random() * 1.4, 0, z);
        tree.rotation.y = (random() - 0.5) * 0.35;

        group.add(tree);
    }
}

function addEdgeScenery(
    group: THREE.Group,
    models: ModelSet,
    rows: number,
    seed: string | number | undefined,
): void {
    const random = createRandom(`${String(seed ?? "runway-hop")}:edges`);
    const bands = [
        { start: 4.5, step: 3, direction: 1 },
        { start: -(rows - 1) - 2.5, step: 4, direction: -1 },
    ];

    for (const band of bands) {
        for (let depth = 0; depth < 2; depth += 1) {
            const z = band.start + band.direction * depth * band.step + (random() - 0.5) * 1.5;

            for (let x = -14; x <= 16; x += 5) {
                const px = x + (random() - 0.5) * 3;
                const roll = random();

                if (roll < 0.22) {
                    const building = (random() < 0.5 ? models.obstacle1 : models.obstacle2).clone(true);
                    const scale = 0.6 + random() * 0.3;

                    building.scale.multiplyScalar(scale);
                    building.position.set(px, 0, z + (random() - 0.5) * 1.5);
                    building.rotation.y = (random() - 0.5) * 0.5;

                    group.add(building);
                } else if (roll < 0.82) {
                    const tree = models.sideTrees.clone(true);
                    const scale = 0.6 + random() * 0.4;

                    tree.scale.multiplyScalar(scale);
                    tree.position.set(px, 0, z + (random() - 0.5) * 1.5);
                    tree.rotation.y = (random() - 0.5) * 0.5;

                    group.add(tree);
                }
            }
        }
    }
}

function addScenery(group: THREE.Group, models: ModelSet, rows: number, lanes: Map<number, LevelLane>): void {
    const medians: number[] = [];

    for (let row = 1; row < rows - 1; row += 1) {
        if (!lanes.has(row)) {
            medians.push(row);
        }
    }

    const redRow = medians[0] ?? 0;
    const grayRow = medians[medians.length - 1] ?? rows - 1;
    const towerRow = medians.length >= 2 ? medians[Math.floor((medians.length - 1) / 2)] : null;

    const red = models.obstacle1.clone(true);
    
    red.scale.multiplyScalar(0.65);
    red.position.set(-BUILDING_OFFSET, 0, -redRow);
    
    group.add(red);

    const gray = models.obstacle2.clone(true);
    
    gray.scale.multiplyScalar(0.65);
    gray.position.set(BUILDING_OFFSET, 0, -grayRow);
    
    group.add(gray);

    const parkedLeft = models.airplane.clone(true);
    
    parkedLeft.scale.multiplyScalar(0.75);
    parkedLeft.rotation.y = Math.PI / 2;
    parkedLeft.position.set(SCENERY_OFFSET, 0, 0);
    
    group.add(parkedLeft);

    const parkedRight = models.airplane.clone(true);
    
    parkedRight.scale.multiplyScalar(0.75);
    parkedRight.rotation.y = -Math.PI / 2;
    parkedRight.position.set(-SCENERY_OFFSET, 0, -(rows - 1));
    
    group.add(parkedRight);

    if (towerRow !== null) {
        const tower = createTower();

        tower.position.set(BUILDING_OFFSET, 0, -towerRow);

        group.add(tower);
    }

    const startSock = createWindsock();

    startSock.position.set(-SCENERY_OFFSET, 0, 0);
    group.add(startSock);

    const goalSock = createWindsock();

    goalSock.position.set(SCENERY_OFFSET, 0, -(rows - 1));
    group.add(goalSock);
}

export function buildWorld(models: ModelSet, level: Level): WorldView {
    const rows = resolveRows(level);
    const group = new THREE.Group();
    const lanes = new Map<number, LevelLane>();

    for (const lane of level.lanes) {
        if (lane.row > 0 && lane.row < rows - 1) {
            lanes.set(lane.row, lane);
        }
    }

    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(FIELD_WIDTH + 24, rows + 24),
        new THREE.MeshLambertMaterial({ color: GRASS_COLOR }),
    );

    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -(rows - 1) / 2);
    
    group.add(ground);

    for (let row = 0; row < rows; row += 1) {
        const floor = createLaneFloor(models, lanes.get(row), row, rows);
    
        floor.position.z = -row;
        group.add(floor);
    }

    addScenery(group, models, rows, lanes);
    addSideScenery(group, models, rows, level.seed ?? level.game_id ?? level.airport?.icao);
    addEdgeScenery(group, models, rows, level.seed ?? level.game_id ?? level.airport?.icao);

    const obstacles: ObstacleView[] = [];

    for (const lane of lanes.values()) {
        for (const obstacle of lane.obstacles) {
            const mesh = createTraffic(models, lane.type, obstacle.w * WORLD_SCALE);
            
            mesh.position.set((obstacle.x + obstacle.w / 2) * WORLD_SCALE, 0, -lane.row);
            
            if (lane.dir < 0) {
                mesh.rotation.y = Math.PI;
            }
            
            group.add(mesh);

            obstacles.push({
                row: lane.row,
                x: obstacle.x,
                width: obstacle.w,
                direction: lane.dir,
                speed: lane.speed,
                mesh,
            });
        }
    }

    return { 
        group, 
        rows, 
        obstacles 
    };
}

export function moveObstacles(world: WorldView, delta: number, wrapHalfWidth: number): void {
    const minX = -wrapHalfWidth / WORLD_SCALE;
    const maxX = wrapHalfWidth / WORLD_SCALE;

    for (const obstacle of world.obstacles) {
        obstacle.x += obstacle.direction * obstacle.speed * delta;

        if (obstacle.x > maxX) {
            obstacle.x = minX - obstacle.width;
        }

        if (obstacle.x + obstacle.width < minX) {
            obstacle.x = maxX;
        }

        obstacle.mesh.position.x = (obstacle.x + obstacle.width / 2) * WORLD_SCALE;
    }
}

export function collides(world: WorldView, row: number, x: number): boolean {
    for (const obstacle of world.obstacles) {
        if (obstacle.row !== row) {
            continue;
        }

        if (x + PLAYER_HALF_WIDTH >= obstacle.x && x - PLAYER_HALF_WIDTH <= obstacle.x + obstacle.width) {
            return true;
        }
    }

    return false;
}

export function toServerX(x: number): number {
    return x / WORLD_SCALE;
}
