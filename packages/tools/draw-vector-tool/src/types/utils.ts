import * as THREE from "three";

export function newDimensionHTMLMark() {
    const mark = document.createElement("div");
    mark.style.backgroundColor = "blue";
    mark.style.color = "white";
    mark.style.padding = "6px";
    mark.style.borderRadius = "6px";
    mark.style.boxShadow = "0px 4px 6px rgba(0, 0, 0, 0.6)"; // Add box shadow effect
    mark.style.zIndex = "-10";

    return mark;
}

export function newEndPointHTML(
    option: {
        color?: string;
        size?: string;
        border?: string;
        background?: string;
    } = {},
): HTMLDivElement {
    const {
        color = "white",
        size = "4px",
        border = "2px solid blue",
        background = "white",
    } = option;

    const mark = document.createElement("div");
    mark.style.backgroundColor = background;
    mark.style.color = color;
    mark.style.height = size;
    mark.style.width = size;
    mark.style.borderRadius = "50%";
    mark.style.border = border;
    mark.style.zIndex = "-20";

    return mark;
}

export function newChevronHTML(
    option: {
        color?: string;
        size?: string;
        border?: string;
        background?: string;
        direction?: "up" | "down" | "left" | "right";
    } = {},
): HTMLDivElement {
    const {
        color = "blue",
        size = "10px",
        border = "2px solid blue",
        background = "transparent",
        direction = "right",
    } = option;

    const chevron = document.createElement("div");

    // Base styling
    chevron.style.width = "0";
    chevron.style.height = "0";
    chevron.style.borderStyle = "solid";
    chevron.style.background = background;
    chevron.style.zIndex = "-20";

    // Compute triangle borders depending on direction
    switch (direction) {
        case "up":
            chevron.style.borderWidth = `0 calc(${size} / 2) ${size} calc(${size} / 2)`;
            chevron.style.borderColor = `transparent transparent ${color} transparent`;
            break;
        case "down":
            chevron.style.borderWidth = `${size} calc(${size} / 2) 0 calc(${size} / 2)`;
            chevron.style.borderColor = `${color} transparent transparent transparent`;
            break;
        case "left":
            chevron.style.borderWidth = `calc(${size} / 2) ${size} calc(${size} / 2) 0`;
            chevron.style.borderColor = `transparent ${color} transparent transparent`;
            break;
        case "right":
        default:
            chevron.style.borderWidth = `calc(${size} / 2) 0 calc(${size} / 2) ${size}`;
            chevron.style.borderColor = `transparent transparent transparent ${color}`;
            break;
    }

    return chevron;
}

export function newPoint(
    option: {
        color?: string;
        size?: number;
    } = {},
): THREE.Sprite {
    const {
        color = "#0000FF",
        size = 0.08
    } = option;

    const spriteMaterial = new THREE.SpriteMaterial({
        color: color,
        depthTest: true,   // le point se cache derrière les objets
        depthWrite: false  // n'écrit pas dans le buffer de profondeur
    });

    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.scale.set(size, size, size); // taille dans la scène

    return sprite;
}

export function newFilledPoint(
    option: {
        color?: string,
        size?: number
    } = {}
): THREE.Sprite {
    const {
        color = "#ff0000",
        size = 3
    } = option;

    const tex = makeCanvasTexture((ctx, size) => {
        const cx = size / 2;
        const cy = size / 2;
        const r = 3;//size * 0.35;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
    });

    const material = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: true,   // le point se cache derrière les objets
        depthWrite: false  // n'écrit pas dans le buffer de profondeur
    });
    const sprite = new THREE.Sprite(material);
    // taille en unités monde - on la contrôle dynamiquement pour rester en pixels (voir helper)
    sprite.userData.pixelSize = size;
    //sprite.center = new THREE.Vector2()

    return sprite;
}

export function newRingPoint(
    option: {
        color?: string,
        strokeWidth?: number,
        size?: number
    } = {}
): THREE.Sprite {
    const {
        color = "#00ff00",
        strokeWidth = 6,
        size = 20
    } = option;

    const tex = makeCanvasTexture((ctx, size) => {
        const cx = size / 2;
        const cy = size / 2;
        const r = size * 0.35;
        ctx.clearRect(0, 0, size, size);
        ctx.strokeStyle = color;
        ctx.lineWidth = strokeWidth;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
    });

    const material = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: true,
        depthWrite: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.userData.pixelSize = size;

    return sprite;
}

export function newChevron(
    option: {
        color?: string,
        lineWidth?: number,
        size?: number
    } = {}
): THREE.Sprite {
    const {
        color = "#3399ff",
        lineWidth = 18,
        size = 26
    } = option;
    const tex = makeCanvasTexture((ctx, size) => {
        const cx = size / 2;
        const cy = size / 2;
        ctx.clearRect(0, 0, size, size);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Dessine un chevron vertical orienté vers le haut (deux segments formant un V inversé)
        const offset = size * 0.18;
        ctx.beginPath();
        ctx.moveTo(cx - offset, cy + offset * 0.6);
        ctx.lineTo(cx, cy - offset * 0.6);
        ctx.lineTo(cx + offset, cy + offset * 0.6);
        ctx.stroke();
    });

    const material = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: true,
        depthWrite: false
    });

    const sprite = new THREE.Sprite(material);
    sprite.userData.pixelSize = size;
    // On pourra tourner le chevron : sprite.material.rotation = angle;

    return sprite;
}

export function round(value: number, decimals: number = 0): number {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
}

function makeCanvasTexture(drawFn: (ctx: CanvasRenderingContext2D, size: number) => void, size = 128) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");

    if (!ctx) return undefined;

    // clear
    ctx.clearRect(0, 0, size, size);
    // user draw
    drawFn(ctx, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    return tex;
}