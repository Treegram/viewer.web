import * as fb from "flatbuffers";
import * as THREE from "three";
import { MathUtils } from "three";
import pako from "pako";
import { vec3 } from "gl-matrix";
import * as TFB from "@thatopen/fragments";
import { File, Product, Geometry } from "./struct.js";
import * as flatbuffers from "flatbuffers";

// class GeometryModelObject {
//     color: Float32Array;
//     matrix?: Float32Array;
//     geometryIndex: number;
//     productLabel: number;
//     workspaceUid?: number;
//     objectUid?: number;
//     instanceLabel: number;
//     isTransformed?: boolean;

//     constructor() {
//         this.color! = new Float32Array(3);
//         this.matrix = undefined;
//         this.geometryIndex! = 0;
//         this.productLabel! = 0;
//         this.instanceLabel! = 0;
//         this.isTransformed = false;
//     }
// }

// class GeometryObject {
//     color: Float32Array;
//     vertices: number[];
//     faces: number[];
//     normals: number[];
//     edgeVertices: number[];
//     boundingBox: BoundingBox;

//     constructor() {
//         this.color = new Float32Array(4);
//         this.vertices = [];
//         this.faces = [];
//         this.normals = [];
//         this.edgeVertices = [];
//         this.boundingBox = new BoundingBox();
//     }
// }

// class BoundingBox {
//     Min: { X: number | null; Y: number | null; Z: number | null };
//     Max: { X: number | null; Y: number | null; Z: number | null };

//     constructor() {
//         this.Min = { X: null, Y: null, Z: null };
//         this.Max = { X: null, Y: null, Z: null };
//     }
// }

// class Style {
//     id: number;
//     r: number;
//     g: number;
//     b: number;
//     opacity: number;

//     constructor(id: number, r: number, g: number, b: number, opacity: number) {
//         this.id = id;
//         this.r = r;
//         this.g = g;
//         this.b = b;
//         this.opacity = opacity;
//     }
// }

// class Product {
//     entityLabel: number;
//     workspaceUid: number;
//     metaObjectUid: number;
//     revision?: number;
//     someUInt16: number;
//     values: number[];

//     constructor(
//         entityLabel: number,
//         workspaceUid: number,
//         metaObjectUid: number,
//         revision: number | undefined,
//         someUInt16: number,
//         values: number[]
//     ) {
//         this.entityLabel = entityLabel;
//         this.workspaceUid = workspaceUid;
//         this.metaObjectUid = metaObjectUid;
//         this.revision = revision;
//         this.someUInt16 = someUInt16;
//         this.values = values;
//     }
// }

// class Geometry {
//     numberOfInstances: number;
//     productLabel?: number;
//     ifcType?: number;
//     instanceLabel?: number;
//     styleLabel?: number;
//     instances?: any[];
//     geometryVersion?: number;
//     numberOfGeometryVertices?: number;
//     numberOfGeometryTriangles?: number;
//     vertices?: number[];
//     numberOfGeometryFaces?: number;
//     faces?: any[];

//     constructor(
//         numberOfInstances: number,
//         productLabel?: number,
//         ifcType?: number,
//         instanceLabel?: number,
//         styleLabel?: number,
//         instances?: any[],
//         geometryVersion?: number,
//         numberOfGeometryVertices?: number,
//         numberOfGeometryTriangles?: number,
//         vertices?: number[],
//         numberOfGeometryFaces?: number,
//         faces?: any[]
//     ) {
//         this.numberOfInstances = numberOfInstances;
//         this.productLabel = productLabel;
//         this.ifcType = ifcType;
//         this.instanceLabel = instanceLabel;
//         this.styleLabel = styleLabel;
//         this.instances = instances;
//         this.geometryVersion = geometryVersion;
//         this.numberOfGeometryVertices = numberOfGeometryVertices;
//         this.numberOfGeometryTriangles = numberOfGeometryTriangles;
//         this.vertices = vertices;
//         this.numberOfGeometryFaces = numberOfGeometryFaces;
//         this.faces = faces;
//     }
// }

class BoundingBox {
    Min: { X: number | null; Y: number | null; Z: number | null };
    Max: { X: number | null; Y: number | null; Z: number | null };

    constructor() {
        this.Min = { X: null, Y: null, Z: null };
        this.Max = { X: null, Y: null, Z: null };
    }
}

type TransformData = {
    dxx: number;
    dxy: number;
    dxz: number;
    dyx: number;
    dyy: number;
    dyz: number;
    px: number;
    py: number;
    pz: number;
};

