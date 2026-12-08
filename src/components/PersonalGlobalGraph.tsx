import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Network,
  Sparkles,
  Plus,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FolderOpen,
  Link2,
} from 'lucide-react';
import type {
  FieldNote,
  NoteLink,
  ProjectFolder,
  RelationLabel,
  ResearcherProfile,
} from '../types/fieldnotes';
import { db, notifyWorkspaceChange } from '../db/localDb';
import { discoverTeamNoteLinks } from '../services/aiService';
import { drawRoundedRect } from '../utils/canvasHelper';

interface PersonalGlobalGraphProps {
  currentUser: ResearcherProfile;
  userFolders: ProjectFolder[];
  allNotes: FieldNote[];
  allLinks: NoteLink[];
  onNavigateToNote: (projectId: string, noteId: string) => void;
  onRefreshData: () => Promise<void>;
}

interface GlobalSimNode {
  id: string;
  title: string;
  projectId: string;
  projectTitle: string;
  folderColor: string;
  noteType: FieldNote['note_type'];
  tags: string[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

const FOLDER_PALETTE = [
  '#2B5B84', // Cobalt
  '#C85A32', // Terracotta
  '#2F6F4E', // Hedge Green
  '#A66E1E', // Ochre Amber
  '#6B4C7B', // Plum Slate
];

export const PersonalGlobalGraph: React.FC<PersonalGlobalGraphProps> = ({
  currentUser,
  userFolders,
  allNotes,
  allLinks,
  onNavigateToNote,
  onRefreshData,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Map each folder to a distinct color
  const folderColorMap = useMemo(() => {
    const map = new Map<string, { title: string; color: string }>();
    userFolders.forEach((f, idx) => {
      map.set(f.id, {
        title: f.title,
        color: f.folder_color || FOLDER_PALETTE[idx % FOLDER_PALETTE.length],
      });
    });
    return map;
  }, [userFolders]);

  // Notes owned by currentUser across all folders (plus notes inside personal archives they own)
  const personalNotes = useMemo(() => {
    const personalProjectIds = new Set(
      userFolders
        .filter((f) => !f.is_team_lobby && f.owner_id === currentUser.id)
        .map((f) => f.id)
    );
    return allNotes.filter(
      (n) =>
        n.author_id === currentUser.id || personalProjectIds.has(n.project_id)
    );
  }, [allNotes, userFolders, currentUser.id]);

  // Combine explicit links + automatic shared-tag links across different folders
  const combinedLinks = useMemo(() => {
    const noteIdSet = new Set(personalNotes.map((n) => n.id));
    const explicit = allLinks.filter(
      (l) =>
        l.status !== 'rejected' &&
        noteIdSet.has(l.source_note_id) &&
        noteIdSet.has(l.target_note_id)
    );

    const existingPairs = new Set<string>();
    explicit.forEach((l) => {
      existingPairs.add(`${l.source_note_id}__${l.target_note_id}`);
      existingPairs.add(`${l.target_note_id}__${l.source_note_id}`);
    });

    const sharedTagLinks: NoteLink[] = [];
    for (let i = 0; i < personalNotes.length; i++) {
      for (let j = i + 1; j < personalNotes.length; j++) {
        const a = personalNotes[i];
        const b = personalNotes[j];
        const pairKey = `${a.id}__${b.id}`;
        if (existingPairs.has(pairKey)) continue;

        const shared = a.tags.filter((t) => b.tags.includes(t));
        if (shared.length > 0) {
          existingPairs.add(pairKey);
          sharedTagLinks.push({
            id: `shared_global_${a.id}_${b.id}`,
            project_id: 'GLOBAL_PERSONAL',
            source_note_id: a.id,
            target_note_id: b.id,
            link_type: 'shared_theme',
            relation_label: 'memperkuat',
            rationale: `Koneksi tema lintas folder via tag: #${shared.join(', #')}`,
            status: 'confirmed',
            created_by_id: currentUser.id,
            created_by_name: 'Tema Bersama',
            created_at: a.created_at,
          });
        }
      }
    }

    return [...explicit, ...sharedTagLinks];
  }, [personalNotes, allLinks, currentUser.id]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    personalNotes[0]?.id || null
  );
  const [HoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [filterFolderId, setFilterFolderId] = useState<string>('ALL');
  const [isAiRunning, setIsAiRunning] = useState(false);

  // Manual cross-folder link modal
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [relationLabel, setRelationLabel] = useState<RelationLabel>('menjelaskan');
  const [rationale, setRationale] = useState('');

  const [zoom, setZoom] = useState<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const nodesRef = useRef<GlobalSimNode[]>([]);
  const draggingNodeRef = useRef<GlobalSimNode | null>(null);
  const isPanningRef = useRef<boolean>(false);
  const lastMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasSizeRef = useRef<{ width: number; height: number }>({ width: 640, height: 390 });
  const wakeSimRef = useRef<() => void>(() => {});
  const hoveredNodeIdRef = useRef<string | null>(null);
  const selectedNodeIdRef = useRef<string | null>(null);
  const zoomRef = useRef<number>(1);
  const combinedLinksRef = useRef<NoteLink[]>([]);

  const visibleNotes = useMemo(() => {
    if (filterFolderId === 'ALL') return personalNotes;
    return personalNotes.filter((n) => n.project_id === filterFolderId);
  }, [personalNotes, filterFolderId]);

  useEffect(() => {
    const prevMap = new Map(nodesRef.current.map((n) => [n.id, n]));
    const count = visibleNotes.length;
    nodesRef.current = visibleNotes.map((n, idx) => {
      const prev = prevMap.get(n.id);
      const folderMeta = folderColorMap.get(n.project_id) || {
        title: 'Folder Turlap',
        color: '#2B5B84',
      };
      const angle = (2 * Math.PI * idx) / Math.max(count, 1);
      const spread = Math.min(175, 70 + count * 15);
      return {
        id: n.id,
        title: n.title,
        projectId: n.project_id,
        projectTitle: folderMeta.title,
        folderColor: folderMeta.color,
        noteType: n.note_type,
        tags: n.tags,
        x: prev ? prev.x : Math.cos(angle) * spread,
        y: prev ? prev.y : Math.sin(angle) * spread,
        vx: 0,
        vy: 0,
        radius: 20,
      };
    });
    wakeSimRef.current();
  }, [visibleNotes, folderColorMap]);

  useEffect(() => {
    combinedLinksRef.current = combinedLinks;
    hoveredNodeIdRef.current = HoveredNodeId;
    selectedNodeIdRef.current = selectedNodeId;
    zoomRef.current = zoom;
    wakeSimRef.current();
  }, [combinedLinks, HoveredNodeId, selectedNodeId, zoom]);

  useEffect(() => {
    if (!showLinkModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLinkModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLinkModal]);

  // Physics loop with settle/idle stop & ResizeObserver caching (FN-16)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvasSizeRef.current = { width: rect.width, height: rect.height };
      }
    };
    updateSize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        updateSize();
        wake();
      });
      ro.observe(canvas);
    }

