import * as fb from "flatbuffers";
import * as THREE from "three";
import { MathUtils } from "three";
import pako from "pako";
import * as TFB from "@thatopen/fragments";

export declare interface MeasureData {
    id: string;
    points: THREE.Vector3[];
    boundingbox: THREE.Box3;
    normal: THREE.Vector3;
    color: THREE.Color;
    alpha: number;
    type: "AREA" | "LINE" | "POLYLINE" | "CLOSEDPOLYLINE";
    measureRepresentation: "LINE_VOLUME" | "LINE_IMPRINT" | "POLYLINE_PANEL" | "EXTRUSION" | "LINE_VOLUME_OFFSET" | "FINE_SURFACE" | "DISK";
    dataInformations: Record<string, unknown> | undefined;
}

export declare interface ProcessMeasure {
    id?: string;
    measures: MeasureData[];
    measuresIdsToRemove?: string[];
    measuresToUpdate?: TFB.DataSet<MeasureData>;
    bufferModel?: Uint8Array;
    raw?: boolean;
    progressCallback?: (progress: number, data: TFB.ProgressData) => void;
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
 * A converter from measure to fragment
 */
export class MeasureFragmentConverter {
    private _builder: fb.Builder | null = null;

    private get builder() {
        if (!this._builder) {
            throw new Error("Fragments: Builder not initialized");
        }
        return this._builder;
    }

