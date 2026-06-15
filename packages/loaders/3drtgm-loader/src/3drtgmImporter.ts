import * as fb from "flatbuffers";
import * as THREE from "three";
import { MathUtils } from "three";
import pako from "pako";
import { vec3 } from "gl-matrix";
import * as TFB from "@thatopen/fragments";

class GeometryModelObject {
    color: Float32Array;
    matrix?: Float32Array;
    geometryIndex: number;
    productLabel: number;
    workspaceUid?: number;
    objectUid?: number;
    instanceLabel: number;
    isTransformed?: boolean;

    constructor() {
        this.color! = new Float32Array(3);
        this.matrix = undefined;
        this.geometryIndex! = 0;
        this.productLabel! = 0;
        this.instanceLabel! = 0;
        this.isTransformed = false;
    }
}

class GeometryObject {
    color: Float32Array;
    vertices: number[];
    faces: number[];
    normals: number[];
    edgeVertices: number[];
    boundingBox: BoundingBox;

    constructor() {
        this.color = new Float32Array(4);
        this.vertices = [];
        this.faces = [];
        this.normals = [];
        this.edgeVertices = [];
        this.boundingBox = new BoundingBox();
    }
}

class BoundingBox {
    Min: { X: number | null; Y: number | null; Z: number | null };
    Max: { X: number | null; Y: number | null; Z: number | null };

    constructor() {
        this.Min = { X: null, Y: null, Z: null };
        this.Max = { X: null, Y: null, Z: null };
    }
}

class Style {
    id: number;
    r: number;
    g: number;
    b: number;
    opacity: number;

    constructor(id: number, r: number, g: number, b: number, opacity: number) {
        this.id = id;
        this.r = r;
        this.g = g;
        this.b = b;
        this.opacity = opacity;
    }
}

class Product {
    entityLabel: number;
    workspaceUid: number;
    metaObjectUid: number;
    revision?: number;
    someUInt16: number;
    values: number[];

    constructor(
        entityLabel: number,
        workspaceUid: number,
        metaObjectUid: number,
        revision: number | undefined,
        someUInt16: number,
        values: number[]
    ) {
        this.entityLabel = entityLabel;
        this.workspaceUid = workspaceUid;
        this.metaObjectUid = metaObjectUid;
        this.revision = revision;
        this.someUInt16 = someUInt16;
        this.values = values;
    }
}

class Geometry {
    numberOfInstances: number;
    productLabel?: number;
    ifcType?: number;
    instanceLabel?: number;
    styleLabel?: number;
    instances?: any[];
    geometryVersion?: number;
    numberOfGeometryVertices?: number;
    numberOfGeometryTriangles?: number;
    vertices?: number[];
    numberOfGeometryFaces?: number;
    faces?: any[];

