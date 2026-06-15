import React from "react";
import * as THREE from "three";

// ThatOpen / IFC.js
import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

import CameraControls from "camera-controls";
import { createSmoothWheelControl } from "./thatopen-enhanced-camera-controls/smoothWheelControl.js";
import { createMouseOrbitControl } from "./thatopen-enhanced-camera-controls/mouseOrbitControl.js";

export interface HasId {
  id: string | number;
}

export interface ILoader<TOptions = Record<string, any>> extends OBC.Disposable {
  canLoad(file: File | string | URL): boolean;
  load(file: File | string | URL, coordinate: boolean, name: string, jwtToken?: string, options?: TOptions): Promise<void>;
  unload(name?: string): void;
  updateOptions?(options: Partial<TOptions>): void;
  getModel?(): FRAGS.FragmentsModel | null;
}

export interface ITool<TOptions = Record<string, any>> extends OBC.Disposable {
  name: string;
  setupOptions?(options?: TOptions): void;
  updateOptions?(options: Partial<TOptions>): void;
  activate(): Promise<void>;
  deactivate(): Promise<void>;
  getUI?(params?: Record<string, any>): React.ReactNode;
}

export interface IMeasureTool<T> extends ITool {
  clear(): void;
  getColor(): THREE.Color;
  setColor(color: THREE.Color): void;
  getAlpha?(): number;
  setAlpha?(alpha: number): void;
  getMeasureRepresentation(): "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK";
  setMeasureRepresentation(measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK"): void;
  getDataInformations?(): Record<string, unknown> | undefined;
  setDataInformations?(dataInformations: Record<string, unknown>): void;
  getMeasures(): FRAGS.DataSet<T>;
  addMeasure(measure: T): void;
  deleteMeasures(ids: string[]): void;
}

export class Viewer implements OBC.Disposable {
  /** {@link Disposable.onDisposed} */
  readonly onDisposed = new OBC.Event<string>();

  private initialized: boolean = false;

  private container: HTMLDivElement;

  private components: OBC.Components;
  private worlds: OBC.Worlds;
  private activeWorld: OBC.World;
  private fragments: OBC.FragmentsManager;

  private loaderTypes: (new (...args: any[]) => ILoader)[] = [];
  private tools: Map<string, ITool> = new Map();
  private itemsToDelete: Set<string> = new Set();
  private itemsToUpdate: FRAGS.DataSet<any> = new FRAGS.DataSet<any>();
  private smoothWheelCleanup: (() => void) | null = null;