    /**
       * Processes measure data and converts it into a fragments format.
       * @param data Configuration object for processing.
       * @param data.id Id
       * @param data.measures List of measures object.
       * @param data.bufferModel Buffer of current model to merge with measures.
       * @param data.raw Whether to return raw uncompressed data. If false, the output fragments will be smaller.
       * @param data.progressCallback Callback progress function.
       */
    async process(data: ProcessMeasure): Promise<Uint8Array> {
        this._builder = new fb.Builder(1024);

        if (!data.measures) {
            throw new Error("process: data.measure is required but was undefined");
        }

        const guid = data.id ?? MathUtils.generateUUID();
        const guidRef = this.builder.createString(guid);

        let measures = data.measures;
        if (data.bufferModel) {
            const fromModel = this.transformToMeasureData(data.bufferModel);
            if (data.measuresIdsToRemove) {
                for (const idToRemove of data.measuresIdsToRemove) {
                    const index = fromModel.findIndex((m) => m.id.toLowerCase() === idToRemove.toLowerCase());
                    if (index !== -1) {
                        fromModel.splice(index, 1);
                    }
                }
            }
            if (data.measuresToUpdate) {
                for (const measureToUpdate of data.measuresToUpdate) {
                    const index = fromModel.findIndex((m) => m.id.toLowerCase() === measureToUpdate.id.toLowerCase());
                    if (index !== -1) {
                        fromModel[index].color = measureToUpdate.color;
                        fromModel[index].type = measureToUpdate.type;
                        fromModel[index].measureRepresentation = measureToUpdate.measureRepresentation;
                        fromModel[index].dataInformations = measureToUpdate.dataInformations;
                    }
                }
            }
            measures = fromModel.concat(measures);
        }

        const { modelMesh, localIDs, classes, attributes, maxLocalID, guids, guidItems } = this.transformToFragment(measures);

        const metadataOffset = this.builder.createString(JSON.stringify({}));
        const uniqueAttributesVector = TFB.Model.createUniqueAttributesVector(this.builder, []);
        const relNamesVector = TFB.Model.createRelationNamesVector(this.builder, []);
        const localIdsVector = TFB.Model.createLocalIdsVector(this.builder, localIDs);

        const classesOffset = classes.map((name) =>
            this.builder.createSharedString(name)
        );
        const categoriesVector = TFB.Model.createCategoriesVector(this.builder, classesOffset);

        const attributesOffset: number[] = [];
        for (const attribute of attributes) {
            const attrOffset = this.builder.createSharedString(attribute);
            const dataAttributeVector = TFB.Attribute.createDataVector(this.builder, [attrOffset]);
            const attributeOffset = TFB.Attribute.createAttribute(this.builder, dataAttributeVector);
            attributesOffset.push(attributeOffset);
        }
        const attributesVector = TFB.Model.createAttributesVector(this.builder, attributesOffset);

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

    private transformToFragment(measures: MeasureData[]) {
        // viewer vers monde réel
        const maxLocalID = measures.length;

        const localIDs: number[] = [];

        // prettier-ignore
        const coordinates: TransformData = {
            dxx: 1, dxy: 0, dxz: 0,
            dyx: 0, dyy: 1, dyz: 0,
            px: 0, py: 0, pz: 0,
        };

        const localTransforms: IfcLocalTransform[] = [];

        const itemIDMap = new Map<number, number>();
        const materialIDMap = new Map<string, { id: number; color: number[] }>();

        const classes: string[] = [];
        const attributes: string[] = [];

        // Create geometry
        const geometriesItems: number[] = [];
        let itemCounter = 0;

        TFB.Meshes.startGlobalTransformsVector(this.builder, measures.length);

        const localIds: number[] = [];

        const guids: string[] = [];
        const guidItems: number[] = [];

        for (let i = 0; i < measures.length; i++) {
            geometriesItems.push(itemCounter++);

            localIDs.push(i);

            const itemindex = measures.length - 1 - i;

            // const normal = measures[itemindex].normal.clone();
            // const normalize = normal.normalize();
            // const vectorOffset = normalize.multiplyScalar(this.renderOffset);

            // prettier-ignore
            TFB.Transform.createTransform(
                this.builder,
                // px, py, pz,
                // dxx,dxy,dxz,
                // dyx,dyy,dyz

                // vectorOffset.x, vectorOffset.y, vectorOffset.z,
                0, 0, 0,
                1, 0, 0,
                0, 0, -1
            );

            localIds.unshift(itemindex);
            itemIDMap.set(itemindex, itemindex);

            guids.push(measures[i].id);
            guidItems.push(i);

            classes.push(measures[i].type);
            
            attributes.push(JSON.stringify({ measureRepresentation: measures[i].measureRepresentation, dataInformations: measures[i].dataInformations }));
        }

        const globalTransforms = this.builder.endVector();

        // Create Shells
        const shellsOffsets: number[] = [];

        for (let g = 0; g < measures.length; g++) {
            const geometryData = measures[g];

            let points = geometryData.points;
            if (geometryData.type == "LINE") {
                if (geometryData.measureRepresentation == "LINE_IMPRINT") {
                    points = this.getLineImprintPoints(
                        geometryData.points[0], 
                        geometryData.points[1], 
                        new THREE.Vector3(0, 1, 0), 
                        this.getDataAttr<number>(geometryData.dataInformations, "thickness", 0.2)
                    );
                    geometryData.boundingbox = new THREE.Box3().setFromPoints(points);
                }
                else if (geometryData.measureRepresentation == "LINE_VOLUME") {
                    points = this.getLineImprintWithLengthPoints(
                        geometryData.points[0], 
                        geometryData.points[1], 
                        new THREE.Vector3(0, 1, 0), 
                        this.getDataAttr<number>(geometryData.dataInformations, "thickness", 0.4), 
                        this.getDataAttr<number>(geometryData.dataInformations, "length", 0)
                    );
                    geometryData.boundingbox = new THREE.Box3().setFromPoints(points);
                }
                else if (geometryData.measureRepresentation == "LINE_VOLUME_OFFSET") {
                    points = this.getLineImprintWithLengthPoints(
                        geometryData.points[0], 
                        geometryData.points[1], 
                        new THREE.Vector3(0, 1, 0), 
                        this.getDataAttr<number>(geometryData.dataInformations, "thickness", 0.4), 
                        this.getDataAttr<number>(geometryData.dataInformations, "length", 0)
                    );
                    geometryData.boundingbox = new THREE.Box3().setFromPoints(points);
                }
            }

            const shellType = TFB.ShellType.NONE;

            TFB.Shell.startPointsVector(this.builder, points.length);
            for (let i = 0; i < points.length; i += 1) {
                const x = points[points.length - 1 - i].x;
                const y = points[points.length - 1 - i].y;
                const z = points[points.length - 1 - i].z;
                TFB.FloatVector.createFloatVector(this.builder, x, -z, y); //transfo vers monde réel
            }
            const pointsOffset = this.builder.endVector();

            const profilesOffsets: number[] = [];
            const holesOffsets: number[] = [];
            const bigProfilesOffsets: number[] = [];
            const bigHolesOffsets: number[] = [];

            switch (geometryData.type) {
                case "LINE":
                    let indicesL: number[] = [];
                    for (let i = 2; i < 6; i += 1) { // Les 4 points des coins du rectangle
                        indicesL.push(i);
                    }
                    let indicesLOffset = TFB.ShellProfile.createIndicesVector(
                        this.builder,
                        indicesL,
                    );
                    let profileLOffset = TFB.ShellProfile.createShellProfile(
                        this.builder,
                        indicesLOffset,
                    );
                    profilesOffsets.push(profileLOffset);

                    break;
                case "AREA":
                    // Profile sense
                    let indicesA: number[] = [];
                    for (let i = 0; i < points.length; i += 1) {
                        indicesA.push(i);
                    }
                    let indicesAOffset = TFB.ShellProfile.createIndicesVector(
                        this.builder,
                        indicesA,
                    );
                    let profileAOffset = TFB.ShellProfile.createShellProfile(
                        this.builder,
                        indicesAOffset,
                    );
                    profilesOffsets.push(profileAOffset);

                    // Profile reverse sense
                    indicesA = [];
                    for (let i = points.length - 1; i >= 0; i -= 1) {
                        indicesA.push(i);
                    }
                    indicesAOffset = TFB.ShellProfile.createIndicesVector(
                        this.builder,
                        indicesA,
                    );
                    profileAOffset = TFB.ShellProfile.createShellProfile(
                        this.builder,
                        indicesAOffset,
                    );
                    profilesOffsets.push(profileAOffset);
                    break;
                case "POLYLINE":
                    for (let j = 0; j < points.length - 1; j += 1) {
                        const indicesP = [j, j + 1];
                        const indicesOffset = TFB.ShellProfile.createIndicesVector(
                            this.builder,
                            indicesP,
                        );
                        const profileOffset = TFB.ShellProfile.createShellProfile(
                            this.builder,
                            indicesOffset,
                        );
                        profilesOffsets.push(profileOffset);
                    }
                    break;
                case "CLOSEDPOLYLINE":
                    for (let j = 0; j < points.length - 1; j += 1) {
                        const indicesCP = [j, j + 1];
                        const indicesOffset = TFB.ShellProfile.createIndicesVector(
                            this.builder,
                            indicesCP,
                        );
                        const profileOffset = TFB.ShellProfile.createShellProfile(
                            this.builder,
                            indicesOffset,
                        );
                        profilesOffsets.push(profileOffset);
                    }
                    const indicesFinal = TFB.ShellProfile.createIndicesVector(
                        this.builder,
                        [points.length - 1, 0],
                    );
                    const profileFinal = TFB.ShellProfile.createShellProfile(
                        this.builder,
                        indicesFinal,
                    );
                    profilesOffsets.push(profileFinal);
                    break;
                default:
                    break;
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

        // for (let g = 0; g < measures.length; g++) {
        //     const geometryData = measures[g];

        //     if (geometryData.type != "LINE") continue;

        //     const points = geometryData.points;

        //     if (points.length < 2)
        //         continue;

        //     const axisOffsets: number[] = [];
        //     const radius = 0.001;
        //     const indicesArray = [0];
        //     const typesArray = [1];

        //     TFB.Axis.startCircleCurvesVector(this.builder, 0);
        //     const circleCurvesOffset = this.builder.endVector();

        //     TFB.Axis.startWiresVector(this.builder, 1);
        //     TFB.Wire.createWire(this.builder, points[0].x, -points[0].z, points[0].y, points[1].x, -points[1].z, points[1].y);
        //     const wiresOffset = this.builder.endVector();

        //     const ordersOffset = TFB.Axis.createOrderVector(this.builder, indicesArray);
        //     const axisPartsOffset = TFB.Axis.createPartsVector(this.builder, typesArray);

        //     TFB.Axis.startWireSetsVector(this.builder, 0);
        //     const wireSetOffset = this.builder.endVector();

        //     TFB.Axis.startAxis(this.builder);
        //     TFB.Axis.addCircleCurves(this.builder, circleCurvesOffset);
        //     TFB.Axis.addOrder(this.builder, ordersOffset);
        //     TFB.Axis.addWires(this.builder, wiresOffset);
        //     TFB.Axis.addWireSets(this.builder, wireSetOffset);
        //     TFB.Axis.addParts(this.builder, axisPartsOffset);
        //     const axisOffset = TFB.Axis.endAxis(this.builder);
        //     axisOffsets.push(axisOffset);

        //     const axisVectorOffset = TFB.CircleExtrusion.createAxesVector(
        //         this.builder,
        //         axisOffsets,
        //     );

        //     const radiusOffset = TFB.CircleExtrusion.createRadiusVector(this.builder, [
        //         radius,
        //     ]);

        //     TFB.CircleExtrusion.startCircleExtrusion(this.builder);
        //     TFB.CircleExtrusion.addAxes(this.builder, axisVectorOffset);
        //     TFB.CircleExtrusion.addRadius(this.builder, radiusOffset);
        //     const ceOffset = TFB.CircleExtrusion.endCircleExtrusion(this.builder);

        //     circleExtrusionsOffsets.push(ceOffset);
        // }

        const circleExtrusions = TFB.Meshes.createCircleExtrusionsVector(
            this.builder,
            circleExtrusionsOffsets,
        );

        // Create representations
        TFB.Meshes.startRepresentationsVector(this.builder, measures.length);

        const geometryClassesCounter = new Map<number, number>();

        for (let g = 0; g < measures.length; g++) {
            const index = measures.length - 1 - g;
            const currentGeometry = measures[index];
            // const geometryClass = currentGeometry.type === 'LINE' ? TFB.RepresentationClass.CIRCLE_EXTRUSION : TFB.RepresentationClass.SHELL; //currentGeometry.geometry.type;
            const geometryClass = TFB.RepresentationClass.SHELL;

            let previousCount = geometryClassesCounter.get(geometryClass);
            if (previousCount === undefined) {
                previousCount = -1;
            }
            geometryClassesCounter.set(geometryClass, previousCount + 1);
        }

        const tempmin = new THREE.Vector3();
        const tempmax = new THREE.Vector3();

        for (let g = 0; g < measures.length; g++) {
            const index = measures.length - 1 - g;
            const currentGeometry = measures[index];
            const bbox = currentGeometry.boundingbox;

            // const geometryClass = currentGeometry.type === 'LINE' ? TFB.RepresentationClass.CIRCLE_EXTRUSION : TFB.RepresentationClass.SHELL; //currentGeometry.geometry.type;
            const geometryClass = TFB.RepresentationClass.SHELL;
            const geomindex = geometryClassesCounter.get(geometryClass);
            if (geomindex === undefined) {
                throw new Error("Fragments: Malformed geometry definition");
            }
            geometryClassesCounter.set(geometryClass, geomindex - 1);

            tempmin.set(bbox.min.x!, bbox.min.y!, bbox.min.z!);
            tempmax.set(bbox.max.x!, bbox.max.y!, bbox.max.z!);
            const distance = tempmin.distanceTo(tempmax);

            // 1000 kilometers as max bounding box
            if (distance > 999999) {
                console.log(`Infinity bounding box: ${index}`);
                bbox.min.x = 0;
                bbox.min.y = 0;
                bbox.min.z = 0;
                bbox.max.x = 0.1;
                bbox.max.y = 0.1;
                bbox.max.z = 0.1;
            }

            // prettier-ignore
            TFB.Representation.createRepresentation(
                this.builder,
                geomindex,
                bbox.min.x, -bbox.max.z, bbox.min.y,
                bbox.max.x, -bbox.min.z, bbox.max.y,
                geometryClass
            );
        }

        const representationsOffsets = this.builder.endVector();

        let materialCounter = 0;
        for (const item of measures) {
            const colorID = `${item.color.getHexString()}_${Math.round(item.alpha * 255)}`;
            if (!materialIDMap.has(colorID)) {
                const color = Array.from(item.color, (n) => Math.round(n * 255));
                color.push(Math.round(item.alpha * 255));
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

        let sampleCount = measures.length;

        TFB.Meshes.startSamplesVector(this.builder, sampleCount);

        for (let g = 0; g < measures.length; g++) {
            const currentItem = measures[measures.length - 1 - g];

            const itemID = itemIDMap.get(measures.length - 1 - g)!;

            // const geometry = dataParsed.geometries[currentItem.geometryIndex];
            const geometryID = measures.length - 1 - g;
            const colorID = `${currentItem.color.getHexString()}_${Math.round(currentItem.alpha * 255)}`;
            const materialID = materialIDMap.get(colorID)!.id;

            // if (currentItem.isTransformed === true && currentItem.matrix) {
            //     localTransforms.push({
            //         id: dataParsed.geometryModels.length - 1 - g,
            //         data: [currentItem.matrix[12], currentItem.matrix[13], currentItem.matrix[14], currentItem.matrix[0], currentItem.matrix[1], 0, currentItem.matrix[4], currentItem.matrix[5], 0]
            //     });
            // } else {
            localTransforms.push({
                id: measures.length - 1 - g,
                data: [0, 0, 0, 1, 0, 0, 0, 1, 0]
            });
            // }

            TFB.Sample.createSample(
                this.builder,
                itemID,
                materialID,
                geometryID,
                g
            );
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
            attributes,
            guids,
            guidItems
            //   modelGeometries,
            //   modelAlignments,
        };
    }

    private transformToMeasureData(bufferModel: Uint8Array): MeasureData[] {
        const measures: MeasureData[] = [];

        const currentModel = TFB.Model.getRootAsModel(new fb.ByteBuffer(bufferModel));

        const mesh = currentModel.meshes()!;

        // Shells
        for (let i = 0; i < mesh.shellsLength(); i++) {
            const shell = mesh.shells(i)!;
            const sample = mesh.samples(i)!;

            const id = currentModel.guids(i);

            const points: THREE.Vector3[] = [];
            for (let j = 0; j < shell.pointsLength(); j++) {
                const point = shell.points(j);
                points.push(new THREE.Vector3(point!.x(), point!.z(), -point!.y())); //transfo vers viewer
            }

            const bboxmin = mesh.representations(i)!.bbox()!.min();
            const bboxmax = mesh.representations(i)!.bbox()!.max();
            const boundingbox = new THREE.Box3(    //transfo vers coords viewer
                new THREE.Vector3(bboxmin!.x(), bboxmin!.z(), -bboxmax!.y()),
                new THREE.Vector3(bboxmax!.x(), bboxmax!.z(), -bboxmin!.y()),
            );

            const material = mesh.materials(sample.material())!;
            const color = new THREE.Color(material.r() / 255, material.g() / 255, material.b() / 255);
            const alpha = material.a() / 255;

            const type = currentModel.categories(i) as MeasureData["type"];

            let measureRepresentation: MeasureData["measureRepresentation"] = "LINE_IMPRINT";
            let dataInformations: Record<string, unknown> | undefined = undefined;
            const attributes = currentModel.attributes(i)
            if (attributes) {
                const data = attributes.data(0);
                if (data){
                    const data_json = JSON.parse(data);
                    measureRepresentation = data_json.measureRepresentation as MeasureData["measureRepresentation"];
                    dataInformations = data_json.dataInformations as MeasureData["dataInformations"];
                }
            }

            measures.push({
                id: id,
                points: points,
                boundingbox: boundingbox,
                normal: new THREE.Vector3(),
                color: color,
                alpha: alpha,
                type: type,
                measureRepresentation: measureRepresentation,
                dataInformations: dataInformations
            });
        }

        // Circle Extrusions
        for (let i = 0; i < mesh.circleExtrusionsLength(); i++) {
            const circle = mesh.circleExtrusions(i)!;
            const sample = mesh.samples(i)!;

            const id = currentModel.guids(i);

            const start = circle.axes(0)!.wires(0)!.p1();
            const end = circle.axes(0)!.wires(0)!.p2();

            const bboxmin = mesh.representations(i)!.bbox()!.min();
            const bboxmax = mesh.representations(i)!.bbox()!.max();
            const boundingbox = new THREE.Box3(
                new THREE.Vector3(bboxmin!.x(), bboxmin!.z(), -bboxmax!.y()),
                new THREE.Vector3(bboxmax!.x(), bboxmax!.z(), -bboxmin!.y()),
            );

            const material = mesh.materials(sample.material())!;
            const color = new THREE.Color(material.r() / 255, material.g() / 255, material.b() / 255);
            const alpha = material.a() / 255;

            const type = currentModel.categories(i) as MeasureData["type"];

            let measureRepresentation: MeasureData["measureRepresentation"] = "LINE_IMPRINT";
            let dataInformations: Record<string, unknown> | undefined = undefined;
            const attributes = currentModel.attributes(i)
            if (attributes) {
                const data = attributes.data(0);
                if (data){
                    const data_json = JSON.parse(data);
                    measureRepresentation = data_json.measureRepresentation as MeasureData["measureRepresentation"];
                    dataInformations = data_json.dataInformations as MeasureData["dataInformations"];
                }
            }

            measures.push({
                id: id,
                points: [new THREE.Vector3(start!.x(), start!.z(), -start!.y()), new THREE.Vector3(end!.x(), end!.z(), -end!.y())],
                boundingbox: boundingbox,
                normal: new THREE.Vector3(),
                color: color,
                alpha: alpha,
                type: type,
                measureRepresentation: measureRepresentation,
                dataInformations: dataInformations
            });
        }

        return measures;
    }

    private getDataAttr<T>(dataInformations: Record<string, unknown> | undefined, attr: string, defaultValue: T): T {
        if (dataInformations) {
            if (dataInformations[attr]) {
                try {
                    return dataInformations[attr] as T;
                } catch (error) {}
            }
        }

        return defaultValue;
    }

    private getCylinderPoints(start: THREE.Vector3, end: THREE.Vector3, radius: number, segments: number): THREE.Vector3[] {
        const line = new THREE.Vector3().subVectors(end, start);
        let normal = new THREE.Vector3(0, 0, 0);
        if (line.x != 0 || line.z != 0) {
            normal = new THREE.Vector3().crossVectors(line, new THREE.Vector3(0, 1, 0)).normalize();
        }
        else {
            normal = new THREE.Vector3().crossVectors(line, new THREE.Vector3(1, 0, 0)).normalize();
        }

        const startVertices: THREE.Vector3[] = [];
        const endVertices: THREE.Vector3[] = [];

        const firstStartPoint = new THREE.Vector3().addVectors(start, normal.clone().multiplyScalar(radius));
        startVertices.push(firstStartPoint);
        const firstEndPoint = new THREE.Vector3().addVectors(end, normal.clone().multiplyScalar(radius));
        endVertices.push(firstEndPoint);

        const angleIncrement = (2 * Math.PI) / segments;

        for (let i = 1; i < segments; i++) {
            const angle = i * angleIncrement;
            const rotationMatrix = new THREE.Matrix4().makeRotationAxis(line.clone().normalize(), angle);
            const rotatedNormal = normal.clone().applyMatrix4(rotationMatrix).normalize();
            startVertices.push(new THREE.Vector3().addVectors(start, rotatedNormal.clone().multiplyScalar(radius)));
            endVertices.push(new THREE.Vector3().addVectors(end, rotatedNormal.clone().multiplyScalar(radius)));
        }

        return [start, end, ...startVertices, ...endVertices];
    }

    private getLineImprintPoints(start: THREE.Vector3, end: THREE.Vector3, normalPlan: THREE.Vector3, thickness: number): THREE.Vector3[] {
        const line = new THREE.Vector3().subVectors(end, start);
        const perp = new THREE.Vector3().crossVectors(normalPlan, line).normalize();

        const cornerVertices: THREE.Vector3[] = [];
        cornerVertices.push(new THREE.Vector3().addVectors(end, perp.clone().multiplyScalar(thickness / 2)));
        cornerVertices.push(new THREE.Vector3().addVectors(start, perp.clone().multiplyScalar(thickness / 2)));
        cornerVertices.push(new THREE.Vector3().addVectors(start, perp.clone().multiplyScalar(-thickness / 2)));
        cornerVertices.push(new THREE.Vector3().addVectors(end, perp.clone().multiplyScalar(-thickness / 2)));

        return [start, end, ...cornerVertices];
    }

    private getLineImprintWithLengthPoints(start: THREE.Vector3, end: THREE.Vector3, normalPlan: THREE.Vector3, thickness: number, length: number): THREE.Vector3[] {
        const middlePt = new THREE.Vector3().addVectors(end, start).multiplyScalar(0.5);
        const line = new THREE.Vector3().subVectors(end, start).normalize();
        const perp = new THREE.Vector3().crossVectors(normalPlan, line).normalize();

        let newStart = start;
        let newEnd = end;
        if (length > 0) {
            newStart = new THREE.Vector3().addVectors(middlePt, line.clone().multiplyScalar(-length / 2));
            newEnd = new THREE.Vector3().addVectors(middlePt, line.clone().multiplyScalar(length / 2));
        }

        const cornerVertices: THREE.Vector3[] = [];
        cornerVertices.push(new THREE.Vector3().addVectors(newEnd, perp.clone().multiplyScalar(thickness / 2)));
        cornerVertices.push(new THREE.Vector3().addVectors(newStart, perp.clone().multiplyScalar(thickness / 2)));
        cornerVertices.push(new THREE.Vector3().addVectors(newStart, perp.clone().multiplyScalar(-thickness / 2)));
        cornerVertices.push(new THREE.Vector3().addVectors(newEnd, perp.clone().multiplyScalar(-thickness / 2)));

        return [start, end, ...cornerVertices];
    }

    private clean() {
        this._builder?.clear();
        this._builder = null;
    }
}