import * as THREE from "three";

const DAY_LENGTH = 120;
const START_TIME = 0.35;
const SKY_TILT = THREE.MathUtils.degToRad(55);
const SKY_YAW = THREE.MathUtils.degToRad(20);
const SKY_RADIUS = 150;
const SHADOW_EXTENT = 24;
const LIGHT_DISTANCE = 40;

interface PaletteSpec {
    key: number;
    hemiSky: number;
    hemiGround: number;
    zenith: number;
    horizon: number;
    fog: number;
    keyIntensity: number;
    hemiIntensity: number;
}

interface Palette {
    key: THREE.Color;
    hemiSky: THREE.Color;
    hemiGround: THREE.Color;
    zenith: THREE.Color;
    horizon: THREE.Color;
    fog: THREE.Color;
    keyIntensity: number;
    hemiIntensity: number;
}

const DAY: PaletteSpec = {
    key: 0xfff1d2,
    hemiSky: 0xcfe4f4,
    hemiGround: 0x6f8a63,
    zenith: 0x3f7fc4,
    horizon: 0xcfe4f4,
    fog: 0xcfe4f4,
    keyIntensity: 1.35,
    hemiIntensity: 0.7,
};

const DUSK: PaletteSpec = {
    key: 0xff9d5c,
    hemiSky: 0xe8b090,
    hemiGround: 0x5b5547,
    zenith: 0x33507f,
    horizon: 0xf6a96b,
    fog: 0xe9a77e,
    keyIntensity: 1.2,
    hemiIntensity: 0.7,
};

const NIGHT: PaletteSpec = {
    key: 0xb8ccf4,
    hemiSky: 0x4c638c,
    hemiGround: 0x2a3326,
    zenith: 0x0a1430,
    horizon: 0x1d2d4a,
    fog: 0x18243c,
    keyIntensity: 0.55,
    hemiIntensity: 0.65,
};

function toPalette(spec: PaletteSpec): Palette {
    return {
        key: new THREE.Color(spec.key),
        hemiSky: new THREE.Color(spec.hemiSky),
        hemiGround: new THREE.Color(spec.hemiGround),
        zenith: new THREE.Color(spec.zenith),
        horizon: new THREE.Color(spec.horizon),
        fog: new THREE.Color(spec.fog),
        keyIntensity: spec.keyIntensity,
        hemiIntensity: spec.hemiIntensity,
    };
}

function mixPalette(target: Palette, a: Palette, b: Palette, amount: number): void {
    target.key.lerpColors(a.key, b.key, amount);
    target.hemiSky.lerpColors(a.hemiSky, b.hemiSky, amount);
    target.hemiGround.lerpColors(a.hemiGround, b.hemiGround, amount);
    target.zenith.lerpColors(a.zenith, b.zenith, amount);
    target.horizon.lerpColors(a.horizon, b.horizon, amount);
    target.fog.lerpColors(a.fog, b.fog, amount);
    target.keyIntensity = THREE.MathUtils.lerp(a.keyIntensity, b.keyIntensity, amount);
    target.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, amount);
}

const DAY_PALETTE = toPalette(DAY);
const DUSK_PALETTE = toPalette(DUSK);
const NIGHT_PALETTE = toPalette(NIGHT);

const SUN_LOW = new THREE.Color(0xffb066);
const SUN_HIGH = new THREE.Color(0xfff3d6);
const MOON = new THREE.Color(0xdfe8ff);

const skyVertexShader = /* glsl */ `
    varying vec3 vDirection;

    void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const skyFragmentShader = /* glsl */ `
    uniform vec3 uSunDirection;
    uniform vec3 uMoonDirection;
    uniform vec3 uSunColor;
    uniform vec3 uMoonColor;
    uniform vec3 uZenithColor;
    uniform vec3 uHorizonColor;
    uniform float uStars;
    uniform float uTime;

    varying vec3 vDirection;

    float hash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
    }

    void main() {
        vec3 direction = normalize(vDirection);
        float skyHeight = clamp(direction.y, 0.0, 1.0);
        vec3 color = mix(uHorizonColor, uZenithColor, pow(skyHeight, 0.4));

        float belowHorizon = 1.0 - smoothstep(-0.1, 0.0, direction.y);
        color = mix(color, uHorizonColor * 0.88, belowHorizon);

        float horizonFade = smoothstep(-0.03, 0.02, direction.y);
        float sunGlow = smoothstep(-0.2, 0.0, uSunDirection.y);
        float moonGlow = smoothstep(-0.2, 0.0, uMoonDirection.y);

        float sun = max(dot(direction, uSunDirection), 0.0);
        float sunDisc = smoothstep(0.9994, 0.9997, sun);
        color += uSunColor * (sunDisc * 1.5 + pow(sun, 32.0) * 0.22 * sunGlow) * horizonFade;

        float moon = max(dot(direction, uMoonDirection), 0.0);
        float moonDisc = smoothstep(0.9996, 0.9998, moon);
        color += uMoonColor * (moonDisc * 1.3 + pow(moon, 64.0) * 0.18 * moonGlow) * horizonFade;

        vec3 starCell = floor(direction * 220.0);
        float starHash = hash(starCell);
        float star = step(0.9975, starHash);
        star *= smoothstep(0.0, 0.15, direction.y);
        star *= 0.7 + 0.3 * sin(uTime * 3.0 + starHash * 30.0);
        color += vec3(star) * uStars;

        gl_FragColor = vec4(color, 1.0);

        #include <colorspace_fragment>
    }
