import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createStaticObstacle, createTraffic } from "./models";

import type { ModelSet } from "./models";
import type { Level, LevelLane } from "./types";

export const WORLD_SCALE = 0.6;
export const RENDER_WIDTH = 60;
export const PLAYER_MIN_X = -5;
export const PLAYER_MAX_X = 5;
export const TRAFFIC_WRAP_HALF_WIDTH = RENDER_WIDTH / 2;

const SCENERY_OFFSET = 7.8;
const BUILDING_OFFSET = 7.0;
const PLAYER_HALF_WIDTH = 0.5;
const BACKDROP_ROWS = 24;
const OUTSIDE_TINT_OPACITY = 0.2;
const OUTSIDE_TINT_Y = 0.012;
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

interface TrafficTarget {
    parts: THREE.InstancedMesh[];
    index: number;
}

export interface ObstacleView {
    row: number;
    x: number;
    width: number;
    direction: number;
    speed: number;
    target: TrafficTarget;
}

interface PendingObstacle {
    row: number;
    x: number;
    width: number;
    direction: number;
    speed: number;
}

interface TrafficBucket {
    type: string;
    length: number;
    castShadow: boolean;
    obstacles: PendingObstacle[];
}

export interface BlockerView {
    row: number;
    x: number;
    width: number;
    mesh: THREE.Group;
}

export interface WorldView {
    group: THREE.Group;
    rows: number;
    obstacles: ObstacleView[];
    rowGroups: Map<number, THREE.Group>;
    blockers: BlockerView[];
}

function setShadowFlags(object: THREE.Object3D, cast: boolean, receive: boolean): void {
    object.traverse((child: THREE.Object3D) => {
        if (!(child instanceof THREE.Mesh)) return;

        child.castShadow = cast;
        child.receiveShadow = receive;
    });
}

const outsideTintMaterials = new Map<string, THREE.Material>();

function getOutsideTintMaterial(material: THREE.Material): THREE.Material {
    const cached = outsideTintMaterials.get(material.uuid);

    if (cached) {
        return cached;
    }

    const tinted = material.clone() as THREE.Material & { color?: THREE.Color };

    if (tinted.color) {
        tinted.color.multiplyScalar(1 - OUTSIDE_TINT_OPACITY);
    }

    outsideTintMaterials.set(material.uuid, tinted);

    return tinted;
}

function tintStaticObject(object: THREE.Object3D): void {
    object.traverse((child: THREE.Object3D) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        child.material = Array.isArray(child.material)
            ? child.material.map(getOutsideTintMaterial)
            : getOutsideTintMaterial(child.material);
    });
}

const outsideTintMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: OUTSIDE_TINT_OPACITY,
    depthWrite: false,
});

const outsideTintGeometry = new THREE.PlaneGeometry(1, 1);

function addOutsideTint(
    group: THREE.Group,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
): void {
    const width = maxX - minX;
    const depth = maxZ - minZ;

    if (width <= 0 || depth <= 0) {
        return;
    }

    const mesh = new THREE.Mesh(outsideTintGeometry, outsideTintMaterial);

    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((minX + maxX) / 2, OUTSIDE_TINT_Y, (minZ + maxZ) / 2);
    mesh.scale.set(width, depth, 1);

    group.add(mesh);
}

function resolveRows(level: Level): number {
    const maxLaneRow = level.lanes.reduce((max, lane) => Math.max(max, lane.row), 0);

    return Math.max(level.rows ?? 0, maxLaneRow + 2, 2);
}

const laneMaterials = new Map<number, THREE.MeshLambertMaterial>();

function getLaneMaterial(color: number): THREE.MeshLambertMaterial {
    const cached = laneMaterials.get(color);

    if (cached) {
        return cached;
    }

    const material = new THREE.MeshLambertMaterial({ color });

    laneMaterials.set(color, material);

    return material;
}

const stripGeometry = new THREE.PlaneGeometry(RENDER_WIDTH, 1);

