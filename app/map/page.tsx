"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Background, Controls, Edge, Node, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { getCurrentReading } from "@/lib/storage";
import type { Reading } from "@/lib/types";

type TermNode = { id: string; label: string; definition: string };

export default function MapPage() {
  const { tr } = useApp();
  const [reading, setReading] = useState<Reading | null>(null);
  const [selected, setSelected] = useState<TermNode | null>(null);

  useEffect(() => {
    setReading(getCurrentReading());
  }, []);

  const { nodes, edges } = useMemo(() => {
    if (!reading) return { nodes: [] as Node[], edges: [] as Edge[] };
    const nodeList: Node[] = [];
    const edgeList: Edge[] = [];
    reading.blocks.forEach((block, index) => {
      nodeList.push({
        id: block.id,
        position: { x: 0, y: index * 120 },
        data: { label: `${index + 1}. ${block.heading}` },
        style: { width: 240, fontSize: 13 },
      });
      if (index > 0) {
        edgeList.push({ id: `chain-${index}`, source: reading.blocks[index - 1].id, target: block.id, animated: false });
      }
    });
    const termPositions = new Map<string, number>();
    reading.glossary.forEach((item) => {
      const blockIndex = Math.max(0, reading.blocks.findIndex((block) => block.id === item.blockId));
      const order = termPositions.get(item.blockId) ?? 0;
      termPositions.set(item.blockId, order + 1);
      const termId = `term:${item.term}`;
      if (!nodeList.some((node) => node.id === termId)) {
        nodeList.push({
          id: termId,
          position: { x: 360, y: blockIndex * 120 + order * 46 - blockIndex * 12 },
          data: { label: item.term, definition: item.definition },
          style: { width: 180, fontSize: 12, background: "var(--card)", border: "1px solid var(--accent)" },
        });
      }
      edgeList.push({ id: `edge-${item.term}`, source: item.blockId, target: termId });
    });
    return { nodes: nodeList, edges: edgeList };
  }, [reading]);

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("ideaMap")}</h1>
        {!reading ? (
          <>
            <p>{tr("libraryEmpty")}</p>
            <Link className="button" href="/add">
              {tr("addText")}
            </Link>
          </>
        ) : (
          <>
            <p className="muted">{tr("mapNote")}</p>
            <div style={{ height: "68vh", border: "1px solid var(--line)", borderRadius: 18, overflow: "hidden" }}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                fitView
                minZoom={0.2}
                onNodeClick={(_event, node) => {
                  const data = node.data as { label?: string; definition?: string };
                  if (node.id.startsWith("term:")) {
                    setSelected({ id: node.id, label: String(data.label ?? ""), definition: String(data.definition ?? "") });
                  }
                }}
              >
                <Background />
                <Controls showInteractive={false} />
              </ReactFlow>
            </div>
            {selected ? (
              <section className="card">
                <strong>{selected.label}</strong>
                <p>{selected.definition}</p>
              </section>
            ) : null}
            <div className="row">
              <Link href="/read">{tr("mapBack")}</Link>
              <Link href="/glossary">{tr("openGlossary")}</Link>
            </div>
          </>
        )}
      </main>
    </>
  );
}
