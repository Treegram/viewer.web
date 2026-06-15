import React, { useEffect, useRef, useState } from "react";

// ThatOpen / IFC.js
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import * as FRAGS from "@thatopen/fragments";

import * as THREE from "three";
import { Viewer, ITool } from "@treegram/viewer-core";
import { IfcLoader } from "@treegram/loaders-ifc";
import { _3drtgmLoader } from "@treegram/loaders-3drtgm";
import { _3dtgmLoader } from "@treegram/loaders-3dtgm";
import { FragmentLoader } from "@treegram/loaders-fragment";
import { setPdfWorker, PdfLoader } from "@treegram/loaders-pdf";
import { ImgLoader } from "@treegram/loaders-img";
import { DrawPolygonTool } from "../../../tools/draw-polygon-tool/src/DrawPolygonTool";
import { DrawVectorTool, PlanOrigin } from "../../../tools/draw-vector-tool/src/DrawVectorTool";
import { DrawLineTool } from "../../../tools/draw-line-tool/src/DrawLineTool";
import { CameraTool } from "../../../tools/camera-tool/src/CameraTool";
import { SaveTool } from "../../../tools/save-tool/src/SaveTool";
import { HighlighterTool } from "../../../tools/highlighter-tool/src/HighlighterTool";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

interface ToolDefinition {
  name: string;
  instance: ITool;
}

