import { ITool, Viewer } from "@treegram/viewer-core";

import React, { useState } from "react";

// ThatOpen / IFC.js
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

type CameraView = "Default" | "Front" | "Back" | "Top" | "Right" | "Left";

export interface CameraToolOptions { }

export class CameraTool implements ITool<CameraToolOptions> {
    /** {@link Disposable.onDisposed} */
    readonly onDisposed = new OBC.Event<string>();

    name = "CameraTool";

    private active = false;
    private container: HTMLElement;
    private components: OBC.Components;
    private activeWorld: OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
    >;
    private options: CameraToolOptions = {};

    constructor(viewer: Viewer) {
        this.container = viewer.getContainer();
        this.activeWorld = viewer.getWorld() as OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>;
        this.components = viewer.getComponents();
    }

    setupOptions(options?: CameraToolOptions): void { }

    updateOptions(options: Partial<CameraToolOptions>): void { }

    async activate(): Promise<void> {
        if (this.active) return;
        this.active = true;
    }

    async deactivate(): Promise<void> {
        if (!this.active) return;
        this.active = false;
    }

    async setCameraView(view: CameraView): Promise<void> {
        const distance = 100;
        let position: [number, number, number] = [0, 0, 0];
        const target: [number, number, number] = [0, 0, 0];

        switch (view) {
            case "Front":
                position = [0, 0, distance];
                break;
            case "Back":
                position = [0, 0, -distance];
                break;
            case "Top":
                position = [0, distance, 0];
                break;
            case "Right":
                position = [distance, 0, 0];
                break;
            case "Left":
                position = [-distance, 0, 0];
                break;
            case "Default":
            default:
                position = [100, 100, 100];
                break;
        }

        await this.activeWorld.camera.controls.setLookAt(...position, ...target, true);
    }

    setNavigationMode(mode: OBC.NavModeID): void {
        this.activeWorld.camera.set(mode);
    }

    /** Dispose the tool */
    dispose() {
        this.onDisposed.reset();
    }

    getUI(): React.ReactNode {
        const tool = this;

        const CameraToolUI: React.FC = () => {
            const [activeView, setActiveView] = useState<CameraView>("Default");
            const [activeMode, setActiveMode] = useState<OBC.NavModeID>("Orbit");

            const handleView = async (view: CameraView) => {
                setActiveView(view);
                await tool.setCameraView(view);
            };

            const handleMode = (mode: OBC.NavModeID) => {
                setActiveMode(mode);
                tool.setNavigationMode(mode);
            }

            const views: CameraView[] = ["Default", "Front", "Back", "Top", "Right", "Left"];
            const modes: OBC.NavModeID[] = ["Orbit", "FirstPerson", "Plan"];

            return (
                <div style={{ display: "flex", gap: "8px", padding: "6px" }}>
                    {views.map((view) => (
                        <button
                            key={view}
                            onClick={() => handleView(view)}
                            style={{
                                padding: "6px 10px",
                                backgroundColor: activeView === view ? "#286FB7" : "#eee",
                                color: activeView === view ? "#fff" : "#000",
                                border: "1px solid #ccc",
                                borderRadius: "4px",
                                cursor: "pointer",
                            }}
                        >
                            {view}
                        </button>
                    ))}

                    <select
                        onChange={(e) => handleMode(e.target.value as OBC.NavModeID)}
                        style={{ marginLeft: "12px", padding: "6px", borderRadius: "4px" }}
                    >
                        {modes.map((mode) => (
                            <option key={mode} value={mode}>
                                {mode}
                            </option>
                        ))}
                    </select>
                </div>
            );
        };

        return <CameraToolUI />;
    }
}