  constructor(container: HTMLDivElement, background: THREE.Color | THREE.Texture | THREE.CubeTexture | null = null) {
    this.container = container;

    // Setup composants ThatOpen
    this.components = new OBC.Components();
    this.worlds = this.components.get(OBC.Worlds);
    this.fragments = this.components.get(OBC.FragmentsManager);

    this.activeWorld = this.worlds.create<
      OBC.SimpleScene,
      OBC.OrthoPerspectiveCamera,
      OBF.PostproductionRenderer
    >();

    this.activeWorld.scene = new OBC.SimpleScene(this.components);
    const scene = this.activeWorld.scene as OBC.SimpleScene;
    scene.setup();
    scene.three.background = background;

    const render = new OBF.PostproductionRenderer(this.components, container);
    render.showLogo = false;
    this.activeWorld.renderer = render;

    this.activeWorld.camera = new OBC.OrthoPerspectiveCamera(this.components);
    const camera = this.activeWorld.camera as OBC.OrthoPerspectiveCamera;

    // Same desktop Treegram configuration 
    // camera-controls (https://github.com/yomotsu/camera-controls)
    camera.controls.mouseButtons.left = CameraControls.ACTION.NONE;
    camera.controls.mouseButtons.right = CameraControls.ACTION.ROTATE;
    camera.controls.mouseButtons.middle = CameraControls.ACTION.TRUCK;
    camera.controls.mouseButtons.wheel = CameraControls.ACTION.DOLLY;

    camera.controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
    camera.controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_ROTATE;
    camera.controls.touches.three = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;

    this.components.init();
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

  async init(): Promise<void> {
    if (this.initialized) return;

    await this.initFragments();

    // That Open Enhanced Camera Controls (https://github.com/rihokirss/thatopen-enhanced-camera-controls)
    const smoothWheel = createSmoothWheelControl(this.activeWorld, this.components, this.container);
    this.smoothWheelCleanup = smoothWheel.cleanup;
    const mouseOrbit = createMouseOrbitControl(this.activeWorld, this.components);

    this.container.addEventListener("wheel", smoothWheel.wheelHandler, { passive: false });
    this.container.addEventListener("mousedown", mouseOrbit.mouseDownHandler, true);
    this.container.addEventListener("mousemove", mouseOrbit.mouseMoveHandler, true);
    this.container.addEventListener("touchstart", mouseOrbit.touchStartHandler, true);
    // End That Open Enhanced Camera Controls

    // Event camera
    if (this.activeWorld.camera.controls) {
      this.activeWorld.camera.controls.addEventListener("rest", () =>
        this.fragments.core.update(true)
      );

      this.activeWorld.camera.controls.addEventListener("update", () =>
        this.fragments.core.update()
      );
    }
    // End Event camera

    // Event World
    this.activeWorld.onCameraChanged.add((camera) => {
      for (const [, model] of this.fragments.list) {
        model.useCamera(camera.three);
      }
      this.fragments.core.update(true);
    });
    // End Event World

    // Event add to fragment list
    this.fragments.list.onItemSet.add(({ value: model }) => {
      model.useCamera((this.activeWorld.camera as OBC.OrthoPerspectiveCamera).three);
      this.activeWorld.scene.three.add(model.object);
      this.fragments.core.update(true);
    });
    // End Event add to fragment list

    // Remove z fighting
    this.fragments.core.models.materials.list.onItemSet.add(({ value: material }) => {
      if (!("isLodMaterial" in material && material.isLodMaterial)) {
        material.polygonOffset = true;
        material.polygonOffsetUnits = 1;
        material.polygonOffsetFactor = Math.random();
      }
      // End Remove z fighting
    });

    this.initialized = true;
  }

  /** Expose container */
  getContainer(): HTMLElement {
    return this.container;
  }

  /** Expose components */
  getComponents(): OBC.Components {
    return this.components;
  }

  /** Expose world */
  getWorld(): OBC.World {
    return this.activeWorld;
  }

  /** Expose scene */
  getScene(): OBC.SimpleScene {
    return (this.activeWorld.scene as OBC.SimpleScene);
  }

  /** Expose camera */
  getCamera(): OBC.SimpleCamera {
    return (this.activeWorld.camera as OBC.SimpleCamera);
  }

  /** Register a loader */
  registerLoader(loaderType: new (...args: any[]) => ILoader) {
    this.loaderTypes.push(loaderType);
  }

  /** Register a tool */
  registerTool(tool: ITool) {
    this.tools.set(tool.name, tool);
  }

  /** Activate a tool */
  activateTool(name: string) {
    const tool = this.tools.get(name);
    if (tool) tool.activate();
  }

  /** Deactivate a tool */
  deactivateTool(name: string) {
    const tool = this.tools.get(name);
    if (tool) tool.deactivate();
  }

  /** Get registered tools */
  getTools(): Map<string, ITool> {
    return this.tools;
  }

  /** Rezise dimensions from container */
  resize() {
    this.activeWorld.renderer?.resize(undefined);
  }

  /** Isolate items from id list */
  async isolateItems(ids: string[]) {
    // Isolate items from charged models
    const hider = this.components.get(OBC.Hider);

    if (!this.fragments.initialized) {
      await this.initFragments();
    }

    const modelIdMap: OBC.ModelIdMap = {};

    for (const [, model] of this.fragments.list) {
      const localIds = await model.getLocalIdsByGuids(ids);
      const filtered = localIds.filter((id): id is number => id !== null);
      if (filtered.length > 0) {
        modelIdMap[model.modelId] = new Set(filtered);
      }
    }

    await hider.isolate(modelIdMap);

    // Isolate items from live scene
    // PAS DISPONIBLE POUR L'INSTANT
  }

  /** Hide items from id list */
  async hideItems(ids: string[]) {
    // Hide items from charged models
    const hider = this.components.get(OBC.Hider);

    if (!this.fragments.initialized) {
      await this.initFragments();
    }

    const modelIdMap: OBC.ModelIdMap = {};

    for (const [, model] of this.fragments.list) {
      const localIds = await model.getLocalIdsByGuids(ids);
      const filtered = localIds.filter((id): id is number => id !== null);
      if (filtered.length > 0) {
        modelIdMap[model.modelId] = new Set(filtered);
      }
    }

    await hider.set(false, modelIdMap);

    // Hide items from live scene
    this.activeWorld.scene.three.traverse((child) => {
      if (!child.userData) return;

      const guid = child.userData.guid || child.userData.id;

      if (guid && ids.includes(guid)) {
        child.visible = false;
      }
    });
  }

  /** Show items from id list */
  async showItems(ids: string[]) {
    // Show items from charged models
    const hider = this.components.get(OBC.Hider);

    if (!this.fragments.initialized) {
      await this.initFragments();
    }

    const modelIdMap: OBC.ModelIdMap = {};

    for (const [, model] of this.fragments.list) {
      const localIds = await model.getLocalIdsByGuids(ids);
      const filtered = localIds.filter((id): id is number => id !== null);
      if (filtered.length > 0) {
        modelIdMap[model.modelId] = new Set(filtered);
      }
    }

    await hider.set(true, modelIdMap);

    // Show items from live scene
    this.activeWorld.scene.three.traverse((child) => {
      if (!child.userData) return;

      const guid = child.userData.guid || child.userData.id;

      if (guid && ids.includes(guid)) {
        child.visible = true;
      }
    });
  }

  /** Reset items visibility (show all except those that are going to be eliminated "itemsToDelete") */
  async resetItemsVisibility() {
    // Show items from charged models
    const hider = this.components.get(OBC.Hider);

    if (!this.fragments.initialized) {
      await this.initFragments();
    }

    const modelIdMap: OBC.ModelIdMap = {};

    for (const [, model] of this.fragments.list) {
      const localIds = await model.getLocalIdsByGuids(Array.from(this.itemsToDelete));
      const filtered = localIds.filter((id): id is number => id !== null);
      if (filtered.length > 0) {
        modelIdMap[model.modelId] = new Set(filtered);
      }
    }

    await hider.set(true); // Show all first
    await hider.set(false, modelIdMap); // Hide items to delete

    // Show items from live scene
    this.activeWorld.scene.three.traverse((child) => {
      child.visible = true;
    });
  }

  /** Set color to items from id list */
  async setColor(color: THREE.Color, ids: string[]) {
    const promises = [];

    for (const [, model] of this.fragments.list) {
      const localIds = await model.getLocalIdsByGuids(ids);
      const filtered = localIds.filter((id): id is number => id !== null);
      if (filtered.length > 0) {
        promises.push(model.setColor(filtered, color));
      }
    }

    await Promise.all(promises);
    await this.fragments.core.update(true);
  }

  /** Prepare items for deletion (save action) and hide temporarily */
  async prepareItemsToDelete(ids: string[]) {
    ids.map((id) => {
      if (!this.itemsToDelete.has(id)) this.itemsToDelete.add(id);
    });

    await this.hideItems(ids);
  }

  /** Reset items prepared for deletion */
  resetItemsToDelete() {
    this.itemsToDelete.clear();
  }

  /** Get items prepared for deletion */
  getItemsToDelete(): Set<string> {
    return this.itemsToDelete;
  }

  /** Prepare item for update (save action) */
  prepareItemToUpdate<T extends HasId>(item: T) {
    if (this.itemsToUpdate.size === 0) {
      this.itemsToUpdate = new FRAGS.DataSet<T>();
    }

    if (!this.itemsToUpdate.has(item)) {
      this.itemsToUpdate.add(item);
    }
  }

  /** Reset items prepared for update */
  resetItemsToUpdate() {
    this.itemsToUpdate.clear();
  }

  /** Get items prepared for update */
  getItemsToUpdate<T extends HasId>(): FRAGS.DataSet<T> {
    return this.itemsToUpdate;
  }

  /** Load a file using an appropriate loader */
  async load(file: File | string | URL, coordinate: boolean, name: string, jwtToken?: string, options?: Record<string, any>): Promise<void> {
    let instance: ILoader | undefined;

    for (const type of this.loaderTypes) {
      instance = new type(this.getComponents(), this.activeWorld);
      if (instance.canLoad(file)) break;
      else instance = undefined;
    }

    if (!instance) throw new Error("No suitable loader found for file");

    await instance.load(file, coordinate, name, jwtToken, options);
  }

  /** Dispose the viewer */
  async dispose() {
    // for (const loader of this.loaders) {
    //   loader.dispose();
    // }

    for (const tool of this.tools.values()) {
      await tool.dispose();
    }

    this.loaderTypes = [];
    this.tools.clear();
    this.itemsToDelete.clear();

    this.smoothWheelCleanup?.();
    this.smoothWheelCleanup = null;

    try { // In case dispose before Components no yet initialized
      await this.activeWorld.dispose();
      this.worlds.dispose();
      this.components.dispose();
    } catch { }

    this.onDisposed.reset();
  }
}