type IfcLocalTransform = {
    id: number;
    data: number[]; // [px, py, pz, dxx, dxy, dxz, dyx, dyy, dyz]
};

/**
 * An importer to convert 3dtgm file into fragments.
 */
export class _3dtgmImporter {
    private _builder: fb.Builder | null = null;

    private get builder() {
        if (!this._builder) {
            throw new Error("Fragments: Builder not initialized");
        }
        return this._builder;
    }

    /**
     * Processes 3dtgm data and converts it into a fragments format.
     * @param data Configuration object for processing.
     * @param data.id Id
     * @param data.bytes Raw 3dtgm file data as Uint8Array.
     * @param data.raw Whether to return raw uncompressed data. If false, the output fragments will be smaller.
     * @param data.readFromCallback Whether to read data from a callback function. Useful for node.js.
     * @param data.readCallback Callback function to read 3dtgm data. Useful for node.js.
     * @param data.progressCallback Callback progress function.
     */
    async process(data: TFB.ProcessData): Promise<Uint8Array> {
        this._builder = new fb.Builder(1024);

        if (!data.bytes) {
            throw new Error("process: data.bytes is required but was undefined");
        }
        const inBytes = pako.inflate(data.bytes);
        const buffer = new flatbuffers.ByteBuffer(inBytes);
        const file = File.getRootAsFile(buffer);

        const guid = data.id ?? MathUtils.generateUUID();
        const guidRef = this.builder.createString(guid);

        const { modelMesh, localIDs, classes, maxLocalID, guids, guidItems } = this.transformToFragment(file);

        const metadataOffset = this.builder.createString(JSON.stringify({}));
        const attributesVector = TFB.Model.createAttributesVector(this.builder, []);
        const uniqueAttributesVector = TFB.Model.createUniqueAttributesVector(this.builder, []);
        const relNamesVector = TFB.Model.createRelationNamesVector(this.builder, []);
        const localIdsVector = TFB.Model.createLocalIdsVector(this.builder, localIDs);

        const classesOffset = classes.map((name) =>
            this.builder.createSharedString(name),
        );
        const categoriesVector = TFB.Model.createCategoriesVector(this.builder, classesOffset);

        const relIndicesVector = TFB.Model.createRelationsItemsVector(this.builder, []);
        const relsVector = TFB.Model.createRelationsVector(this.builder, []);
        const guidsItemsVector = TFB.Model.createGuidsItemsVector(this.builder, guidItems);

        const guidOffsets = guids.map((tgmId) =>
            this.builder.createString(tgmId),
        );
        const guidsVector = TFB.Model.createGuidsVector(this.builder, guidOffsets);

        TFB.Model.startModel(this.builder);
        TFB.Model.addMeshes(this.builder, modelMesh);
        TFB.Model.addMetadata(this.builder, metadataOffset);
        TFB.Model.addAttributes(this.builder, attributesVector);
        TFB.Model.addUniqueAttributes(this.builder, uniqueAttributesVector);
        TFB.Model.addRelationNames(this.builder, relNamesVector);
        TFB.Model.addLocalIds(this.builder, localIdsVector);
        TFB.Model.addCategories(this.builder, categoriesVector);
        TFB.Model.addRelationsItems(this.builder, relIndicesVector);
        TFB.Model.addRelations(this.builder, relsVector);
        TFB.Model.addGuidsItems(this.builder, guidsItemsVector);
        TFB.Model.addGuids(this.builder, guidsVector);
        //TFB.Model.addSpatialStructure(this.builder, spatialStrutureOffset);
        TFB.Model.addGuid(this.builder, guidRef);
        TFB.Model.addMaxLocalId(this.builder, maxLocalID);
        // TFB.Model.addGeometries(this.builder, modelGeometries);
        // TFB.Model.addAlignments(this.builder, modelAlignments);
        const outData = TFB.Model.endModel(this.builder);

        this.builder.finish(outData);
        const outBytes = this.builder.asUint8Array();
        this.clean();

        const content = data.raw ? outBytes : pako.deflate(outBytes);

        data.progressCallback?.(1, {
            process: "conversion",
            state: "finish",
        });

        return content;
    }

