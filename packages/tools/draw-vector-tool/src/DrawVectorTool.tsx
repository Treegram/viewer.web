import { IMeasureTool, Viewer } from "@treegram/viewer-core";
import { VectorMeasurement } from "./VectorMeasurement.js";
import { round } from "./types/index.js"

import * as THREE from "three";
import React, { useState, useEffect } from "react";

// ThatOpen / IFC.js
import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

interface DrawVectorToolOptions {
    color?: THREE.Color;
    measureRepresentation?: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK";
    clearAfterDeactivate?: boolean;
    drawMultiple?: boolean;
    orthogonalRectification?: boolean;
}

export interface PlanOrigin {
    position: THREE.Vector3;
    direction: THREE.Vector2;
    line: OBF.Line;
}

export class DrawVectorTool implements IMeasureTool<OBF.Line> {
    /** {@link Disposable.onDisposed} */
    readonly onDisposed = new OBC.Event<string>();

    name = "DrawVector";

    private active = false;
    private container: HTMLElement;
    private components: OBC.Components;
    private activeWorld: OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
    >;
    private measurer: VectorMeasurement;
    private color: THREE.Color = new THREE.Color("#286FB7");
    private measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK" = "LINE_IMPRINT";
    private clearAfterDeactivate: boolean = false;
    private drawMultiple: boolean = false;
    private orthogonalRectification: boolean = true;
    private list: FRAGS.DataSet<OBF.Line> = new FRAGS.DataSet<OBF.Line>();

    readonly onEnabledChanged = new OBC.Event<boolean>();
    readonly onEndedCreation = new OBC.Event<PlanOrigin | undefined>();
    readonly onCanceledCreation = new OBC.Event<void>();

    constructor(viewer: Viewer) {
        this.container = viewer.getContainer();
        this.activeWorld = viewer.getWorld() as OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>;
        this.components = viewer.getComponents();

        // const vectorMeasurement = new VectorMeasurement(this.components, viewer.getOverlayScene());
        const vectorMeasurement = new VectorMeasurement(this.components, viewer.getScene().three);
        this.measurer = vectorMeasurement; // this.components.get(VectorMeasurement);
        this.measurer.delay = 100;
        this.initMeasurement();
    }

    private initMeasurement(): void {
        this.measurer.world = this.activeWorld;
        this.measurer.color = this.color;
    }

    private setEnabled(value: boolean) {
        this.measurer.enabled = value;
        this.onEnabledChanged.trigger(value);
    }

    private getLastMeasure() : PlanOrigin | undefined {
        if (this.measurer.list.size == 0) return undefined;
        const line = [...this.measurer.list.values()][this.measurer.list.size - 1];

        const start = new THREE.Vector2(line.start.x, -line.start.z);
        const end = new THREE.Vector2(line.end.x, -line.end.z);
        const direction = new THREE.Vector2(end.x - start.x, end.y - start.y).normalize();

        return { 
            position: new THREE.Vector3(round(line.start.x, 3), round(-line.start.z, 3), round(line.start.y, 3)), 
            direction: new THREE.Vector2(direction.x, direction.y),
            line
        };
    }

    draw = (): void => {
        this.setEnabled(true);
    };

    clear = (): void => {
        this.measurer.list.clear();
        this.list.clear();
    }

    getColor(): THREE.Color {
        return this.color;
    }

    setColor(color: THREE.Color): void {
        this.color = color;
        this.measurer.color = color;
    }

    getMeasureRepresentation(): "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK" {
        return this.measureRepresentation;
    }

    setMeasureRepresentation(measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK"): void {
        this.measureRepresentation = measureRepresentation;
    }

    getOrthogonalRectification(): boolean {
        return this.orthogonalRectification;
    }

    setOrthogonalRectification(orthogonalRectification: boolean): void {
        this.orthogonalRectification = orthogonalRectification;
        this.measurer.orthogonalRectification = orthogonalRectification;
    }

    getMeasures(): FRAGS.DataSet<OBF.Line> {
        return this.list;
    }

