import { ILoader } from "@treegram/viewer-core";
import { _3drtgmImporter } from "./3drtgmImporter.js";
import * as THREE from "three";

// ThatOpen / IFC.js
import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

interface _3drtgmLoaderOptions {
  lodMode?: FRAGS.LodMode;
  loadHidden?: boolean;
  origin?: THREE.Vector2;
  direction?: THREE.Vector2;
  altimetry?: number;
}

export class _3drtgmLoader implements ILoader<_3drtgmLoaderOptions> {
  /** {@link Disposable.onDisposed} */
  readonly onDisposed = new OBC.Event<string>();

  readonly supportedFile = ".3drtgm";

  private activeWorld: OBC.SimpleWorld<
    OBC.SimpleScene,
    OBC.OrthoPerspectiveCamera,
    OBF.PostproductionRenderer
  >;
  private options: _3drtgmLoaderOptions = {
    lodMode: FRAGS.LodMode.DEFAULT,
    loadHidden: false
  }
  private fragments: OBC.FragmentsManager;

  private model: FRAGS.FragmentsModel | null = null;

  constructor(components: OBC.Components, activeWorld: OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>) {
    // Setup composants ThatOpen
    this.activeWorld = activeWorld;
    this.fragments = components.get(OBC.FragmentsManager);
  }

  private async initFragments(): Promise<void> {
    const githubUrl = "https://thatopen.github.io/engine_fragment/resources/worker.mjs";
    const fetchedUrl = await fetch(githubUrl);
    const workerBlob = await fetchedUrl.blob();
    const workerFile = new File([workerBlob], "worker.mjs", {
      type: "text/javascript",
    });
    const workerUrl = URL.createObjectURL(workerFile);

    // const workerUrl = new URL("../../../../resources/worker.mjs", import.meta.url);

    this.fragments.init(workerUrl.toString());
  }

  canLoad(file: File | string | URL): boolean {
    if (typeof file === "string") return file.endsWith(this.supportedFile);
    if (file instanceof URL) return file.pathname.endsWith(this.supportedFile);
    return file.name.endsWith(this.supportedFile);
  }

  async load(file: File | string | URL, coordinate: boolean, name: string, jwtToken?: string, options?: _3drtgmLoaderOptions): Promise<void> {
    this.options = { ...this.options, ...options };

    if (!this.fragments.initialized) {
      await this.initFragments();
    }

    this.fragments.core.settings.autoCoordinate = coordinate;

    const serializer = new _3drtgmImporter();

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

    const bytes = await serializer.process({
      bytes: new Uint8Array(buffer),
    });

    this.model = await this.fragments.core.load(bytes as any, {
      modelId: name
    });

    if (!this.model) {
      throw new Error("Impossible de charger le modèle 3drtgm");
    }

    // Positionner selon origin
    if (this.options.origin) {
      this.model.object.position.x = this.options.origin.x;
      this.model.object.position.z = -this.options.origin.y;
    }

    // Positionner selon direction
    if (this.options.direction) {
      const dir = this.options.direction.clone().normalize();
      const angle = Math.atan2(dir.y, dir.x); // orientation dans le plan XY réel donc XZ jsViewer
      this.model.object.rotation.y = angle; // rotation autour de Y car le plan est déjà à plat
    }

    // Positionner selon altimetry
    if (this.options.altimetry) {
      this.model.object.position.y = this.options.altimetry;
    }

    await this.model.setLodMode(this.options.lodMode || FRAGS.LodMode.DEFAULT);

    if (this.options.loadHidden) {
      await this.model.setVisible(undefined, false);
    }

    await this.fragments.core.update(true);

    // Test
    // const fragsBuffer = await model.getBuffer(false);
    // const fileFrag = new File([fragsBuffer], `${model.modelId}.frag`);
    // const link = document.createElement("a");
    // link.href = URL.createObjectURL(fileFrag);
    // link.download = fileFrag.name;
    // link.click();
    // URL.revokeObjectURL(link.href);
  }

  getModel(): FRAGS.FragmentsModel | null {
    return this.model;
  }

  unload(name?: string) {
    if (name) {
      const object = this.activeWorld.scene.three.getObjectByName(name);
      if (object) {
        this.activeWorld.scene.three.remove(object);
        this.fragments.list.delete(name);
        this.fragments.core.update(true);

        if (this.model?.object.id === object.id) {
          this.model = null;
        }
      }
    }
    else if (this.model) {
      this.activeWorld.scene.three.remove(this.model.object);
      this.fragments.list.delete(this.model.object.name);
      this.fragments.core.update(true);
      this.model = null;
    }
  }

  /** Dispose the loader */
  dispose() {
    this.unload();
    this.onDisposed.reset();
  }
}