function createStrip(color: number): THREE.Mesh {
    const mesh = new THREE.Mesh(stripGeometry, getLaneMaterial(color));

    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.005;

    return mesh;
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

    const width = size.x > 0 ? size.x : 1.77;

    roadTileWidths.set(models, width);

    return width;
}

interface RoadGeometries {
    base: THREE.BufferGeometry;
    emptyBase: THREE.BufferGeometry;
    stripe: THREE.BufferGeometry | null;
    width: number;
}

const roadGeometries = new WeakMap<ModelSet, RoadGeometries | null>();

function bakeMeshGeometry(root: THREE.Object3D, name: string): THREE.BufferGeometry | null {
    root.updateMatrixWorld(true);

    let source: THREE.Mesh | null = null;

    root.traverse((child: THREE.Object3D) => {
        if (source || !(child instanceof THREE.Mesh)) {
            return;
        }

        if (child.name === name) {
            source = child;
        }
    });

    if (!source) {
        return null;
    }

    const mesh: THREE.Mesh = source;
    const geometry = mesh.geometry.clone();

    geometry.applyMatrix4(mesh.matrixWorld);

    return geometry;
}

function prepareMergedGeometry(geometry: THREE.BufferGeometry): void {
    if (!geometry.attributes.normal) {
        geometry.computeVertexNormals();
    }

    for (const name of Object.keys(geometry.attributes)) {
        if (name !== "position" && name !== "normal") {
            geometry.deleteAttribute(name);
        }
    }
}

function getRoadGeometries(models: ModelSet): RoadGeometries | null {
    if (roadGeometries.has(models)) {
        return roadGeometries.get(models) ?? null;
    }

    const base = bakeMeshGeometry(models.roadTile, "group_0_2829873");
    const emptyBase = bakeMeshGeometry(models.roadTileEmpty, "group_0_2829873");
    const stripe = bakeMeshGeometry(models.roadTile, "group_0_16768282");

    const result = base && emptyBase
        ? {
            base,
            emptyBase,
            stripe,
            width: getRoadTileWidth(models),
        }
        : null;

    roadGeometries.set(models, result);

    return result;
}

function createLaneFloor(models: ModelSet, lane: LevelLane | undefined, row: number, rows: number): THREE.Object3D {
    if (row === 0) {
        return createStrip(START_COLOR);
    }

    if (row === rows - 1) {
        return createStrip(GOAL_COLOR);
    }

    if (!lane || lane.type === "safe") {
        return createStrip(MEDIAN_COLOR);
    }

    const baseColor = LANE_COLORS[lane.type] ?? LANE_COLORS.service;
    const stripeColor = STRIPE_COLORS[lane.type] ?? STRIPE_COLORS.service;
    const geometry = getRoadGeometries(models);

    if (!geometry || geometry.width <= 0) {
        return createStrip(baseColor);
    }

    const tileWidth = geometry.width;
    const tileCount = Math.max(1, Math.ceil(RENDER_WIDTH / tileWidth));
    const totalWidth = tileCount * tileWidth;
    const firstX = -totalWidth / 2 + tileWidth / 2;

    const baseGeometries: THREE.BufferGeometry[] = [];
    const stripeGeometries: THREE.BufferGeometry[] = [];
    const offset = new THREE.Matrix4();

    for (let index = 0; index < tileCount; index += 1) {
        offset.makeTranslation(firstX + index * tileWidth, 0, 0);

        const source = index % 2 === 0 ? geometry.base : geometry.emptyBase;
        const base = source.clone();

        base.applyMatrix4(offset);
        prepareMergedGeometry(base);
        baseGeometries.push(base);

        if (index % 2 === 0 && geometry.stripe) {
            const stripe = geometry.stripe.clone();

            stripe.applyMatrix4(offset);
            prepareMergedGeometry(stripe);
            stripeGeometries.push(stripe);
        }
    }

    const floor = new THREE.Group();
    const baseMerged = mergeGeometries(baseGeometries, false);

    if (!baseMerged) {
        return createStrip(baseColor);
    }

    floor.add(new THREE.Mesh(baseMerged, getLaneMaterial(baseColor)));

    if (stripeGeometries.length > 0) {
        const stripeMerged = mergeGeometries(stripeGeometries, false);

        if (stripeMerged) {
            floor.add(new THREE.Mesh(stripeMerged, getLaneMaterial(stripeColor)));
        }
    }

    floor.position.y = 0.005;

    return floor;
}

