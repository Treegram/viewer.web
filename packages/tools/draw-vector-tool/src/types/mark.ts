import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import * as OBC from "@thatopen/components";

/**
 * Represents a marker in the 3D world.
 * INSPIRED from OBF.Mark (https://github.com/ThatOpen/engine_components/blob/main/packages/front/src/core/Marker/src/mark.ts)
 */
export class MarkHTML implements OBC.Hideable, OBC.Disposable {
  /**
   * The CSS object representing the marker.
   */
  three: CSS2DObject;

  /**
   * The scene in which the marker exists. Recommended overlay scene.
   */
  scene: THREE.Object3D;

  /**
   * The visibility state of the marker, used for culling (e.g. clipping planes).
   */
  wasVisible = true;

  /** {@link OBC.Disposable.onDisposed} */
  readonly onDisposed = new OBC.Event();

  /** {@link OBC.Hideable.visible} */
  set visible(value: boolean) {
    this.three.visible = value;
    this.wasVisible = value;
  }

  /** {@link OBC.Hideable.visible} */
  get visible() {
    return this.three.visible;
  }

  // Define marker as setup configuration?
  constructor(
    scene: THREE.Scene,
    element?: HTMLElement,
    parent?: THREE.Object3D,
  ) {
    this.scene = scene;

    let marker: HTMLElement;
    if (element) {
      marker = element;
    } else {
      marker = document.createElement("div");
      const size = "6px";
      marker.style.color = "white";
      marker.style.height = size;
      marker.style.width = size;
      marker.style.borderRadius = "50%";
      marker.style.border = "2px solid rgb(122, 75, 209)";
      marker.style.zIndex = "-20";
    }

    this.three = new CSS2DObject(marker);
    this.three.customDepthMaterial = new THREE.PointsMaterial({
      color: "#00ff80",
      depthTest: true,
      depthWrite: false
    });

    const container = parent || scene;
    container.add(this.three);

    this.visible = true;
  }

  /**
   * Toggles the visibility of the marker.
   *
   * This method changes the `visible` property of the marker to its opposite value.
   * If the marker is currently visible, it will be hidden, and vice versa.
   */
  toggleVisibility() {
    this.visible = !this.visible;
  }

  /**
   * Never Display marker.
   *
   * This method changes the `visible` property of the marker to its false value.
   * Marker will never displayed.
   */
  notDisplay() {
    this.visible = false;
  }

  /** {@link OBC.Disposable.dispose} */
  dispose() {
    this.three.removeFromParent();
    this.three.element.remove();
    this.onDisposed.trigger();
    this.onDisposed.reset();
  }
}

/**
 * Represents a marker in the 3D world.
 */
export class Mark implements OBC.Hideable, OBC.Disposable {
  three: THREE.Sprite;

  /**
   * The scene in which the marker exists. Recommended overlay scene.
   */
  scene: THREE.Object3D;

  /**
   * The visibility state of the marker, used for culling (e.g. clipping planes).
   */
  wasVisible = true;

  /** {@link OBC.Disposable.onDisposed} */
  readonly onDisposed = new OBC.Event();

  /** {@link OBC.Hideable.visible} */
  set visible(value: boolean) {
    this.three.visible = value;
    this.wasVisible = value;
  }

  /** {@link OBC.Hideable.visible} */
  get visible() {
    return this.three.visible;
  }

  constructor(
    scene: THREE.Scene,
    three: THREE.Sprite,
    parent?: THREE.Object3D,
  ) {
    this.scene = scene;

    this.three = three;

    const container = parent || scene;
    container.add(this.three);

    this.visible = true;
  }

  /**
   * Toggles the visibility of the marker.
   *
   * This method changes the `visible` property of the marker to its opposite value.
   * If the marker is currently visible, it will be hidden, and vice versa.
   */
  toggleVisibility() {
    this.visible = !this.visible;
  }

  /**
   * Never Display marker.
   *
   * This method changes the `visible` property of the marker to its false value.
   * Marker will never displayed.
   */
  notDisplay() {
    this.visible = false;
  }

  /** {@link OBC.Disposable.dispose} */
  dispose() {
    this.onDisposed.trigger();
    this.onDisposed.reset();
  }
}