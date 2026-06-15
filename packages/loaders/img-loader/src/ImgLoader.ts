import { ILoader } from "@treegram/viewer-core";
import * as THREE from "three";

// ThatOpen / IFC.js
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

interface ImgLoaderOptions {
    format?: "A0" | "A1" | "A2" | "A3" | "A4";
    scale?: "1:1" | "1:50" | "1:100" | "1:200" | "1:250" | "1:500";
    definedScale?: number;
    origin?: THREE.Vector2;
    direction?: THREE.Vector2;
    altimetry?: number;
    orientation?: "PORTRAIT" | "LANDSCAPE";
    transparent?: boolean;
    opacity?: number;
}

export class ImgLoader implements ILoader<ImgLoaderOptions> {
    /** {@link Disposable.onDisposed} */
    readonly onDisposed = new OBC.Event<string>();

    readonly supportedFile = ".png";

    private activeWorld: OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
    >;

    private plane: THREE.Mesh | null = null;
    private dpi: number = 150; // DPI fixé à la conversion du PDF vers IMG
    private inchToMeter = 0.0254; // Représentation d'une pouce en mètre
    private widthPrint: number = 0;
    private heightPrint: number = 0;

    constructor(components: OBC.Components, activeWorld: OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>) {
        // Setup composants ThatOpen
        this.activeWorld = activeWorld;
    }

    canLoad(file: File | string | URL): boolean {
        if (typeof file === "string") return file.endsWith(this.supportedFile);
        if (file instanceof URL) return file.pathname.endsWith(this.supportedFile);
        return file.name.endsWith(this.supportedFile);
    }

    async load(file: File | string | URL, coordinate: boolean, name: string, jwtToken?: string, options?: ImgLoaderOptions): Promise<void> {
        let buffer: ArrayBuffer;
        if (typeof file === "string" || file instanceof URL) {
            // Crée une URL à partir de la chaîne si nécessaire
            const url = typeof file === "string" ? new URL(file) : file;

            // Ajoute le header Authorization si un token est fourni
            const headers: HeadersInit = {};
            if (jwtToken) {
                headers["Authorization"] = `Bearer ${jwtToken}`;
            }

            const response = await fetch(url, { headers });

            if (!response.ok) {
                throw new Error(`Error while loading file: ${response.statusText}`);
            }

            buffer = await response.arrayBuffer();
        } else {
            // Charger depuis un File local
            buffer = await file.arrayBuffer();
        }

        const blob = new Blob([buffer], { type: "image/png" });
        const bitmap = await createImageBitmap(blob);

        const texture = new THREE.Texture(bitmap);
        texture.needsUpdate = true;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.activeWorld.renderer!.three.capabilities.getMaxAnisotropy(); // encore plus net
        texture.minFilter = THREE.LinearMipMapLinearFilter;
        texture.magFilter = THREE.LinearFilter;

        this.widthPrint = bitmap.width * this.inchToMeter / this.dpi * 100;
        this.heightPrint = bitmap.height * this.inchToMeter / this.dpi * 100;

        let width = this.widthPrint;
        let height = this.heightPrint;
        if (options?.format) {
            const { width: _width, height: _height } = this.getFormatSize(options.format, options.orientation ?? "LANDSCAPE", options.scale ?? "1:100");
            width = _width;
            height = _height;
        }
        else if (options?.definedScale) {
            width = this.widthPrint * options.definedScale;
            height = this.heightPrint * options.definedScale;
        }

        const geometry = new THREE.PlaneGeometry(width, height);
        const material = new THREE.MeshBasicMaterial({
            map: texture,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: 1, // plus la valeur est grande, plus c'est "repoussé"
            polygonOffsetUnits: 1,

            transparent: options?.transparent ?? false,
            opacity: options?.opacity ?? 1 // n'est appliqué que si la transparence = true
        });

        const plane = new THREE.Mesh(geometry, material);
        plane.name = name;

        // Rotation pour le placer à plat (comme un plan XY)
        plane.rotation.x = Math.PI / 2;

        // Positionner selon altimetry
        plane.position.y = options?.altimetry ?? 0;

        // Calculer la rotation selon la direction
        const direction = options?.direction ?? new THREE.Vector2(1, 0);
        const dir = direction.clone().normalize();
        const angle = Math.atan2(dir.y, dir.x); // orientation dans le plan XY
        plane.rotation.z = -angle; // rotation autour de Z car le plan est déjà à plat

        // Positionner selon origin
        const origin = options?.origin ?? new THREE.Vector2(0, 0);
        plane.position.x = origin.x;
        plane.position.z = -origin.y;

        this.activeWorld.meshes.add(plane);
        this.activeWorld.scene.three.add(plane);
        this.plane = plane;
    }

