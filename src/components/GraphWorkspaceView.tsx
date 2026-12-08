import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  Sparkles,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Link2,
  Check,
  X,
  AlertTriangle,
  Eye,
  Users,
  User,
  Plus,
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
import { getMemberColorInProject } from '../utils/memberColors';
import { drawRoundedRect } from '../utils/canvasHelper';

interface GraphWorkspaceViewProps {
  project: ProjectFolder;
  projectNotes: FieldNote[];
  allUserNotes: FieldNote[];
  links: NoteLink[];
  currentUser: ResearcherProfile;
  onSelectNoteToRead: (noteId: string) => void;
  onRefreshData: () => Promise<void>;
}

interface SimNode {
  id: string;
  title: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  authorColor: string;
  noteType: FieldNote['note_type'];
  projectId: string;
  tags: string[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

const NOTE_TYPE_COLORS: Record<FieldNote['note_type'], string> = {
  observasi: '#2F6F4E',
  wawancara: '#2B5B84',
  artefak: '#C85A32',
  field_insight: '#A66E1E',
};

const RELATION_COLORS: Record<RelationLabel, string> = {
  memperkuat: '#2F6F4E',
  berkontradiksi: '#B83A3A',
  menjelaskan: '#2B5B84',
  perlu_diklarifikasi: '#A66E1E',
  ambigu: '#7C5295',
};

export const GraphWorkspaceView: React.FC<GraphWorkspaceViewProps> = ({
  project,
  projectNotes,
  allUserNotes,
  links,
  currentUser,
  onSelectNoteToRead,
  onRefreshData,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [graphScope, setGraphScope] = useState<'workspace' | 'personal'>('workspace');
  const [colorBy, setColorBy] = useState<'researcher' | 'note_type'>('researcher');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    projectNotes[0]?.id || null
  );
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const [isAiRunning, setIsAiRunning] = useState(false);
  const [aiStatusBanner, setAiStatusBanner] = useState<string | null>(null);

  // Manual Link Modal state
  const [showManualLinkModal, setShowManualLinkModal] = useState(false);
  const [manualSourceId, setManualSourceId] = useState<string>('');
  const [manualTargetId, setManualTargetId] = useState<string>('');
  const [manualRelation, setManualRelation] = useState<RelationLabel>('memperkuat');
  const [manualRationale, setManualRationale] = useState<string>('');

  // Camera transform & Canvas performance refs (FN-16)
  const [zoom, setZoom] = useState<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const nodesRef = useRef<SimNode[]>([]);
  const draggingNodeRef = useRef<SimNode | null>(null);
  const isPanningRef = useRef<boolean>(false);
  const lastMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasSizeRef = useRef<{ width: number; height: number }>({ width: 640, height: 480 });
  const wakeSimRef = useRef<() => void>(() => {});
  const hoveredNodeIdRef = useRef<string | null>(null);
  const selectedNodeIdRef = useRef<string | null>(null);
  const selectedLinkIdRef = useRef<string | null>(null);
  const zoomRef = useRef<number>(1);
  const colorByRef = useRef<'researcher' | 'note_type'>('researcher');
  const activeLinksRef = useRef<NoteLink[]>([]);

  const activeNotes = useMemo(() => {
    return graphScope === 'workspace' ? projectNotes : allUserNotes;
  }, [graphScope, projectNotes, allUserNotes]);

  const activeLinks = useMemo(() => {
    const visibleLinks = links.filter((l) => l.status !== 'rejected');
    const noteIdSet = new Set(activeNotes.map((n) => n.id));
    const filtered = visibleLinks.filter(
      (l) => noteIdSet.has(l.source_note_id) && noteIdSet.has(l.target_note_id)
    );
    if (graphScope === 'workspace') {
      return filtered;
    }
    // In personal mode, also generate shared-tag links across personal folders
    const sharedTagLinks: NoteLink[] = [];
    for (let i = 0; i < activeNotes.length; i++) {
      for (let j = i + 1; j < activeNotes.length; j++) {
        const a = activeNotes[i];
        const b = activeNotes[j];
        const shared = a.tags.filter((t) => b.tags.includes(t));
        if (shared.length > 0) {
          sharedTagLinks.push({
            id: `shared_${a.id}_${b.id}`,
            project_id: project.id,
            source_note_id: a.id,
            target_note_id: b.id,
            link_type: 'shared_theme',
            relation_label: 'memperkuat',
            rationale: `Berbagi tag tema: #${shared.join(', #')}`,
            status: 'confirmed',
            created_by_id: currentUser.id,
            created_by_name: 'Shared Tag',
            created_at: a.created_at,
          });
        }
      }
    }
    return [...filtered, ...sharedTagLinks];
  }, [graphScope, links, activeNotes, project.id, currentUser.id]);

  // Initialize simulation nodes when activeNotes change
  useEffect(() => {
    const existingMap = new Map(nodesRef.current.map((n) => [n.id, n]));
    const count = activeNotes.length;
    nodesRef.current = activeNotes.map((n, idx) => {
      const prev = existingMap.get(n.id);
      const angle = (2 * Math.PI * idx) / Math.max(count, 1);
      const spreadRadius = Math.min(180, 75 + count * 14);
      return {
        id: n.id,
        title: n.title,
        authorId: n.author_id,
        authorName: n.author_name,
        authorInitials: n.author_initials || n.author_name.slice(0, 2).toUpperCase(),
        authorColor: getMemberColorInProject(
          project.members,
          n.author_id,
          n.author_color || '#2B5B84'
        ),
        noteType: n.note_type,
        projectId: n.project_id,
        tags: n.tags,
        x: prev ? prev.x : Math.cos(angle) * spreadRadius,
        y: prev ? prev.y : Math.sin(angle) * spreadRadius,
        vx: 0,
        vy: 0,
        radius: 22,
      };
    });
    wakeSimRef.current();
  }, [activeNotes, project.members]);

  // Keep render-loop refs in sync and wake simulation on visual state changes
  useEffect(() => {
    activeLinksRef.current = activeLinks;
    hoveredNodeIdRef.current = hoveredNodeId;
    selectedNodeIdRef.current = selectedNodeId;
    selectedLinkIdRef.current = selectedLinkId;
    zoomRef.current = zoom;
    colorByRef.current = colorBy;
    wakeSimRef.current();
  }, [activeLinks, hoveredNodeId, selectedNodeId, selectedLinkId, zoom, colorBy]);

  // Close manual link modal on Escape (FN-09 / FN-14)
  useEffect(() => {
    if (!showManualLinkModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowManualLinkModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showManualLinkModal]);

  // Physics loop with settle/idle stop & ResizeObserver caching (FN-16)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvasSizeRef.current = { width: rect.width, height: rect.height };
      }
    };
    updateCanvasSize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        updateCanvasSize();
        wake();
      });
      ro.observe(canvas);
    }

    let animationFrameId: number | null = null;
    let idleFrames = 0;

    // Obsidian graph.json physics constants
    const REPEL_STRENGTH = 3400; // Scaled from repelStrength: 10
    const CENTER_STRENGTH = 0.014; // Scaled from centerStrength: 0.5187
    const LINK_DISTANCE = 195; // Scaled from linkDistance: 250
    const SETTLE_ENERGY_THRESHOLD = 0.08;

    const renderLoop = () => {
      animationFrameId = null;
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
      const curLinks = activeLinksRef.current;
      const curHovered = hoveredNodeIdRef.current;
      const curSelectedNode = selectedNodeIdRef.current;
      const curSelectedLink = selectedLinkIdRef.current;
      const curZoom = zoomRef.current;
      const curColorBy = colorByRef.current;

      // 1. Physics Step
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (draggingNodeRef.current?.id === a.id) continue;

        // Center gravity
        a.vx += -a.x * CENTER_STRENGTH;
        a.vy += -a.y * CENTER_STRENGTH;

        // Node-to-node Coulomb repulsion
        for (let j = 0; j < nodes.length; j++) {
          if (i === j) continue;
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy + 80;
          const dist = Math.sqrt(distSq);
          const force = REPEL_STRENGTH / distSq;
          a.vx += (dx / dist) * force;
          a.vy += (dy / dist) * force;
        }
      }

      // Spring forces along links
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      for (const link of curLinks) {
        const src = nodeById.get(link.source_note_id);
        const tgt = nodeById.get(link.target_note_id);
        if (!src || !tgt) continue;
        const dx = tgt.x - src.x;
        const dy = tgt.y - src.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const displacement = dist - LINK_DISTANCE;
        const springK = 0.022;
        const fx = (dx / dist) * displacement * springK;
        const fy = (dy / dist) * displacement * springK;

        if (draggingNodeRef.current?.id !== src.id) {
          src.vx += fx;
          src.vy += fy;
        }
        if (draggingNodeRef.current?.id !== tgt.id) {
          tgt.vx -= fx;
          tgt.vy -= fy;
        }
      }

      // Apply velocity & damping + compute kinetic energy
      let totalEnergy = 0;
      for (const n of nodes) {
        if (draggingNodeRef.current?.id === n.id) continue;
        n.vx *= 0.78;
        n.vy *= 0.78;
        n.x += n.vx;
        n.y += n.vy;
        totalEnergy += Math.abs(n.vx) + Math.abs(n.vy);
      }

      // 2. Render Step
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Subtle survey dot grid background
      ctx.fillStyle = '#FAF8F3';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#DED7C8';
      const gridStep = 28;
      for (let gx = (panRef.current.x % gridStep + gridStep) % gridStep; gx < width; gx += gridStep) {
        for (let gy = (panRef.current.y % gridStep + gridStep) % gridStep; gy < height; gy += gridStep) {
          ctx.fillRect(gx, gy, 1.3, 1.3);
        }
      }

      ctx.translate(width / 2 + panRef.current.x, height / 2 + panRef.current.y);
      ctx.scale(curZoom, curZoom);

      // Determine neighbor set for Obsidian spotlight effect
      const connectedNodeIds = new Set<string>();
      if (curHovered) {
        connectedNodeIds.add(curHovered);
        curLinks.forEach((l) => {
          if (l.source_note_id === curHovered) connectedNodeIds.add(l.target_note_id);
          if (l.target_note_id === curHovered) connectedNodeIds.add(l.source_note_id);
        });
      }

      // Draw edges
      for (const link of curLinks) {
        const src = nodeById.get(link.source_note_id);
        const tgt = nodeById.get(link.target_note_id);
        if (!src || !tgt) continue;

        const isSelected = curSelectedLink === link.id;
        const isConnectedToHover =
          !curHovered ||
          link.source_note_id === curHovered ||
          link.target_note_id === curHovered;

        ctx.save();
        ctx.globalAlpha = isConnectedToHover ? 1 : 0.18;

        const edgeColor = RELATION_COLORS[link.relation_label] || '#6E665B';
        ctx.strokeStyle = isSelected ? '#221F1B' : edgeColor;
        ctx.lineWidth = isSelected ? 3.2 : link.link_type === 'shared_theme' ? 1.2 : 2.1;

        if (link.link_type === 'ai_suggested' && link.status === 'pending') {
          ctx.setLineDash([7, 5]);
        } else if (link.status === 'intentionally_unresolved') {
          ctx.setLineDash([3, 3]);
        } else {
          ctx.setLineDash([]);
        }

        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(tgt.x, tgt.y);
        ctx.stroke();

        // Edge midpoint badge
        const midX = (src.x + tgt.x) / 2;
        const midY = (src.y + tgt.y) / 2;

        const labelText =
          link.link_type === 'ai_suggested' && link.status === 'pending'
            ? `AI: ${link.relation_label}`
            : link.relation_label;

        ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
        const textWidth = ctx.measureText(labelText).width;
        const pillW = textWidth + 12;
        const pillH = 18;

        ctx.setLineDash([]);
        ctx.fillStyle = isSelected ? '#221F1B' : '#FAF8F3';
        ctx.strokeStyle = edgeColor;
        ctx.lineWidth = 1.2;
        drawRoundedRect(ctx, midX - pillW / 2, midY - pillH / 2, pillW, pillH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSelected ? '#FAF8F3' : edgeColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, midX, midY + 0.5);

        ctx.restore();
      }

      // Draw nodes
      for (const node of nodes) {
        const isSelected = curSelectedNode === node.id;
        const isHovered = curHovered === node.id;
        const isDimmed = curHovered && !connectedNodeIds.has(node.id);

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.22 : 1;

        const fillColor =
          curColorBy === 'researcher'
            ? node.authorColor
            : NOTE_TYPE_COLORS[node.noteType] || '#2B5B84';

        // Outer halo if selected or hovered
        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 6, 0, Math.PI * 2);
          ctx.fillStyle = `${fillColor}28`;
          ctx.fill();
          ctx.strokeStyle = '#221F1B';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Main circle
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.strokeStyle = '#FAF8F3';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Researcher Initials inside node
        ctx.fillStyle = '#FAF8F3';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.authorInitials, node.x, node.y);

        // Node Title Label below
        const shortTitle =
          node.title.length > 34 ? `${node.title.slice(0, 32)}…` : node.title;
        ctx.font = isSelected
          ? '600 11.5px "Plus Jakarta Sans", sans-serif'
          : '500 11px "Plus Jakarta Sans", sans-serif';
        const labelW = ctx.measureText(shortTitle).width + 10;

        ctx.fillStyle = 'rgba(250, 248, 243, 0.92)';
        drawRoundedRect(ctx, node.x - labelW / 2, node.y + node.radius + 5, labelW, 18, 3);
        ctx.fill();

        ctx.fillStyle = '#221F1B';
        ctx.fillText(shortTitle, node.x, node.y + node.radius + 14);

        // Author sub-caption
        ctx.font = '400 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#6E665B';
        ctx.fillText(node.authorName.split(' ')[0], node.x, node.y + node.radius + 27);

        ctx.restore();
      }

      ctx.restore();

      const isInteracting = Boolean(draggingNodeRef.current || isPanningRef.current);
      if (isInteracting || totalEnergy >= SETTLE_ENERGY_THRESHOLD) {
        idleFrames = 0;
        animationFrameId = requestAnimationFrame(renderLoop);
      } else if (idleFrames < 15) {
        idleFrames += 1;
        animationFrameId = requestAnimationFrame(renderLoop);
      }
    };

    const wake = () => {
      idleFrames = 0;
      if (animationFrameId === null && document.visibilityState !== 'hidden') {
        animationFrameId = requestAnimationFrame(renderLoop);
      }
    };

    wakeSimRef.current = wake;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        wake();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    wake();

    return () => {
      if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      wakeSimRef.current = () => {};
    };
  }, []);

  // Helper to convert mouse coordinates to simulation world coordinates
  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - rect.width / 2 - panRef.current.x) / zoom;
    const wy = (sy - rect.height / 2 - panRef.current.y) / zoom;
    return { x: wx, y: wy };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    lastMouseRef.current = { x: e.clientX, y: e.clientY };

    // 1. Check if clicked a node
    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = x - n.x;
      const dy = y - n.y;
      if (dx * dx + dy * dy <= (n.radius + 4) * (n.radius + 4)) {
        draggingNodeRef.current = n;
        setSelectedNodeId(n.id);
        setSelectedLinkId(null);
        return;
      }
    }

    // 2. Check if clicked an edge midpoint pill
    const nodeById = new Map(nodesRef.current.map((n) => [n.id, n]));
    for (const link of activeLinks) {
      const src = nodeById.get(link.source_note_id);
      const tgt = nodeById.get(link.target_note_id);
      if (!src || !tgt) continue;
      const midX = (src.x + tgt.x) / 2;
      const midY = (src.y + tgt.y) / 2;
      if (Math.abs(x - midX) <= 46 && Math.abs(y - midY) <= 14) {
        setSelectedLinkId(link.id);
        setSelectedNodeId(null);
        return;
      }
    }

    // Otherwise start panning canvas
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
      const dx = e.clientX - lastMouseRef.current.x;
      const dy = e.clientY - lastMouseRef.current.y;
      panRef.current.x += dx;
      panRef.current.y += dy;
      lastMouseRef.current = { x: e.clientX, y: e.clientY };
      wakeSimRef.current();
      return;
    }

    // Hover hit test
    let foundHover: string | null = null;
    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = x - n.x;
      const dy = y - n.y;
      if (dx * dx + dy * dy <= (n.radius + 4) * (n.radius + 4)) {
        foundHover = n.id;
        break;
      }
    }
    if (foundHover !== hoveredNodeId) {
      setHoveredNodeId(foundHover);
    }
  };

  const handleMouseUp = () => {
    draggingNodeRef.current = null;
    isPanningRef.current = false;
  };

  // Touch handlers for Mobile / Smartphone screens (finger drag node & pan graph)
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const { x, y } = screenToWorld(touch.clientX, touch.clientY);
    lastMouseRef.current = { x: touch.clientX, y: touch.clientY };

    // 1. Check if tapped a node (larger 12px touch hit tolerance)
    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      const dx = x - n.x;
      const dy = y - n.y;
      if (dx * dx + dy * dy <= (n.radius + 12) * (n.radius + 12)) {
        draggingNodeRef.current = n;
        setSelectedNodeId(n.id);
        setSelectedLinkId(null);
        return;
      }
    }

    // 2. Check if tapped an edge midpoint pill
    const nodeById = new Map(nodesRef.current.map((n) => [n.id, n]));
    for (const link of activeLinks) {
      const src = nodeById.get(link.source_note_id);
      const tgt = nodeById.get(link.target_note_id);
      if (!src || !tgt) continue;
      const midX = (src.x + tgt.x) / 2;
      const midY = (src.y + tgt.y) / 2;
      if (Math.abs(x - midX) <= 52 && Math.abs(y - midY) <= 18) {
        setSelectedLinkId(link.id);
        setSelectedNodeId(null);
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
      const dx = touch.clientX - lastMouseRef.current.x;
      const dy = touch.clientY - lastMouseRef.current.y;
      panRef.current.x += dx;
      panRef.current.y += dy;
      lastMouseRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleTouchEnd = () => {
    draggingNodeRef.current = null;
    isPanningRef.current = false;
  };

  // Trigger On-Demand AI Link Matching
  const handleRunAiLinker = async () => {
    setIsAiRunning(true);
    setAiStatusBanner(null);
    try {
      const { links: newLinks, usedLiveApi, errorMessage } =
        await discoverTeamNoteLinks(project.id, projectNotes, links);
      if (newLinks.length === 0) {
        setAiStatusBanner(
          errorMessage
            ? `${errorMessage} Tidak ada pasangan catatan baru untuk ditautkan.`
            : 'Semua pasangan catatan yang memenuhi kriteria di folder ini sudah memiliki relasi.'
        );
      } else {
        await db.links.bulkAdd(newLinks);
        notifyWorkspaceChange('AI_LINKS_GENERATED', project.id);
        await onRefreshData();
        setSelectedLinkId(newLinks[0].id);
        setSelectedNodeId(null);
        const modeLabel = usedLiveApi
          ? 'Gemini API (Draf AI)'
          : 'Heuristik Lokal (Tag/Penulis — Bukan AI)';
        setAiStatusBanner(
          `${errorMessage ? `${errorMessage} ` : ''}Menambahkan ${newLinks.length} kandidat tautan (${modeLabel}). Klik garis putus-putus untuk tinjauan peneliti.`
        );
      }
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleUpdateLinkStatus = async (
    linkId: string,
    status: NoteLink['status']
  ) => {
    await db.links.update(linkId, { status });
    notifyWorkspaceChange('LINK_UPDATED', project.id);
    await onRefreshData();
  };

  const handleCreateManualLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSourceId || !manualTargetId || manualSourceId === manualTargetId) return;

    const newLink: NoteLink = {
      id: `lnk_man_${Date.now()}`,
      project_id: project.id,
      source_note_id: manualSourceId,
      target_note_id: manualTargetId,
      link_type: 'manual',
      relation_label: manualRelation,
      rationale:
        manualRationale.trim() ||
        `Relasi ${manualRelation} dibuat secara manual oleh ${currentUser.full_name}.`,
      status: 'confirmed',
      created_by_id: currentUser.id,
      created_by_name: currentUser.full_name,
      created_at: new Date().toISOString(),
    };

    await db.links.add(newLink);
    notifyWorkspaceChange('MANUAL_LINK_CREATED', project.id);
    await onRefreshData();
    setShowManualLinkModal(false);
    setManualRationale('');
    setSelectedLinkId(newLink.id);
  };

  const selectedNote = useMemo(
    () => activeNotes.find((n) => n.id === selectedNodeId) || null,
    [activeNotes, selectedNodeId]
  );

  const selectedLink = useMemo(
    () => activeLinks.find((l) => l.id === selectedLinkId) || null,
    [activeLinks, selectedLinkId]
  );

  const pendingAiCount = useMemo(
    () => links.filter((l) => l.link_type === 'ai_suggested' && l.status === 'pending').length,
    [links]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[640px]">
      {/* Left 8 Columns: Interactive Force Graph Canvas */}
      <div className="lg:col-span-8 flex flex-col bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg overflow-hidden relative">
        {/* Top Graph Control Bar */}
        <div data-tour="graph-canvas" className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-[#DCD5C7] bg-[#F4F1EA]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGraphScope('workspace')}
              className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                graphScope === 'workspace'
                  ? 'bg-[#221F1B] text-[#FAF8F3]'
                  : 'bg-[#FAF8F3] text-[#3D3831] border border-[#DCD5C7] hover:bg-[#EAE5D9]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Graph Folder ({projectNotes.length})
            </button>
            <button
              type="button"
              onClick={() => setGraphScope('personal')}
              className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                graphScope === 'personal'
                  ? 'bg-[#221F1B] text-[#FAF8F3]'
                  : 'bg-[#FAF8F3] text-[#3D3831] border border-[#DCD5C7] hover:bg-[#EAE5D9]'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Graph Pribadi ({allUserNotes.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setManualSourceId(selectedNodeId || projectNotes[0]?.id || '');
                setManualTargetId(projectNotes[1]?.id || projectNotes[0]?.id || '');
                setShowManualLinkModal(true);
              }}
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-[#FAF8F3] text-[#221F1B] border border-[#DCD5C7] hover:bg-[#EAE5D9] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tautkan
            </button>

            <button
              type="button"
              onClick={handleRunAiLinker}
              disabled={isAiRunning || projectNotes.length < 2}
              className="px-3 py-1.5 rounded text-xs font-medium bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C85A32]" />
              {isAiRunning ? 'Mencari...' : 'Cari Koneksi'}
            </button>
          </div>
        </div>

        {/* Optional AI Status Notification Banner */}
        {aiStatusBanner && (
          <div className="px-3.5 py-2 bg-[#F5E3DC] border-b border-[#C85A32]/30 text-xs text-[#221F1B] flex items-center justify-between">
            <span>{aiStatusBanner}</span>
            <button
              type="button"
              onClick={() => setAiStatusBanner(null)}
              className="text-[#6E665B] hover:text-[#221F1B] ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Main Interactive HTML5 Canvas */}
        <div className="relative flex-1 min-h-[360px] sm:min-h-[480px]">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Graf relasi catatan untuk ${project.title} berisi ${activeNotes.length} catatan dan ${activeLinks.length} tautan`}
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
            className="w-full h-[360px] sm:h-full cursor-grab active:cursor-grabbing block touch-none"
          />

          {/* Floating Legend & Color Mode Switcher (Bottom Left) */}
          <div className="absolute bottom-2.5 left-2.5 bg-[#FAF8F3]/95 border border-[#DCD5C7] rounded-md p-2 shadow-xs max-w-[205px] sm:max-w-xs">
            <div className="flex items-center justify-between gap-3 mb-2 pb-1.5 border-b border-[#DCD5C7]">
              <span className="text-[11px] font-semibold text-[#3D3831]">
                Pewarnaan Node:
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setColorBy('researcher')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                    colorBy === 'researcher'
                      ? 'bg-[#221F1B] text-[#FAF8F3]'
                      : 'bg-[#EAE5D9] text-[#3D3831]'
                  }`}
                >
                  Peneliti
                </button>
                <button
                  type="button"
                  onClick={() => setColorBy('note_type')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                    colorBy === 'note_type'
                      ? 'bg-[#221F1B] text-[#FAF8F3]'
                      : 'bg-[#EAE5D9] text-[#3D3831]'
                  }`}
                >
                  Tipe Data
                </button>
              </div>
            </div>

            {colorBy === 'researcher' ? (
              <div className="flex flex-wrap gap-2">
                {project.members.map((m) => (
                  <div key={m.user_id} className="flex items-center gap-1.5 text-[11px]">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{
                        backgroundColor: getMemberColorInProject(
                          project.members,
                          m.user_id,
                          m.color_hex
                        ),
                      }}
                    />
                    <span className="text-[#221F1B] font-medium">
                      {m.full_name.split(' ')[0]}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2F6F4E]" />
                  <span>Observasi</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2B5B84]" />
                  <span>Wawancara</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C85A32]" />
                  <span>Artefak</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#A66E1E]" />
                  <span>Field Insight</span>
                </div>
              </div>
            )}

            <div className="mt-2 pt-1.5 border-t border-[#DCD5C7] flex flex-wrap items-center gap-3 text-[10px] text-[#6E665B]">
              <span className="flex items-center gap-1">
                <span className="w-4 h-0.5 bg-[#221F1B] inline-block" /> Terkonfirmasi
              </span>
              <span className="flex items-center gap-1">
                <span className="w-4 h-0.5 border-b-2 border-dashed border-[#C85A32] inline-block" />{' '}
                Saran AI ({pendingAiCount})
              </span>
            </div>
          </div>

          {/* Floating Zoom Controls (Top Right — prevents 375px overlap with bottom-left legend) */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-[#FAF8F3]/95 border border-[#DCD5C7] rounded-md p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
              className="p-1.5 hover:bg-[#EAE5D9] rounded text-[#221F1B] cursor-pointer"
              title="Perbesar"
              aria-label="Perbesar graf"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-ethno-mono px-1.5 text-[#3D3831]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.15).toFixed(2)))}
              className="p-1.5 hover:bg-[#EAE5D9] rounded text-[#221F1B] cursor-pointer"
              title="Perkecil"
              aria-label="Perkecil graf"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                panRef.current = { x: 0, y: 0 };
                wakeSimRef.current();
              }}
              className="p-1.5 hover:bg-[#EAE5D9] rounded text-[#221F1B] cursor-pointer"
              title="Reset Posisi"
              aria-label="Reset posisi dan zoom graf"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Right 4 Columns: Inspector Panel (Selected Node or Selected Edge) */}
      <div className="lg:col-span-4 flex flex-col gap-4">
        {selectedLink ? (
          <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[#DCD5C7] pb-2.5">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#C85A32]" />
                <h3 className="text-sm font-semibold text-[#221F1B]">
                  Detail Relasi Antar Catatan
                </h3>
              </div>
              <span
                className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase"
                style={{
                  backgroundColor: `${RELATION_COLORS[selectedLink.relation_label]}18`,
                  color: RELATION_COLORS[selectedLink.relation_label],
                }}
              >
                {selectedLink.relation_label}
              </span>
            </div>

            {(() => {
              const src = activeNotes.find((n) => n.id === selectedLink.source_note_id);
              const tgt = activeNotes.find((n) => n.id === selectedLink.target_note_id);
              return (
                <div className="space-y-2 text-xs">
                  <div className="p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7]">
                    <div className="text-[10px] font-ethno-mono text-[#6E665B]">
                      CATATAN SUMBER ({src?.author_name})
                    </div>
                    <div className="font-semibold text-[#221F1B] mt-0.5">
                      {src?.title || selectedLink.source_note_id}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7]">
                    <div className="text-[10px] font-ethno-mono text-[#6E665B]">
                      CATATAN TUJUAN ({tgt?.author_name})
                    </div>
                    <div className="font-semibold text-[#221F1B] mt-0.5">
                      {tgt?.title || selectedLink.target_note_id}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="p-3 rounded bg-[#F4F1EA] border-l-2 border-[#C85A32]">
              <div className="text-[11px] font-semibold text-[#3D3831] mb-1">
                Alasan Metodologis ({selectedLink.created_by_name}):
              </div>
              <p className="text-xs font-ethno-serif text-[#221F1B] leading-relaxed">
                {selectedLink.rationale}
              </p>
              {selectedLink.confidence_score && (
                <div className="mt-2 text-[10px] font-ethno-mono text-[#6E665B]">
                  Confidence Score AI: {Math.round(selectedLink.confidence_score * 100)}% ·
                  Status: {selectedLink.status.toUpperCase()}
                </div>
              )}
            </div>

            {selectedLink.link_type !== 'shared_theme' && (
              <div className="pt-2 border-t border-[#DCD5C7] space-y-2">
                <div className="text-[11px] font-medium text-[#6E665B]">
                  Keputusan Tim Peneliti:
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleUpdateLinkStatus(selectedLink.id, 'confirmed')}
                    className={`py-1.5 px-2 rounded text-xs font-medium flex items-center justify-center gap-1 border ${
                      selectedLink.status === 'confirmed'
                        ? 'bg-[#2F6F4E] text-white border-[#2F6F4E]'
                        : 'bg-white text-[#2F6F4E] border-[#2F6F4E] hover:bg-[#E1EFE7]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" /> Terima
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateLinkStatus(selectedLink.id, 'intentionally_unresolved')
                    }
                    className={`py-1.5 px-2 rounded text-xs font-medium flex items-center justify-center gap-1 border ${
                      selectedLink.status === 'intentionally_unresolved'
                        ? 'bg-[#A66E1E] text-white border-[#A66E1E]'
                        : 'bg-white text-[#A66E1E] border-[#A66E1E] hover:bg-[#F7ECDA]'
                    }`}
                    title="Biarkan menggantung sebagai Fault Line / ketegangan data"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" /> Ambigu
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateLinkStatus(selectedLink.id, 'rejected')}
                    className="py-1.5 px-2 rounded text-xs font-medium flex items-center justify-center gap-1 border border-[#B83A3A] text-[#B83A3A] bg-white hover:bg-[#F9E3E3]"
                  >
                    <X className="w-3.5 h-3.5" /> Tolak
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : selectedNote ? (
          <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2 border-b border-[#DCD5C7] pb-2.5">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-semibold text-white"
                    style={{
                      backgroundColor: getMemberColorInProject(
                        project.members,
                        selectedNote.author_id,
                        selectedNote.author_color
                      ),
                    }}
                  >
                    {selectedNote.author_name}
                  </span>
                  <span className="text-[11px] font-ethno-mono uppercase text-[#6E665B]">
                    {selectedNote.note_type}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#221F1B] leading-snug">
                  {selectedNote.title}
                </h3>
              </div>
            </div>

            <div className="text-xs font-ethno-mono text-[#6E665B]">
              {selectedNote.location_detail} · {selectedNote.observed_at.replace('T', ' ')}
            </div>

            <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
              <div className="p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7]">
                <div className="text-[11px] font-semibold text-[#2F6F4E] mb-1">
                  Observasi (Emik)
                </div>
                <p className="text-xs font-ethno-serif text-[#221F1B] whitespace-pre-line">
                  {selectedNote.observation_text}
                </p>
              </div>

              {selectedNote.interpretation_text && (
                <div className="p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7]">
                  <div className="text-[11px] font-semibold text-[#2B5B84] mb-1">
                    Interpretasi (Etik)
                  </div>
                  <p className="text-xs font-ethno-serif text-[#221F1B] whitespace-pre-line">
                    {selectedNote.interpretation_text}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1 pt-1">
              {selectedNote.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 rounded bg-[#EAE5D9] text-[#3D3831] text-[11px] font-ethno-mono"
                >
                  #{tag}
                </span>
              ))}
            </div>

            <div className="pt-2 border-t border-[#DCD5C7] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectNoteToRead(selectedNote.id)}
                className="flex-1 py-2 px-3 rounded text-xs font-medium bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Buka Catatan
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-5 text-center text-xs text-[#6E665B]">
            Pilih node atau garis relasi di Graph.
          </div>
        )}

        {/* List of All Active Connections in Folder */}
        <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-4 flex-1 flex flex-col">
          <h4 className="text-xs font-semibold text-[#6E665B] mb-2.5">
            Koneksi Catatan ({activeLinks.length})
          </h4>
          <div className="space-y-2 overflow-y-auto max-h-[220px] pr-1">
            {activeLinks.map((lnk) => {
              const src = activeNotes.find((n) => n.id === lnk.source_note_id);
              const tgt = activeNotes.find((n) => n.id === lnk.target_note_id);
              if (!src || !tgt) return null;
              return (
                <button
                  key={lnk.id}
                  type="button"
                  onClick={() => {
                    setSelectedLinkId(lnk.id);
                    setSelectedNodeId(null);
                  }}
                  className={`w-full text-left p-2 rounded border text-xs transition ${
                    selectedLinkId === lnk.id
                      ? 'bg-[#EAE5D9] border-[#221F1B]'
                      : 'bg-[#F4F1EA] border-[#DCD5C7] hover:bg-[#EAE5D9]/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded"
                      style={{
                        backgroundColor: `${RELATION_COLORS[lnk.relation_label]}20`,
                        color: RELATION_COLORS[lnk.relation_label],
                      }}
                    >
                      {lnk.link_type === 'ai_suggested' && lnk.status === 'pending'
                        ? `⚡ AI: ${lnk.relation_label}`
                        : lnk.relation_label}
                    </span>
                    <span className="text-[10px] font-ethno-mono text-[#6E665B]">
                      {src.author_name.split(' ')[0]} ↔ {tgt.author_name.split(' ')[0]}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#221F1B] line-clamp-2">
                    {lnk.rationale}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal: Manual Link Creation */}
      {showManualLinkModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="graph-manual-link-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowManualLinkModal(false);
          }}
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-[#FAF8F3] border border-[#221F1B] rounded-lg max-w-md w-full p-5 shadow-xl">
            <h3
              id="graph-manual-link-title"
              className="text-base font-semibold text-[#221F1B] mb-3"
            >
              Tautkan Catatan
            </h3>
            <form onSubmit={handleCreateManualLink} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="graph-link-source"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Catatan Pertama (Sumber)
                </label>
                <select
                  id="graph-link-source"
                  value={manualSourceId}
                  onChange={(e) => setManualSourceId(e.target.value)}
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7]"
                >
                  {projectNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{n.author_name.split(' ')[0]}] {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="graph-link-relation"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Jenis Hubungan Metodologis
                </label>
                <select
                  id="graph-link-relation"
                  value={manualRelation}
                  onChange={(e) => setManualRelation(e.target.value as RelationLabel)}
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7]"
                >
                  <option value="memperkuat">Memperkuat (Mengkonfirmasi temuan)</option>
                  <option value="berkontradiksi">
                    Berkontradiksi (Fault Line / Ketegangan data)
                  </option>
                  <option value="menjelaskan">
                    Menjelaskan (Memberi konteks latar belakang)
                  </option>
                  <option value="perlu_diklarifikasi">
                    Perlu Diklarifikasi (Masih menggantung)
                  </option>
                  <option value="ambigu">
                    Ambigu (Sengaja dibiarkan terbuka)
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="graph-link-target"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Catatan Kedua (Tujuan)
                </label>
                <select
                  id="graph-link-target"
                  value={manualTargetId}
                  onChange={(e) => setManualTargetId(e.target.value)}
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7]"
                >
                  {projectNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{n.author_name.split(' ')[0]}] {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="graph-link-rationale"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Catatan Relasi
                </label>
                <textarea
                  id="graph-link-rationale"
                  rows={3}
                  value={manualRationale}
                  onChange={(e) => setManualRationale(e.target.value)}
                  placeholder="Catatan relasi..."
                  className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-serif"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualLinkModal(false)}
                  className="px-3 py-1.5 rounded border border-[#DCD5C7] text-[#3D3831]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] font-medium"
                >
                  Simpan Tautan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