    constructor(
        numberOfInstances: number,
        productLabel?: number,
        ifcType?: number,
        instanceLabel?: number,
        styleLabel?: number,
        instances?: any[],
        geometryVersion?: number,
        numberOfGeometryVertices?: number,
        numberOfGeometryTriangles?: number,
        vertices?: number[],
        numberOfGeometryFaces?: number,
        faces?: any[]
    ) {
        this.numberOfInstances = numberOfInstances;
        this.productLabel = productLabel;
        this.ifcType = ifcType;
        this.instanceLabel = instanceLabel;
        this.styleLabel = styleLabel;
        this.instances = instances;
        this.geometryVersion = geometryVersion;
        this.numberOfGeometryVertices = numberOfGeometryVertices;
        this.numberOfGeometryTriangles = numberOfGeometryTriangles;
        this.vertices = vertices;
        this.numberOfGeometryFaces = numberOfGeometryFaces;
        this.faces = faces;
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
 * An importer to convert 3drtgm file into fragments.
 */
export class _3drtgmImporter {
    private _builder: fb.Builder | null = null;

    private get builder() {
        if (!this._builder) {
            throw new Error("Fragments: Builder not initialized");
        }
        return this._builder;
    }

    /**
     * Processes 3drtgm data and converts it into a fragments format.
     * @param data Configuration object for processing.
     * @param data.id Id
     * @param data.bytes Raw 3drtgm file data as Uint8Array.
     * @param data.raw Whether to return raw uncompressed data. If false, the output fragments will be smaller.
     * @param data.readFromCallback Whether to read data from a callback function. Useful for node.js.
     * @param data.readCallback Callback function to read 3drtgm data. Useful for node.js.
     * @param data.progressCallback Callback progress function.
     */
    async process(data: TFB.ProcessData): Promise<Uint8Array> {
        this._builder = new fb.Builder(1024);

        if (!data.bytes) {
            throw new Error("process: data.bytes is required but was undefined");
        }
        const parsed = this.parse3drtgm(data.bytes);

        const guid = data.id ?? MathUtils.generateUUID();
        const guidRef = this.builder.createString(guid);

        const { modelMesh, localIDs, classes, maxLocalID, guids, guidItems } = this.transformToFragment(parsed);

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

    private transformToFragment(dataParsed: {
        products: Product[],
        geometries: GeometryObject[],
        geometryModels: GeometryModelObject[]
    }) {
        const maxLocalID = dataParsed.products.length;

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
        const materialIDMap = new Map<string, { id: number; color: number[] }>();

        const classes: string[] = [];

        // Create geometry
        const geometriesItems: number[] = [];
        let itemCounter = 0;

        TFB.Meshes.startGlobalTransformsVector(this.builder, dataParsed.products.length);

        // const itemCategories = new Map<string, number>();
        // const categoriesIds: number[] = [];
        const localIds: number[] = [];

        const guids: string[] = [];
        const guidItems: number[] = [];

        for (let i = 0; i < dataParsed.products.length; i++) {
            const currentItem = dataParsed.products[dataParsed.products.length - 1 - i];

            geometriesItems.push(itemCounter++);

            localIDs.push(dataParsed.products[i].entityLabel);

            const itemIndex = dataParsed.products.length - 1 - i;

            // prettier-ignore
            TFB.Transform.createTransform(
                this.builder,
                0, 0, 0,
                1, 0, 0,
                0, 0, -1
            );

            //   const categoryIndex = itemCategories.get(category)!;
            //   categoriesIds.unshift(categoryIndex);
            localIds.unshift(currentItem.entityLabel);
            itemIDMap.set(currentItem.entityLabel, itemIndex);

            guids.push(`H${dataParsed.products[i].workspaceUid + 1}::H${dataParsed.products[i].metaObjectUid}`);
            guidItems.push(i);

            classes.push("Default");
        }

        const globalTransforms = this.builder.endVector();

        // Create Shells
        const shellsOffsets: number[] = [];

        for (let g = 0; g < dataParsed.geometries.length; g++) {
            const geometryData = dataParsed.geometries[g];

            //   if (geometryData.geometry.type !== TFB.RepresentationClass.SHELL) {
            //     continue;
            //   }

            const points = geometryData.vertices;
            const profiles = geometryData.faces;

            const ushortMaxValue = 65000; // It's 65535, but we leave some margin
            const isBigShell = points.length / 3 > ushortMaxValue;

            const shellType = isBigShell ? TFB.ShellType.BIG : TFB.ShellType.NONE;

            TFB.Shell.startPointsVector(this.builder, points.length / 3);
            for (let i = 0; i < points.length; i += 3) {
                const x = points[points.length - 1 - i - 2];
                const y = points[points.length - 1 - i - 1];
                const z = points[points.length - 1 - i];
                TFB.FloatVector.createFloatVector(this.builder, x, y, z);
            }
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

        TFB.Meshes.startRepresentationsVector(this.builder, dataParsed.geometries.length);

        const geometryClassesCounter = new Map<number, number>();

        geometryClassesCounter.set(TFB.RepresentationClass.SHELL, dataParsed.geometries.length); // Assuming all are shells

        const tempMin = new THREE.Vector3();
        const tempMax = new THREE.Vector3();

        for (let g = 0; g < dataParsed.geometries.length; g++) {
            const index = dataParsed.geometries.length - 1 - g;
            const currentGeometry = dataParsed.geometries[index];
            const bbox = currentGeometry.boundingBox;
            //geometryIDMap.set(index, index);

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
        }

        const representationsOffsets = this.builder.endVector();

        let materialCounter = 0;
        for (const item of dataParsed.geometryModels) {
            const geometry = dataParsed.geometries[item.geometryIndex];
            const colorID = geometry.color.toString();
            if (!materialIDMap.has(colorID)) {
                const color = Array.from(geometry.color, (n) => Math.round(n * 255));
                materialIDMap.set(colorID, { id: materialCounter++, color });
            }
        }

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

        let sampleCount = dataParsed.geometryModels.length;
        // for (const item of items) {
        //   sampleCount += item.element.geometries.length;
        // }

        TFB.Meshes.startSamplesVector(this.builder, sampleCount);

        for (let g = 0; g < dataParsed.geometryModels.length; g++) {
            const currentItem = dataParsed.geometryModels[dataParsed.geometryModels.length - 1 - g];

            const itemID = itemIDMap.get(currentItem.productLabel!)!;

            //const geoms = dataParsed.geometries[currentItem.geometryIndex];
            //for (let i = 0; i < geoms.length; i++) {
            const geometry = dataParsed.geometries[currentItem.geometryIndex];
            const geometryID = currentItem.geometryIndex;
            const materialID = materialIDMap.get(geometry.color.toString())!.id;
            // const transformID = geometry.localTransformID || 0;

            if (currentItem.isTransformed === true && currentItem.matrix) {
                localTransforms.push({
                    id: dataParsed.geometryModels.length - 1 - g,
                    data: [currentItem.matrix[12], currentItem.matrix[13], currentItem.matrix[14], currentItem.matrix[0], currentItem.matrix[1], 0, currentItem.matrix[4], currentItem.matrix[5], 0]
                });
            } else {
                localTransforms.push({
                    id: dataParsed.geometryModels.length - 1 - g,
                    data: [0, 0, 0, 1, 0, 0, 0, 1, 0]
                });
            }

            TFB.Sample.createSample(
                this.builder,
                itemID,
                materialID,
                geometryID,
                g
            );
            //}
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
            //   modelGeometries,
            //   modelAlignments,
        };
    }

    private parse3drtgm(data: Uint8Array): {
        products: Product[],
        geometries: GeometryObject[],
        geometryModels: GeometryModelObject[]
    } {
        //Binary Reading
        const cursor = { value: 0 };
        const magicNumber = this.readInt32(data, cursor);
        const version = this.readByte(data, cursor);
        const numberOfGeometries = this.readInt32(data, cursor);
        const numberOfVertices = this.readInt32(data, cursor);
        const numberOfTriangles = this.readInt32(data, cursor);
        const numberOfMatrices = this.readInt32(data, cursor);
        const numberOfProducts = this.readInt32(data, cursor);
        const numberOfStyles = this.readInt32(data, cursor);
        const factor = 1.0 / this.readSingle(data, cursor);
        const numberOfRegions = this.readInt16(data, cursor);

        //Regions
        const regions = [];
        let i = 0;
        let j = 0;
        let k = 0;
        for (i = 0; i < numberOfRegions; i++) {
            const region = [];
            region.push(this.readInt32(data, cursor));

            region.push(this.readSingle(data, cursor));
            region.push(this.readSingle(data, cursor));
            region.push(this.readSingle(data, cursor));

            region.push(this.readSingle(data, cursor));
            region.push(this.readSingle(data, cursor));
            region.push(this.readSingle(data, cursor));

            region.push(this.readSingle(data, cursor));
            region.push(this.readSingle(data, cursor));
            region.push(this.readSingle(data, cursor));
            regions.push(region);
        }

        //Styles
        const styles: Style[] = [];
        for (i = 0; i < numberOfStyles; i++) {
            styles.push(new Style(
                this.readInt32(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor)
            ));
        }

        //Products    
        const products: Product[] = [];
        for (i = 0; i < numberOfProducts; i++) {
            const entityLabel = this.readInt32(data, cursor);
            const workspaceUid = this.readInt32(data, cursor);
            const metaObjectUid = this.readInt32(data, cursor);
            let revision: number | undefined = undefined;
            if (magicNumber === 51688471) {
                revision = this.readInt32(data, cursor);
            }
            const someUInt16 = this.readUInt16(data, cursor);
            const values = [
                this.readSingle(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor),
                this.readSingle(data, cursor)
            ];
            products.push(new Product(entityLabel, workspaceUid, metaObjectUid, revision, someUInt16, values));
        }

        //Progression constiable
        // const percent = 0;
        // const oldPercent = 0;

        //Geometries
        const geometries: Geometry[] = [];
        for (i = 0; i < numberOfGeometries; i++) {
            const numberOfInstances = this.readInt32(data, cursor);
            let productLabel: number | undefined = undefined;
            let ifcType: number | undefined = undefined;
            let instanceLabel: number | undefined = undefined;
            let styleLabel: number | undefined = undefined;
            let instances: any[] | undefined = undefined;
            //Normal Object
            if (numberOfInstances === 1) {
                productLabel = this.readInt32(data, cursor);
                ifcType = this.readUInt16(data, cursor);
                instanceLabel = this.readUInt32(data, cursor);
                styleLabel = this.readInt32(data, cursor);
            } else {
                instances = [];
                for (let j = 0; j < numberOfInstances; j++) {
                    const instance = [];
                    productLabel = this.readInt32(data, cursor);
                    instance.push(productLabel);
                    ifcType = this.readUInt16(data, cursor);
                    instance.push(ifcType);
                    instanceLabel = this.readUInt32(data, cursor);
                    instance.push(instanceLabel);
                    styleLabel = this.readInt32(data, cursor);
                    instance.push(styleLabel);
                    //matrice
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instance.push(this.readDouble(data, cursor));
                    instances.push(instance);
                }
            }
            const geometryVersion = this.readByte(data, cursor);
            const numberOfGeometryVertices = this.readInt32(data, cursor);
            const numberOfGeometryTriangles = this.readInt32(data, cursor);
            const vertices: number[] = [];
            for (let j = 0; j < numberOfGeometryVertices; j++) {
                vertices.push(this.readSingle(data, cursor));
                vertices.push(this.readSingle(data, cursor));
                vertices.push(this.readSingle(data, cursor));
            }
            const numberOfGeometryFaces = this.readInt32(data, cursor);
            const faces: any[] = [];
            for (let j = 0; j < numberOfGeometryFaces; j++) {
                const face = [];
                const indices = [];
                const normals = [];
                const numberOfFaceTriangles = this.readInt32(data, cursor);
                face.push(numberOfFaceTriangles);
                if (numberOfFaceTriangles > 0) {
                    normals.push(this.readByte(data, cursor));
                    normals.push(this.readByte(data, cursor));
                    if (numberOfGeometryVertices <= 255) {
                        for (k = 0; k < numberOfFaceTriangles * 3; k++) {
                            indices.push(this.readByte(data, cursor));
                        }
                    } else if (numberOfGeometryVertices <= 65535) {
                        for (k = 0; k < numberOfFaceTriangles * 3; k++) {
                            indices.push(this.readUInt16(data, cursor));
                        }
                    } else {
                        for (k = 0; k < numberOfFaceTriangles * 3; k++) {
                            indices.push(this.readInt32(data, cursor));
                        }
                    }
                } else {
                    if (numberOfGeometryVertices <= 255) {
                        for (k = 0; k < -numberOfFaceTriangles * 3; k++) {
                            indices.push(this.readByte(data, cursor));
                            normals.push(this.readByte(data, cursor));
                            normals.push(this.readByte(data, cursor));
                        }
                    } else if (numberOfGeometryVertices <= 65535) {
                        for (k = 0; k < -numberOfFaceTriangles * 3; k++) {
                            indices.push(this.readUInt16(data, cursor));
                            normals.push(this.readByte(data, cursor));
                            normals.push(this.readByte(data, cursor));
                        }
                    } else {
                        for (k = 0; k < -numberOfFaceTriangles * 3; k++) {
                            indices.push(this.readInt32(data, cursor));
                            normals.push(this.readByte(data, cursor));
                            normals.push(this.readByte(data, cursor));
                        }
                    }
                }
                face.push(normals);
                face.push(indices);
                faces.push(face);
            }
            geometries.push(new Geometry(
                numberOfInstances,
                productLabel,
                ifcType,
                instanceLabel,
                styleLabel,
                instances,
                geometryVersion,
                numberOfGeometryVertices,
                numberOfGeometryTriangles,
                vertices,
                numberOfGeometryFaces,
                faces
            ));
        }

        //Bounding Box
        const boundingBox = new BoundingBox();
        //Geometry contains default informations like original color, non transform vertices
        const geometryObjects: GeometryObject[] = [];
        //Geometry Models will contains transform informations like modified color, translated vertices and also includes every instances
        const geometryModelObjects: GeometryModelObject[] = [];

        //Create Arrays
        geometries.forEach((geometry, geometryObjectIndex) => {
            //Geometry
            const geometryObject = new GeometryObject();
            //Color
            let color = new Float32Array([0.5, 0.5, 0.5]);
            let opacity = 1.0;
            if (geometry.numberOfInstances === 1) {
                const styleId = geometry.styleLabel;
                let foundColor = false;
                styles.forEach((style) => {
                    if (!foundColor) {
                        if (style.id === styleId) {
                            color = new Float32Array([style.r, style.g, style.b]);
                            opacity = style.opacity;
                            foundColor = true;
                        }
                    }
                });
            }
            geometryObject.color = new Float32Array([color[0], color[1], color[2], opacity]);

            if (geometry.vertices) {
                for (let i = 0, l = geometry.vertices.length / 3; i < l; i++) {
                    const verticeIndex = i * 3;
                    const x = geometry.vertices[verticeIndex] * factor;
                    const y = geometry.vertices[verticeIndex + 1] * factor;
                    const z = geometry.vertices[verticeIndex + 2] * factor;

                    geometryObject.vertices.push(x, y, z);

                    //min max X
                    if (geometryObject.boundingBox.Min.X === null || x < geometryObject.boundingBox.Min.X) {
                        geometryObject.boundingBox.Min.X = x;
                    }
                    if (geometryObject.boundingBox.Max.X === null || x > geometryObject.boundingBox.Max.X) {
                        geometryObject.boundingBox.Max.X = x;
                    }
                    //min max Y
                    if (geometryObject.boundingBox.Min.Y === null || y < geometryObject.boundingBox.Min.Y) {
                        geometryObject.boundingBox.Min.Y = y;
                    }
                    if (geometryObject.boundingBox.Max.Y === null || y > geometryObject.boundingBox.Max.Y) {
                        geometryObject.boundingBox.Max.Y = y;
                    }
                    //min max Z
                    if (geometryObject.boundingBox.Min.Z === null || z < geometryObject.boundingBox.Min.Z) {
                        geometryObject.boundingBox.Min.Z = z;
                    }
                    if (geometryObject.boundingBox.Max.Z === null || z > geometryObject.boundingBox.Max.Z) {
                        geometryObject.boundingBox.Max.Z = z;
                    }
                }
            }

            //Faces and Normals
            //One Normal/Face in geometry but in GeometryModel, it will be 3 normals/face.
            if (geometry.faces) {
                for (let i = 0, l = geometry.faces.length; i < l; i++) {
                    //Face Array represent all realistic face or circular face, not triangle, the index 2 of faceArray contains the triangles.
                    for (let j = 0, m = geometry.faces[i][2].length / 3; j < m; j++) {                      

                        //Cross Vector Computation
                        //A triangle is represent by 3 Vertices and each vertices has 3 coordinates.
                        //Pushing vertices Index 
                        geometryObject.faces.push(geometry.faces[i][2][j * 3], geometry.faces[i][2][j * 3 + 1], geometry.faces[i][2][j * 3 + 2]);
                        //Getting the vertices coordinates
                        const p1 = vec3.fromValues(geometryObject.vertices[geometry.faces[i][2][j * 3] * 3], geometryObject.vertices[geometry.faces[i][2][j * 3] * 3 + 1], geometryObject.vertices[geometry.faces[i][2][j * 3] * 3 + 2]);
                        const p2 = vec3.fromValues(geometryObject.vertices[geometry.faces[i][2][j * 3 + 1] * 3], geometryObject.vertices[geometry.faces[i][2][j * 3 + 1] * 3 + 1], geometryObject.vertices[geometry.faces[i][2][j * 3 + 1] * 3 + 2]);
                        const p3 = vec3.fromValues(geometryObject.vertices[geometry.faces[i][2][j * 3 + 2] * 3], geometryObject.vertices[geometry.faces[i][2][j * 3 + 2] * 3 + 1], geometryObject.vertices[geometry.faces[i][2][j * 3 + 2] * 3 + 2]);

                        const u = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), p2, p1));
                        const v = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), p3, p1));
                        const currentNormal = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), u, v));
                        geometryObject.normals.push(currentNormal[0], currentNormal[1], currentNormal[2]);
                    }
                }
            }

            //Edges
            const faceObjectArray = [];
            if (geometryObject.faces) {
                for (let i = 0; i < geometryObject.faces.length; i += 3) {
                    let faceObject = {
                        face: [] as number[],
                        normal: [] as number[]
                    };
                    faceObject.face.push(geometryObject.faces[i], geometryObject.faces[i + 1], geometryObject.faces[i + 2]);
                    faceObject.normal.push(geometryObject.normals[i], geometryObject.normals[i + 1], geometryObject.normals[i + 2]);
                    faceObjectArray.push(faceObject);
                }
            }
            let thresholdAngle = 15;
            geometryObject.edgeVertices = this.createEdgesVertices(geometryObject.vertices, faceObjectArray, thresholdAngle);

            //Push geometry
            geometryObjects.push(geometryObject);

            //Geometry Model
            let geometryModelObject = new GeometryModelObject();
            //Normal Case
            if (geometry.numberOfInstances === 1) {
                geometryModelObject.color = geometryObject.color;
                geometryModelObject.matrix = undefined;
                geometryModelObject.geometryIndex = geometryObjectIndex;
                geometryModelObject.productLabel = geometry.productLabel!;

                const foundProduct = products.find(p => p.entityLabel === geometry.productLabel) ?? null;

                if (foundProduct !== null) {
                    geometryModelObject.workspaceUid = foundProduct.workspaceUid!;
                    geometryModelObject.objectUid = foundProduct.metaObjectUid!;
                }

                geometryModelObject.instanceLabel = geometry.instanceLabel!;
                geometryModelObjects.push(geometryModelObject);
            }
            //Instances Case
            else {
                if (geometry.instances) {
                    geometry.instances.forEach(function (instance) {
                        geometryModelObject = new GeometryModelObject();

                        const styleId = instance[3];
                        let foundColor = false;
                        styles.forEach((style) => {
                            if (!foundColor) {
                                if (style.id === styleId) {
                                    color = new Float32Array([style.r, style.g, style.b]);
                                    opacity = style.opacity;
                                    foundColor = true;
                                }
                            }
                        });

                        geometryModelObject.color = new Float32Array([color[0], color[1], color[2], opacity]);

                        geometryModelObject.matrix = new Float32Array([
                            instance[4], instance[5], instance[6], instance[7], //column 0
                            instance[8], instance[9], instance[10], instance[11], //column 1
                            instance[12], instance[13], instance[14], instance[15], //column 2
                            instance[16] * factor, instance[17] * factor, instance[18] * factor, instance[19]
                        ]);

                        geometryModelObject.geometryIndex = geometryObjectIndex;
                        geometryModelObject.isTransformed = true;
                        geometryModelObject.productLabel = instance[0];

                        const foundProduct = products.find(p => p.entityLabel === geometryModelObject.productLabel) ?? null;

                        if (foundProduct !== null) {
                            geometryModelObject.workspaceUid = foundProduct.workspaceUid!;
                            geometryModelObject.objectUid = foundProduct.metaObjectUid!;
                        }

                        geometryModelObject.instanceLabel = instance[2];
                        geometryModelObjects.push(geometryModelObject);
                    });
                }
            }

            //min max X
            if (geometryObject.boundingBox.Min.X && (boundingBox.Min.X === null || geometryObject.boundingBox.Min.X < boundingBox.Min.X)) {
                boundingBox.Min.X = geometryObject.boundingBox.Min.X;
            }
            if (geometryObject.boundingBox.Max.X && (boundingBox.Max.X === null || geometryObject.boundingBox.Max.X > boundingBox.Max.X)) {
                boundingBox.Max.X = geometryObject.boundingBox.Max.X;
            }
            //min max Y
            if (geometryObject.boundingBox.Min.Y && (boundingBox.Min.Y === null || geometryObject.boundingBox.Min.Y < boundingBox.Min.Y)) {
                boundingBox.Min.Y = geometryObject.boundingBox.Min.Y;
            }
            if (geometryObject.boundingBox.Max.Y && (boundingBox.Max.Y === null || geometryObject.boundingBox.Max.Y > boundingBox.Max.Y)) {
                boundingBox.Max.Y = geometryObject.boundingBox.Max.Y;
            }
            //min max Z
            if (geometryObject.boundingBox.Min.Z && (boundingBox.Min.Z === null || geometryObject.boundingBox.Min.Z < boundingBox.Min.Z)) {
                boundingBox.Min.Z = geometryObject.boundingBox.Min.Z;
            }
            if (geometryObject.boundingBox.Max.Z && (boundingBox.Max.Z === null || geometryObject.boundingBox.Max.Z > boundingBox.Max.Z)) {
                boundingBox.Max.Z = geometryObject.boundingBox.Max.Z;
            }

            //progress
            // percent = 55 + Math.ceil((geometryObjectIndex * 100 / numberOfGeometries) * (45 / 100)); // 55% to 100% of total load
            // if (percent !== oldPercent && percent < 100) {
            //     oldPercent = percent;
            //     self.postMessage({ mission: "progress", percent: percent, info: "Processing Geometry : " + geometryObjectIndex + "/" + numberOfGeometries });
            // }
        });

        return {
            products: products,
            geometries: geometryObjects,
            geometryModels: geometryModelObjects
        };
    }

    private clean() {
        this._builder?.clear();
        this._builder = null;
    }



    //Edge creation
    private createEdgesVertices(
        vertices: number[],
        faceObjectArray: { face: number[]; normal: number[] }[],
        thresholdAngle: number
    ) {
        thresholdAngle = (thresholdAngle !== undefined) ? thresholdAngle : 1;

        let thresholdDot = Math.cos(thresholdAngle * (2 * Math.PI / 360));

        let edge = [0, 0];
        let hash: { [key: string]: { vert1: number; vert2: number; face1: number; face2: number | undefined } } = {};

        function sortFunction(a: number, b: number) {
            return a - b;
        }

        for (let i = 0, l = faceObjectArray.length; i < l; i++) {
            let face = faceObjectArray[i].face;

            for (let j = 0; j < 3; j++) {
                edge[0] = face[j];
                edge[1] = face[(j + 1) % 3];
                edge.sort(sortFunction);

                let key = edge.toString();

                if (hash[key] === undefined) {

                    hash[key] = { vert1: edge[0], vert2: edge[1], face1: i, face2: undefined };

                } else {

                    hash[key].face2 = i;

                }
            }
        }

        let coords = [];

        for (let key in hash) {
            let h = hash[key];

            // An edge is only rendered if the angle (in degrees) between the face normals of the adjoining faces exceeds this value. default = 1 degree.

            let negateNormal2: vec3 | undefined = undefined;
            if (h.face2 !== undefined) {
                negateNormal2 = vec3.create();
                vec3.negate(negateNormal2, faceObjectArray[h.face2].normal);
            }

            if (
                h.face2 === undefined ||
                (vec3.dot(faceObjectArray[h.face1].normal, faceObjectArray[h.face2].normal) <= thresholdDot &&
                    negateNormal2 !== undefined &&
                    vec3.dot(faceObjectArray[h.face1].normal, negateNormal2) <= thresholdDot)
            ) {
                coords.push(vertices[h.vert1 * 3]);
                coords.push(vertices[h.vert1 * 3 + 1]);
                coords.push(vertices[h.vert1 * 3 + 2]);

                coords.push(vertices[h.vert2 * 3]);
                coords.push(vertices[h.vert2 * 3 + 1]);
                coords.push(vertices[h.vert2 * 3 + 2]);
            }
        }

        return coords;
    }



    // Méthodes de lecture des données binaires
    private readInt32(byteArray: Uint8Array, cursor: { value: number }): number {
        const byte1 = this.readByte(byteArray, cursor);
        const byte2 = this.readByte(byteArray, cursor);
        const byte3 = this.readByte(byteArray, cursor);
        const byte4 = this.readByte(byteArray, cursor);
        return this.convertBytesToSignedDecimal([byte1, byte2, byte3, byte4]);
    }

    private readInt16(byteArray: Uint8Array, cursor: { value: number }): number {
        const byte1 = this.readByte(byteArray, cursor);
        const byte2 = this.readByte(byteArray, cursor);
        return this.convertBytesToSignedDecimal([byte1, byte2]);
    }

    private readUInt32(byteArray: Uint8Array, cursor: { value: number }): number {
        const byte1 = this.readByte(byteArray, cursor);
        const byte2 = this.readByte(byteArray, cursor);
        const byte3 = this.readByte(byteArray, cursor);
        const byte4 = this.readByte(byteArray, cursor);
        return this.convertBytesToUnsignedDecimal([byte1, byte2, byte3, byte4]);
    }

    private readUInt16(byteArray: Uint8Array, cursor: { value: number }): number {
        const byte1 = this.readByte(byteArray, cursor);
        const byte2 = this.readByte(byteArray, cursor);
        return this.convertBytesToUnsignedDecimal([byte1, byte2]);
    }

    private readByte(byteArray: Uint8Array, cursor: { value: number }): number {
        if (cursor.value >= byteArray.length)
            throw "End of array reached";
        const byte = byteArray[cursor.value];
        cursor.value += 1;
        return byte;
    }

    // Norme IEEE 754
    private readSingle(byteArray: Uint8Array, cursor: { value: number }): number {
        const byte1 = this.readByte(byteArray, cursor);
        const byte2 = this.readByte(byteArray, cursor);
        const byte3 = this.readByte(byteArray, cursor);
        const byte4 = this.readByte(byteArray, cursor);

        const sign = this.truncateByte(byte4, 7);
        const exponent = this.convertBytesToUnsignedDecimal([byte3, byte4], 7, 15) - 127;
        const mantisse = this.convertBytesToMantissa([byte3, byte2, byte1], 1);

        let leadingByte = 1;
        if (exponent === -127) {
            leadingByte = 0;
        }

        if (sign)
            return - (leadingByte + mantisse) * Math.pow(2, exponent);
        else
            return (leadingByte + mantisse) * Math.pow(2, exponent);
    }

    private readDouble(byteArray: Uint8Array, cursor: { value: number }): number {
        const byte1 = this.readByte(byteArray, cursor);
        const byte2 = this.readByte(byteArray, cursor);
        const byte3 = this.readByte(byteArray, cursor);
        const byte4 = this.readByte(byteArray, cursor);
        const byte5 = this.readByte(byteArray, cursor);
        const byte6 = this.readByte(byteArray, cursor);
        const byte7 = this.readByte(byteArray, cursor);
        const byte8 = this.readByte(byteArray, cursor);

        const sign = this.truncateByte(byte8, 7);
        const exponent = this.convertBytesToUnsignedDecimal([byte7, byte8], 4, 15) - 1023;
        const mantisse = this.convertBytesToMantissa([byte7, byte6, byte5, byte4, byte3, byte2, byte1], 4);

        let leadingByte = 1;
        if (exponent === -1023) {
            leadingByte = 0;
        }

        if (sign)
            return - (leadingByte + mantisse) * Math.pow(2, exponent);
        else
            return (leadingByte + mantisse) * Math.pow(2, exponent);
    }

    private convertBytesToSignedDecimal(bytes: number[], start: number | null = null, end: number | null = null): number {
        const unsignedDecimal = this.convertBytesToUnsignedDecimal(bytes, start = null, end = null);
        const sign = this.truncateByte(bytes[bytes.length - 1], 7, 8);
        if (sign) {
            const limit = Math.pow(2, bytes.length * 8);
            return unsignedDecimal - limit;
        } else {
            return unsignedDecimal;
        }
    }

    private convertBytesToUnsignedDecimal(bytes: number[], start: number | null = null, end: number | null = null): number {
        if (start === null)
            start = 0;
        if (end === null)
            end = bytes.length * 8;

        if (start > 7 || end < (bytes.length * 8 - 7)) {
            throw "If byte should be excluded, please exclude it from the array";
        }
        let sum = 0;
        let currentBit = 0;
        bytes.forEach((byte) => {
            if (currentBit === 0) {
                if (start === 0 && end >= currentBit + 8) {
                    sum += byte;
                }
                else if (end >= currentBit + 8) {
                    sum += this.truncateByte(byte, start, 8);
                } else {
                    sum += this.truncateByte(byte, start, end);
                }
                currentBit += 8;
            }
            else if (currentBit + 8 >= end) {
                sum += this.truncateByte(byte, 0, end - currentBit) * Math.pow(2, (currentBit - start));
                currentBit += 8;
            }
            else {
                sum += byte * Math.pow(2, (currentBit - start));
                currentBit += 8;
            }
        });
        return sum;
    }

    private convertBytesToMantissa(bytes: number[], start: number | null = null, end: number | null = null): number {
        if (start === null)
            start = 0;
        if (end === null)
            end = bytes.length * 8;

        if (start > 7 || end < (bytes.length * 8 - 7)) {
            throw "Wrong offsets, if byte should be excluded, please exclude it from the array";
        }
        let sum = 0.0;
        let currentBit = 2.0;
        let index = 0;
        bytes.forEach(function (byte) {
            let offset = 0;
            let endOffset = 0;
            if (index === 0)
                offset = start;
            else if (index === bytes.length - 1)
                endOffset = bytes.length * 8 - end;
            for (let i = 7 - offset; i >= endOffset; i--) {
                let bit = 0;
                if (i === 0)
                    bit = byte - (byte >>> 1) * 2;
                else if (i === 7)
                    bit = byte >>> 7;
                else
                    bit = (byte >>> i) - (byte >>> (i + 1)) * 2;
                sum += bit / currentBit;
                currentBit *= 2.0;
            }
            index += 1;
        });
        return sum;
    }

    private truncateByte(byte: number, start?: number, end?: number): number {
        if (start === undefined)
            start = 0;
        if (end === undefined)
            end = 8;
        if (start < 0 || end > 8 || end - start > 8 || end - start <= 0)
            throw "Wrong inputs, interval should be betweend 0 and 8 and the length to be returned should not be more than the byte itself";
        let result = 0;
        let valueOutOfRange = 0;

        if (start === 0 && end === 8) {
            result = byte;
        } else if (start === 0) {
            valueOutOfRange = (byte >>> end) * Math.pow(2, end);
            result = byte - valueOutOfRange;
        } else if (end === 8) {
            result = byte >>> start;
        } else {
            valueOutOfRange = (byte >>> end) * Math.pow(2, end);
            result = byte - valueOutOfRange;
            result = result >>> start;
        }
        return result;
    }
}