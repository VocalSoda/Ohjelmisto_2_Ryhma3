import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface ModelSet {
    airplane: THREE.Group;
    airship: THREE.Group;
    roadTile: THREE.Group;
    roadTileEmpty: THREE.Group;
    singleTree: THREE.Group;
    sideTrees: THREE.Group;
    obstacle1: THREE.Group;
    obstacle2: THREE.Group;
}

interface ModelTransform {
    rotationX: number;
    rotationY: number;
    width: number;
    depth: number;
}

function prepareModel(source: THREE.Group, transform: ModelTransform): THREE.Group {
    source.rotation.set(transform.rotationX, transform.rotationY, 0);
    source.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(source);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    source.position.x -= center.x;
    source.position.z -= center.z;
    source.position.y -= box.min.y;

    const wrapper = new THREE.Group();

    wrapper.add(source);

    wrapper.scale.setScalar(
        Math.min(transform.width / size.x, transform.depth / size.z)
    );

    return wrapper;
}

function prepareRoadTile(source: THREE.Group): THREE.Group {
    const removals: THREE.Mesh[] = [];

    source.traverse((child: THREE.Object3D) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        if (child.name === "group_0_14541540" || child.name === "Cube") {
            removals.push(child);
        }
    });

    removals.forEach((mesh: THREE.Mesh) => mesh.removeFromParent());

    return prepareModel(source, {
        rotationX: -Math.PI / 2,
        rotationY: 0,
        width: 1.77,
        depth: 1,
    });
}

function addGroundShadow(group: THREE.Group): THREE.Group {
    const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
    const worldWidth = Math.max(size.x, size.z);
    const radius = (worldWidth / 2) / group.scale.x;

    const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 24),
        new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
        }),
    );

    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02 / group.scale.y;
    group.add(shadow);

    return group;
}

function addShadow(group: THREE.Group, width: number, depth: number): void {
    const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(width, depth),
        new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.18,
            depthWrite: false,
        }),
    );

    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    group.add(shadow);
}

interface VehicleColors {
    body: number;
    accent: number;
}

function addWheels(group: THREE.Group, length: number, depth: number, radius: number): void {
    const geometry = new THREE.CylinderGeometry(radius, radius, 0.16, 10);
    
    geometry.rotateX(Math.PI / 2);

    const material = new THREE.MeshLambertMaterial({ color: 0x1d1f22 });
    const axle = Math.max(length / 2 - Math.min(0.45, length * 0.22), radius * 2);

    for (const x of [-axle, axle]) {
        for (const side of [-1, 1]) {
            const wheel = new THREE.Mesh(geometry, material);
    
            wheel.position.set(x, radius, side * depth * 0.42);
            group.add(wheel);
        }
    }
}

function createCar(length: number, colors: VehicleColors): THREE.Group {
    const group = new THREE.Group();
    const depth = 0.68;

    const body = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.34, depth),
        new THREE.MeshLambertMaterial({ color: colors.body }),
    );
    
    body.position.y = 0.28;
    group.add(body);

    const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(length * 0.52, 0.8), 0.28, depth * 0.82),
        new THREE.MeshLambertMaterial({ color: colors.accent }),
    );
    
    cabin.position.set(-length * 0.06, 0.59, 0);
    group.add(cabin);

    addWheels(group, length, depth, 0.12);
    addShadow(group, length * 1.05, depth * 1.3);

    return group;
}

function createBus(length: number, colors: VehicleColors): THREE.Group {
    const group = new THREE.Group();
    const depth = 0.76;

    const body = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.56, depth),
        new THREE.MeshLambertMaterial({ color: colors.body }),
    );
    
    body.position.y = 0.45;
    group.add(body);

    const windows = new THREE.Mesh(
        new THREE.BoxGeometry(length * 0.84, 0.2, depth + 0.02),
        new THREE.MeshLambertMaterial({ color: 0x26323c }),
    );
    
    windows.position.set(-length * 0.02, 0.58, 0);
    group.add(windows);

    const roof = new THREE.Mesh(
        new THREE.BoxGeometry(length * 0.92, 0.08, depth * 0.9),
        new THREE.MeshLambertMaterial({ color: colors.accent }),
    );
    
    roof.position.y = 0.77;
    group.add(roof);

    addWheels(group, length, depth, 0.16);
    addShadow(group, length * 1.03, depth * 1.25);

    return group;
}