    private transformToFragment(file: File) {
        const maxLocalID = file.productsLength();

        const localIDs: number[] = [];

        // prettier-ignore
        const coordinates: TransformData = {
            dxx: 1, dxy: 0, dxz: 0,
            dyx: 0, dyy: 1, dyz: 0,
            px: 0, py: 0, pz: 0,
        };

        const localTransforms: IfcLocalTransform[] = [];

        const itemIDMap = new Map<number, number>();
        // const geometryIDMap = new Map<number, number>();
        const materialIDMap = new Map<number, { id: number; color: number[] }>();
        let materialCounter = 0;

        const classes: string[] = [];

        // Create geometry
        const geometriesItems: number[] = [];
        let itemCounter = 0;

        TFB.Meshes.startGlobalTransformsVector(this.builder, file.productsLength());

        // const itemCategories = new Map<string, number>();
        // const categoriesIds: number[] = [];
        const localIds: number[] = [];

        const guids: string[] = [];
        const guidItems: number[] = [];

        for (let i = 0; i < file.productsLength(); i++) {
            const currentItem = file.products(file.productsLength() - 1 - i)!;

            geometriesItems.push(itemCounter++);


            localIDs.push(file.products(i)!.id());

            const itemIndex = file.productsLength() - 1 - i;

            // prettier-ignore
            TFB.Transform.createTransform(
                this.builder,
                // px, py, pz,
                // dxx,dxy,dxz,
                // dyx,dyy,dyz

                0, 0, 0,
                1, 0, 0,
                0, 0, -1
            );

            //   const categoryIndex = itemCategories.get(category)!;
            //   categoriesIds.unshift(categoryIndex);
            localIds.unshift(currentItem.id());
            itemIDMap.set(currentItem.id(), itemIndex);

            guids.push(`H${file.products(i)!.wuid() + 1}::H${file.products(i)!.objuid()}`);
            guidItems.push(i);

            classes.push("Default");
        }

        const globalTransforms = this.builder.endVector();

        // Create Shells
        const shellsOffsets: number[] = [];

        //Create BoundingBox
        const boundingBoxes: BoundingBox[] = [];

        const factor = file.header() ? 1 / file.header()!.scale() : 1.0;

        for (let g = 0; g < file.geometriesLength(); g++) {
            const geometryData = file.geometries(g)!;
            const boundingBox = new BoundingBox();
            const points = geometryData.mesh()!.verticesArray()!;
            const profiles: number[] = [];
            const length8 = geometryData.mesh()!.indices8Length();
            const length16 = geometryData.mesh()!.indices16Length();
            const length32 = geometryData.mesh()!.indices32Length();

            for (let i = 0; i < (length8 || length16 || length32); i++) {
                if (length8 > 0) profiles.push(geometryData.mesh()!.indices8(i)!);
                else if (length16 > 0) profiles.push(geometryData.mesh()!.indices16(i)!);
                else profiles.push(geometryData.mesh()!.indices32(i)!);
            }

            const ushortMaxValue = 65000; // It's 65535, but we leave some margin
            const isBigShell = geometryData.mesh()!.verticesLength() / 3 > ushortMaxValue;

            const shellType = isBigShell ? TFB.ShellType.BIG : TFB.ShellType.NONE;

            TFB.Shell.startPointsVector(this.builder, points.length / 3);
            for (let i = 0; i < points.length; i += 3) {
                const x = points[points.length - 1 - i - 2] * factor;
                const y = points[points.length - 1 - i - 1] * factor;
                const z = points[points.length - 1 - i] * factor;
                TFB.FloatVector.createFloatVector(this.builder, x, y, z);

                //Complete BoundingBox
                //min max X
                if (boundingBox.Min.X === null || x < boundingBox.Min.X) {
                    boundingBox.Min.X = x;
                }
                if (boundingBox.Max.X === null || x > boundingBox.Max.X) {
                    boundingBox.Max.X = x;
                }
                //min max Y
                if (boundingBox.Min.Y === null || y < boundingBox.Min.Y) {
                    boundingBox.Min.Y = y;
                }
                if (boundingBox.Max.Y === null || y > boundingBox.Max.Y) {
                    boundingBox.Max.Y = y;
                }
                //min max Z
                if (boundingBox.Min.Z === null || z < boundingBox.Min.Z) {
                    boundingBox.Min.Z = z;
                }
                if (boundingBox.Max.Z === null || z > boundingBox.Max.Z) {
                    boundingBox.Max.Z = z;
                }
            }
            boundingBoxes.push(boundingBox);
            const pointsOffset = this.builder.endVector();

            const profilesOffsets: number[] = [];
            const holesOffsets: number[] = [];
            const bigProfilesOffsets: number[] = [];
            const bigHolesOffsets: number[] = [];

            for (let i = 0; i < profiles.length; i += 3) {
                const indices = profiles.slice(i, i + 3);
                if (isBigShell) {
                    const indicesOffset = TFB.BigShellProfile.createIndicesVector(
                        this.builder,
                        indices,
                    );
                    const bigProfileOffset = TFB.BigShellProfile.createBigShellProfile(
                        this.builder,
                        indicesOffset,
                    );
                    bigProfilesOffsets.push(bigProfileOffset);
                    continue;
                }

                const indicesOffset = TFB.ShellProfile.createIndicesVector(
                    this.builder,
                    indices,
                );
                const profileOffset = TFB.ShellProfile.createShellProfile(
                    this.builder,
                    indicesOffset,
                );
                profilesOffsets.push(profileOffset);
            }

            const bigShellProfilesOffset = TFB.Shell.createBigProfilesVector(
                this.builder,
                bigProfilesOffsets,
            );

            const shellProfilesOffset = TFB.Shell.createProfilesVector(
                this.builder,
                profilesOffsets,
            );

            const bigShellHolesOffset = TFB.Shell.createBigHolesVector(
                this.builder,
                bigHolesOffsets,
            );

            const shellHolesOffset = TFB.Shell.createHolesVector(
                this.builder,
                holesOffsets,
            );

            const profilesFaceIds: number[] = [];
            const shellFaceIdsOffset = TFB.Shell.createProfilesFaceIdsVector(
                this.builder,
                profilesFaceIds,
            );

            const shellOffset = TFB.Shell.createShell(
                this.builder,
                shellProfilesOffset,
                shellHolesOffset,
                pointsOffset,
                bigShellProfilesOffset,
                bigShellHolesOffset,
                shellType,
                shellFaceIdsOffset
            );

            shellsOffsets.push(shellOffset);
        }

        const shells = TFB.Meshes.createShellsVector(this.builder, shellsOffsets);

        // Create circle extrusions
        const circleExtrusionsOffsets: number[] = [];

        const circleExtrusions = TFB.Meshes.createCircleExtrusionsVector(
            this.builder,
            circleExtrusionsOffsets,
        );

        // Create representations
        TFB.Meshes.startRepresentationsVector(this.builder, file.geometriesLength());

        const geometryClassesCounter = new Map<number, number>();

        geometryClassesCounter.set(TFB.RepresentationClass.SHELL, file.geometriesLength()); // Assuming all are shells

        const tempMin = new THREE.Vector3();
        const tempMax = new THREE.Vector3();

        let sampleCount = 0;

        for (let g = 0; g < file.geometriesLength(); g++) {
            const index = file.geometriesLength() - 1 - g;
            const currentGeometry = file.geometries(index)!;
            const bbox = boundingBoxes[index];

            sampleCount += currentGeometry.instancesLength();

            const geometryClass = TFB.RepresentationClass.SHELL; //currentGeometry.geometry.type;
            const geomIndex = geometryClassesCounter.get(geometryClass);
            if (geomIndex === undefined) {
                throw new Error("Fragments: Malformed geometry definition");
            }
            geometryClassesCounter.set(geometryClass, geomIndex - 1);

            tempMin.set(bbox.Min.X!, bbox.Min.Y!, bbox.Min.Z!);
            tempMax.set(bbox.Max.X!, bbox.Max.Y!, bbox.Max.Z!);
            const distance = tempMin.distanceTo(tempMax);

            // 1000 kilometers as max bounding box
            if (distance > 999999) {
                console.log(`Infinity bounding box: ${index}`);
                bbox.Min.X = 0;
                bbox.Min.Y = 0;
                bbox.Min.Z = 0;
                bbox.Max.X = 0.1;
                bbox.Max.Y = 0.1;
                bbox.Max.Z = 0.1;
            }

            // prettier-ignore
            TFB.Representation.createRepresentation(
                this.builder,
                index,
                bbox.Min.X!, bbox.Min.Y!, bbox.Min.Z!,
                bbox.Max.X!, bbox.Max.Y!, bbox.Max.Z!,
                TFB.RepresentationClass.SHELL //currentGeometry.geometry.type
            );

            //Styles
            const style = currentGeometry.style()!;
            if (!materialIDMap.has(style.id()!)) {
                const color = [style.color()!.x() * 255, style.color()!.y() * 255, style.color()!.z() * 255, style.color()!.w() * 255,];
                materialIDMap.set(style.id()!, { id: materialCounter++, color });
            }
        }

        const representationsOffsets = this.builder.endVector();


        TFB.Meshes.startMaterialsVector(this.builder, materialIDMap.size);

        const materialMapKeys = Array.from(materialIDMap.keys());

        for (let i = 0; i < materialMapKeys.length; i++) {
            const key = materialMapKeys[materialMapKeys.length - 1 - i];
            const { color } = materialIDMap.get(key)!;
            const [r, g, b, a] = color;

            TFB.Material.createMaterial(
                this.builder,
                r,
                g,
                b,
                a,
                TFB.RenderedFaces.TWO,
                0,
            );
        }

        const materials = this.builder.endVector();

        TFB.Meshes.startSamplesVector(this.builder, sampleCount);

        let instanceCounter = 0;

        for (let i = 0; i < file.geometriesLength(); i++) {
            const currentGeometry = file.geometries(file.geometriesLength() - 1 - i)!;
            for (let g = 0; g < currentGeometry.instancesLength(); g++) {
                const currentItem = currentGeometry.instances(currentGeometry.instancesLength() - 1 - g)!;

                const itemID = itemIDMap.get(currentItem.productId())!;

                // const geometry = dataParsed.geometries[currentItem.geometryIndex];
                const geometryID = file.geometriesLength() - 1 - i;
                const materialID = materialIDMap.get(currentGeometry.style()!.id())!.id;
                // const transformID = geometry.localTransformID || 0;

                if (currentItem.transform()) {
                    localTransforms.push({
                        id: sampleCount - 1 - instanceCounter,
                        // data: [currentItem.matrix[12], currentItem.matrix[13], currentItem.matrix[14], currentItem.matrix[0], currentItem.matrix[1], 0, currentItem.matrix[4], currentItem.matrix[5], 0]
                        data: [currentItem.transform()!.m30(), currentItem.transform()!.m31(), currentItem.transform()!.m32(), currentItem.transform()!.m00(), currentItem.transform()!.m01(), 0, currentItem.transform()!.m10(), currentItem.transform()!.m11(), 0]
                    });
                } else {
                    localTransforms.push({
                        id: sampleCount - 1 - instanceCounter,
                        data: [0, 0, 0, 1, 0, 0, 0, 1, 0]
                    });
                }

                TFB.Sample.createSample(
                    this.builder,
                    itemID,
                    materialID,
                    geometryID,
                    instanceCounter
                );

                instanceCounter++;
            }
        }

        const samplesOffset = this.builder.endVector();

        TFB.Meshes.startLocalTransformsVector(this.builder, localTransforms.length);

        for (let i = 0; i < localTransforms.length; i++) {
            const transform = localTransforms[localTransforms.length - 1 - i];
            const [ox, oy, oz, x1, x2, x3, y1, y2, y3] = transform.data;
            // prettier-ignore
            TFB.Transform.createTransform(
                this.builder,
                ox, oy, oz,
                x1, x2, x3,
                y1, y2, y3
            );
        }

        const localTransformRef = this.builder.endVector();

        const meshesItemsOffset = TFB.Meshes.createMeshesItemsVector(
            this.builder,
            geometriesItems,
        );

        // prettier-ignore
        const coordinatesOffset = TFB.Transform.createTransform(
            this.builder,
            coordinates.px, coordinates.py, coordinates.pz,
            coordinates.dxx, coordinates.dxy, coordinates.dxz,
            coordinates.dyx, coordinates.dyy, coordinates.dyz
        );

        TFB.Meshes.startMeshes(this.builder);
        TFB.Meshes.addCoordinates(this.builder, coordinatesOffset);
        TFB.Meshes.addGlobalTransforms(this.builder, globalTransforms);
        TFB.Meshes.addShells(this.builder, shells);
        TFB.Meshes.addRepresentations(this.builder, representationsOffsets);
        TFB.Meshes.addSamples(this.builder, samplesOffset);
        TFB.Meshes.addLocalTransforms(this.builder, localTransformRef);
        TFB.Meshes.addMaterials(this.builder, materials);
        TFB.Meshes.addCircleExtrusions(this.builder, circleExtrusions);
        TFB.Meshes.addMeshesItems(this.builder, meshesItemsOffset);
        const modelMesh = TFB.Meshes.endMeshes(this.builder);

        return {
            modelMesh,
            localIDs,
            maxLocalID,
            classes,
            guids,
            guidItems
        };
    }

    private clean() {
        this._builder?.clear();
        this._builder = null;
    }
}