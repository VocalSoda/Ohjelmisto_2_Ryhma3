import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface ModelSet {
    airplane: THREE.Group;
    roadTile: THREE.Group;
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
    const borders: THREE.Mesh[] = [];

    source.traverse((child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh && child.name === "group_0_14541540") {
            borders.push(child);
        }
    });

    borders.forEach((border: THREE.Mesh) => border.removeFromParent());

    return prepareModel(source, {
        rotationX: -Math.PI / 2,
        rotationY: 0,
        width: 1.77,
        depth: 1,
    });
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

function createAirliner(length: number): THREE.Group {
    const group = new THREE.Group();
    
    const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0xf2f4f6 });
    const accentMaterial = new THREE.MeshLambertMaterial({ color: 0x1b6ca8 });
    const glassMaterial = new THREE.MeshLambertMaterial({ color: 0x26323c });
    
    const radius = 0.24;

    const fuselage = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, length, 14),
        bodyMaterial,
    );
    
    fuselage.rotation.z = Math.PI / 2;
    fuselage.position.y = 0.44;
    
    group.add(fuselage);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), bodyMaterial);
    
    nose.position.set(length / 2, 0.44, 0);
    group.add(nose);

    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.24), glassMaterial);
    
    cockpit.position.set(length / 2 - 0.18, 0.56, 0);
    group.add(cockpit);

    const wing = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(length * 0.24, 0.9), 0.06, 1.5),
        bodyMaterial,
    );
    
    wing.position.set(-length * 0.06, 0.38, 0);
    group.add(wing);

    const stabilizer = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.65), bodyMaterial);
    
    stabilizer.position.set(-length / 2 + 0.16, 0.42, 0);
    group.add(stabilizer);

    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.08), accentMaterial);
    
    fin.position.set(-length / 2 + 0.2, 0.68, 0);
    group.add(fin);

    for (const side of [-1, 1]) {
        const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.18), accentMaterial);
    
        engine.position.set(-length * 0.02, 0.3, side * 0.5);
        group.add(engine);
    }

    addWheels(group, length, 0.5, 0.1);
    addShadow(group, length * 1.06, 1.5);

    return group;
}

export function createTraffic(type: string, length: number): THREE.Group {
    if (type === "runway") return createAirliner(length);

    const colors: VehicleColors = type === "service"
        ? { body: 0xe8a33a, accent: 0x2f3a45 }
        : { body: 0xe8ecef, accent: 0x2f3a45 };

    if (length >= 2.2) return createBus(length, colors);

    return createCar(length, colors);
}

export async function loadModels(): Promise<ModelSet> {
    const loader = new GLTFLoader();

    const [airplane, roadTile, sideTrees, obstacle1, obstacle2] = await Promise.all([
        loader.loadAsync("/models/airplane.glb"),
        loader.loadAsync("/models/road_tile.glb"),
        loader.loadAsync("/models/side_trees.glb"),
        loader.loadAsync("/models/obstacle_1.glb"),
        loader.loadAsync("/models/obstacle_2.glb"),
    ]);

    return {
        airplane: prepareModel(airplane.scene, {
            rotationX: 0,
            rotationY: -Math.PI / 2,
            width: 1.3,
            depth: 1.3,
        }),
        
        roadTile: prepareRoadTile(roadTile.scene),
        
        sideTrees: prepareModel(sideTrees.scene, {
            rotationX: 0,
            rotationY: Math.PI / 2,
            width: 3,
            depth: 6.5,
        }),
        
        obstacle1: prepareModel(obstacle1.scene, {
            rotationX: 0,
            rotationY: 0,
            width: 3,
            depth: 3,
        }),

        obstacle2: prepareModel(obstacle2.scene, {
            rotationX: 0,
            rotationY: 0,
            width: 3,
            depth: 3,
        }),
    };
}