    let animId: number | null = null;
    let idleFrames = 0;
    const REPEL = 3200;
    const CENTER = 0.015;
    const LINK_DIST = 185;
    const SETTLE_THRESHOLD = 0.08;

    const tick = () => {
      animId = null;
      if (document.visibilityState === 'hidden') return;

      const curCanvas = canvasRef.current;
      if (!curCanvas) return;
      const ctx = curCanvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const { width, height } = canvasSizeRef.current;
      const targetW = Math.max(1, Math.floor(width * dpr));
      const targetH = Math.max(1, Math.floor(height * dpr));
      if (curCanvas.width !== targetW || curCanvas.height !== targetH) {
        curCanvas.width = targetW;
        curCanvas.height = targetH;
      }

      const nodes = nodesRef.current;
      const curLinks = combinedLinksRef.current;
      const curHovered = hoveredNodeIdRef.current;
      const curSelected = selectedNodeIdRef.current;
      const curZoom = zoomRef.current;

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (draggingNodeRef.current?.id === a.id) continue;
        a.vx += -a.x * CENTER;
        a.vy += -a.y * CENTER;

        for (let j = 0; j < nodes.length; j++) {
          if (i === j) continue;
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy + 80;
          const dist = Math.sqrt(distSq);
          const f = REPEL / distSq;
          a.vx += (dx / dist) * f;
          a.vy += (dy / dist) * f;
        }
      }

      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      for (const lnk of curLinks) {
        const src = nodeById.get(lnk.source_note_id);
        const tgt = nodeById.get(lnk.target_note_id);
        if (!src || !tgt) continue;
        const dx = tgt.x - src.x;
        const dy = tgt.y - src.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const disp = dist - LINK_DIST;
        const fx = (dx / dist) * disp * 0.02;
        const fy = (dy / dist) * disp * 0.02;
        if (draggingNodeRef.current?.id !== src.id) {
          src.vx += fx;
          src.vy += fy;
        }
        if (draggingNodeRef.current?.id !== tgt.id) {
          tgt.vx -= fx;
          tgt.vy -= fy;
        }
      }