const App: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tools, setTools] = useState<ToolDefinition[]>([]);
  const [activeTool, setActiveTool] = useState<ToolDefinition | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const loaderPdfRef = useRef<PdfLoader | null>(null);
  const loaderImgRef = useRef<ImgLoader | null>(null);
  
  const loaderFragRef = useRef<FragmentLoader | null>(null);
  const loaderFragRef1 = useRef<FragmentLoader | null>(null);
  
  const loaderIfcRef = useRef<IfcLoader | null>(null);
  
  const loader3drtgmRef = useRef<_3drtgmLoader | null>(null);
  const loader3drtgmRef1 = useRef<_3drtgmLoader | null>(null);
  const loader3drtgmRef2 = useRef<_3drtgmLoader | null>(null);
  
  const loader3dtgmRef = useRef<_3dtgmLoader | null>(null);
  const loader3dtgmRef1 = useRef<_3dtgmLoader | null>(null);
  const loader3dtgmRef2 = useRef<_3dtgmLoader | null>(null);
  
  const drawPolygonToolRef = useRef<DrawPolygonTool | null>(null);
  const drawVectorToolRef = useRef<DrawVectorTool | null>(null);
  const drawLineToolRef = useRef<DrawLineTool | null>(null);
  const highlighterToolRef = useRef<HighlighterTool | null>(null);

  useEffect(() => {
    if (!containerRef.current) return () => { /**/ };

    const viewer = new Viewer(containerRef.current, new THREE.Color("#e4ede9"));
    viewerRef.current = viewer;

    let disposed = false;

    const setupViewer = async () => {
      if (disposed) return;

      await viewerRef.current!.init();

      const world = viewer.getWorld() as OBC.SimpleWorld<
        OBC.SimpleScene,
        OBC.OrthoPerspectiveCamera,
        OBF.PostproductionRenderer
      >;

      const loaderPdf = new PdfLoader(viewer.getComponents(), world);
      setPdfWorker(pdfWorkerUrl);
      loaderPdfRef.current = loaderPdf;

      const loaderImg = new ImgLoader(viewer.getComponents(), world);
      loaderImgRef.current = loaderImg;

      const loaderFrag = new FragmentLoader(viewer.getComponents(), world);
      loaderFragRef.current = loaderFrag;
      
      const loaderFrag1 = new FragmentLoader(viewer.getComponents(), world);
      loaderFragRef1.current = loaderFrag1;

      const loaderIfc = new IfcLoader(viewer.getComponents(), world);
      loaderIfcRef.current = loaderIfc;

      const loader3drtgm = new _3drtgmLoader(viewer.getComponents(), world);
      loader3drtgmRef.current = loader3drtgm;

      const loader3drtgm1 = new _3drtgmLoader(viewer.getComponents(), world);
      loader3drtgmRef1.current = loader3drtgm1;

      const loader3drtgm2 = new _3drtgmLoader(viewer.getComponents(), world);
      loader3drtgmRef2.current = loader3drtgm2;

      const loader3dtgm = new _3dtgmLoader(viewer.getComponents(), world);
      loader3dtgmRef.current = loader3dtgm;

      const loader3dtgm1 = new _3dtgmLoader(viewer.getComponents(), world);
      loader3dtgmRef1.current = loader3dtgm1;

      const loader3dtgm2 = new _3dtgmLoader(viewer.getComponents(), world);
      loader3dtgmRef2.current = loader3dtgm2;

      // Tools
      const cameraTool = new CameraTool(viewer);
      viewer.registerTool(cameraTool);

      const drawPolygonTool = new DrawPolygonTool(viewer);
      drawPolygonToolRef.current = drawPolygonTool;
      drawPolygonTool.updateOptions({ clearAfterDeactivate: true });
      viewer.registerTool(drawPolygonTool);

      const drawVectorTool = new DrawVectorTool(viewer);
      drawVectorToolRef.current = drawVectorTool;
      viewer.registerTool(drawVectorTool);

      const drawLineTool = new DrawLineTool(viewer);
      drawLineToolRef.current = drawLineTool;
      drawLineTool.updateOptions({ drawMultiple: true });
      viewer.registerTool(drawLineTool);

      const saveTool = new SaveTool(viewer);
      saveTool.updateOptions({ modelId: "c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01_ShellByTgm", clearAfterSave: true, lodMode: FRAGS.LodMode.ALL_GEOMETRY });
      viewer.registerTool(saveTool);

      // const highlighterTool = new HighlighterTool(viewer);
      // highlighterToolRef.current = highlighterTool;
      // highlighterTool.updateOptions({
      //   color: new THREE.Color("#FF0000"),
      //   opacity: 1,
      //   transparent: true,
      //   renderedFaces: 0
      // });
      // viewer.registerTool(highlighterTool);

      setTools([
        { name: "Camera", instance: cameraTool },
        { name: "Draw Polygon", instance: drawPolygonTool },
        { name: "Draw Vector", instance: drawVectorTool },
        { name: "Draw Line", instance: drawLineTool },
        // { name: "Highlighter", instance: highlighterTool },
        { name: "Save", instance: saveTool }
      ]);

      // await viewer.getCamera().controls.setLookAt(-11, 4, -15, -11, 4, 0);

      // loaderPdf.load(
      //   new URL("../../../../resources/PLN1-PLAN NIVEAU 1.pdf", import.meta.url),
      //   false,
      //   "PLN1-PLAN NIVEAU 1",
      //   undefined,
      //   { format: "A3", scale: "1:50", origin: new THREE.Vector2(0, 0), direction: new THREE.Vector2(1, 0), altimetry: 0, renderScale: 3 }
      // )
      // .catch(console.error)
      // .finally(() => {
      //   loaderPdf.dispose();
      // });

      // loaderImg.load(
      //   new URL("../../../../resources/PLN1-PLAN NIVEAU 1.pdf_0-2.png", import.meta.url),
      //   false,
      //   "PLN1-PLAN NIVEAU 1-IMG",
      //   undefined,
      //   { format: "A3", scale: "1:50", origin: new THREE.Vector2(5, -10), direction: new THREE.Vector2(Math.sqrt(3) / 2, -0.5), altimetry: 3 }
      //   //new THREE.Vector2(0.5, Math.sqrt(3) / 2)
      // )
      // .catch(console.error)
      // .finally(() => {
      //   loaderImg.dispose();
      // });

      // loaderFrag.load(
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01_ShellByTgm.frag", import.meta.url),
      //   false,
      //   "c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01_ShellByTgm",
      //   undefined,
      //   // { lodMode: FRAGS.LodMode.ALL_GEOMETRY }
      // )
      // .then(async () => {
      //   // const model = loaderFrag.getModel();
      //   // const guids = await model?.getGuids();
      //   // const localIds = await model?.getLocalIds();

      //   // await viewer.setColor(new THREE.Color(255, 255, 0), ["6a72dba2-08ce-40b9-bce1-92a5454f27bf"]);
      // })
      // .catch(console.error)
      // .finally(() => {
      // });

      // loaderFrag1.load(
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01-ExportBaamerContext.frag", import.meta.url),
      //   false,
      //   "c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01-ExportBaamerContext",
      //   undefined,
      //   // { lodMode: FRAGS.LodMode.ALL_GEOMETRY }
      // )
      // .then(async () => {
      //   // const model = loaderFrag.getModel();
      //   // const guids = await model?.getGuids();
      //   // const localIds = await model?.getLocalIds();

      //   // await viewer.setColor(new THREE.Color(255, 255, 0), ["6a72dba2-08ce-40b9-bce1-92a5454f27bf"]);
      // })
      // .catch(console.error)
      // .finally(() => {
      // });

      // const fragPaths = [
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01_ShellByTgm.frag", import.meta.url),
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01-ExportBaamerContext.frag", import.meta.url),
      //   // new URL("../../../../resources/476cdfda-5a36-457c-6cd2-08de86671b25_Measures.frag", import.meta.url),
      //   // new URL("../../../../resources/476cdfda-5a36-457c-6cd2-08de86671b25_Measures - Copie.frag", import.meta.url),
      // ];
      // const fragments = viewer.getComponents().get(OBC.FragmentsManager);
      // const models = await Promise.all(
      //   fragPaths.map(async (path) => {
      //     const modelId = path.toString().split("/").pop()?.split(".").shift();
      //     if (!modelId) return null;
      //     const file = await fetch(path);
      //     const buffer = await file.arrayBuffer();
      //     return fragments.core.load(buffer, { modelId });
      //   }),
      // );
      // await fragments.core.update(true);
      // for (const model of models) {
      //   let count = 0;

      //   model?.object.traverse(() => count++);

      //   console.log(
      //       model?.modelId,
      //       "children =", model?.object.children.length,
      //       "nodes =", count
      //   );
      // }

      loader3drtgm.load(
        new URL("../../../../resources/5640_Avallon_Attique-ExportBoomerContext.3drtgm", import.meta.url),
        false,
        "5640_Avallon_Attique-ExportBoomerContext",
        undefined,
        // { lodMode: FRAGS.LodMode.ALL_GEOMETRY, loadHidden: true }
      )
      .catch(console.error)
      .finally(() => {
        // loader3drtgm.dispose();
      });

      loader3drtgm1.load(
        new URL("../../../../resources/5640_Avallon_Attique-ExportBoomerIPC_Carbon.3drtgm", import.meta.url),
        false,
        "5640_Avallon_Attique-ExportBoomerIPC_Carbon",
        undefined,
        // { lodMode: FRAGS.LodMode.ALL_GEOMETRY, loadHidden: true }
      )
      .catch(console.error)
      .finally(() => {
        // loader3drtgm.dispose();
      });

      // loader3drtgm2.load(
      //   new URL("../../../../resources/5640_Avallon_Attique-ExportBoomerIPC_GOe.3drtgm", import.meta.url),
      //   false,
      //   "5640_Avallon_Attique-ExportBoomerIPC_GOe",
      //   undefined,
      //   // { lodMode: FRAGS.LodMode.ALL_GEOMETRY, loadHidden: true }
      // )
      // .catch(console.error)
      // .finally(() => {
      //   // loader3drtgm.dispose();
      // });

      // loader3dtgm.load(
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01_ShellByTgm.3dtgm", import.meta.url),
      //   false,
      //   "c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01_ShellByTgm",
      //   undefined,
      //   //{ lodMode: FRAGS.LodMode.ALL_GEOMETRY, loadHidden: false }
      // )
      // .then(() => {
      //   // loader3dtgm.getModel()!.setVisible(undefined, false);
      // })
      // .catch(console.error)
      // .finally(() => {
      //   // loader3drtgm.dispose();
      // });

      // loader3dtgm1.load(
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01-ExportBaamerContext.3dtgm", import.meta.url),
      //   false,
      //   "c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N01-ExportBaamerContext",
      //   undefined,
      //   // { lodMode: FRAGS.LodMode.ALL_GEOMETRY, loadHidden: false }
      // )
      // .then(() => {
      //   // loader3dtgm1.getModel()!.setVisible(undefined, false);
      // })
      // .catch(console.error)
      // .finally(() => {
      //   // loader3drtgm.dispose();
      // });

      // loader3dtgm2.load(
      //   new URL("../../../../resources/c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N02_FromIfcSpace-ShellByTgm.3dtgm", import.meta.url),
      //   false,
      //   "c9e14c81-b86a-4025-5e40-08dec24b30eb_Bat_B_BAT_B_N02_FromIfcSpace-ShellByTgm",
      //   undefined,
      //   // { lodMode: FRAGS.LodMode.ALL_GEOMETRY, loadHidden: false }
      // )
      // .then(() => {
      //   // loader3dtgm1.getModel()!.setVisible(undefined, false);
      // })
      // .catch(console.error)
      // .finally(() => {
      //   // loader3drtgm.dispose();
      // });

      // loaderIfc.load(
      //   new URL("../../../../resources/VLC_PRT_ARC_22.ifc", import.meta.url),
      //   true,
      //   "VLC_PRT_ARC_22.ifc",
      //   undefined
      // )
      // .catch(console.error)
      // .finally(() => {
      //   // loaderIfc.dispose();
      // });

      // loaderIfc.load(
      //   new URL("../../../../resources/B3A-ARC-BAT-INFRA.ifc", import.meta.url),
      //   true,
      //   "B3A-ARC-BAT-INFRA",
      //   undefined
      // )
      // .catch(console.error)
      // .finally(() => {
      //   // loaderIfc.dispose();
      // });

      setTimeout(async () => {
        // const fragments = viewer.getComponents().get(OBC.FragmentsManager);
        // console.log(
        //     "Fragments list",
        //     [...fragments.list.keys()]
        // );

        // console.log(
        //     "Fragments core models",
        //     fragments.core.models
        // );

        const highlighterTool = new HighlighterTool(viewer);
        highlighterToolRef.current = highlighterTool;
        highlighterTool.updateOptions({
          color: new THREE.Color("#FF0000"),
          opacity: 1,
          transparent: false,
          renderedFaces: 0
        });
        await highlighterTool.activate();
        console.log("highlighterTool ready !");
      }, 10000);

      drawPolygonToolRef.current?.onEndedCreation.add((e) => console.log(e));
      drawVectorToolRef.current?.onEndedCreation.add((e) => console.log(e));
      drawLineToolRef.current?.onEndedCreation.add((e) => console.log(e));
      highlighterToolRef.current?.onItemsSelected.add((ids) => console.log("Highlighted", ids));

      console.log(viewerRef.current);
      console.log(new THREE.Color("#20ec04"));
      console.log(new THREE.Color("#04c9ec"));
      console.log(drawLineToolRef.current);
      console.log(highlighterToolRef.current);
    };

    setupViewer();

    return async () => {
      disposed = true;
      await viewer.dispose();
    };
  }, []);

  /** Gestion activation / désactivation */
  const handleToolClick = async (tool: ToolDefinition) => {
    if (!viewerRef.current) return;

    if (activeTool?.name === tool.name) {
      await tool.instance.deactivate();
      setActiveTool(null);
    } else {
      for (const tool of tools) {
        await tool.instance.deactivate?.();
      }
      await tool.instance.activate();
      setActiveTool(tool);
    }
  };

  return (
    <div style={{ width: "100%", height: "100vh", position: "relative" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />

      {/* Barre principale */}
      <div
        style={{
          position: "absolute",
          top: 20,
          left: 20,
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        {tools.map((tool) => (
          <button
            key={tool.name}
            onClick={async () => await handleToolClick(tool)}
            style={{
              padding: "8px 14px",
              borderRadius: "8px",
              border: "none",
              cursor: "pointer",
              backgroundColor:
                activeTool?.name === tool.name ? "#0078d4" : "rgba(255,255,255,0.8)",
              color: activeTool?.name === tool.name ? "white" : "black",
              boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              fontWeight: 500,
            }}
          >
            {tool.name}
          </button>
        ))}
      </div>

      {/* Sous-barre : options de l’outil actif */}
      {activeTool?.instance?.getUI && (
        <div
          style={{
            position: "absolute",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(255, 255, 255, 0.95)",
            borderRadius: "10px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
            padding: "8px 16px",
            display: "flex",
            alignItems: "center",
          }}
        >
          {activeTool.instance.getUI()}
        </div>
      )}
    </div>
  );
};

export default App;