    unload(name?: string) {
        if (name) {
            const object = this.activeWorld.scene.three.getObjectByName(name);
            if (object) {
                this.activeWorld.scene.three.remove(object);

                if (this.plane?.id === object.id) {
                    this.plane = null;
                }
            }
        }
        else if (this.plane) {
            this.activeWorld.scene.three.remove(this.plane);
            this.plane = null;
        }
    }

    updateOptions(options: Partial<ImgLoaderOptions>): void {
        if (!this.plane) return;

        if (options.format) {
            const { width, height } = this.getFormatSize(options.format, options.orientation ?? "LANDSCAPE", options.scale ?? "1:100");
            (this.plane.geometry as THREE.PlaneGeometry).dispose();
            this.plane.geometry = new THREE.PlaneGeometry(width, height);
        }
        else if (options.definedScale) {
            const geometry = this.plane.geometry as THREE.PlaneGeometry;
            // const width = geometry.parameters.width;
            // const height = geometry.parameters.height;
            geometry.dispose();
            this.plane.geometry = new THREE.PlaneGeometry(this.widthPrint * options.definedScale, this.heightPrint * options.definedScale);
        }
    }

    getDimensionsCanvas(): { width: number; height: number } | undefined {
        if (!this.plane) return undefined;
        const geometry = this.plane.geometry as THREE.PlaneGeometry;
        return { width: geometry.parameters.width, height: geometry.parameters.height };
    }

    getDimensionsPrint(): { width: number; height: number } | undefined {
        if (!this.plane) return undefined;        
        return { width: this.widthPrint, height: this.heightPrint };
    }

    private getFormatSize(
        format: "A0" | "A1" | "A2" | "A3" | "A4",
        orientation: "PORTRAIT" | "LANDSCAPE",
        scale: "1:1" | "1:50" | "1:100" | "1:200" | "1:250" | "1:500"
    ): { width: number, height: number } {
        const _scale = this.getScale(scale);

        if (orientation == "LANDSCAPE") {
            switch (format) {
                case "A0": return { width: 1.189 * _scale, height: 0.841 * _scale };
                case "A1": return { width: 0.841 * _scale, height: 0.594 * _scale };
                case "A2": return { width: 0.594 * _scale, height: 0.42 * _scale };
                case "A3": return { width: 0.42 * _scale, height: 0.297 * _scale };
                case "A4": return { width: 0.297 * _scale, height: 0.21 * _scale };
            }
        }
        else {
            switch (format) {
                case "A0": return { width: 0.841 * _scale, height: 1.189 * _scale };
                case "A1": return { width: 0.594 * _scale, height: 0.841 * _scale };
                case "A2": return { width: 0.42 * _scale, height: 0.594 * _scale };
                case "A3": return { width: 0.297 * _scale, height: 0.42 * _scale };
                case "A4": return { width: 0.21 * _scale, height: 0.297 * _scale };
            }
        }
    }

    private getScale(scale: "1:1" | "1:50" | "1:100" | "1:200" | "1:250" | "1:500"): number {
        switch (scale) {
            case "1:1": return 1;
            case "1:50": return 50;
            case "1:100": return 100;
            case "1:200": return 200;
            case "1:250": return 250;
            case "1:500": return 500;
        }
    }

    /** Dispose the loader */
    dispose() {
        this.onDisposed.reset();
        this.plane?.geometry?.dispose();
        if (this.plane?.material instanceof THREE.Material) {
            this.plane.material.dispose();
        }
        else if (Array.isArray(this.plane?.material) && this.plane?.material.length > 0) {
            this.plane.material.forEach((material) => material.dispose());
        }
    }
}