function createBackdropLane(
    pattern: Array<LevelLane | undefined>,
    row: number,
): LevelLane | undefined {
    const index = ((row % pattern.length) + pattern.length) % pattern.length;
    const lane = pattern[index];

    if (!lane) {
        return undefined;
    }

    return { ...lane, row };
}

function isBackdropTrafficRow(row: number): boolean {
    return ((row % 3) + 3) % 3 === 0;
}

function queueLaneObstacles(
    lane: LevelLane,
    buckets: Map<string, TrafficBucket>,
    castShadow: boolean,
): void {
    for (const obstacle of lane.obstacles) {
        const key = `${lane.type}:${obstacle.w}:${castShadow ? 1 : 0}`;

        let bucket = buckets.get(key);

        if (!bucket) {
            bucket = {
                type: lane.type,
                length: obstacle.w * WORLD_SCALE,
                castShadow,
                obstacles: [],
            };

            buckets.set(key, bucket);
        }

        bucket.obstacles.push({
            row: lane.row,
            x: obstacle.x,
            width: obstacle.w,
            direction: lane.dir,
            speed: lane.speed,
        });
    }
}

interface TrafficPart {
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
}

function bakeTrafficParts(models: ModelSet, type: string, length: number): TrafficPart[] {
    const template = createTraffic(models, type, length);

    template.updateMatrixWorld(true);

    const parts: TrafficPart[] = [];

    template.traverse((child: THREE.Object3D) => {
        if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) {
            return;
        }

        const geometry = child.geometry.clone();

        geometry.applyMatrix4(child.matrixWorld);
        parts.push({ geometry, material: child.material });
    });

    return parts;
}

const trafficPosition = new THREE.Vector3();
const trafficRotation = new THREE.Quaternion();
const trafficScale = new THREE.Vector3(1, 1, 1);
const trafficUp = new THREE.Vector3(0, 1, 0);
const trafficMatrix = new THREE.Matrix4();

function writeObstacleMatrix(obstacle: ObstacleView): void {
    trafficPosition.set((obstacle.x + obstacle.width / 2) * WORLD_SCALE, 0, -obstacle.row);
    trafficRotation.setFromAxisAngle(trafficUp, obstacle.direction < 0 ? Math.PI : 0);
    trafficMatrix.compose(trafficPosition, trafficRotation, trafficScale);

    for (const part of obstacle.target.parts) {
        part.setMatrixAt(obstacle.target.index, trafficMatrix);
    }
}

