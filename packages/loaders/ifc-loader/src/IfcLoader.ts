import { ILoader, Viewer } from "@treegram/viewer-core";
import * as THREE from "three";

// ThatOpen / IFC.js
import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

interface IfcLoaderOptions {
  configIfcLoader?: Partial<OBC.IfcFragmentSettings>,
  sitePosition?: THREE.Vector3
}

export class IfcLoader implements ILoader<IfcLoaderOptions> {
  /** {@link Disposable.onDisposed} */
  readonly onDisposed = new OBC.Event<string>();

  readonly supportedFile = ".ifc";

  private activeWorld: OBC.SimpleWorld<
    OBC.SimpleScene,
    OBC.OrthoPerspectiveCamera,
    OBF.PostproductionRenderer
  >;
  private fragments: OBC.FragmentsManager;
  private ifcLoader: OBC.IfcLoader;
  private options: IfcLoaderOptions = {
    configIfcLoader:  {
      webIfc: {
        COORDINATE_TO_ORIGIN: true
      },
      autoSetWasm: false,
      wasm: {
        path: "https://unpkg.com/web-ifc@0.0.77/",
        absolute: true,
      }
    }
  };

  private model: FRAGS.FragmentsModel | null = null;

  constructor(components: OBC.Components, activeWorld: OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>) {    
    // Setup composants ThatOpen
    this.activeWorld = activeWorld;
    this.fragments = components.get(OBC.FragmentsManager);
    this.ifcLoader = components.get(OBC.IfcLoader);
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

  async load(file: File | string | URL, coordinate: boolean, name: string, jwtToken?: string, options?: IfcLoaderOptions): Promise<void> {
    await this.ifcLoader.setup({ ...this.options, ...options }.configIfcLoader);

    if (!this.fragments.initialized) {
      await this.initFragments();
    }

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

    this.model = await this.ifcLoader.load(new Uint8Array(buffer), coordinate, name);

    if (!this.model) {
      throw new Error("Impossible de charger le modèle IFC");
    }

    if (options?.sitePosition) {
      const coordinates = await this.model.getCoordinates();
      // const coordinationMatrix = await this.model.getCoordinationMatrix();
      const translation = new THREE.Vector3(
        - coordinates[0] - options.sitePosition.x, 
        - coordinates[1] - options.sitePosition.z,
        - coordinates[2] + options.sitePosition.y, // ('+' car toujours les inversions y / z)
      );

      this.model.object.position.x += translation.x;
      this.model.object.position.y += translation.y;
      this.model.object.position.z += translation.z;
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

  getModel(): FRAGS.FragmentsModel | null {
    return this.model;
  }

  /** Dispose the loader */
  dispose() {
    this.unload();
    this.onDisposed.reset();
  }
}