import { ITool, IMeasureTool, Viewer } from "@treegram/viewer-core";
import { MeasureData, MeasureFragmentConverter } from "@treegram/converters-measure-fragment";
import { Line } from "@treegram/tools-draw-line";
import { Area } from "@treegram/tools-draw-polygon";

import * as THREE from "three";

// ThatOpen / IFC.js
import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

export interface SaveToolOptions {
    modelId?: string;
    lodMode?: FRAGS.LodMode;
    clearAfterSave?: boolean;
}

export class SaveTool implements ITool<SaveToolOptions> {
    /** {@link Disposable.onDisposed} */
    readonly onDisposed = new OBC.Event<string>();

    name = "Save";

    private active = false;
    private viewer: Viewer;
    private components: OBC.Components;
    private activeWorld: OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
    >;
    private options: SaveToolOptions = {
        modelId: "default",
        clearAfterSave: false,
        lodMode: FRAGS.LodMode.DEFAULT
    };
    private fragments: OBC.FragmentsManager;

    private converter: MeasureFragmentConverter;

    constructor(viewer: Viewer) {
        this.viewer = viewer;
        this.activeWorld = viewer.getWorld() as OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>;
        this.components = viewer.getComponents();

        this.fragments = this.components.get(OBC.FragmentsManager);

        this.converter = new MeasureFragmentConverter();
    }

    private async initFragments(): Promise<void> {
        const githubUrl = "https://thatopen.github.io/engine_fragment/resources/worker.mjs";
        const fetchedUrl = await fetch(githubUrl);
        const workerBlob = await fetchedUrl.blob();
        const workerFile = new File([workerBlob], "worker.mjs", {
            type: "text/javascript",
        });
        const workerUrl = URL.createObjectURL(workerFile);

        // const workerUrl = new URL("../../../../resources/worker.mjs", import.meta.url);

        this.fragments.init(workerUrl.toString());
    }

    setupOptions(options?: SaveToolOptions): void {
        if (options?.modelId) {
            this.options.modelId = options.modelId;
        }
        if (options?.clearAfterSave !== undefined) {
            this.options.clearAfterSave = options.clearAfterSave;
        }
        if (options?.lodMode !== undefined) {
            this.options.lodMode = options.lodMode;
        }
    }

    updateOptions(options: Partial<SaveToolOptions>): void {
        if (options?.modelId) {
            this.options.modelId = options.modelId;
        }
        if (options?.clearAfterSave !== undefined) {
            this.options.clearAfterSave = options.clearAfterSave;
        }
        if (options?.lodMode !== undefined) {
            this.options.lodMode = options.lodMode;
        }
    }

    async activate(): Promise<void> {
        if (this.active) return;
        this.active = true;
    }

    async deactivate(): Promise<void> {
        if (!this.active) return;
        this.active = false;
    }

    async save(): Promise<FRAGS.FragmentsModel> {
        const measures: MeasureData[] = [];

        const tools = this.viewer.getTools();

        const polygonTool = tools.get("DrawPolygon") as IMeasureTool<Area>;
        if (polygonTool) {
            polygonTool.getMeasures().forEach(element => {
                measures.push(
                    {
                        id: element.id,
                        points: [...element.points],
                        boundingbox: element.boundingBox!,
                        normal: element.plane!.normal,
                        color: element.color.clone().convertLinearToSRGB(),
                        alpha: element.alpha,
                        type: "AREA",
                        measureRepresentation: element.measureRepresentation,
                        dataInformations: element.dataInformations
                    }
                )
            });
        }

        const lineTool = tools.get("DrawLine") as IMeasureTool<Line>;
        if (lineTool) {
            lineTool.getMeasures().forEach(element => {
                measures.push(
                    {
                        id: element.id,
                        points: [element.start, element.end],
                        boundingbox: new THREE.Box3().setFromPoints([element.start, element.end]),
                        normal: new THREE.Vector3(), // element.plane!.normal,
                        color: element.color.clone().convertLinearToSRGB(),
                        alpha: element.alpha,
                        type: "LINE",
                        measureRepresentation: element.measureRepresentation,
                        dataInformations: element.dataInformations
                    }
                )
            });
        }

        let model: FRAGS.FragmentsModel | undefined;

        if (!this.fragments.initialized) {
            await this.initFragments();
        }

        model = this.fragments.list.get(this.options.modelId!);
        let bytes: Uint8Array;
        if (model) {
            const bufferModel = new Uint8Array(await model.getBuffer(true));
            const measuresIdsToRemove: string[] = Array.from(this.viewer.getItemsToDelete());
            const measuresToUpdate: FRAGS.DataSet<MeasureData> = this.viewer.getItemsToUpdate();

            if (measures.length > 0 || measuresIdsToRemove.length > 0 || measuresToUpdate.size > 0) {
                bytes = await this.converter.process({
                    id: model.modelId,
                    bufferModel: bufferModel,
                    measures: measures,
                    measuresIdsToRemove: measuresIdsToRemove,
                    measuresToUpdate: measuresToUpdate
                });

                // Update charged model
                model = await this.fragments.core.load(bytes as any, {
                    modelId: this.options.modelId!
                });
            }

            this.viewer.resetItemsToDelete();
            this.viewer.resetItemsToUpdate();
        }
        else {
            bytes = await this.converter.process({ measures: measures });

            // Update charged model
            model = await this.fragments.core.load(bytes as any, {
                modelId: this.options.modelId!
            });
        }        

        if (!model) {
            throw new Error("Impossible de charger le modèle");
        }

        model.setLodMode(this.options.lodMode || FRAGS.LodMode.DEFAULT);

        if (this.options.clearAfterSave) {
            if (polygonTool) {
                polygonTool.clear();
            }
            if (lineTool) {
                lineTool.clear();
            }
        }

        // Test
        // const fragsBuffer = await model.getBuffer(false);
        // const fileFrag = new File([fragsBuffer], `${model.modelId}.frag`);
        // const link = document.createElement("a");
        // link.href = URL.createObjectURL(fileFrag);
        // link.download = fileFrag.name;
        // link.click();
        // URL.revokeObjectURL(link.href);

        return model;
    }

    /** Dispose the tool */
    dispose() {
        this.onDisposed.reset();
    }

    getUI(): React.ReactNode {
        const tool = this;

        const SaveUI: React.FC = () => {
            const handleSave = () => {
                tool.save();
            };

            return (
                <div style={{ display: "flex", gap: "10px", padding: "6px" }}>
                    <button onClick={handleSave}>
                        Save & donwload
                    </button>
                </div>
            );
        };

        return <SaveUI />;
    }
}