function buildTrafficInstances(
    models: ModelSet,
    buckets: Map<string, TrafficBucket>,
    group: THREE.Group,
): ObstacleView[] {
    const obstacles: ObstacleView[] = [];

    for (const bucket of buckets.values()) {
        const parts = bakeTrafficParts(models, bucket.type, bucket.length);

        if (parts.length === 0) {
            continue;
        }

        const instancedParts = parts.map((part: TrafficPart) => {
            const mesh = new THREE.InstancedMesh(part.geometry, part.material, bucket.obstacles.length);

            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.castShadow = bucket.castShadow;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            group.add(mesh);

            return mesh;
        });

        bucket.obstacles.forEach((pending: PendingObstacle, index: number) => {
            const obstacle: ObstacleView = {
                row: pending.row,
                x: pending.x,
                width: pending.width,
                direction: pending.direction,
                speed: pending.speed,
                target: {
                    parts: instancedParts,
                    index,
                },
            };

            writeObstacleMatrix(obstacle);
            obstacles.push(obstacle);
        });

        for (const mesh of instancedParts) {
            mesh.instanceMatrix.needsUpdate = true;
        }
    }

    return obstacles;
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

interface MergeBucket {
    material: THREE.Material;
    geometries: THREE.BufferGeometry[];
}

function mergeModelByMaterial(source: THREE.Object3D): THREE.Group | null {
    source.updateMatrixWorld(true);

    const buckets = new Map<string, MergeBucket>();
    let supported = true;

    source.traverse((child: THREE.Object3D) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        if (Array.isArray(child.material)) {
            supported = false;

            return;
        }

        const attributes = Object.keys(child.geometry.attributes).sort().join(",");
        const indexed = child.geometry.index ? "indexed" : "plain";
        const key = `${child.material.uuid}:${attributes}:${indexed}`;

        let bucket = buckets.get(key);

        if (!bucket) {
            bucket = { material: child.material, geometries: [] };
            buckets.set(key, bucket);
        }

        const geometry = child.geometry.clone();

        geometry.applyMatrix4(child.matrixWorld);
        bucket.geometries.push(geometry);
    });

    if (!supported || buckets.size === 0) {
        return null;
    }

    const group = new THREE.Group();

    for (const bucket of buckets.values()) {
        const merged = mergeGeometries(bucket.geometries, false);

        if (!merged) {
            return null;
        }

        group.add(new THREE.Mesh(merged, bucket.material));
    }

    return group;
}

const mergedTreeTemplates = new WeakMap<ModelSet, THREE.Group | null>();

