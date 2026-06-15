import * as THREE from "three";
import { DataSet } from "@thatopen/fragments";
import { Area } from "./Area.js";
import { DimensionLine } from "./dimension-line.js";

export interface AreaMeasurerTempData {
  isDragging: boolean;
  area: Area;
  lines: DataSet<DimensionLine>;
  point: THREE.Vector3;
}

// Potential new modes:
// face
/**
 * Represents the modes available for measuring areas. `free`: Allows freeform area measurement without constraints. `square`: Restricts area measurement to square shapes.
 */
export type AreaMeasurerModes = ["free", "square", "face"];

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