`;

export interface Lighting {
    update: (delta: number, camera: THREE.Camera, focus: THREE.Vector3) => void;
    reset: () => void;
}

export function createLighting(scene: THREE.Scene): Lighting {
    const sunDirection = new THREE.Vector3();
    const moonDirection = new THREE.Vector3();
    const keyDirection = new THREE.Vector3();
    const sunColor = new THREE.Color();

    const uniforms = {
        uSunDirection: { value: sunDirection },
        uMoonDirection: { value: moonDirection },
        uSunColor: { value: sunColor },
        uMoonColor: { value: MOON },
        uZenithColor: { value: new THREE.Color() },
        uHorizonColor: { value: new THREE.Color() },
        uStars: { value: 0 },
        uTime: { value: 0 },
    };

    const sky = new THREE.Mesh(
        new THREE.SphereGeometry(SKY_RADIUS, 32, 16),
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader: skyVertexShader,
            fragmentShader: skyFragmentShader,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
        }),
    );

    sky.frustumCulled = false;
    sky.renderOrder = -1;
    scene.add(sky);

    const key = new THREE.DirectionalLight(0xffffff, 1);

    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.03;

    const shadowCamera = key.shadow.camera;

    shadowCamera.left = -SHADOW_EXTENT;
    shadowCamera.right = SHADOW_EXTENT;
    shadowCamera.top = SHADOW_EXTENT;
    shadowCamera.bottom = -SHADOW_EXTENT;
    shadowCamera.near = 1;
    shadowCamera.far = LIGHT_DISTANCE * 2.5;
    shadowCamera.updateProjectionMatrix();

    scene.add(key);
    scene.add(key.target);

    const hemisphere = new THREE.HemisphereLight(0xffffff, 0x444444, 1);

    scene.add(hemisphere);

    const palette = toPalette(DAY);

    let timeOfDay = START_TIME;
    let elapsed = 0;

    function updateSun(): void {
        const angle = (timeOfDay - 0.25) * Math.PI * 2;
        const arc = Math.sin(angle);
        const x = -Math.sin(SKY_TILT) * arc;
        const z = Math.cos(angle);
        const cosYaw = Math.cos(SKY_YAW);
        const sinYaw = Math.sin(SKY_YAW);

        sunDirection.set(x * cosYaw + z * sinYaw, Math.cos(SKY_TILT) * arc, z * cosYaw - x * sinYaw).normalize();
        moonDirection.copy(sunDirection).negate();
    }

    function updatePalette(): void {
        const elevation = sunDirection.y;

        if (elevation >= 0) {
            mixPalette(palette, DUSK_PALETTE, DAY_PALETTE, THREE.MathUtils.smoothstep(elevation, 0, 0.3));
        } else {
            mixPalette(palette, DUSK_PALETTE, NIGHT_PALETTE, THREE.MathUtils.smoothstep(-elevation, 0, 0.08));
        }

        key.color.copy(palette.key);
        key.intensity = palette.keyIntensity * THREE.MathUtils.smoothstep(Math.abs(elevation), 0, 0.02);
        hemisphere.color.copy(palette.hemiSky);
        hemisphere.groundColor.copy(palette.hemiGround);
        hemisphere.intensity = palette.hemiIntensity;

        sunColor.copy(SUN_LOW).lerp(SUN_HIGH, THREE.MathUtils.smoothstep(elevation, 0.02, 0.35));

        uniforms.uZenithColor.value.copy(palette.zenith);
        uniforms.uHorizonColor.value.copy(palette.horizon);
        uniforms.uStars.value = 1 - THREE.MathUtils.smoothstep(elevation, -0.18, 0);

        if (scene.fog) scene.fog.color.copy(palette.fog);
        if (scene.background instanceof THREE.Color) scene.background.copy(palette.horizon);
    }

    function update(delta: number, camera: THREE.Camera, focus: THREE.Vector3): void {
        timeOfDay = (timeOfDay + delta / DAY_LENGTH) % 1;
        elapsed += delta;

        updateSun();
        updatePalette();

        keyDirection.copy(sunDirection.y >= 0 ? sunDirection : moonDirection);
        key.position.copy(focus).addScaledVector(keyDirection, LIGHT_DISTANCE);
        key.target.position.copy(focus);

        sky.position.copy(camera.position);
        uniforms.uTime.value = elapsed;
    }

    function reset(): void {
        timeOfDay = START_TIME;
        elapsed = 0;
    }

    updateSun();
    updatePalette();

    return { update, reset };
}