    addMeasure(measure: OBF.Line): void {
        this.measurer.list.add(measure);
        this.list.add(measure);
    }

    deleteMeasures(ids: string[]): void {
        const idsSet = new Set(ids);
        this.measurer.list.deleteIf(measure => idsSet.has(measure.id));
        this.list.deleteIf(measure => idsSet.has(measure.id));
    }

    setupOptions(options?: DrawVectorToolOptions): void {
        if (options?.color) {
            this.setColor(options.color);
        }
        if (options?.measureRepresentation) {
            this.setMeasureRepresentation(options.measureRepresentation);
        }
        if (options?.clearAfterDeactivate !== undefined) {
            this.clearAfterDeactivate = options.clearAfterDeactivate;
        }
        if (options?.drawMultiple !== undefined) {
            this.drawMultiple = options.drawMultiple;
        }
        if (options?.orthogonalRectification !== undefined) {
            this.setOrthogonalRectification(options.orthogonalRectification);
        }
    }

    updateOptions(options: Partial<DrawVectorToolOptions>): void {
        if (options?.color) {
            this.setColor(options.color);
        }
        if (options?.measureRepresentation) {
            this.setMeasureRepresentation(options.measureRepresentation);
        }
        if (options?.clearAfterDeactivate !== undefined) {
            this.clearAfterDeactivate = options.clearAfterDeactivate;
        }
        if (options?.drawMultiple !== undefined) {
            this.drawMultiple = options.drawMultiple;
        }
        if (options?.orthogonalRectification !== undefined) {
            this.setOrthogonalRectification(options.orthogonalRectification);
        }
    }

    async activate(): Promise<void> {
        if (this.active) return;
        this.active = true;

        this.container.onclick = () => this.measurer.create();
        this.measurer.onEndedCreation.add(() => {
            if (!this.drawMultiple){
                this.setEnabled(false);
            }
            const lastMeasure = this.getLastMeasure();
            if (!lastMeasure) return;
            this.onEndedCreation.trigger(lastMeasure);
        });
        this.measurer.onCanceledCreation.add(() => {
            this.onCanceledCreation.trigger();
        });
    }

    async deactivate(): Promise<void> {
        if (!this.active) return;
        this.active = false;

        this.list = new FRAGS.DataSet<OBF.Line>();
        this.measurer.list.forEach(element => {
            const clone = element.clone();
            clone.id = element.id;
            // clone.color = element.color;
            // clone.family = element.family;
            this.list.add(clone);
        });

        if (this.clearAfterDeactivate) {
            this.measurer.list.clear();
        }

        this.setEnabled(false);

        this.container.onclick = null;
        this.measurer.onEndedCreation.reset();
        this.onEndedCreation.reset();
        this.onCanceledCreation.reset();
    }

    /** Dispose the tool */
    dispose() {
        this.clear();
        this.onDisposed.reset();
    }

    getUI(): React.ReactNode {
        const tool = this;

        const DrawVectorUI: React.FC = () => {
            const [enabled, setEnabled] = useState(tool.measurer.enabled);

            useEffect(() => {
                // On s’abonne à l’événement de l’outil
                const callback = (value: boolean) => setEnabled(value);
                tool.onEnabledChanged.add(callback);

                // Nettoyage lors du démontage du composant
                return () => tool.onEnabledChanged.remove(callback);
            }, []);

            const handleDraw = () => {
                tool.draw();
            };

            const handleClear = () => {
                tool.clear();
            };

            return (
                <div style={{ display: "flex", gap: "10px", padding: "6px" }}>
                    <button onClick={handleDraw} disabled={enabled}>
                        Nouveau vector
                    </button>
                    <button disabled={!enabled} onClick={() => console.log("✏️ Éditer vector")}>
                        Éditer
                    </button>
                    <button disabled={!enabled} onClick={() => console.log("🗑️ Supprimer vector")}>
                        Supprimer
                    </button>
                    <button onClick={handleClear}>
                        Supprimer tout
                    </button>
                </div>
            );
        };

        return <DrawVectorUI />;
    }
}