function createTree(models: ModelSet): THREE.Group {
    if (!mergedTreeTemplates.has(models)) {
        mergedTreeTemplates.set(models, mergeModelByMaterial(models.sideTrees));
    }

    const template = mergedTreeTemplates.get(models);

    return (template ?? models.sideTrees).clone(true);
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

const SIDE_SCENERY_X = 12;

function addSideScenery(
    models: ModelSet,
    rows: number,
    seed: string | number | undefined,
    getRowGroup: (row: number) => THREE.Group,
): void {
    const random = createRandom(seed);
    const sideX = SIDE_SCENERY_X;
    const buildingRows = new Set<number>();

    for (let row = 0; row < rows; row += 2) {
        const hasNeighbour = [...buildingRows].some((buildingRow) => Math.abs(buildingRow - row) < 4);

        if (!hasNeighbour && random() < 0.08) {
            buildingRows.add(row);
        }
    }

    for (let row = 0; row < rows; row += 2) {
        const jitter = (random() - 0.5) * 0.6;

        if (buildingRows.has(row)) {
            const building = (random() < 0.5 ? models.obstacle1 : models.obstacle2).clone(true);
            const scale = 0.5 + random() * 0.15;

            building.scale.multiplyScalar(scale);
            building.position.set(sideX + 1.4 + random() * 1.0, 0, jitter);
            building.rotation.y = (random() - 0.5) * 0.35;

            tintStaticObject(building);
            setShadowFlags(building, true, true);
            getRowGroup(row).add(building);
            continue;
        }

        const nearBuilding = [...buildingRows].some((buildingRow) => Math.abs(buildingRow - row) <= 2);

        if (nearBuilding) {
            continue;
        }

        const tree = createTree(models);
        const scale = 0.45 + random() * 0.2;

        tree.scale.multiplyScalar(scale);
        tree.position.set(sideX + 1.4 + random() * 1.4, 0, jitter);
        tree.rotation.y = (random() - 0.5) * 0.35;

        tintStaticObject(tree);
        setShadowFlags(tree, true, true);
        getRowGroup(row).add(tree);
    }
}

function addEdgeScenery(
    models: ModelSet,
    rows: number,
    seed: string | number | undefined,
    getRowGroup: (row: number) => THREE.Group,
): void {
    const random = createRandom(`${String(seed ?? "runway-hop")}:edges`);
    const bands = [
        { start: 3.5, step: 2.5, direction: 1 },
        { start: -(rows - 1) - 2.5, step: 4, direction: -1 },
    ];
    let buildingIndex = 0;

    for (const band of bands) {
        for (let depth = 0; depth < 3; depth += 1) {
            const z = band.start + band.direction * depth * band.step;
            const row = Math.round(-z);

            for (let x = -14; x <= 16; x += 4) {
                const px = x + (random() - 0.5) * 2.5;
                const jitter = (random() - 0.5) * 1.5;
                const roll = random();

                if (roll < 0.2) {
                    const building = (buildingIndex % 2 === 0 ? models.obstacle1 : models.obstacle2).clone(true);
                    const scale = 0.5 + random() * 0.2;

                    buildingIndex += 1;
                    building.scale.multiplyScalar(scale);
                    building.position.set(px, 0, z + jitter + row);
                    building.rotation.y = (random() - 0.5) * 0.5;

                    tintStaticObject(building);
                    setShadowFlags(building, true, true);
                    getRowGroup(row).add(building);
                } else if (roll < 0.75) {
                    const tree = createTree(models);
                    const scale = 0.8 + random() * 0.4;

                    tree.scale.multiplyScalar(scale);
                    tree.position.set(px, 0, z + jitter + row);
                    tree.rotation.y = (random() - 0.5) * 0.5;

                    tintStaticObject(tree);
                    setShadowFlags(tree, true, true);
                    getRowGroup(row).add(tree);
                }
            }
        }
    }
}

function addScenery(
    models: ModelSet,
    rows: number,
    lanes: Map<number, LevelLane>,
    getRowGroup: (row: number) => THREE.Group,
): void {
    const medians: number[] = [];

    for (let row = 1; row < rows - 1; row += 1) {
        if (!lanes.has(row)) {
            medians.push(row);
        }
    }

    const redRow = medians[0] ?? 0;
    const grayRow = medians[medians.length - 1] ?? rows - 1;
    const towerRow = medians.length >= 2 ? medians[Math.floor((medians.length - 1) / 2)] : null;

    function isBlocked(row: number, side: number): boolean {
        if (row === redRow && side === -1) {
            return true;
        }

        if (row === grayRow && side === 1) {
            return true;
        }

        return towerRow === row && side === 1;
    }

    function attach(row: number, object: THREE.Object3D): void {
        tintStaticObject(object);
        setShadowFlags(object, true, true);
        getRowGroup(row).add(object);
    }

    medians.forEach((row: number, index: number) => {
        const side = index % 2 === 0 ? -1 : 1;

        if (!isBlocked(row, side)) {
            const trees = createTree(models);

            trees.position.set(side * SCENERY_OFFSET, 0, 0);
            attach(row, trees);
        }

        if (!isBlocked(row, -side)) {
            const bush = createTree(models);

            bush.scale.multiplyScalar(0.55);
            bush.position.set(-side * SCENERY_OFFSET, 0, 0);

            attach(row, bush);
        }
    });

    const red = models.obstacle1.clone(true);

    red.scale.multiplyScalar(0.65);
    red.position.set(-BUILDING_OFFSET, 0, 0);
    attach(redRow, red);

    const gray = models.obstacle2.clone(true);

    gray.scale.multiplyScalar(0.65);
    gray.position.set(BUILDING_OFFSET, 0, 0);
    attach(grayRow, gray);

    const parkedLeft = models.airplane.clone(true);

    parkedLeft.scale.multiplyScalar(0.75);
    parkedLeft.rotation.y = Math.PI / 2;
    parkedLeft.position.set(SCENERY_OFFSET, 0, 0);
    attach(0, parkedLeft);

    const parkedRight = models.airplane.clone(true);

    parkedRight.scale.multiplyScalar(0.75);
    parkedRight.rotation.y = -Math.PI / 2;
    parkedRight.position.set(-SCENERY_OFFSET, 0, 0);
    attach(rows - 1, parkedRight);

    if (towerRow !== null) {
        const tower = createTower();

        tower.position.set(BUILDING_OFFSET, 0, 0);
        attach(towerRow, tower);
    }

    const startSock = createWindsock();

    startSock.position.set(-SCENERY_OFFSET, 0, 0);
    attach(0, startSock);

    const goalSock = createWindsock();

    goalSock.position.set(SCENERY_OFFSET, 0, 0);
    attach(rows - 1, goalSock);
}

export function buildWorld(models: ModelSet, level: Level): WorldView {
    const rows = resolveRows(level);
    const group = new THREE.Group();
    const rowGroups = new Map<number, THREE.Group>();
    const lanes = new Map<number, LevelLane>();

    for (const lane of level.lanes) {
        if (lane.row > 0 && lane.row < rows - 1) {
            lanes.set(lane.row, lane);
        }
    }

    function getRowGroup(row: number): THREE.Group {
        let rowGroup = rowGroups.get(row);

        if (!rowGroup) {
            rowGroup = new THREE.Group();
            rowGroup.position.z = -row;
            group.add(rowGroup);
            rowGroups.set(row, rowGroup);
        }

        return rowGroup;
    }

    const backdropPattern: Array<LevelLane | undefined> = [];

    for (let row = 1; row < rows - 1; row += 1) {
        backdropPattern.push(lanes.get(row));
    }

    if (backdropPattern.length === 0) {
        backdropPattern.push(undefined);
    }

    const groundDepth = rows + 24 + BACKDROP_ROWS * 2;
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(RENDER_WIDTH + 32, groundDepth),
        new THREE.MeshLambertMaterial({ color: GRASS_COLOR }),
    );

    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -(rows - 1) / 2);
    ground.receiveShadow = true;

    group.add(ground);

    // Crossy-Road-style dark tint just past the invisible walls. The playable
    // rectangle stays clear so only out-of-bounds ground and scenery darken.
    const groundHalfWidth = (RENDER_WIDTH + 32) / 2;
    const groundMinZ = ground.position.z - groundDepth / 2;
    const groundMaxZ = ground.position.z + groundDepth / 2;
    const playMinX = PLAYER_MIN_X - PLAYER_HALF_WIDTH;
    const playMaxX = PLAYER_MAX_X + PLAYER_HALF_WIDTH;
    const playMinZ = -(rows - 1) - PLAYER_HALF_WIDTH;
    const playMaxZ = PLAYER_HALF_WIDTH;

    addOutsideTint(group, -groundHalfWidth, playMinX, groundMinZ, groundMaxZ);
    addOutsideTint(group, playMaxX, groundHalfWidth, groundMinZ, groundMaxZ);
    addOutsideTint(group, playMinX, playMaxX, playMaxZ, groundMaxZ);
    addOutsideTint(group, playMinX, playMaxX, groundMinZ, playMinZ);

    const trafficBuckets = new Map<string, TrafficBucket>();

    function addBackdropRow(row: number): void {
        const lane = createBackdropLane(backdropPattern, row);
        const rowGroup = getRowGroup(row);
        const floor = createLaneFloor(models, lane, row, rows);

        setShadowFlags(floor, false, true);
        rowGroup.add(floor);

        if (lane) {
            if (isBackdropTrafficRow(row)) {
                queueLaneObstacles(lane, trafficBuckets, false);
            }

            return;
        }

        // Keep the airport looking continuous past the playable rows.
        const side = row % 2 === 0 ? -1 : 1;
        const trees = createTree(models);

        trees.position.set(side * SCENERY_OFFSET, 0, 0);
        tintStaticObject(trees);
        setShadowFlags(trees, false, true);
        rowGroup.add(trees);
    }

    for (let row = -BACKDROP_ROWS; row < 0; row += 1) {
        addBackdropRow(row);
    }

    for (let row = 0; row < rows; row += 1) {
        const rowGroup = getRowGroup(row);
        const floor = createLaneFloor(models, lanes.get(row), row, rows);

        setShadowFlags(floor, false, true);
        rowGroup.add(floor);
    }

    for (let row = rows; row < rows + BACKDROP_ROWS; row += 1) {
        addBackdropRow(row);
    }

    const sceneryGroup = new THREE.Group();
    const sceneryRows = new Map<number, THREE.Group>();

    function getSceneryRowGroup(row: number): THREE.Group {
        let rowGroup = sceneryRows.get(row);

        if (!rowGroup) {
            rowGroup = new THREE.Group();
            rowGroup.position.z = -row;
            sceneryGroup.add(rowGroup);
            sceneryRows.set(row, rowGroup);
        }

        return rowGroup;
    }

    addScenery(models, rows, lanes, getSceneryRowGroup);

    const scenerySeed = level.seed ?? level.game_id ?? level.airport?.icao;

    addSideScenery(models, rows, scenerySeed, getSceneryRowGroup);
    addEdgeScenery(models, rows, scenerySeed, getSceneryRowGroup);

    const blockers: BlockerView[] = [];

    for (const lane of lanes.values()) {
        if (lane.type === "safe") {
            for (const blocker of lane.blockers ?? []) {
                const mesh = createStaticObstacle(models, blocker.kind, blocker.w * WORLD_SCALE);

                mesh.position.set((blocker.x + blocker.w / 2) * WORLD_SCALE, 0, 0);

                getSceneryRowGroup(lane.row).add(mesh);

                blockers.push({
                    row: lane.row,
                    x: blocker.x,
                    width: blocker.w,
                    mesh,
                });
            }

            continue;
        }

        queueLaneObstacles(lane, trafficBuckets, true);
    }

    const mergedScenery = mergeModelByMaterial(sceneryGroup);

    if (mergedScenery) {
        mergedScenery.traverse((child: THREE.Object3D) => {
            if (!(child instanceof THREE.Mesh)) {
                return;
            }

            const basic = child.material instanceof THREE.MeshBasicMaterial;

            child.castShadow = !basic;
            child.receiveShadow = !basic;
        });

        group.add(mergedScenery);
    } else {
        group.add(sceneryGroup);
    }

    const trafficGroup = new THREE.Group();

    group.add(trafficGroup);

    const obstacles = buildTrafficInstances(models, trafficBuckets, trafficGroup);

    return {
        group,
        rows,
        obstacles,
        blockers,
        rowGroups,
    };
}

