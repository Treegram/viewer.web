import { IMeasureTool, Viewer } from "@treegram/viewer-core";
import { Line } from "./types/Line.js";
import { LineMeasurement } from "./LineMeasurement.js";

import * as THREE from "three";
import React, { useState, useEffect } from "react";

// ThatOpen / IFC.js
import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

export interface DrawLineToolOptions {
    color?: THREE.Color;
    alpha?: number;
    measureRepresentation?: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK";
    dataInformations?: Record<string, unknown>;
    clearAfterDeactivate?: boolean;
    drawMultiple?: boolean;
}

export class DrawLineTool implements IMeasureTool<Line> {
    /** {@link Disposable.onDisposed} */
    readonly onDisposed = new OBC.Event<string>();

    name = "DrawLine";

    private active = false;
    private container: HTMLElement;
    private components: OBC.Components;
    private activeWorld: OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
    >;
    private measurer: LineMeasurement;
    private color: THREE.Color = new THREE.Color("#286FB7");
    private alpha: number = 1;
    private measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK" = "LINE_IMPRINT";
    private dataInformations: Record<string, unknown> | undefined = undefined;
    private clearAfterDeactivate: boolean = false;
    private drawMultiple: boolean = false;
    private list: FRAGS.DataSet<Line> = new FRAGS.DataSet<Line>();

    readonly onEnabledChanged = new OBC.Event<boolean>();
    readonly onEndedCreation = new OBC.Event<Line | undefined>();
    readonly onCanceledCreation = new OBC.Event<void>();

    constructor(viewer: Viewer) {
        this.container = viewer.getContainer();
        this.activeWorld = viewer.getWorld() as OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>;
        this.components = viewer.getComponents();

        this.measurer = this.components.get(LineMeasurement);
        this.measurer.delay = 100;
        this.initMeasurement();
    }

    private initMeasurement(): void {
        this.measurer.world = this.activeWorld;
        this.measurer.color = this.color;
        // this.measurer.onlyOutline = false;
    }

    private setEnabled(value: boolean) {
        this.measurer.enabled = value;
        this.onEnabledChanged.trigger(value);
    }

    private getLastMeasure() : Line | undefined {
        if (this.measurer.list.size == 0) return undefined;
        return [...this.measurer.list.values()][this.measurer.list.size - 1];
    }

    private calculDataInformations(measure: Line): Record<string, unknown> {
        let _dataInformations = { ...this.dataInformations } ;
        const length = measure.value;
        const thickness = _dataInformations["thickness"] ? _dataInformations["thickness"] as number : 0;
        const height = _dataInformations["height"] ? _dataInformations["height"] as number : 0;

        switch (this.measureRepresentation) {
            case "LINE_IMPRINT":
                _dataInformations = { ..._dataInformations, ...{ "length": length } };
                break;
            case "LINE_VOLUME":
                const volume = length * thickness * height;
                _dataInformations = { ..._dataInformations, ...{ "length": length, "volume": volume } };
                break;
            case "LINE_VOLUME_OFFSET":
                const area = length * height;
                _dataInformations = { ..._dataInformations, ...{ "area": area } };
                break;
            default:
                break;
        }

        return _dataInformations;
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

    getAlpha(): number {
        return this.alpha;
    }

    setAlpha(alpha: number): void {
        this.alpha = alpha;
        this.measurer.alpha = alpha;
    }

    getMeasureRepresentation(): "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK" {
        return this.measureRepresentation;
    }

    setMeasureRepresentation(measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK"): void {
        this.measureRepresentation = measureRepresentation;
        this.measurer.measureRepresentation = measureRepresentation;
    }

    getDataInformations(): Record<string, unknown> | undefined {
        return this.dataInformations;
    }

    setDataInformations(dataInformations: Record<string, unknown>): void {
        this.dataInformations = dataInformations;
        this.measurer.dataInformations = dataInformations;
    }

    getMeasures(): FRAGS.DataSet<Line> {
        return this.list;
    }

    addMeasure(measure: Line): void {
        this.measurer.list.add(measure);
        this.list.add(measure);
    }

    deleteMeasures(ids: string[]): void {
        const idsSet = new Set(ids);
        this.measurer.list.deleteIf(measure => idsSet.has(measure.id));
        this.list.deleteIf(measure => idsSet.has(measure.id));
    }

    setupOptions(options?: DrawLineToolOptions): void {
        if (options?.color) {
            this.setColor(options.color);
        }
        if (options?.alpha) {
            this.setAlpha(options.alpha);
        }
        if (options?.measureRepresentation) {
            this.setMeasureRepresentation(options.measureRepresentation);
        }
        if (options?.dataInformations !== undefined) {
            this.setDataInformations(options.dataInformations);
        }
        if (options?.clearAfterDeactivate !== undefined) {
            this.clearAfterDeactivate = options.clearAfterDeactivate;
        }
        if (options?.drawMultiple !== undefined) {
            this.drawMultiple = options.drawMultiple;
        }
    }

    updateOptions(options: Partial<DrawLineToolOptions>): void {
        if (options?.color) {
            this.setColor(options.color);
        }
        if (options?.alpha) {
            this.setAlpha(options.alpha);
        }
        if (options?.measureRepresentation) {
            this.setMeasureRepresentation(options.measureRepresentation);
        }
        if (options?.dataInformations !== undefined) {
            this.setDataInformations(options.dataInformations);
        }
        if (options?.clearAfterDeactivate !== undefined) {
            this.clearAfterDeactivate = options.clearAfterDeactivate;
        }
        if (options?.drawMultiple !== undefined) {
            this.drawMultiple = options.drawMultiple;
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

            lastMeasure.dataInformations = this.calculDataInformations(lastMeasure);
            this.onEndedCreation.trigger(lastMeasure);
        });
        this.measurer.onCanceledCreation.add(() => {
            this.onCanceledCreation.trigger();
        });
    }

    async deactivate(): Promise<void> {
        if (!this.active) return;
        this.active = false;

        this.list = new FRAGS.DataSet<Line>();
        this.measurer.list.forEach(element => {
            const clone = element.clone();
            clone.id = element.id;
            clone.color = element.color;
            clone.alpha = element.alpha;
            clone.measureRepresentation = element.measureRepresentation;
            clone.dataInformations = element.dataInformations;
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

        const DrawLineUI: React.FC = () => {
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

            const handleDelete = () => {
                const measure = tool.getLastMeasure();
                if (!measure) return;
                tool.deleteMeasures([measure.id]);
            };

            const handleClear = () => {
                tool.clear();
            };

            return (
                <div style={{ display: "flex", gap: "10px", padding: "6px" }}>
                    <button onClick={handleDraw} disabled={enabled}>
                        Nouvelle ligne
                    </button>
                    <button onClick={() => console.log("✏️ Éditer ligne")}>
                        Éditer
                    </button>
                    <button onClick={handleDelete}>
                        Supprimer
                    </button>
                    <button onClick={handleClear}>
                        Supprimer tout
                    </button>
                </div>
            );
        };

        return <DrawLineUI />;
    }
}