function cloneScaled(model: THREE.Group, length: number): THREE.Group {
    const mesh = model.clone(true);

    mesh.scale.multiplyScalar(length);

    return mesh;
}

export function createTraffic(models: ModelSet, type: string, length: number): THREE.Group {
    if (type === "runway") return cloneScaled(models.airship, length);

    const colors: VehicleColors = type === "service"
        ? { body: 0xe8a33a, accent: 0x2f3a45 }
        : { body: 0xe8ecef, accent: 0x2f3a45 };

    if (length >= 2.2) return createBus(length, colors);

    return createCar(length, colors);
}

export function createStaticObstacle(models: ModelSet, kind: string, width: number): THREE.Group {
    const isTree = kind === "tree";
    const model = isTree
        ? models.singleTree
        : kind === "building2"
            ? models.obstacle2
            : models.obstacle1;
    // Match the prepared model width so buildings fill the tiles they occupy.
    const baseWidth = isTree ? 1.2 : 2;
    const mesh = model.clone(true);

    mesh.scale.multiplyScalar(width / baseWidth);

    if (isTree) {
        // Soft circular blob shadow, matching the player plane.
        const shadowRadius = (width / 2) / mesh.scale.x;
        const shadow = new THREE.Mesh(
            new THREE.CircleGeometry(shadowRadius, 24),
            new THREE.MeshBasicMaterial({
                color: 0x000000,
                transparent: true,
                opacity: 0.2,
                depthWrite: false,
            }),
        );

        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.02 / mesh.scale.y;
        mesh.add(shadow);
    }

    return mesh;
}

export async function loadModels(): Promise<ModelSet> {
    const loader = new GLTFLoader();

    const [airplane, airship, roadTile, roadTileEmpty, singleTree, sideTrees, obstacle1, obstacle2] = await Promise.all([
        loader.loadAsync("/models/airplane.glb"),
        loader.loadAsync("/models/arship_obst.glb"),
        loader.loadAsync("/models/road_tile.glb"),
        loader.loadAsync("/models/road_tile_empty.glb"),
        loader.loadAsync("/models/sngle_tree.glb"),
        loader.loadAsync("/models/side_trees.glb"),
        loader.loadAsync("/models/obstacle_1.glb"),
        loader.loadAsync("/models/obstacle_2.glb"),
    ]);

    return {
        airplane: prepareModel(airplane.scene, {
            rotationX: 0,
            rotationY: -Math.PI / 2,
            width: 1,
            depth: 1,
        }),

        airship: prepareModel(airship.scene, {
            rotationX: 0,
            rotationY: Math.PI / 2,
            width: 1.5,
            depth: 1,
        }),
        
        roadTile: prepareRoadTile(roadTile.scene),

        roadTileEmpty: prepareRoadTile(roadTileEmpty.scene),

        singleTree: prepareModel(singleTree.scene, {
            rotationX: 0,
            rotationY: 0,
            width: 1.2,
            depth: 1.2,
        }),
        
        sideTrees: prepareModel(sideTrees.scene, {
            rotationX: 0,
            rotationY: Math.PI / 2,
            width: 3,
            depth: 6.5,
        }),
        
        obstacle1: addGroundShadow(prepareModel(obstacle1.scene, {
            rotationX: 0,
            rotationY: 0,
            width: 2,
            depth: 2,
        })),

        obstacle2: addGroundShadow(prepareModel(obstacle2.scene, {
            rotationX: 0,
            rotationY: 0,
            width: 2,
            depth: 2,
        })),
    };
}
