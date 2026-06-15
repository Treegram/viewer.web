import * as THREE from "three";

// ThatOpen / IFC.js
import * as OBF from "@thatopen/components-front";

export class Area extends OBF.Area {
    color: THREE.Color = new THREE.Color("#286FB7");
    alpha: number = 1;
    measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK" = "FINE_SURFACE";
    dataInformations: Record<string, unknown> | undefined = undefined;

    constructor(points?: THREE.Vector3[], color?: THREE.Color, alpha?: number, measureRepresentation?: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK", dataInformations?: Record<string, unknown>) {
        super(points);

        if (color) {
            this.color = color;
        }
        if (alpha) {
            this.alpha = alpha;
        }
        if (measureRepresentation) {
            this.measureRepresentation = measureRepresentation;
        }
        if (dataInformations) {
            this.dataInformations = dataInformations;
        }
    }

    clone(): this {
        const area = new Area([...this.points], this.color, this.alpha, this.measureRepresentation, this.dataInformations);
        area.units = this.units;
        area.rounding = this.rounding;
        area.tolerance = this.tolerance;
        return area as this;
    }
}