export function moveObstacles(world: WorldView, delta: number, wrapHalfWidth: number): void {
    const minX = -wrapHalfWidth / WORLD_SCALE;
    const maxX = wrapHalfWidth / WORLD_SCALE;
    const touched = new Set<THREE.InstancedMesh>();
    // Level speeds are player cells per second; obstacle x is in level units.
    const serverStep = delta / WORLD_SCALE;

    for (const obstacle of world.obstacles) {
        obstacle.x += obstacle.direction * obstacle.speed * serverStep;

        if (obstacle.x > maxX) {
            obstacle.x = minX - obstacle.width;
        }

        if (obstacle.x + obstacle.width < minX) {
            obstacle.x = maxX;
        }

        writeObstacleMatrix(obstacle);

        for (const part of obstacle.target.parts) {
            touched.add(part);
        }
    }

    for (const part of touched) {
        part.instanceMatrix.needsUpdate = true;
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

export function blockedByStatic(world: WorldView, row: number, x: number): boolean {
    for (const blocker of world.blockers) {
        if (blocker.row !== row) {
            continue;
        }

        if (x + PLAYER_HALF_WIDTH >= blocker.x && x - PLAYER_HALF_WIDTH <= blocker.x + blocker.width) {
            return true;
        }
    }

    return false;
}

export function toServerX(x: number): number {
    return x / WORLD_SCALE;
}
