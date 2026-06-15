import * as THREE from "three";

// ThatOpen / IFC.js
import * as OBF from "@thatopen/components-front";

export class Line extends OBF.Line {
    color: THREE.Color = new THREE.Color("#286FB7");
    alpha: number = 1;
    measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK" = "LINE_IMPRINT";
    dataInformations: Record<string, unknown> | undefined = undefined;

    constructor(line?: OBF.Line, color?: THREE.Color, alpha?: number, measureRepresentation?: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK", dataInformations?: Record<string, unknown>) {
        super(line?.start, line?.end);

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
}