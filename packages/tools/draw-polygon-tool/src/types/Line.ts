import * as THREE from "three";

// ThatOpen / IFC.js
import * as OBF from "@thatopen/components-front";

export class Line extends OBF.Line {
    color: THREE.Color = new THREE.Color("#286FB7");
    family: "WALL" | "WINDOW" | "DOOR" | "ROOM" = "WALL";

    constructor(line?: OBF.Line, color?: THREE.Color, family?: "WALL" | "WINDOW" | "DOOR" | "ROOM") {
        super(line?.start, line?.end);

        if (color) {
            this.color = color;
        }
        if (family) {
            this.family = family;
        }
    }
}