      let totalEnergy = 0;
      for (const n of nodes) {
        if (draggingNodeRef.current?.id === n.id) continue;
        n.vx *= 0.78;
        n.vy *= 0.78;
        n.x += n.vx;
        n.y += n.vy;
        totalEnergy += Math.abs(n.vx) + Math.abs(n.vy);
      }

      // Render
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      ctx.fillStyle = '#FAF8F3';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#DED7C8';
      const step = 26;
      for (
        let gx = ((panRef.current.x % step) + step) % step;
        gx < width;
        gx += step
      ) {
        for (
          let gy = ((panRef.current.y % step) + step) % step;
          gy < height;
          gy += step
        ) {
          ctx.fillRect(gx, gy, 1.2, 1.2);
        }
      }

      ctx.translate(width / 2 + panRef.current.x, height / 2 + panRef.current.y);
      ctx.scale(curZoom, curZoom);

      const neighbors = new Set<string>();
      if (curHovered) {
        neighbors.add(curHovered);
        curLinks.forEach((l) => {
          if (l.source_note_id === curHovered) neighbors.add(l.target_note_id);
          if (l.target_note_id === curHovered) neighbors.add(l.source_note_id);
        });
      }

      // Draw edges
      for (const lnk of curLinks) {
        const src = nodeById.get(lnk.source_note_id);
        const tgt = nodeById.get(lnk.target_note_id);
        if (!src || !tgt) continue;

        const isCrossFolder = src.projectId !== tgt.projectId;
        const activeHover =
          !curHovered ||
          lnk.source_note_id === curHovered ||
          lnk.target_note_id === curHovered;

        ctx.save();
        ctx.globalAlpha = activeHover ? 1 : 0.16;
        ctx.strokeStyle = isCrossFolder ? '#A8431F' : '#6E665B';
        ctx.lineWidth = isCrossFolder ? 2.2 : 1.4;

        if (lnk.link_type === 'shared_theme') {
          ctx.setLineDash([4, 4]);
        } else if (lnk.link_type === 'ai_suggested' && lnk.status === 'pending') {
          ctx.setLineDash([7, 5]);
        } else {
          ctx.setLineDash([]);
        }

        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(tgt.x, tgt.y);
        ctx.stroke();

        if (isCrossFolder) {
          const mx = (src.x + tgt.x) / 2;
          const my = (src.y + tgt.y) / 2;
          const lbl =
            lnk.link_type === 'shared_theme'
              ? 'Lintas Folder (Tag)'
              : `Lintas Turlap: ${lnk.relation_label}`;
          ctx.font = '500 9.5px "Plus Jakarta Sans", sans-serif';
          const tw = ctx.measureText(lbl).width + 10;
          ctx.setLineDash([]);
          ctx.fillStyle = '#FAF8F3';
          ctx.strokeStyle = '#A8431F';
          ctx.lineWidth = 1;
          drawRoundedRect(ctx, mx - tw / 2, my - 8, tw, 16, 3);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#A8431F';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, mx, my);
        }

        ctx.restore();
      }

      // Draw nodes
      for (const n of nodes) {
        const isSel = curSelected === n.id;
        const isHov = curHovered === n.id;
        const isDimmed = curHovered && !neighbors.has(n.id);

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.22 : 1;

        if (isSel || isHov) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 5, 0, Math.PI * 2);
          ctx.fillStyle = `${n.folderColor}25`;
          ctx.fill();
          ctx.strokeStyle = '#221F1B';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fillStyle = n.folderColor;
        ctx.fill();
        ctx.strokeStyle = '#FAF8F3';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.fillStyle = '#FAF8F3';
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(n.noteType.slice(0, 3).toUpperCase(), n.x, n.y);

        const shortTitle =
          n.title.length > 30 ? `${n.title.slice(0, 28)}…` : n.title;
        ctx.font = isSel
          ? '600 11px "Plus Jakarta Sans", sans-serif'
          : '500 10.5px "Plus Jakarta Sans", sans-serif';
        const lw = ctx.measureText(shortTitle).width + 8;
        ctx.fillStyle = 'rgba(250, 248, 243, 0.92)';
        drawRoundedRect(ctx, n.x - lw / 2, n.y + n.radius + 4, lw, 16, 3);
        ctx.fill();

