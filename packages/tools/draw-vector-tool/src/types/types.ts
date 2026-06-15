import * as THREE from "three";
import { Line } from "@thatopen/components-front";
import { DimensionVector } from "./dimension-vector.js";

export interface LengthMeasurerTempData {
  isDragging: boolean;
  line: Line;
  startNormal?: THREE.Vector3;
  endNormal?: THREE.Vector3;
  dimension?: DimensionVector;
}

// Potential new modes:
// parallelEdges: select two edges and take the measurement between them
// sequential: when the user makes the second click, a new measure will start
/**
 * Represents the modes available for the length measurement tool. `free`: Allows free-form measurement without constraints. `edge`: Enables measurement constrained to item edges.
 */
export type LengthMeasurerModes = ["free", "edge"];

export type MeasureToUnitMap = {
  length: "mm" | "cm" | "m" | "km";
  area: "mm2" | "cm2" | "m2" | "km2";
  volume: "mm3" | "cm3" | "m3" | "km3";
};

export type MeasurementStateChange =
  | "mode"
  | "color"
  | "units"
  | "rounding"
  | "visibility"
  | "enabled";

export const defaultUnits: Record<
  keyof MeasureToUnitMap,
  MeasureToUnitMap[keyof MeasureToUnitMap]
> = {
  length: "m",
  area: "m2",
  volume: "m3",
};