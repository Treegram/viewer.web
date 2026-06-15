import { ITool, Viewer } from "@treegram/viewer-core";

import * as THREE from "three";

import React, { useState } from "react";

// ThatOpen / IFC.js
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

export interface HighlighterToolOptions {
    color?: THREE.Color;
    opacity?: number;
    transparent?: boolean;
    renderedFaces?: number;
    excludeIds?: string[];
    multiple?: "none" | "shiftKey" | "ctrlKey";
    zoomFactor?: number;
    zoomToSelection?: boolean;
}

export class HighlighterTool implements ITool<HighlighterToolOptions> {
    /** {@link Disposable.onDisposed} */
    readonly onDisposed = new OBC.Event<string>();

    name = "Highlighter";

    private active = false;
    private viewer: Viewer;
    private components: OBC.Components;
    private activeWorld: OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
    >;
    private options: HighlighterToolOptions = {
        color: new THREE.Color("#bcf124"),
        opacity: 1,
        transparent: false,
        renderedFaces: 1,
        excludeIds: [],
        multiple: "none",
        zoomFactor: 1.5,
        zoomToSelection: false
    };
    private fragments: OBC.FragmentsManager;
    private highlighter: OBF.Highlighter;

    readonly onItemsSelected = new OBC.Event<string[]>();
    readonly onBeforeItemsSelected = new OBC.Event<string[]>();

    constructor(viewer: Viewer) {
        this.viewer = viewer;
        this.activeWorld = viewer.getWorld() as OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>;
        this.components = viewer.getComponents();

        this.fragments = this.components.get(OBC.FragmentsManager);
        this.components.get(OBC.Raycasters).get(this.activeWorld);
        this.highlighter = this.components.get(OBF.Highlighter);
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

    setupOptions(options?: HighlighterToolOptions): void {
        if (options?.color) {
            this.options.color = options.color;
        }
        if (options?.opacity) {
            this.options.opacity = options.opacity;
        }
        if (options?.transparent !== undefined) {
            this.options.transparent = options.transparent;
        }
        if (options?.renderedFaces) {
            this.options.renderedFaces = options.renderedFaces;
        }
        if (options?.excludeIds) {
            this.options.excludeIds = options.excludeIds;
        }
        if (options?.multiple) {
            this.options.multiple = options.multiple;
        }
        if (options?.zoomFactor) {
            this.options.zoomFactor = options.zoomFactor;
        }
        if (options?.zoomToSelection) {
            this.options.zoomToSelection = options.zoomToSelection;
        }
    }

    updateOptions(options: Partial<HighlighterToolOptions>): void {
        if (options?.color) {
            this.options.color = options.color;
        }
        if (options?.opacity) {
            this.options.opacity = options.opacity;
        }
        if (options?.transparent !== undefined) {
            this.options.transparent = options.transparent;
        }
        if (options?.renderedFaces) {
            this.options.renderedFaces = options.renderedFaces;
        }
        if (options?.excludeIds) {
            this.options.excludeIds = options.excludeIds;
        }
        if (options?.multiple) {
            this.options.multiple = options.multiple;
        }
        if (options?.zoomFactor) {
            this.options.zoomFactor = options.zoomFactor;
        }
        if (options?.zoomToSelection) {
            this.options.zoomToSelection = options.zoomToSelection;
        }
    }

    async activate(): Promise<void> {
        if (this.active) return;
        this.active = true;

        if (!this.fragments.initialized) {
            await this.initFragments();
        }

        this.highlighter.setup({
            world: this.activeWorld,
            selectMaterialDefinition: {
                color: this.options.color!,
                opacity: this.options.opacity!,
                transparent: this.options.transparent!,
                renderedFaces: this.options.renderedFaces!
            }
        });
        this.highlighter.multiple = this.options.multiple!;
        this.highlighter.zoomFactor = this.options.zoomFactor!;
        this.highlighter.zoomToSelection = this.options.zoomToSelection!;

        this.highlighter.events.select.onBeforeHighlight.add(async (modelIdMap) => {
            const promises = [];
            for (const [modelId, localIds] of Object.entries(modelIdMap)) {
                const model = this.fragments.list.get(modelId);
                if (!model) continue;
                promises.push(model.getGuidsByLocalIds([...localIds]));
            }

            const ids = (await Promise.all(promises)).filter((id): id is string[] => id !== undefined).flat();
            this.onBeforeItemsSelected.trigger(ids);

            // console.log("About to select items for models: ", modelIdMap);
        });

        this.highlighter.events.select.onHighlight.add(async (modelIdMap) => {
            const promises = [];
            for (const [modelId, localIds] of Object.entries(modelIdMap)) {
                const model = this.fragments.list.get(modelId);
                if (!model) continue;
                promises.push(model.getGuidsByLocalIds([...localIds]));
            }

            const ids = (await Promise.all(promises)).filter((id): id is string[] => id !== undefined).flat();
            this.onItemsSelected.trigger(ids);

            // console.log("Something was selected for models: ", modelIdMap);
        });

        this.highlighter.events.select.onClear.add(() => {
            this.onItemsSelected.trigger([]);

            // console.log("Selection was cleared");
        });

        this.highlighter.enabled = true;
    }

    async deactivate(): Promise<void> {
        if (!this.active) return;
        this.active = false;

        if (this.fragments.list.size > 0) {
            await this.highlighter.clear();
        }

        this.highlighter.enabled = false;
        this.onItemsSelected.reset();
    }

    async highlightItems(ids: string[], removePrevious: boolean = true, zoomToSelection: boolean = true, isPicking: boolean = false): Promise<void> {
        // Highlight items from charged models
        if (!this.fragments.initialized) {
            await this.initFragments();
        }

        const modelIdMap: OBC.ModelIdMap = {};
        const excludeModelIdMap: OBC.ModelIdMap = {};

        for (const [, model] of this.fragments.list) {
            const localIds = await model.getLocalIdsByGuids(ids);
            const filtered = localIds.filter((id): id is number => id !== null);
            if (filtered.length > 0) {
                modelIdMap[model.modelId] = new Set(filtered);
            }

            const excludeLocalIds = await model.getLocalIdsByGuids(this.options.excludeIds!);
            const excludeFiltered = excludeLocalIds.filter((id): id is number => id !== null);
            if (excludeFiltered.length > 0) {
                excludeModelIdMap[model.modelId] = new Set(excludeFiltered);
            }
        }

        await this.highlighter.highlightByID("select", modelIdMap, removePrevious, zoomToSelection, excludeModelIdMap, isPicking);
    }

    /** Dispose the tool */
    dispose() {
        this.onDisposed.reset();
    }

    getUI(): React.ReactNode {
        const tool = this;

        const HighlighterUI: React.FC = () => {
            const [idsText, setIdsText] = useState("");

            const handleHighlightItems = () => {
                const ids = idsText
                    .split(",")
                    .map(x => x.trim())
                    .filter(x => x.length > 0);

                tool.highlightItems(ids);
            };

            return (
                <div style={{ display: "flex", gap: "10px", padding: "6px" }}>
                    <input
                        type="text"
                        placeholder="Liste d’IDs séparés par virgule"
                        value={idsText}
                        onChange={(e) => setIdsText(e.target.value)}
                        style={{ flex: 1 }}
                    />

                    <button onClick={handleHighlightItems}>
                        Highlight items
                    </button>
                </div>
            );
        };

        return <HighlighterUI />;
    }
}