        ctx.fillStyle = '#221F1B';
        ctx.fillText(shortTitle, n.x, n.y + n.radius + 12);

        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.fillStyle = n.folderColor;
        ctx.fillText(n.projectTitle, n.x, n.y + n.radius + 24);

        ctx.restore();
      }

      ctx.restore();

      const isInteracting = Boolean(draggingNodeRef.current || isPanningRef.current);
      if (isInteracting || totalEnergy >= SETTLE_THRESHOLD) {
        idleFrames = 0;
        animId = requestAnimationFrame(tick);
      } else if (idleFrames < 15) {
        idleFrames += 1;
        animId = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      idleFrames = 0;
      if (animId === null && document.visibilityState !== 'hidden') {
        animId = requestAnimationFrame(tick);
      }
    };

    wakeSimRef.current = wake;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') wake();
    };
    document.addEventListener('visibilitychange', onVisibility);
    wake();

    return () => {
      if (animId !== null) cancelAnimationFrame(animId);
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      wakeSimRef.current = () => {};
    };
  }, []);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - rect.width / 2 - panRef.current.x) / zoom,
      y: (sy - rect.height / 2 - panRef.current.y) / zoom,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    lastMouseRef.current = { x: e.clientX, y: e.clientY };

    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = x - n.x;
      const dy = y - n.y;
      if (dx * dx + dy * dy <= (n.radius + 4) * (n.radius + 4)) {
        draggingNodeRef.current = n;
        setSelectedNodeId(n.id);
        return;
      }
    }
    isPanningRef.current = true;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    if (draggingNodeRef.current) {
      draggingNodeRef.current.x = x;
      draggingNodeRef.current.y = y;
      draggingNodeRef.current.vx = 0;
      draggingNodeRef.current.vy = 0;
      wakeSimRef.current();
      return;
    }
    if (isPanningRef.current) {
      panRef.current.x += e.clientX - lastMouseRef.current.x;
      panRef.current.y += e.clientY - lastMouseRef.current.y;
      lastMouseRef.current = { x: e.clientX, y: e.clientY };
      wakeSimRef.current();
      return;
    }
    let found: string | null = null;
    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = x - n.x;
      const dy = y - n.y;
      if (dx * dx + dy * dy <= (n.radius + 4) * (n.radius + 4)) {
        found = n.id;
        break;
      }
    }
    if (found !== HoveredNodeId) setHoveredNodeId(found);
  };

  const handleMouseUp = () => {
    draggingNodeRef.current = null;
    isPanningRef.current = false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const { x, y } = screenToWorld(touch.clientX, touch.clientY);
    lastMouseRef.current = { x: touch.clientX, y: touch.clientY };

    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = x - n.x;
      const dy = y - n.y;
      if (dx * dx + dy * dy <= (n.radius + 12) * (n.radius + 12)) {
        draggingNodeRef.current = n;
        setSelectedNodeId(n.id);
        return;
      }
    }
    isPanningRef.current = true;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const { x, y } = screenToWorld(touch.clientX, touch.clientY);
    if (draggingNodeRef.current) {
      draggingNodeRef.current.x = x;
      draggingNodeRef.current.y = y;
      draggingNodeRef.current.vx = 0;
      draggingNodeRef.current.vy = 0;
      return;
    }
    if (isPanningRef.current) {
      panRef.current.x += touch.clientX - lastMouseRef.current.x;
      panRef.current.y += touch.clientY - lastMouseRef.current.y;
      lastMouseRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleTouchEnd = () => {
    draggingNodeRef.current = null;
    isPanningRef.current = false;
  };

  const handleDiscoverCrossFolderAi = async () => {
    setIsAiRunning(true);
    try {
      const { links: newLinks } = await discoverTeamNoteLinks(
        'GLOBAL_PERSONAL',
        personalNotes,
        combinedLinks
      );
      if (newLinks.length > 0) {
        await db.links.bulkAdd(newLinks);
        notifyWorkspaceChange('GLOBAL_LINKS_ADDED');
        await onRefreshData();
      }
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleSaveCrossFolderLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId || !targetId || sourceId === targetId) return;
    const newLnk: NoteLink = {
      id: `lnk_glob_man_${Date.now()}`,
      project_id: 'GLOBAL_PERSONAL',
      source_note_id: sourceId,
      target_note_id: targetId,
      link_type: 'manual',
      relation_label: relationLabel,
      rationale:
        rationale.trim() || 'Relasi lintas folder turlap dibuat manual oleh peneliti.',
      status: 'confirmed',
      created_by_id: currentUser.id,
      created_by_name: currentUser.full_name,
      created_at: new Date().toISOString(),
    };
    await db.links.add(newLnk);
    notifyWorkspaceChange('GLOBAL_MANUAL_LINK');
    await onRefreshData();
    setShowLinkModal(false);
    setRationale('');
  };

  const selectedNote = useMemo(
    () => personalNotes.find((n) => n.id === selectedNodeId) || null,
    [personalNotes, selectedNodeId]
  );

  return (
    <section className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg overflow-hidden">
      {/* Top Bar */}
      <div className="px-5 py-3 bg-[#F4F1EA] border-b border-[#DCD5C7] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-[#C85A32]" />
          <h2 className="text-sm font-semibold text-[#221F1B]">
            Graph Pribadi
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Filter by Folder */}
          <select
            value={filterFolderId}
            onChange={(e) => setFilterFolderId(e.target.value)}
            className="px-2.5 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-xs text-[#221F1B]"
          >
            <option value="ALL">Semua Folder ({userFolders.length})</option>
            {userFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setSourceId(selectedNodeId || personalNotes[0]?.id || '');
              setTargetId(personalNotes[1]?.id || personalNotes[0]?.id || '');
              setShowLinkModal(true);
            }}
            className="px-2.5 py-1.5 rounded bg-[#FAF8F3] text-[#221F1B] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tautkan
          </button>

          <button
            type="button"
            onClick={handleDiscoverCrossFolderAi}
            disabled={isAiRunning || personalNotes.length < 2}
            className="px-3 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] disabled:opacity-50 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#C85A32]" />
            {isAiRunning ? 'Mencari...' : 'Cari Koneksi'}
          </button>
        </div>
      </div>

      {/* Main Graph + Selected Note Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative min-h-[300px] sm:min-h-[390px] border-b lg:border-b-0 lg:border-r border-[#DCD5C7]">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Graf global pribadi berisi ${visibleNotes.length} catatan dan ${combinedLinks.length} tautan`}
            onMouseDown={(e) => {
              handleMouseDown(e);
              wakeSimRef.current();
            }}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={(e) => {
              handleTouchStart(e);
              wakeSimRef.current();
            }}
            onTouchMove={(e) => {
              handleTouchMove(e);
              wakeSimRef.current();
            }}
            onTouchEnd={handleTouchEnd}
            className="w-full h-[300px] sm:h-[390px] cursor-grab active:cursor-grabbing block touch-none"
          />

          {/* Folder Color Legend */}
          <div className="absolute bottom-2.5 left-2.5 bg-[#FAF8F3]/95 border border-[#DCD5C7] rounded p-2 flex flex-wrap items-center gap-2.5 text-[11px] max-w-[260px] sm:max-w-md">
            {userFolders.map((f) => {
              const meta = folderColorMap.get(f.id);
              return (
                <span key={f.id} className="flex items-center gap-1.5 font-medium">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: meta?.color || '#2B5B84' }}
                  />
                  {f.title}
                </span>
              );
            })}
          </div>

          {/* Zoom Controls (Top Right — prevents 375px overlap with bottom-left legend) */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-[#FAF8F3]/95 border border-[#DCD5C7] rounded p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
              className="p-1 hover:bg-[#EAE5D9] rounded cursor-pointer"
              aria-label="Perbesar graf pribadi"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-ethno-mono px-1">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
              className="p-1 hover:bg-[#EAE5D9] rounded cursor-pointer"
              aria-label="Perkecil graf pribadi"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                panRef.current = { x: 0, y: 0 };
                wakeSimRef.current();
              }}
              className="p-1 hover:bg-[#EAE5D9] rounded cursor-pointer"
              aria-label="Reset posisi graf pribadi"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right 4 Cols: Selected Node Detail & Cross-Folder Connections */}
        <div className="lg:col-span-4 p-4 flex flex-col justify-between gap-4 bg-[#FAF8F3]">
          {selectedNote ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="px-2 py-0.5 rounded text-[11px] font-ethno-mono font-semibold text-white"
                  style={{
                    backgroundColor:
                      folderColorMap.get(selectedNote.project_id)?.color || '#2B5B84',
                  }}
                >
                  {folderColorMap.get(selectedNote.project_id)?.title}
                </span>
                <span className="text-[11px] font-ethno-mono uppercase text-[#6E665B]">
                  {selectedNote.note_type}
                </span>
              </div>

              <h3 className="text-sm font-semibold text-[#221F1B] leading-snug">
                {selectedNote.title}
              </h3>

              <p className="text-xs font-ethno-serif text-[#3D3831] line-clamp-4 bg-[#F4F1EA] p-2.5 rounded border border-[#DCD5C7]">
                {selectedNote.observation_text || 'Kosong'}
              </p>

              <div className="flex flex-wrap gap-1">
                {selectedNote.tags.map((t) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded bg-[#EAE5D9] text-[#221F1B] text-[11px] font-ethno-mono"
                  >
                    #{t}
                  </span>
                ))}
              </div>

              {/* Connected notes across folders */}
              <div className="pt-2 border-t border-[#DCD5C7] space-y-1.5">
                <div className="text-[11px] font-semibold text-[#6E665B] flex items-center gap-1">
                  <Link2 className="w-3 h-3 text-[#C85A32]" />
                  Terhubung:
                </div>
                {combinedLinks
                  .filter(
                    (l) =>
                      l.source_note_id === selectedNote.id ||
                      l.target_note_id === selectedNote.id
                  )
                  .slice(0, 3)
                  .map((lnk) => {
                    const otherId =
                      lnk.source_note_id === selectedNote.id
                        ? lnk.target_note_id
                        : lnk.source_note_id;
                    const otherNote = personalNotes.find((n) => n.id === otherId);
                    if (!otherNote) return null;
                    return (
                      <button
                        key={lnk.id}
                        type="button"
                        onClick={() => setSelectedNodeId(otherNote.id)}
                        className="w-full text-left p-2 rounded bg-[#F4F1EA] hover:bg-[#EAE5D9] border border-[#DCD5C7] text-[11px]"
                      >
                        <div className="font-semibold text-[#221F1B] truncate">
                          ↔ {otherNote.title}
                        </div>
                        <div className="text-[10px] text-[#6E665B] truncate">
                          [{folderColorMap.get(otherNote.project_id)?.title}] ·{' '}
                          {lnk.rationale}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#6E665B] py-8 text-center">
              Pilih node untuk melihat ringkasan catatan.
            </div>
          )}

          {selectedNote && (
            <button
              type="button"
              onClick={() =>
                onNavigateToNote(selectedNote.project_id, selectedNote.id)
              }
              className="w-full py-2 px-3 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Buka Catatan
            </button>
          )}
        </div>
      </div>

      {/* Modal: Cross-Folder Manual Link */}
      {showLinkModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="personal-graph-link-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowLinkModal(false);
          }}
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-[#FAF8F3] border border-[#221F1B] rounded-lg max-w-md w-full p-5 shadow-xl">
            <h3
              id="personal-graph-link-title"
              className="text-base font-semibold text-[#221F1B] mb-3"
            >
              Tautkan Catatan
            </h3>
            <form onSubmit={handleSaveCrossFolderLink} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="personal-link-source"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Catatan Pertama
                </label>
                <select
                  id="personal-link-source"
                  value={sourceId}
                  onChange={(e) => setSourceId(e.target.value)}
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7]"
                >
                  {personalNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{folderColorMap.get(n.project_id)?.title}] {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="personal-link-relation"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Jenis Relasi
                </label>
                <select
                  id="personal-link-relation"
                  value={relationLabel}
                  onChange={(e) => setRelationLabel(e.target.value as RelationLabel)}
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7]"
                >
                  <option value="menjelaskan">Menjelaskan</option>
                  <option value="memperkuat">Memperkuat</option>
                  <option value="berkontradiksi">Berkontradiksi</option>
                  <option value="perlu_diklarifikasi">Perlu Diklarifikasi</option>
                  <option value="ambigu">Ambigu</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="personal-link-target"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Catatan Kedua
                </label>
                <select
                  id="personal-link-target"
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7]"
                >
                  {personalNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{folderColorMap.get(n.project_id)?.title}] {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="personal-link-rationale"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Catatan Relasi
                </label>
                <textarea
                  id="personal-link-rationale"
                  rows={3}
                  required
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  placeholder="Catatan relasi..."
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-serif"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLinkModal(false)}
                  className="px-3 py-1.5 rounded border border-[#DCD5C7]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold"
                >
                  Simpan Tautan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
