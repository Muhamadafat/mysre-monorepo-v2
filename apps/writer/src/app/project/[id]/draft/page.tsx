// Page.tsx

'use client'

import { pickAndInsertImage } from "@/components/plate/kit";
import './animations.css';
import './mobile.css';
import ConceptMap from '@/components/ConceptMap';
import { buildConceptMap } from '@/lib/conceptMap';
import { downloadRis } from '@/lib/ris';
import { citableUrl, cleanReferenceTitle, italicHtml, italicParts, stripItalicMarks } from '@/lib/referenceText';
import dynamic from 'next/dynamic';
import { notifications } from '@mantine/notifications';
import { useState, useEffect, useRef, useMemo, useCallback, Fragment } from 'react';
import type { PartialBlock } from "@/lib/plateCompat/types";
import { ExtendedEdge, ExtendedNode } from '@/types'
import type { PlateEditorRef } from '@/components/PlateEditor';
import AnnotationPanel from '@/components/AnnotationPanel';
import ShareDraftModal from '@/components/ShareDraftModal';
import ReferenceUploadModal from '@/components/ReferenceUploadModal';
import { matchReference } from '@/lib/referenceMatch';
import { SharedBibliography } from '@/lib/sharedBibliography';
import { applyEditToBibliography, remapBibliographySource, type EditedReference } from '@/lib/bibliographyUpdate';
import type { VoiceCommandResult } from '@/components/PlateEditor';
import type * as Y from 'yjs';
const PlateEditorComponent = dynamic(() => import("@/components/PlateEditor"), {
  ssr: false
});
const ActivityLog = dynamic(() => import("@/components/ActivityLog"), {
  ssr: false
});
import NextImage from 'next/image';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useDraftShortcuts } from '@/hooks/useDraftShortcuts';
import { useAdvancedShortcuts } from '@/hooks/useAdvancedShortcuts';
import { useTextFormattingShortcuts } from '@/hooks/useTextFormattingShortcuts';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';
import { DraftQuickAccessModal } from '@/components/DraftQuickAccessModal';
import {
  AppShell,
  Burger,
  rem,
  Container,
  Image,
  ActionIcon,
  Avatar,
  Group,
  Flex,
  Title,
  useMantineColorScheme,
  useComputedColorScheme,
  ScrollArea,
  Overlay,
  Box,
  Button,
  Stack,
  Text,
  TextInput,
  Menu,
  Tooltip,
  Paper,
  Badge,
  Divider,
  Loader,
  Modal,
  Center,
  Alert,
  Grid,
  RingProgress,
  Progress,
  SegmentedControl,
  Tabs,
  ThemeIcon,
} from "@mantine/core";

import {useDisclosure, useDebouncedCallback, useMediaQuery} from "@mantine/hooks";
import {
   IconSettings,
   IconSun,
   IconMoon,
   IconGraph,
   IconMessageCircle2,
   IconBrain,
   IconSparkles,
   IconCheck,
   IconBulb,
   IconMap2,
   IconSend,
   IconFilePlus,
   IconHistory, 
   IconUpload,
   IconFileText,
   IconChevronRight,
   IconSearch,
   IconRefresh,
   IconPlus,
   IconExternalLink,
   IconMessageCircle,
   IconStar,
   IconUser,
   IconLogout,
   IconList,
   IconTrash,
   IconNumber,
   IconDotsVertical,
   IconHighlight,
   IconRobot,
   IconEdit,
   IconAlertCircle,
   IconAlertTriangle,
   IconX,
   IconCircleCheck,
   IconShieldCheck,
   IconScan,
   IconRobot as IconActivity,
   IconQuote,
   IconBook,
   IconWorld,
   IconSchool,
   IconNews,
   IconVideo,
   IconMicrophone,
   IconClipboardCheck,
   IconKeyboard,
   IconStethoscope,
   IconPercentage,
   IconTrendingUp,
   IconTrendingDown,
   IconEye,
   IconAnalyze,
   IconAlignLeft,
   IconChevronUp,
   IconChevronDown,
   IconChevronLeft,
   IconZoom,
   IconMaximize,
   IconArrowsMove,
   IconDownload,
   IconLayoutSidebarRightCollapse,
   IconLayoutSidebarLeftCollapse,
   IconHelp,
   IconHeadset,
   IconBooks,
   IconArticle,
   IconHeading,
   IconHelpCircle,
   IconUsers,
  } from "@tabler/icons-react";
import classes from '../../../container.module.css';
// import'/images/LogoSRE_FIX.png'from '../../../imageCollection/LogoSRE_Fix.png';
// import knowledgeImage from '../../../imageCollection/graph.png';
import Split from 'react-split';
import { useSearchParams } from 'next/navigation';
import { useParams, useRouter } from 'next/navigation';
import WebViewer from '@/components/WebViewer2';

import { v4 as uuidv4 } from 'uuid';

interface Article {
    id: string,
    title: string,
    att_background: string,
    att_url: string,
    /** AI-extracted goal/method — empty when the PDF wasn't analysed yet. */
    att_goal?: string | null,
    att_method?: string | null,
    /** Source article of this node (from /api/nodes) — real author/year/DOI. */
    article?: {
      id: string,
      title: string,
      author?: string | null,
      year?: string | null,
      doi?: string | null,
      filePath?: string | null,
      abstract?: string | null,
      keywords?: string | null,
    },
}

/** True for a reference saved from details only (e.g. RIS without a PDF). */
const lacksPdf = (item: Article) => Boolean(item.article) && !/\.pdf($|\?)/i.test(item.article?.filePath ?? '');

/** True for a PDF reference whose AI analysis failed at upload (only a basic node). */
const needsAiAnalysis = (item: Article) =>
  Boolean(item.article) && !lacksPdf(item) && !item.att_goal && !item.att_method;


/** One reference change announced to collaborators through the shared doc. */
interface RefChange {
  kind: 'add' | 'edit' | 'delete' | 'replace';
  articleId: string;
  replacedArticleId?: string;
  title: string;
  article?: EditedReference;
  /** Yjs clientID of the sender. */
  by: number;
  byName?: string;
  at: number;
}

interface ValidAssignment {
  id: string;
  title: string;
  description: string;
  weekNumber: number;
  dueDate: string | null;
  isOverdue: boolean;
}

interface CodeValidation {
  valid: boolean;
  message: string;
  assignment: ValidAssignment | null;
}


interface Bibliography {
  id: string; // ID unik untuk bibliography
  sourceId?: string; // ID artikel sumber (jika berasal dari artikel)
  number: number; // Nomor urut dalam daftar pustaka
  author: string; // Nama penulis
  title: string; // Judul karya
  year: string; // Tahun publikasi
  publisher?: string; // Penerbit (opsional)
  url?: string; // URL sumber (opsional)
  journal?: string; // Nama jurnal (opsional)
  volume?: string; // Volume jurnal (opsional)
  issue?: string; // Nomor terbitan (opsional)
  pages?: string; // Halaman (opsional)
  accessDate?: string; // Tanggal akses (opsional)
  doi?: string; // Digital Object Identifier (opsional)
  edition?: string; // Edisi buku (opsional)
  city?: string; // Kota penerbit (opsional)
  conference?: string; // Nama konferensi (opsional)
  medium?: string; // Media publikasi (opsional)
  createdAt: Date; // Tanggal dibuat
}

/** "Draft: <project>" — without doubling the prefix when the project name already has it. */
function draftTitleFor(title: string | undefined | null): string {
  const clean = (title || '').trim();
  if (!clean) return 'Draft: Artikel';
  return /^draft\s*:/i.test(clean) ? clean : `Draft: ${clean}`;
}

interface HeadingItem {
  id: string; // ID unik heading
  text: string; // Teks heading
  level: number; // Level heading (1-6)
}

interface HistoryItem {
  id: string; // ID unik entry history
  timestamp: Date; // Waktu penyimpanan
  aiPercentage?: number; // Persentase AI detection (hanya untuk final submission)
  wordCount: number; // Jumlah kata dalam dokumen
  title: string; // Judul dokumen saat disimpan
  version: string; // Versi dokumen ("Versi 1", "Versi 2", "Final")
  type: "draft" | "final"; // Tipe penyimpanan: draft atau final submission
  assignmentCode?: string; // Kode assignment dari dosen (untuk final submission)
  draftId?: string; // ID draft untuk loading content (hanya untuk draft)
}

interface AICheckResult {
  percentage: number; // Persentase kemungkinan konten dibuat oleh AI (0-100%)
  isHuman: boolean; // True jika konten dianggap human-written (≤10% AI)
  confidence: number; // Tingkat confidence analisis (0-100%)
  analysis: {
    // Detail analisis teknis
    textLength: number; // Panjang teks dalam karakter
    sentences: number; // Jumlah kalimat
    avgSentenceLength: number; // Rata-rata panjang kalimat dalam kata
    complexity: "Low" | "Medium" | "High"; // Tingkat kompleksitas teks
    humanSentences: number; // Jumlah kalimat yang terdeteksi human-written
    aiSentences: number; // Jumlah kalimat yang terdeteksi AI-generated
    mixedSentences: number; // Jumlah kalimat dengan karakteristik campuran
  };
  recommendation: string; // Rekomendasi berdasarkan hasil analisis
  highlightedContent: string; // Konten dengan highlighting per kalimat (HTML)
  sentenceAnalysis: Array<{
    // Analisis detail per kalimat
    text: string; // Teks kalimat
    probability: number; // Probabilitas AI (0-1)
    type: "human" | "ai" | "mixed"; // Klasifikasi kalimat
  }>;
}

// GPTZero API Interface from KODE 2
interface GPTZeroResponse {
  documents: Array<{
    average_generated_prob: number;
    completely_generated_prob: number;
    overall_burstiness: number;
    paragraphs: Array<{
      start_sentence_index: number;
      end_sentence_index: number;
      num_sentences: number;
      completely_generated_prob: number;
    }>;
    sentences: Array<{
      sentence: string;
      generated_prob: number;
      perplexity: number;
    }>;
  }>;
}

interface User {
  id: string,
  email: string,
  name: string,
  group: string,
}

const handleAnalytics = async (analyticsData: any) => {
  try {
    await fetch('/api/annotation', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        ...analyticsData,
        userId: 'current_user_id',
        sessionId: 'uniqueSessionId',
      }),
    });
  } catch (error) {
    console.error(error);
  }
};

//pusing1
type BlockNoteType = "paragraph" | "heading";
type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export default function Home() {
  const [navUser, setNavUser] = useState<User | null>(null); // untuk navbar
  const [dropdownUser, setDropdownUser] = useState<User | null>(null); // untuk dropdown menu
  const [navbarOpened, { toggle: toggleNavbar, close: closeNavbar }] = useDisclosure();
//   const {id: sessionId} = useParams();
  const [loading, setLoading] = useState(false);
  const searchParams = useSearchParams();
  const [getSessionId, setGetSessionId]= useState(null);

  const urlSessionId = searchParams.get('sessionId') || getSessionId;
  const sessionId = urlSessionId || getSessionId;
  const isFromBrainstorming = !!urlSessionId;
  const [hasInitialized, setHasInitialized] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);
  
  const projectId = useParams().id as string;
  const [writerSessionLoading, setWriterSessionLoading] = useState(true);
  const [writerSession, setWriterSession] = useState<any>(null);
  const [writerSessionInitialized, setWriterSessionInitialized] = useState(false);
  const [shareModalOpened, setShareModalOpened] = useState(false);

  // Realtime collaboration config — one living document per writer session,
  // synced via Yjs/PartyKit. See PlateEditor's `collaboration` prop.
  // IMPORTANT: room id must be the resolved WriterSession id (writerSession?.id),
  // not the raw URL `projectId` — when arriving from a brainstorming session,
  // `projectId` is actually the BrainstormingSession id until the WriterSession
  // is resolved/created, which would otherwise room-key collaborators against
  // an id no WriterSession row actually has.
  const collaborationConfig = useMemo(() => {
    if (!writerSession?.id || !dropdownUser?.id) return undefined;
    const cursorColors = ['#f783ac', '#fa5252', '#fd7e14', '#f59f00', '#40c057', '#15aabf', '#4c6ef5', '#7950f2'];
    let hash = 0;
    for (let i = 0; i < dropdownUser.id.length; i++) hash = (hash * 31 + dropdownUser.id.charCodeAt(i)) | 0;
    const color = cursorColors[Math.abs(hash) % cursorColors.length];
    return {
      roomId: writerSession.id,
      user: { id: dropdownUser.id, name: dropdownUser.name || dropdownUser.email || 'Anonim', color },
    };
  }, [writerSession?.id, dropdownUser?.id, dropdownUser?.name, dropdownUser?.email]);

  // State untuk draft
  const [draftTitle, setDraftTitle] = useState('');
  const [shortcutsModalOpened, setShortcutsModalOpened] = useState(false);
  const [draftQuickAccessOpened, setDraftQuickAccessOpened] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [draftProgress, setDraftProgress] = useState(0);
  const [draftStage, setDraftStage] = useState('');
  const [isDraftSaving, setIsDraftSaving] = useState(false);
  
  // Additional state for outline and content management
  const [outlineData, setOutlineData] = useState<any[]>([]);
  const [selectedSection, setSelectedSection] = useState('');
  const [generatedContent, setGeneratedContent] = useState('');
  
  // const [assignmentCode, setAssignmentCode] = useState('');
  const [isValidatingCode, setIsValidatingCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [codeValidation, setCodeValidation] = useState({
    valid: false, 
    message: '', 
    assignment: null as any
  });

  const [opened, setOpened] = useState(false);
  const [selectedPDF, setSelectedPDF] = useState<string | null>(null);

  // State for node adding functionality
  const [nodeTypeModalOpened, setNodeTypeModalOpened] = useState(false);
  const [selectedNodeType, setSelectedNodeType] = useState<'title' | 'subtitle' | 'paragraph' | null>(null);
  const [nodeText, setNodeText] = useState('');
  const [nodeDetailModalOpened, setNodeDetailModalOpened] = useState(false);
  const [selectedNodeDetail, setSelectedNodeDetail] = useState<any>(null);

  // State untuk mengontrol tampilan panel tengah (concept map vs editor)
  const [activeCentralView, setActiveCentralView] = useState('conceptMap');
  // Where PlateEditor portals its history/autosave indicators (next to the
  // Peta Konsep / Editor Teks toggle).
  const [editorStatusSlot, setEditorStatusSlot] = useState<HTMLDivElement | null>(null);

  const [mcpContext, setMcpContext] = useState<{
    sessionId: string;
    contextNodeIds: string[];
    contextEdgeIds: string[];
    nodeId: string | null;
    nodeIds: string[];
    mode: "general" | "single node" | "multiple node";
  } | null>(null);

  type McpContextType = {
    sessionId: string;
    contextNodeIds: string[];
    contextEdgeIds: string[];
    nodeId: string | null;
    nodeIds: string[];
    mode: "general" | "single node" | "multiple node";
  };

  // 2. Handler untuk membuka modal PDF
  const handlePdfOpen = (pdfUrl: string) => {
    setSelectedPDF(pdfUrl);
    setOpened(true);
  };

  // 3. Handler untuk menutup modal PDF
  const handlePdfClose = () => {
    setOpened(false);
    setSelectedPDF(null);
  };

  // [MODIFIKASI 2]: Tambahkan state untuk kontrol panel kiri
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false);

  const [helpOpened, { open: openHelp, close: closeHelp }] = useDisclosure(false);
  const router = useRouter();

  console.log('=== FRONTEND DEBUG ===');
  console.log('urlSessionId:', urlSessionId);
  console.log('getSessionId:', getSessionId);
  console.log('final sessionId:', sessionId);
  console.log('projectId:', projectId);
  console.log('isFromBrainstorming:', isFromBrainstorming);
  console.log('dropdownUser:', dropdownUser?.id);
  console.log('writerSessionInitialized:', writerSessionInitialized);

  useEffect(() => {
    const createWriterSession = async () => {
      console.log('=== createWriterSession called ===');
      
      if (writerSessionInitialized) {
        console.log('✅ Writer session already initialized, skipping...');
        return;
      }

      // Enhanced validation
      console.log('Validating parameters:', {
        sessionId,
        projectId,
        hasSessionId: !!sessionId,
        hasProjectId: !!projectId,
        dropdownUserExists: !!dropdownUser
      });

      if (!sessionId || !projectId) {
        console.log('❌ Missing sessionId or projectId:', { sessionId, projectId });
        
        // If we have dropdownUser but no sessionId, there's a problem
        if (dropdownUser && !sessionId) {
          console.log('⚠️ DropdownUser exists but sessionId is null - potential race condition');
          console.log('DropdownUser ID:', dropdownUser.id);
          console.log('getSessionId state:', getSessionId);
        }
        
        return;
      }

      setWriterSessionLoading(true);
      
      try {
        // Determine payload based on scenario
        let payload: any = { projectId };
        
        if (isFromBrainstorming) {
          payload.sessionId = sessionId;
          console.log('📤 Sending payload (Case 1 - from brainstorming):', payload);
        } else {
          console.log('📤 Sending payload (Case 2 - direct access):', payload);
        }

        const res = await fetch('/api/writer-sessions/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const result = await res.json();
        
        console.log('📥 API Response:', {
          status: res.status,
          ok: res.ok,
          result
        });

        if (!res.ok) {
          console.error("❌ API Error:", result.message || "Unknown error");
          notifications.show({
            title: 'Gagal Membuat Sesi',
            message: result.message || "Terjadi kesalahan",
            color: 'red',
          });
          return;
        }

        console.log("✅ WriterSession berhasil:", result);
        setWriterSession(result.writerSession);
        setFileName(draftTitleFor(result.writerSession?.title));
        setWriterSessionInitialized(true);
        
      } catch (error) {
        console.error("❌ Fetch Error:", error);
        notifications.show({
          title: 'Error',
          message: "Terjadi kesalahan saat membuat sesi",
          color: 'red',
        });
      } finally {
        setWriterSessionLoading(false);
      }
    };

    const initializeData = async () => {
      console.log('=== initializeData called ===');
      
      // Fetch user data jika belum ada
      if (!dropdownUser) {
        console.log('🔄 Fetching dropdown user...');
        await fetchDropdownUser();
      } else {
        console.log('✅ DropdownUser already exists:', dropdownUser.id);
      }
      
      // Buat writer session
      await createWriterSession();
    };

    // Only run if we have the basic requirements
    if (projectId) {
      console.log('🚀 Initializing data...');
      initializeData();
    } else {
      console.log('⏳ Waiting for projectId...');
    }

  }, [sessionId, projectId, isFromBrainstorming, dropdownUser]);


  const fetchDropdownUser = async () => {
    console.log('=== fetchDropdownUser called ===');
    setLoading(true);
    
    try {
      const res = await fetch('/api/user/profile', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });

      const data = await res.json();
      console.log('👤 User profile response:', data);

      if (!data || !data.user) {
        console.log('❌ No user data received');
        setDropdownUser(null);
        throw new Error('No dropdown user authenticated');
      } else {
        console.log('✅ Setting dropdownUser and getSessionId:', data.user.id);
        setDropdownUser(data.user);
        setGetSessionId(data.user.id);
      }
    } catch (error: any) {
      console.warn('⚠️ fetchDropdownUser warning:', error.message); 
      setDropdownUser(null);
    } finally {
      setLoading(false);
    }
  };
  
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("light", {
    getInitialValueInEffect: true,
  });
  const dark = computedColorScheme === 'dark';

  const toggleColorScheme = () =>
    setColorScheme(computedColorScheme === "dark" ? "light" : "dark");

  const [activeTab, setActiveTab] = useState("chat");
  const isMobile = useMediaQuery('(max-width: 768px)');
  const isSmallScreen = useMediaQuery('(max-width: 768px)');
  // Mobile shows one screen at a time; the bottom bar switches between them.
  const [mobileView, setMobileView] = useState<'outline' | 'tulis' | 'panel'>('tulis');
  // Between phone and full desktop (small laptops, split-screen windows) the
  // three fixed-width columns don't fit side by side — panels shrink and the
  // outline starts collapsed there (its toggle still opens it).
  const isTablet = useMediaQuery('(max-width: 1200px)');
  useEffect(() => {
    if (isTablet === undefined) return;
    setLeftPanelCollapsed(!!isTablet && !isMobile);
  }, [isTablet, isMobile]);
  const [fileName, setFileName] = useState("");
  // Title the user typed themselves (rename). While set it wins over the
  // auto title (first H1 / "Tidak ada judul"); empty = back to automatic.
  // Shared live with collaborators through the Yjs doc's "meta" map (which
  // PartyKit persists) and saved as the project title in the database so the
  // dashboard shows the new name too.
  const manualTitleRef = useRef<string | null>(null);
  const handleContentChangeRef = useRef<((content: any[]) => void) | null>(null);
  const titleSaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const titleMetaRef = useRef<import('yjs').Map<unknown> | null>(null);
  const handleTitleRename = useCallback((value: string) => {
    setFileName(value);
    const clean = value.trim();
    manualTitleRef.current = clean ? value : null;
    try {
      const meta = titleMetaRef.current;
      if (meta) {
        if (clean) meta.set('title', value);
        else meta.delete('title');
      }
    } catch { /* doc destroyed */ }
    clearTimeout(titleSaveTimer.current);
    const sessionId = writerSession?.id;
    if (!clean || !sessionId) return;
    titleSaveTimer.current = setTimeout(() => {
      fetch(`/api/writer-sessions/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean.slice(0, 200) }),
      })
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          setWriterSession((prev: any) => (prev ? { ...prev, title: clean.slice(0, 200) } : prev));
        })
        .catch(() => {
          notifications.show({ title: 'Judul belum tersimpan', message: 'Gagal menyimpan judul ke server, coba lagi.', color: 'red' });
        });
    }, 800);
  }, [writerSession?.id]);
  // Hook the title up to the shared doc once the editor's collab room exists
  // (the editor loads lazily, so look for it until it shows up).
  useEffect(() => {
    if (!writerSession?.id) return;
    let detach: (() => void) | null = null;
    const tryAttach = () => {
      const doc = editorRef.current?.getCollabDoc?.();
      if (!doc) return false;
      const meta = doc.getMap('meta');
      titleMetaRef.current = meta;
      const apply = () => {
        const shared = meta.get('title');
        if (typeof shared === 'string' && shared.trim()) {
          manualTitleRef.current = shared;
          setFileName(shared);
        } else if (manualTitleRef.current !== null) {
          manualTitleRef.current = null;
          const ed = editorRef.current?.getEditor();
          if (ed) handleContentChangeRef.current?.(ed.document);
        }
      };
      apply();
      meta.observe(apply);
      detach = () => meta.unobserve(apply);
      return true;
    };
    if (tryAttach()) return () => detach?.();
    const timer = setInterval(() => { if (tryAttach()) clearInterval(timer); }, 700);
    return () => { clearInterval(timer); detach?.(); titleMetaRef.current = null; };
  }, [writerSession?.id]);
  // Listen for reference changes made by collaborators (see broadcastRefChange).
  useEffect(() => {
    if (!writerSession?.id) return;
    let detach: (() => void) | null = null;
    const tryAttach = () => {
      const doc = editorRef.current?.getCollabDoc?.();
      if (!doc) return false;
      const map = doc.getMap<unknown>('references');
      refsMapRef.current = map;
      const onChange = (_event: Y.YMapEvent<unknown>, transaction: Y.Transaction) => {
        if (transaction.local) return;
        const change = map.get('last') as RefChange | undefined;
        // The doc is stored, so joining replays the last change: only act on fresh ones.
        if (!change || change.by === doc.clientID || Date.now() - change.at > 60_000) return;
        applyRemoteRefChangeRef.current(change);
      };
      map.observe(onChange);
      detach = () => map.unobserve(onChange);
      return true;
    };
    if (tryAttach()) return () => { detach?.(); refsMapRef.current = null; };
    const timer = setInterval(() => { if (tryAttach()) clearInterval(timer); }, 700);
    return () => { clearInterval(timer); detach?.(); refsMapRef.current = null; };
  }, [writerSession?.id]);
  // Share the Daftar Pustaka with collaborators through the Yjs doc. Waits for
  // the doc's first sync with the server (so an empty-looking list isn't
  // mistaken for "nobody has cited anything yet").
  useEffect(() => {
    if (!writerSession?.id) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    const attach = async () => {
      const editor = editorRef.current;
      const doc = editor?.getCollabDoc?.();
      const ready = editor?.whenCollabReady?.();
      if (!doc || !ready) return false;
      await ready.catch(() => {});
      if (cancelled) return true;
      const shared = new SharedBibliography<Bibliography>(doc.getMap('bibliography'));
      sharedBibRef.current = shared;
      const merged = shared.seed(bibliographyListRef.current);
      bibliographyListRef.current = merged;
      setBibliographyListState(merged);
      const warnDuplicates = () => {
        const dup = shared.duplicateNumbers();
        if (dup.length) {
          notifications.show({
            title: 'Nomor sitasi bentrok',
            message: `Nomor ${dup.map((n) => `[${n}]`).join(', ')} dipakai dua referensi karena dikutip bersamaan. Hapus salah satu sitasinya lalu kutip ulang.`,
            color: 'yellow',
            autoClose: false,
          });
        }
      };
      warnDuplicates();
      const off = shared.onChange((list) => {
        bibliographyListRef.current = list;
        setBibliographyListState(list);
        warnDuplicates();
      });
      stop = () => {
        off();
        shared.destroy();
        if (sharedBibRef.current === shared) sharedBibRef.current = null;
      };
      return true;
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    void attach().then((done) => {
      if (done || cancelled) return;
      timer = setInterval(() => {
        void attach().then((ok) => {
          if (ok && timer) clearInterval(timer);
        });
      }, 700);
    });
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stop?.();
    };
  }, [writerSession?.id]);
  const conceptMapSyncTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editLogTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [isClient, setIsClient] = useState(false);
  const [headings, setHeadings] = useState<HeadingItem[]>([]);
  const [draftCounter, setDraftCounter] = useState(1); // Counter untuk versi draft
  
  // Debug useEffect untuk tracking headings changes
  useEffect(() => {
    console.log('📊 HEADINGS STATE CHANGED:', headings);
    console.log('📊 HEADINGS COUNT:', headings.length);
    console.log('📊 HEADINGS DETAILS:', headings.map(h => ({ level: h.level, text: h.text, id: h.id })));
  }, [headings]);
  // State untuk daftar artikel dari API
  const [article, setArticle] = useState<Article[]>([]);
  // "+" on "Referensi Pustaka": upload a PDF reference (see ReferenceUploadModal).
  const [referenceUploadOpen, setReferenceUploadOpen] = useState(false);
  // "Lampirkan PDF" on a reference without one: same modal, attach mode.
  const [attachPdfTo, setAttachPdfTo] = useState<Article | null>(null);
  // "Edit" on a reference card (its pop-up also holds "Hapus").
  const [editRefOf, setEditRefOf] = useState<Article | null>(null);
  // Opened by the voice command "hapus referensi X": start on the delete confirmation.
  const [editRefConfirmDelete, setEditRefConfirmDelete] = useState(false);
  const openEditRef = (item: Article | null, confirmDelete = false) => {
    setEditRefConfirmDelete(confirmDelete);
    setEditRefOf(item);
  };
  // "Analisis AI" on a PDF reference whose analysis failed at upload.
  const [analyzingArticleId, setAnalyzingArticleId] = useState<string | null>(null);
  const reanalyzeReference = async (item: Article) => {
    const articleId = item.article?.id;
    if (!articleId || analyzingArticleId) return;
    setAnalyzingArticleId(articleId);
    notifications.show({ id: `reanalyze-${articleId}`, title: 'Analisis AI', message: `Menganalisis "${item.title}"… (bisa sampai 1 menit)`, loading: true, autoClose: false, withCloseButton: false });
    try {
      const res = await fetch(`/api/references/${encodeURIComponent(articleId)}/reanalyze`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Analisis gagal (${res.status}).`);
      await getArticle();
      broadcastRefChange({ kind: 'edit', articleId, title: item.title }); // others re-fetch silently
      notifications.update({ id: `reanalyze-${articleId}`, title: 'Analisis AI selesai', message: `Ringkasan "${item.title}" sudah dibuat.`, color: 'green', loading: false, autoClose: 5000, withCloseButton: true });
    } catch (err) {
      notifications.update({ id: `reanalyze-${articleId}`, title: 'Analisis AI gagal', message: err instanceof Error ? err.message : 'Analisis gagal.', color: 'red', loading: false, autoClose: 10000, withCloseButton: true });
    } finally {
      setAnalyzingArticleId(null);
    }
  };

  /** Corrected details of an article → its Daftar Pustaka entries. Only the
   *  details change: number [n], id and order stay, so citations in the text
   *  keep pointing at the same entry. Same fallbacks as "Cite". */
  const applyEditedReference = (updated: EditedReference) => {
    setBibliographyList((prev) => applyEditToBibliography(prev, updated));
  };

  // ── Referensi Pustaka across collaborators ─────────────────────────────
  // The reference list comes from the database, so a change made by one
  // collaborator isn't seen by the others until they reload. Each add / edit
  // / delete is announced in the shared Yjs doc (map "references", key
  // "last"); the others re-fetch the list and update their Daftar Pustaka.
  const refsMapRef = useRef<Y.Map<unknown> | null>(null);
  const broadcastRefChange = (change: Omit<RefChange, 'by' | 'byName' | 'at'>) => {
    const map = refsMapRef.current;
    if (!map) return; // not collaborative: nobody to tell
    const event: RefChange = {
      ...change,
      by: map.doc?.clientID ?? 0,
      byName: dropdownUser?.name || dropdownUser?.email || 'Kolaborator',
      at: Date.now(),
    };
    map.set('last', event);
  };
  const applyRemoteRefChange = (change: RefChange) => {
    void getArticle();
    const who = change.byName || 'Kolaborator';
    const title = change.title ? `"${change.title}"` : 'sebuah referensi';
    const editingId = editRefOf?.article?.id;
    const editingIt = !!editingId && (editingId === change.articleId || editingId === change.replacedArticleId);
    if (change.kind === 'edit' && change.article) {
      applyEditedReference(change.article);
      notifications.show({
        title: 'Referensi diperbarui',
        message: editingIt
          ? `${who} baru saja mengubah ${title} yang sedang Anda edit. Kalau Anda menyimpan, isian Anda yang dipakai.`
          : `${who} mengubah ${title}. Daftar Pustaka ikut diperbarui.`,
        color: editingIt ? 'yellow' : 'blue',
        autoClose: editingIt ? false : 5000,
      });
    } else if (change.kind === 'delete') {
      if (editingIt) setEditRefOf(null);
      notifications.show({
        title: 'Referensi dihapus',
        message: `${who} menghapus ${title}. Sitasi yang sudah ada di naskah tetap.`,
        color: editingIt ? 'red' : 'gray',
      });
    } else if (change.kind === 'replace' && change.replacedArticleId) {
      // "Lampirkan PDF": same reference, new article id.
      const from = change.replacedArticleId;
      setBibliographyList((prev) => remapBibliographySource(prev, from, change.articleId));
      if (editingIt) setEditRefOf(null);
      notifications.show({ title: 'PDF dilampirkan', message: `${who} melampirkan PDF ke ${title}.`, color: 'teal' });
    } else if (change.kind === 'add') {
      notifications.show({ title: 'Referensi baru', message: `${who} menambahkan referensi ke Referensi Pustaka.`, color: 'teal' });
    }
  };
  const applyRemoteRefChangeRef = useRef(applyRemoteRefChange);
  applyRemoteRefChangeRef.current = applyRemoteRefChange;

  // ── Voice: "kutip / edit / hapus referensi X" (tools in lib/voice/tools.ts) ──
  const handleReferenceVoiceCommand = async (name: string, args: Record<string, unknown>): Promise<VoiceCommandResult> => {
    const query = typeof args.reference === 'string' ? args.reference.trim() : '';
    // The list as shown (search applied), numbered like the cards.
    const shown = filteredArticles.map((item) => ({
      id: item.article?.id ?? item.id,
      title: item.article?.title || item.title,
      author: item.article?.author,
      year: item.article?.year,
      item,
    }));
    if (!shown.length) return { ok: false, message: 'Referensi Pustaka masih kosong.' };
    const match = matchReference(query, shown);
    if (match.kind === 'none') {
      return { ok: false, message: `Tidak ada referensi yang cocok dengan "${query}". Sebut potongan judul, nama penulis, tahun, atau nomor urutnya.` };
    }
    if (match.kind === 'ambiguous') {
      const list = match.candidates.map((c) => `${shown.indexOf(c) + 1}. ${c.title}`).join('\n');
      notifications.show({ title: 'Ada beberapa referensi yang cocok', message: list, color: 'yellow', autoClose: 12000, style: { whiteSpace: 'pre-line' } });
      return { ok: false, message: `Ada ${match.candidates.length} referensi yang cocok. Ulangi dengan judul yang lebih lengkap atau nomor urutnya.` };
    }
    const { item, title } = match.ref;
    if (name === 'cite_reference') {
      addArticleToBibliography(item);
      return { ok: true, message: `Referensi "${title}" dikutip di posisi kursor.` };
    }
    if (!item.article) return { ok: false, message: `"${title}" bukan artikel referensi yang bisa diubah.` };
    openEditRef(item, name === 'delete_reference');
    return {
      ok: true,
      message:
        name === 'delete_reference'
          ? `Pop-up hapus untuk "${title}" terbuka. Tekan "Ya, hapus" untuk menghapusnya.`
          : `Pop-up Edit untuk "${title}" terbuka.`,
    };
  };

  const sendMessage = () => {
    if (chatInput.trim() === '') return;
    setMessages((prev) => [...prev, chatInput]);
    setChatInput('');
  };

  const [searchQuery, setSearchQuery] = useState("");

  const filteredArticles = article.filter(
    (item) =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.att_background.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.id.toLowerCase().includes(searchQuery.toLowerCase())
  );
  //for article
  const [mounted, setMounted] = useState(false);
  
  // State untuk daftar pustaka
  const [bibliographyList, setBibliographyListState] = useState<Bibliography[]>([]);
  // Always the newest list, updated synchronously (state lags a render).
  const bibliographyListRef = useRef<Bibliography[]>([]);
  // Shared Daftar Pustaka while collaborating (see lib/sharedBibliography.ts).
  const sharedBibRef = useRef<SharedBibliography<Bibliography> | null>(null);
  /**
   * Every change to the Daftar Pustaka goes through here: the new list is
   * computed from the newest one right away and, when collaborating, sent to
   * the shared doc in the same step — so a collaborator's change arriving in
   * between can't make a local change (e.g. a new citation's entry) get lost.
   */
  const setBibliographyList = useCallback((update: Bibliography[] | ((prev: Bibliography[]) => Bibliography[])) => {
    let next = typeof update === 'function' ? update(bibliographyListRef.current) : update;
    if (next === bibliographyListRef.current) return;
    next = sharedBibRef.current?.pushLocal(next) ?? next;
    bibliographyListRef.current = next;
    setBibliographyListState(next);
  }, []);

  // State untuk nomor berikutnya dalam daftar pustaka
  const [nextNumber, setNextNumber] = useState(1);

  // Ref untuk mencegah sinkronisasi berulang
  const isSyncingRef = useRef(false);

  // State untuk konten editor
  // const [content, setContent] = useState(
  //   "Mulai menulis artikel Anda di sini..."
  // );

  // State untuk riwayat penyimpanan
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanningProgress, setScanningProgress] = useState(0); // Progress bar AI scanning (0-100%)
  const [scanningText, setScanningText] = useState("Memulai analisis..."); // Teks status scanning
  const [aiCheckResult, setAiCheckResult] = useState<AICheckResult | null>(
    null
  ); // Hasil AI detection
  const [showAIIndicators, setShowAIIndicators] = useState(false); // Kontrol tampilan indikator warna AI
  const [assignmentCode, setAssignmentCode] = useState("");

  const [
    aiResultModalOpened, // Modal hasil AI detection
    { open: openAIResultModal, close: closeAIResultModal },
  ] = useDisclosure(false);
  const [
    bibliographyModalOpened, // Modal form bibliography
    { open: openBibliographyModal, close: closeBibliographyModal },
  ] = useDisclosure(false);
  const [
    activityLogOpened, // Modal activity log
    { open: openActivityLog, close: closeActivityLog },
  ] = useDisclosure(false);

  // Activity log hook
  const {
    activities,
    addActivity,
    clearAll: clearActivityLog,
    exportLog,
    logFormula,
    logEdit,
    logSave,
    logTransform,
    logError,
  } = useActivityLog();

  // Fungsi khusus untuk kembali ke revisi dengan mempertahankan indikator
  const handleBackToRevision = useCallback(() => {
    setShowAIIndicators(true); // Pastikan indikator tetap tampil
    closeAIResultModal(); // Tutup modal
    
    // Tambah aktivitas ke log
    addActivity(
      'edit',
      'Mode Revisi AI',
      'Kembali ke mode revisi dengan indikator AI tetap aktif',
      {
        result: `Persentase AI: ${aiCheckResult?.percentage}%`
      },
      'success'
    );
  }, [aiCheckResult, closeAIResultModal, addActivity]);

  useEffect(() => {
    // (bibliographyListRef is kept current by setBibliographyList itself;
    // copying the state here could put an older list back.)
    // The next citation number always follows the highest one in use (the
    // manual form used to reuse [1] for every new entry).
    setNextNumber(bibliographyList.reduce((max, item) => Math.max(max, item.number), 0) + 1);
  }, [bibliographyList]);

  // ── Daftar Pustaka persistence ─────────────────────────────────────────
  // Kept per project in localStorage (survives reloads) and saved with every
  // "Simpan Versi". When the browser has nothing yet, the list of the newest
  // saved version is restored (see loadDrafts).
  const bibStorageKey = writerSession?.id ? `sre-writer-bibliography:${writerSession.id}` : null;
  const bibRestoredRef = useRef<string | null>(null);
  useEffect(() => {
    if (!bibStorageKey || bibRestoredRef.current === bibStorageKey) return;
    bibRestoredRef.current = bibStorageKey;
    try {
      const raw = localStorage.getItem(bibStorageKey);
      const stored = raw ? (JSON.parse(raw) as Bibliography[]) : null;
      if (Array.isArray(stored) && stored.length) setBibliographyList(stored);
    } catch {
      /* private mode / bad JSON: start empty */
    }
  }, [bibStorageKey]);
  useEffect(() => {
    if (!bibStorageKey || bibRestoredRef.current !== bibStorageKey) return;
    try {
      localStorage.setItem(bibStorageKey, JSON.stringify(bibliographyList));
    } catch {
      /* storage full / blocked */
    }
  }, [bibStorageKey, bibliographyList]);

  // Initialize client-side state to prevent hydration errors
  useEffect(() => {
    // Add delay to ensure DOM is fully ready
    const timer = setTimeout(() => {
      setIsClient(true);
      setFileName("Judul Artikel 1");
      
      // Add welcome log
      logTransform('Editor Dimulai', 'Editor PlateJS telah siap digunakan');
    }, 100);
    
    return () => clearTimeout(timer);
  }, [logTransform]);

  // Listen for slash menu title updates
  useEffect(() => {
    const handleSlashMenuTitleUpdate = (event: any) => {
      console.log('🎯 RECEIVED SLASH MENU EVENT:', event);
      const { title } = event.detail;
      if (title) {
        console.log('📝 UPDATING FILENAME STATE FROM SLASH MENU (CLEAN):', title);
        setFileName(title); // Langsung pakai title clean tanpa prefix
        
        // Force re-render to ensure UI updates
        setTimeout(() => {
          console.log('✅ LEFT PANEL FILENAME UPDATED TO:', title);
        }, 100);
      } else {
        console.log('❌ No title in event detail:', event.detail);
      }
    };

    // Add outline refresh listener
    const handleForceOutlineRefresh = () => {
      console.log('🗂️ FORCE OUTLINE REFRESH - Triggered from AI Modal');
      // Manually trigger outline extraction from current editor content
      setTimeout(() => {
        if (editorRef.current) {
          const editor = editorRef.current.getEditor();
          if (editor) {
            console.log('🗂️ FORCE OUTLINE REFRESH - Calling handleContentChange manually');
            handleContentChange(editor.document);
          }
        }
      }, 100);
    };

    // BACKUP: Direct outline setter
    const handleSetOutlineDirectly = (event: any) => {
      console.log('🎯 DIRECT OUTLINE SET - Event received:', event);
      console.log('🎯 DIRECT OUTLINE SET - Event detail:', event.detail);
      
      const { headings } = event.detail;
      if (headings && headings.length > 0) {
        console.log('🗂️ DIRECT OUTLINE SET - Setting headings directly:', headings);
        console.log('🗂️ DIRECT OUTLINE SET - Current headings before update:', headings);
        setHeadings(headings);
        console.log('✅ DIRECT OUTLINE SET - Headings set successfully, new state should be:', headings);
        
        // Force a re-render by triggering state update
        setTimeout(() => {
          console.log('🔄 DIRECT OUTLINE SET - Forcing component re-render');
        }, 100);
      } else {
        console.log('❌ DIRECT OUTLINE SET - No valid headings received:', { headings, eventDetail: event.detail });
      }
    };

    console.log('🔗 SLASH MENU & OUTLINE EVENT LISTENERS REGISTERED');
    window.addEventListener('slashMenuTitleUpdate', handleSlashMenuTitleUpdate);
    window.addEventListener('forceOutlineRefresh', handleForceOutlineRefresh);
    window.addEventListener('setOutlineDirectly', handleSetOutlineDirectly);
    
    return () => {
      console.log('🔗 EVENT LISTENERS REMOVED');
      window.removeEventListener('slashMenuTitleUpdate', handleSlashMenuTitleUpdate);
      window.removeEventListener('forceOutlineRefresh', handleForceOutlineRefresh);
      window.removeEventListener('setOutlineDirectly', handleSetOutlineDirectly);
    };
  }, []);

  // 4. Load drafts di useEffect (tambahan untuk page.tsx)
  const loadDrafts = async () => {
    if (!writerSession?.id) return;

    try {
      console.log('Loading drafts for writerSessionId:', writerSession.id);
      
      const response = await fetch(`/api/draft/list?writerSessionId=${writerSession.id}`);
      const result = await response.json();

      if (response.ok && result.drafts) {
        // Convert ke HistoryItem format
        const historyItems: HistoryItem[] = result.drafts.map((draft: any, index: number) => ({
          id: draft.id,
          timestamp: new Date(draft.createdAt),
          wordCount: draft.sections.reduce((total: number, section: any) => {
            return (
              total +
              (section.content?.split(/\s+/).filter(Boolean).length || 0)
            );
          }, 0),
          title: draft.title,
          version: `Versi ${result.drafts.length - index}`,
          type: "draft" as const,
          draftId: draft.id
        }));

        setHistory(historyItems);
        setDraftCounter(result.drafts.length + 1);

        // Nothing cited yet in this browser: bring back the reference list
        // saved with the newest version.
        const savedBib = result.drafts.find((d: any) => Array.isArray(d.conceptMapData?.bibliography))?.conceptMapData?.bibliography;
        if (bibliographyListRef.current.length === 0 && Array.isArray(savedBib) && savedBib.length) {
          setBibliographyList(savedBib);
        }
        console.log('Drafts loaded successfully:', historyItems);
      }
    } catch (error) {
      console.error('Error loading drafts:', error);
    }
  };

  // Function to load specific draft content
  const loadDraftContent = async (draftId: string) => {
    if (!draftId) return;

    try {
      console.log('Loading draft content for ID:', draftId);

      const response = await fetch(`/api/draft/get?draftId=${draftId}`);
      const result = await response.json();

      if (response.ok && result.editorContent) {
        // IMPORTANT: Update editorContent state first
        setEditorContent(result.editorContent);
        console.log('Draft content loaded to state:', result.editorContent.length, 'blocks');

        // Sync to concept map
        syncEditorToConceptMap(result.editorContent);

        // The version's own Daftar Pustaka, so its [n] citations match again.
        if (Array.isArray(result.bibliography)) setBibliographyList(result.bibliography);

        // Switch to editor view
        setActiveCentralView('editor');

        // Wait for view to switch, then set content to editor
        setTimeout(() => {
          if (editorRef.current) {
            editorRef.current.setContent(result.editorContent);
            console.log('Draft content applied to editor:', result.editorContent.length, 'blocks');
          }
        }, 100);

        // Show notification
        notifications.show({
          title: "Artikel Dimuat",
          message: `"${result.draft.title}" berhasil dimuat ke editor.`,
          color: "blue",
          position: "top-right",
        });
      } else {
        throw new Error(result.message || 'Failed to load draft');
      }
    } catch (error) {
      console.error('Error loading draft content:', error);
      notifications.show({
        title: "Error",
        message: "Gagal memuat artikel dari riwayat.",
        color: "red",
        position: "top-right",
      });
    }
  };

useEffect(() => {
    if (sessionId) {
      getArticle();
    }
  }, [sessionId]);

  // Effect untuk memuat drafts saat writerSession sudah dibuat
  useEffect(() => {
    if (writerSession?.id) {
      loadDrafts();
    }
  }, [writerSession?.id]);

  const [editingBibliography, setEditingBibliography] =
    useState<Bibliography | null>(null);

  // State untuk form bibliography
  const [bibliographyForm, setBibliographyForm] = useState({
    author: "",
    title: "",
    year: "",
    publisher: "",
    url: "",
    journal: "",
    volume: "",
    issue: "",
    pages: "",
    accessDate: "",
    doi: "",
    edition: "",
    city: "",
    conference: "",
    medium: "",
  });

    // START: GPTZero functions
  /**
   * =================================================================================
   * FUNGSI SIMULASI DETEKSI AI
   * =================================================================================
   * Fungsi ini digunakan untuk mensimulasikan hasil analisis kalimat,
   * mengklasifikasikannya sebagai 'human', 'ai', atau 'mixed' berdasarkan
   * target persentase AI yang diinginkan. Ini sangat berguna untuk testing UI
   * atau sebagai fallback jika API GPTZero gagal.
   * @param text - Teks input yang akan dianalisis.
   * @param targetAiPercentage - Persentase AI yang diinginkan (0-100) untuk simulasi.
   * @returns Array berisi analisis setiap kalimat.
   */
  const analyzeSentences = (text: string, targetAiPercentage: number) => {
    const sentences = text
      .split(/[.!?]+/)
      .filter((s) => s.trim().length > 0)
      .map((s) => s.trim());

    if (sentences.length === 0) return [];

    // Hitung distribusi berdasarkan target AI percentage
    const totalSentences = sentences.length;
    const targetAiSentences = Math.round(
      (targetAiPercentage / 100) * totalSentences
    );
    // Asumsikan sebagian kecil dari kalimat AI memiliki karakteristik campuran
    const targetMixedSentences =
      targetAiPercentage > 10
        ? Math.max(1, Math.round(targetAiSentences * 0.3))
        : 0;
    const finalAiSentences = targetAiSentences - targetMixedSentences;
    const targetHumanSentences =
      totalSentences - finalAiSentences - targetMixedSentences;

    // Array untuk menyimpan tipe yang sudah ditentukan
    const sentenceTypes: ("human" | "ai" | "mixed")[] = [];

    // Isi array dengan distribusi yang diinginkan
    for (let i = 0; i < finalAiSentences; i++) sentenceTypes.push("ai");
    for (let i = 0; i < targetMixedSentences; i++) sentenceTypes.push("mixed");
    // Pastikan sisa array diisi dengan 'human', bahkan jika perhitungan negatif
    for (let i = 0; i < Math.max(0, targetHumanSentences); i++)
      sentenceTypes.push("human");

    // Pastikan jumlahnya sesuai dengan total kalimat
    while (sentenceTypes.length < totalSentences) sentenceTypes.push("human");
    while (sentenceTypes.length > totalSentences) sentenceTypes.pop();

    // Shuffle array untuk distribusi acak
    for (let i = sentenceTypes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [sentenceTypes[i], sentenceTypes[j]] = [
        sentenceTypes[j],
        sentenceTypes[i],
      ];
    }

    return sentences.map((sentence, index) => {
      const type = sentenceTypes[index] || "human";
      let probability: number;

      // Set probability berdasarkan type untuk simulasi yang lebih realistis
      switch (type) {
        case "ai":
          probability = 0.7 + Math.random() * 0.3; // 0.7-1.0
          break;
        case "mixed":
          probability = 0.4 + Math.random() * 0.3; // 0.4-0.7
          break;
        case "human":
        default:
          probability = Math.random() * 0.4; // 0.0-0.4
          break;
      }

      return {
        text: sentence,
        probability: Math.round(probability * 100) / 100,
        type,
      };
    });
  };

  const createHighlightedContent = (
    sentenceAnalysis: Array<{
      text: string;
      probability: number;
      type: "human" | "ai" | "mixed";
    }>
  ) => {
    return sentenceAnalysis
      .map((analysis) => {
        // Tentukan warna highlighting berdasarkan tipe kalimat
        const color =
          analysis.type === "ai"
            ? "#ff6b6b" // Merah untuk AI-generated
            : analysis.type === "mixed"
            ? "#ffd43b" // Kuning untuk mixed
            : "#51cf66"; // Hijau untuk human-written

        // Wrap kalimat dengan span berwarna
        return `<span style="background-color: ${color}; padding: 2px 4px; border-radius: 3px; margin: 1px;">${analysis.text}</span>`;
      })
      .join(". ");
  };

  /**
   * =================================================================================
   * FUNGSI PEMANGGILAN API GPTZERO
   * =================================================================================
   * Fungsi ini bertanggung jawab untuk mengirimkan teks ke API GPTZero
   * untuk dianalisis.
   * @param text - Teks yang akan dianalisis.
   * @returns Promise yang resolve dengan response dari API GPTZero.
   */
  const callGPTZeroAPI = async (text: string): Promise<GPTZeroResponse> => {
    const apiKeys = [
      "224b52cc3eaf462a8cddfb0403455db1",
      "2f7260c9ee6845e0a0d9ed50440dd7d8",
    ]; // KUNCI API ANDA

    let lastError: any = null;

    for (const [index, apiKey] of apiKeys.entries()) {
      console.log(`Mencoba GPTZero API dengan kunci #${index + 1}...`);
      try {
        const response = await fetch("https://api.gptzero.me/v2/predict/text", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-Api-Key": apiKey,
          },
          body: JSON.stringify({
            document: text,
          }),
        });

        // Jika response berhasil (status 2xx)
        if (response.ok) {
          console.log(`✅ Berhasil dengan kunci API #${index + 1}`);
          const data = await response.json();
          return data; // Langsung kembalikan data dan hentikan loop
        }

        // Jika response adalah error dari server (misal: 401, 403, 429)
        const errorBody = await response.json();
        console.warn(`⚠️ Kunci API #${index + 1} gagal dengan status ${response.status}:`, errorBody.detail || 'Pesan error tidak diketahui');
        lastError = new Error(`HTTP error! status: ${response.status}. Detail: ${errorBody.detail}`);
        // Lanjutkan loop untuk mencoba kunci berikutnya

      } catch (error) {
        // Jika terjadi error jaringan (misal: gagal fetch)
        console.warn(`❌ Gagal koneksi jaringan dengan kunci API #${index + 1}:`, error);
        lastError = error;
        // Lanjutkan loop untuk mencoba kunci berikutnya
      }
    }

    // 3. Jika semua kunci API gagal, baru lemparkan error terakhir
    console.error("❌ Semua kunci API GPTZero gagal.");
    throw lastError || new Error("Semua kunci API gagal setelah beberapa percobaan.");
  };

  /**
   * =================================================================================
   * FUNGSI UTAMA UNTUK CEK KONTEN DENGAN GPTZERO
   * =================================================================================
   * Ini adalah fungsi inti yang mengintegrasikan semua logika:
   * 1. Menampilkan progress bar saat proses berjalan.
   * 2. Mencoba memanggil API GPTZero (`try` block).
   * 3. Jika berhasil, memproses response API untuk mendapatkan skor dan highlight yang akurat.
   * - ATURAN: Jika skor AI total > 10%, semua kalimat yang tidak terdeteksi 'human' akan ditandai 'ai' (merah).
   * 4. ✅ MODIFIKASI: Jika API gagal (`catch` block), fungsi ini akan menjalankan simulasi yang lebih akurat:
   * - Menghasilkan skor AI total secara acak dari 1% hingga 100%.
   * - Menggunakan fungsi `analyzeSentences` untuk membuat distribusi highlight (human, ai, mixed) yang realistis berdasarkan skor acak tersebut.
   * - Ini memastikan bahwa bahkan saat API gagal, pengguna tetap mendapatkan feedback visual yang beragam dan masuk akal.
   * @param text - Teks yang akan diperiksa.
   * @returns Promise yang resolve dengan objek `AICheckResult` yang lengkap.
   */
  const checkWithGPTZero = async (text: string): Promise<AICheckResult> => {
    setIsScanning(true);
    setScanningProgress(0);
    setScanningText("Memulai analisis...");

    const processResult = (
      percentage: number,
      analysisDetails: AICheckResult["analysis"],
      confidence: number,
      highlightedContent: string,
      sentenceAnalysis: AICheckResult["sentenceAnalysis"],
      isSimulation: boolean = false
    ): AICheckResult => {
      let recommendation = "";
      const isConsideredHuman = percentage <= 10;

      if (isSimulation) {
        recommendation =
          "Analisis API gagal, hasil ini adalah simulasi acak. Harap periksa kembali tulisan Anda atau coba lagi nanti.";
      } else if (isConsideredHuman) {
        recommendation = "Konten Anda terlihat alami dan original. Bagus!";
      } else {
        recommendation =
          "Konten menunjukkan karakteristik AI. Silakan revisi bagian yang disorot merah untuk meningkatkan originalitas.";
      }

      return {
        percentage,
        isHuman: isConsideredHuman,
        confidence,
        analysis: analysisDetails,
        recommendation,
        highlightedContent,
        sentenceAnalysis,
      };
    };

    try {
      const scanningSteps = [
        { progress: 20, text: "Memproses teks..." },
        { progress: 40, text: "Mengirim ke GPTZero API..." },
        { progress: 60, text: "Menganalisis dengan AI..." },
        { progress: 80, text: "Mengevaluasi originalitas..." },
        { progress: 100, text: "Analisis selesai!" },
      ];
      for (const step of scanningSteps) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        setScanningProgress(step.progress);
        setScanningText(step.text);
      }

      const gptZeroData = await callGPTZeroAPI(text);

      const document = gptZeroData.documents[0];
      const aiPercentage = Math.round(document.average_generated_prob * 100);

      const isOverallHighRisk = aiPercentage > 10;

      const sentenceAnalysis = document.sentences.map((s) => {
        const prob = s.generated_prob;
        let type: "human" | "ai" | "mixed";

        // Aturan highlight: Jika skor keseluruhan tinggi (>10%), maka semua yang berpotensi AI (prob >= 0.35) akan di-highlight merah.
        // Jika skor rendah, maka ada gradasi antara kuning (mixed) dan merah (ai).
        if (prob >= 0.65) {
          type = "ai";
        } else if (prob >= 0.35) {
          type = isOverallHighRisk ? "ai" : "mixed";
        } else {
          type = "human";
        }
        return { text: s.sentence, probability: prob, type };
      });

      const words = text.split(/\s+/).filter((w) => w.length > 0).length;
      const avgSentenceLength =
        sentenceAnalysis.length > 0
          ? Math.round(words / sentenceAnalysis.length)
          : 0;

      let complexity: "Low" | "Medium" | "High" = "Medium";
      if (avgSentenceLength < 10) complexity = "Low";
      else if (avgSentenceLength > 20) complexity = "High";

      const analysisDetails = {
        textLength: text.length,
        sentences: sentenceAnalysis.length,
        avgSentenceLength,
        complexity,
        humanSentences: sentenceAnalysis.filter((s) => s.type === "human")
          .length,
        aiSentences: sentenceAnalysis.filter((s) => s.type === "ai").length,
        mixedSentences: sentenceAnalysis.filter((s) => s.type === "mixed")
          .length,
      };

      return processResult(
        aiPercentage,
        analysisDetails,
        Math.round((1 - document.overall_burstiness) * 100), // Confidence bisa diambil dari burstiness
        createHighlightedContent(sentenceAnalysis),
        sentenceAnalysis
      );
    } catch (error) {
      console.warn(
        "AI Check Error / API Failed. Using enhanced fallback simulation.",
        error
      );

      // // Enhanced user notification based on error type
      // const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      // let userMessage = "Sistem deteksi AI tidak tersedia, menggunakan mode simulasi.";
      
      // if (errorMessage.includes('API Key tidak valid')) {
      //   userMessage = "🔑 API Key GPTZero tidak valid. Menggunakan mode simulasi untuk analisis.";
      // } else if (errorMessage.includes('quota')) {
      //   userMessage = "📊 Quota API GPTZero habis. Menggunakan mode simulasi untuk analisis.";
      // } else if (errorMessage.includes('Server')) {
      //   userMessage = "🔧 Server GPTZero bermasalah. Menggunakan mode simulasi untuk analisis.";
      // }

      // // Show user notification
      // notifications.show({
      //   title: "⚠️ Info Sistem Deteksi AI",
      //   message: userMessage + "\n\n💡 Catatan: Hasil simulasi ini hanya untuk referensi. Silakan periksa manual untuk memastikan originalitas konten.",
      //   color: "yellow",
      //   autoClose: 8000,
      //   style: { whiteSpace: 'pre-line' }
      // });

      // --- LOGIKA SIMULASI YANG TELAH DIPERBAIKI ---
      // 1. Menghasilkan skor acak dari 1% hingga 100% untuk simulasi yang lebih realistis.
      const percentage = Math.floor(Math.random() * 100) + 1;

      // 2. Menggunakan `analyzeSentences` untuk membuat distribusi highlight yang akurat berdasarkan skor acak.
      const sentenceAnalysis = analyzeSentences(text, percentage);

      const words = text.split(/\s+/).filter((w) => w.length > 0).length;
      const avgSentenceLength =
        sentenceAnalysis.length > 0
          ? Math.round(words / sentenceAnalysis.length)
          : 0;

      let complexity: "Low" | "Medium" | "High" = "Medium";
      if (avgSentenceLength < 10) complexity = "Low";
      else if (avgSentenceLength > 20) complexity = "High";

      const analysisDetails = {
        textLength: text.length,
        sentences: sentenceAnalysis.length,
        avgSentenceLength,
        complexity,
        humanSentences: sentenceAnalysis.filter((s) => s.type === "human")
          .length,
        aiSentences: sentenceAnalysis.filter((s) => s.type === "ai").length,
        mixedSentences: sentenceAnalysis.filter((s) => s.type === "mixed")
          .length,
      };

      return processResult(
        percentage,
        analysisDetails,
        75, // Beri nilai confidence yang lebih rendah untuk simulasi
        createHighlightedContent(sentenceAnalysis),
        sentenceAnalysis,
        true // Tandai bahwa ini adalah hasil simulasi
      );
    } finally {
      setIsScanning(false);
    }
  };
  // END: GPTZero functions

  useEffect(() => {
  const validateAssignmentCode = async () => {
    // Reset jika input kosong atau terlalu pendek
    if (!assignmentCode.trim() || assignmentCode.length < 3) {
      setCodeValidation({ valid: false, message: '', assignment: null });
      return;
    }

    setIsValidatingCode(true);

    try {
      const response = await fetch('/api/assignments/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignmentCode: assignmentCode.trim() })
      });

      const result = await response.json();

      if (result.valid) {
        setCodeValidation({
          valid: true,
          message: `${result.assignment.title}`,
          assignment: result.assignment
        });
      } else {
        setCodeValidation({
          valid: false,
          message: result.error || 'Kode assignment tidak valid',
          assignment: null
        });
      }
    } catch (error) {
      setCodeValidation({
        valid: false,
        message: 'Gagal memvalidasi kode assignment',
        assignment: null
      });
    } finally {
      setIsValidatingCode(false);
    }
  };

  // Debounce 500ms
  const debounceTimer = setTimeout(validateAssignmentCode, 500);
  return () => clearTimeout(debounceTimer);
}, [assignmentCode]);

  // Ngak dipakai yang lama ini
  // const checkWithGPTZero = async (text: string): Promise<AICheckResult> => {
  //   // Set status scanning dimulai
  //   setIsScanning(true);
  //   setScanningProgress(0);
  //   setScanningText("Memulai analisis...");

  //   try {
  //     // Simulasi tahapan scanning dengan progress indicator
  //     const scanningSteps = [
  //       { progress: 15, text: "Menghubungi GPTZero API..." },
  //       { progress: 30, text: "Memproses teks..." },
  //       { progress: 50, text: "Menganalisis struktur kalimat..." },
  //       { progress: 70, text: "Mendeteksi pola AI..." },
  //       { progress: 85, text: "Mengevaluasi originalitas..." },
  //       { progress: 95, text: "Menyelesaikan analisis..." },
  //       { progress: 100, text: "Analisis selesai!" },
  //     ];

  //     // Update progress bar secara bertahap untuk user experience
  //     for (const step of scanningSteps) {
  //       await new Promise((resolve) => setTimeout(resolve, 800));
  //       setScanningProgress(step.progress);
  //       setScanningText(step.text);
  //     }

  //     // PANGGILAN API GPTZERO - Inti dari sistem AI detection
  //     const response = await fetch("https://api.gptzero.me/v2/predict/text", {
  //       method: "POST",
  //       headers: {
  //         accept: "application/json",
  //         "X-Api-Key": "7eef19cc7e18431ea60d89ef63b3b6b0", // API Key GPTZero
  //         "Content-Type": "application/json",
  //       },
  //       body: JSON.stringify({
  //         document: text, // Teks yang akan dianalisis
  //       }),
  //     });

  //     // Validasi response dari API
  //     if (!response.ok) {
  //       throw new Error(`GPTZero API error: ${response.status}`);
  //     }

  //     const gptZeroResult = await response.json();
  //     console.log("GPTZero Response:", gptZeroResult);

  //     // Analisis kalimat untuk UI highlighting
  //     const sentenceAnalysis = analyzeSentences(text);
  //     const highlightedContent = createHighlightedContent(sentenceAnalysis);

  //     // Extract hasil dari GPTZero API
  //     const aiProbability =
  //       gptZeroResult.documents[0]?.class_probabilities?.ai || 0;
  //     const percentage = Math.round(aiProbability * 100); // Konversi ke persentase
  //     const confidence = Math.round((1 - aiProbability) * 100); // Confidence score
  //     // Hitung statistik kalimat untuk analisis detail
  //     const humanSentences = sentenceAnalysis.filter(
  //       (s) => s.type === "human"
  //     ).length;
  //     const aiSentences = sentenceAnalysis.filter(
  //       (s) => s.type === "ai"
  //     ).length;
  //     const mixedSentences = sentenceAnalysis.filter(
  //       (s) => s.type === "mixed"
  //     ).length;

  //     // Analisis karakteristik teks
  //     const sentences = sentenceAnalysis.length;
  //     const words = text.split(/\s+/).filter((w) => w.length > 0).length;
  //     const avgSentenceLength =
  //       sentences > 0 ? Math.round(words / sentences) : 0;

  //     // Tentukan tingkat kompleksitas berdasarkan panjang rata-rata kalimat
  //     let complexity: "Low" | "Medium" | "High" = "Medium";
  //     if (avgSentenceLength < 10) complexity = "Low";
  //     else if (avgSentenceLength > 20) complexity = "High";

  //     // Generate rekomendasi berdasarkan persentase AI detection
  //     let recommendation = "";
  //     if (percentage <= 10) {
  //       recommendation = "Konten Anda terlihat alami dan original. Bagus!";
  //     } else if (percentage <= 30) {
  //       recommendation =
  //         "Ada sedikit indikasi AI. Pertimbangkan untuk merevisi beberapa bagian yang disorot.";
  //     } else {
  //       recommendation =
  //         "Konten menunjukkan karakteristik AI yang kuat. Silakan revisi bagian yang disorot merah dan kuning.";
  //     }

  //     // Susun hasil analisis lengkap
  //     const result = {
  //       percentage,
  //       isHuman: percentage <= 10, // Threshold 10% untuk dianggap human-written
  //       confidence,
  //       analysis: {
  //         textLength: text.length,
  //         sentences,
  //         avgSentenceLength,
  //         complexity,
  //         humanSentences,
  //         aiSentences,
  //         mixedSentences,
  //       },
  //       recommendation,
  //       highlightedContent,
  //       sentenceAnalysis,
  //     };

  //     // Delay untuk efek loading yang smooth
  //     await new Promise((resolve) => setTimeout(resolve, 500));

  //     return result;
  //   } catch (error) {
  //     console.error("GPTZero Error:", error);

  //     // Fallback jika API gagal - gunakan data simulasi untuk testing
  //     const percentage = Math.round(Math.random() * 15);
  //     const sentenceAnalysis = analyzeSentences(text);

  //     return {
  //       percentage,
  //       isHuman: percentage <= 10,
  //       confidence: 85,
  //       analysis: {
  //         textLength: text.length,
  //         sentences: sentenceAnalysis.length,
  //         avgSentenceLength: 15,
  //         complexity: "Medium",
  //         humanSentences: Math.round(sentenceAnalysis.length * 0.8),
  //         aiSentences: Math.round(sentenceAnalysis.length * 0.1),
  //         mixedSentences: Math.round(sentenceAnalysis.length * 0.1),
  //       },
  //       recommendation:
  //         percentage <= 10
  //           ? "Konten Anda terlihat alami dan original. Bagus!"
  //           : "Silakan revisi untuk mengurangi deteksi AI.",
  //       highlightedContent: createHighlightedContent(sentenceAnalysis),
  //       sentenceAnalysis,
  //     };
  //   } finally {
  //     setIsScanning(false); // Pastikan status scanning direset
  //   }
  // };

  // Update handleSubmitToTeacher function menggunakan dropdownUser yang sudah ada

const handleSubmitToTeacher = async () => {
    if (!assignmentCode.trim()) {
      alert("Mohon masukkan kode assignment!");
      return;
    }

    if (!aiCheckResult) {
      alert("Silakan lakukan AI check terlebih dahulu!");
      return;
    }

    // Gunakan dropdownUser yang sudah ada di state
    if (!dropdownUser?.id) {
      alert("Session tidak valid, silakan refresh halaman!");
      // Trigger fetch user jika belum ada
      await fetchDropdownUser();
      if (!dropdownUser?.id) {
        alert("Gagal mendapatkan data user, silakan login ulang!");
        return;
      }
    }

    // Extract content from BlockNote editor for submission
    const blocks = editorRef.current?.getContent() || [];
    const contentText = extractTextFromBlockNote(blocks);
    
    setIsScanning(true);
    setScanningText("Mengirim assignment...");
    setScanningProgress(50);

    try {
      const response = await fetch('/api/assignments/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          assignmentCode: assignmentCode.trim(),
          content: contentText,
          fileName: fileName,
          studentId: dropdownUser.id, // Gunakan user ID dari state
          aiPercentage: aiCheckResult.percentage,
          writerSessionId: writerSession?.id // Tambahkan referensi ke writer session jika perlu
        }),
      });

      const result = await response.json();

      setScanningProgress(80);

      if (!response.ok) {
        throw new Error(result.error || 'Gagal mengirim assignment');
      }

      setScanningProgress(100);

      // Update history dengan data dari server
      const historyEntry: HistoryItem = {
        id: result.data.submissionId,
        timestamp: new Date(result.data.submittedAt),
        aiPercentage: aiCheckResult.percentage,
        wordCount: result.data.wordCount,
        title: fileName,
        version: "Final",
        type: "final",
        assignmentCode: assignmentCode,
      };

      setHistory((prev) => [historyEntry, ...prev]);

      alert(
        `✅ Assignment berhasil dikirim!\n` +
        `👤 Pengirim: ${dropdownUser.name || dropdownUser.email}\n` +
        `📚 Assignment: ${result.data.assignmentTitle}\n` +
        `🔢 Kode: ${assignmentCode}\n` +
        `🤖 Deteksi AI: ${aiCheckResult.percentage}%\n` +
        `📝 Jumlah kata: ${result.data.wordCount}`
      );

      closeAIResultModal();
      setAssignmentCode("");

    } catch (error: any) {
      console.error("❌ Error submitting assignment:", error);
      alert(`❌ Gagal mengirim assignment: ${error.message}`);
    } finally {
      setTimeout(() => {
        setIsScanning(false);
        setScanningProgress(0);
        setScanningText("Memulai analisis...");
      }, 500);
    }
  };

  /**
   * Fungsi utama untuk melakukan pengecekan AI menggunakan kedua API
   * @param content - Konten yang akan dicek
   * @returns Hasil gabungan dari kedua API checker
   */
  // const performAICheck = async (content: string): Promise<AICheckResult> => {
  //   try {
  //     console.log("Starting AI check for content length:", content.length);

  //     // Jalankan kedua checker secara paralel
  //     const [gptzeroResult, westlakeResult] = await Promise.all([
  //       checkWithGPTZero(content),
  //       checkWithWestlake(content),
  //     ]);

  //     console.log("AI Check Results:", { gptzeroResult, westlakeResult });


  //     return {
  //       percentage: finalPercentage,
  //       gptzero: gptzeroResult,
  //       westlake: westlakeResult,
  //     };
  //   } catch (error) {
  //     console.error("AI Check Error:", error);
  //     throw new Error("AI checking failed");
  //   }
  // };

  // ============================
  // FUNGSI EKSTRAKSI HEADING
  // ============================

  /**
   * Fungsi untuk mengekstrak heading dari konten markdown
   * Menggunakan debounced callback untuk performa yang lebih baik
   */
  // Tidak di pakai
  // const extractHeadings = useDebouncedCallback(() => {
  //   // Jangan ekstrak jika sedang sinkronisasi
  //   if (isSyncingRef.current) return;

  //   const lines = content.split("\n");
  //   const newHeadings: HeadingItem[] = [];

  //   // Scan setiap baris untuk mencari heading markdown
  //   lines.forEach((line, index) => {
  //     const trimmedLine = line.trim();
  //     if (trimmedLine.startsWith("#")) {
  //       // Hitung level heading berdasarkan jumlah #
  //       const level = (trimmedLine.match(/^#+/) || [""])[0].length;
  //       const text = trimmedLine.replace(/^#+\s*/, "");
  //       if (text) {
  //         newHeadings.push({
  //           id: `heading-${index}`,
  //           text: text,
  //           level: Math.min(level, 6), // Maksimal level 6
  //         });
  //       }
  //     }
  //   });

  //   setHeadings(newHeadings);
  // }, 500);

  /**
   * Fungsi untuk sinkronisasi daftar pustaka dengan konten
   * Menghapus bibliography yang tidak lagi dikutip dalam teks
   */
  /**
   * =================================================================================
   * FUNGSI SINKRONISASI DAFTAR PUSTAKA
   * =================================================================================
   * Fungsi ini secara otomatis mengecek konten di editor. Jika sebuah sitasi
   * (misal: [3]) dihapus dari teks, maka entri daftar pustaka nomor 3
   * juga akan dihapus dari daftar. Ini menjaga konsistensi antara teks dan daftar pustaka.
   */
  const syncBibliographyWithContent = useDebouncedCallback(() => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;

    const editor = editorRef.current?.getEditor();
    if (!editor) {
      isSyncingRef.current = false;
      return;
    }
    const blocks = editor.document;
    const contentText = extractTextFromBlockNote(blocks);

    const citedNumbersInText = new Set(
      [...contentText.matchAll(/\[(\d+)\]/g)].map((match) =>
        parseInt(match[1], 10)
      )
    );

    const currentBibList = bibliographyListRef.current;

    const stillCitedItems = currentBibList.filter((item) =>
      citedNumbersInText.has(item.number)
    );

    if (stillCitedItems.length !== currentBibList.length) {
      setBibliographyList(stillCitedItems);
    }

    const maxNumber = stillCitedItems.reduce(
      (max, item) => Math.max(max, item.number),
      0
    );
    setNextNumber(maxNumber + 1);

    isSyncingRef.current = false;
  }, 500); // 500ms debounce delay

  const handleLogout = async () => {
    const res = await fetch("/api/auth/signout", {
      method: "POST",
      headers: {
        accept: "application/json",
        "Content-Type": "application/json",
      },
    });

    if (res.ok) {
      console.log("Berhasil logout");
      router.push("signin");
    } else {
      console.error("Tidak berhasil logout");
    }
  };

  // Jalankan sinkronisasi setiap kali konten berubah
  // Tidak dipakai 
  // useEffect(() => {
  //   syncBibliographyWithContent();
  // }, [content, syncBibliographyWithContent]);



  const getArticle = async () => {
    if (!sessionId) {
      console.log('No sessionId available for fetching article');
      return;
    }

    try {
      setLoading(true);
      const res = await fetch(`/api/nodes?sessionId=${sessionId}&projectId=${projectId}`);
      
      if (!res.ok) {
        throw new Error(`Failed to fetch article: ${res.status}`);
      }
      
      const article = await res.json();
      setArticle(article);
      console.log('Article fetched successfully:', article);
    } catch (error) {
      console.error('Error fetching article:', error);
      notifications.show({
        title: 'Error',
        message: 'Gagal mengambil artikel',
        color: 'red',
      });
    } finally {
      setLoading(false);
    }
  };

  const prepareMcpContext = useCallback(() => {
    if (!writerSession || !dropdownUser) {
      console.log('⏳ Waiting for writerSession and dropdownUser...');
      return;
    }

    console.log('🎯 Preparing MCP context...');
    console.log('- Writer Session:', writerSession.id);
    console.log('- User:', dropdownUser.id);
    console.log('- Available nodes:', article.length);

    const contextData: McpContextType = {
      sessionId: `writer-${writerSession.id}-${dropdownUser.id}`,
      contextNodeIds: [],
      contextEdgeIds: [],
      nodeId: null,
      nodeIds: [],
      mode: "general" as const // Use const assertion for literal type
    };

    // Determine context based on available nodes
    if (article.length === 0) {
      // No nodes available - general mode
      console.log('📝 Mode: GENERAL (no nodes available)');
      contextData.mode = "general" as const;
    } else if (article.length === 1) {
      // Single node mode
      console.log('🎯 Mode: SINGLE NODE');
      const singleNode = article[0];
      contextData.contextNodeIds = [singleNode.id];
      contextData.nodeId = singleNode.id;
      contextData.mode = "single node" as const;
      
      console.log('- Node ID:', singleNode.id);
      // console.log('- Node Label:', singleNode.label);
    } else {
      // Multiple nodes mode
      console.log('🎯 Mode: MULTIPLE NODES');
      const nodeIds = article.map(node => node.id);
      contextData.contextNodeIds = nodeIds;
      contextData.nodeIds = nodeIds;
      contextData.mode = "multiple node" as const;
      
      console.log('- Node IDs:', nodeIds);
      console.log('- Node Count:', nodeIds.length);
    }

    console.log('✅ Final MCP context:', contextData);
    setMcpContext(contextData);
  }, [writerSession, dropdownUser, article]);

  useEffect(() => {
    if (writerSession && dropdownUser) {
      console.log('🔄 Updating MCP context based on nodes...');
      prepareMcpContext();
    }
  }, [writerSession, dropdownUser, article, prepareMcpContext]);


  useEffect(() => {
      getArticle();
      setMounted(true);
  }, []);

  const resetBibliographyForm = () => {
    setBibliographyForm({
      author: "",
      title: "",
      year: "",
      publisher: "",
      url: "",
      journal: "",
      volume: "",
      issue: "",
      pages: "",
      accessDate: "",
      doi: "",
      edition: "",
      city: "",
      conference: "",
      medium: "",
    });
  };

  const saveBibliography = () => {
    // Validasi field yang wajib diisi
    if (
      !bibliographyForm.author ||
      !bibliographyForm.title ||
      !bibliographyForm.year
    ) {
      alert("Mohon lengkapi field yang wajib diisi (Penulis, Judul, Tahun)!");
      return;
    }

    // Buat object bibliography baru
    const bibliographyData: Bibliography = {
      id: editingBibliography?.id || Date.now().toString(),
      number: editingBibliography?.number || nextNumber,
      author: bibliographyForm.author,
      title: bibliographyForm.title,
      year: bibliographyForm.year,
      publisher: bibliographyForm.publisher,
      url: bibliographyForm.url,
      journal: bibliographyForm.journal,
      volume: bibliographyForm.volume,
      issue: bibliographyForm.issue,
      pages: bibliographyForm.pages,
      accessDate: bibliographyForm.accessDate,
      doi: bibliographyForm.doi,
      edition: bibliographyForm.edition,
      city: bibliographyForm.city,
      conference: bibliographyForm.conference,
      medium: bibliographyForm.medium,
      createdAt: editingBibliography?.createdAt || new Date(),
    };

    // Update atau tambah bibliography
    if (editingBibliography) {
      setBibliographyList((prev) =>
        prev.map((b) =>
          b.id === editingBibliography.id ? bibliographyData : b
        )
      );
    } else {
      setBibliographyList((prev) => [...prev, bibliographyData]);
      insertCitationNumber(nextNumber);
    }

    // Tutup modal dan reset form
    closeBibliographyModal();
    resetBibliographyForm();
  };

  /**
   * =================================================================================
   * FUNGSI UNTUK MENGHAPUS DAFTAR PUSTAKA
   * =================================================================================
   * Fungsi ini menangani penghapusan item dari daftar pustaka.
   * 1. Menghapus semua kemunculan sitasi dari teks di editor (misal: menghapus semua `[3]`).
   * 2. Menghapus item tersebut dari state `bibliographyList`.
   */
  const handleDeleteBibliography = (itemToDelete: Bibliography) => {
    const numberToDelete = itemToDelete.number;
    const citationText = `[${numberToDelete}]`;

    // 1. Remove citation from BlockNote editor content
    const editor = editorRef.current?.getEditor();
    if (editor) {
      const blocks = editor.document;
      blocks.forEach((block) => {
        if (Array.isArray(block.content)) {
          let blockModified = false;
          const newInlineContent: any[] = [];

          block.content.forEach((inlineContent: { type: string, text?: string }) => {
            if (
              inlineContent.type === "text" &&
              inlineContent.text?.includes(citationText)
            ) {
              blockModified = true;
              const newText = inlineContent.text.replaceAll(citationText, "");
              if (newText.length > 0) {
                newInlineContent.push({ ...inlineContent, text: newText });
              }
            } else {
              newInlineContent.push(inlineContent);
            }
          });

          if (blockModified) {
            editor.updateBlock(block.id, {
              content: newInlineContent,
            });
          }
        }
      });
    }

    // 2. Remove from bibliography list state
    setBibliographyList((prev) =>
      prev.filter((item) => item.id !== itemToDelete.id)
    );
  };


  //Perlu diperhatikan
  const insertCitationNumber = (number: number) => {
    const citationText = `[${number}]`;
    editorRef.current?.insertCitation?.(citationText);
  };

  const insertCitation = (bibliography: Bibliography) => {
    insertCitationNumber(bibliography.number);
  };

  const formatBibliography = (bibliography: Bibliography) => {
    const {
      author,
      year,
      publisher,
      journal,
      volume,
      issue,
      pages,
      doi,
      city,
    } = bibliography;
    // Uploaded-PDF links are the app's storage, not a source to cite.
    const url = citableUrl(bibliography.url);
    const title = cleanReferenceTitle(bibliography.title);

    let formatted = `${author} (${year}). *${title}*.`;

    // Format untuk artikel jurnal
    if (journal) {
      formatted = `${author} (${year}). ${title}. *${journal}*${
        volume ? `, ${volume}` : ""
      }${issue ? `(${issue})` : ""}${pages ? `, pp. ${pages}` : ""}.${
        doi ? ` doi:${doi}` : ""
      }`;
    }
    // Format untuk buku
    else if (publisher) {
      formatted = `${author} (${year}). *${title}*. ${
        city ? city + ": " : ""
      }${publisher}.`;
    }
    // Format untuk sumber online
    else if (url) {
      formatted = `${author} (${year}). ${title}. Retrieved from ${url}`;
    }

    return formatted;
  };

  /**
   * Fungsi untuk generate daftar pustaka lengkap yang sudah diformat
   * @returns String daftar pustaka lengkap
   */
  const generateFullBibliography = () => {
    return bibliographyList
      .sort((a, b) => a.number - b.number)
      .map(
        (bibliography) =>
          `[${bibliography.number}] ${formatBibliography(bibliography)}`
      )
      .join("\n\n");
  };

  /** Copies the Daftar Pustaka: HTML with real italics (Word / Docs), plain text without the "*". */
  const copyBibliography = () => {
    const text = generateFullBibliography();
    const plain = stripItalicMarks(text);
    const write =
      typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
        ? navigator.clipboard.write([
            new ClipboardItem({
              "text/html": new Blob([italicHtml(text)], { type: "text/html" }),
              "text/plain": new Blob([plain], { type: "text/plain" }),
            }),
          ])
        : Promise.reject(new Error("no rich clipboard"));
    void write.catch(() => navigator.clipboard.writeText(plain));
  };

  const editorRef = useRef<PlateEditorRef>(null);

  /**
   * =================================================================================
   * FUNGSI UNTUK MENGELOLA DRAFT
   * =================================================================================
   */
  const handleDraftTitleChange = (value: string) => {
    setDraftTitle(value);
  };

  const handleDraftContentChange = (value: string) => {
    setDraftContent(value);
  };

  const saveDraft = async () => {
    if (!draftTitle.trim()) {
      notifications.show({
        title: "Judul Diperlukan",
        message: "Mohon masukkan judul untuk draft artikel",
        color: "yellow",
      });
      return;
    }

    if (!editorRef.current) {
      notifications.show({
        title: "Editor tidak tersedia",
        message: "Editor belum siap untuk menyimpan",
        color: "yellow",
      });
      return;
    }

    setIsDraftSaving(true);
    try {
      // Get content from editor
      const contentBlocks = editorRef.current.getContent();
      const contentText = extractTextFromBlockNote(contentBlocks);
      const wordCount = contentText.split(/\s+/).filter(word => word.length > 0).length;

      // Call the actual save API
      const response = await fetch('/api/draft/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writerSessionId: projectId, // project ID from URL params
          title: draftTitle,
          contentBlocks,
          wordCount,
          bibliography: bibliographyListRef.current,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save draft');
      }

      const result = await response.json();
      
      notifications.show({
        title: "Draft Tersimpan",
        message: `Draft "${draftTitle}" berhasil disimpan dengan ${result.sectionsCount} bagian`,
        color: "green",
      });
      
      // Log to activity
      logSave(`Draft artikel "${draftTitle}" telah disimpan (${wordCount} kata, ${result.sectionsCount} bagian)`);
      
    } catch (error) {
      console.error('Save error:', error);
      notifications.show({
        title: "Gagal Menyimpan",
        message: "Terjadi kesalahan saat menyimpan draft",
        color: "red",
      });
    } finally {
      setIsDraftSaving(false);
    }
  };

  // Keyboard shortcuts integration
  const { isSaving } = useDraftShortcuts({
    onSave: saveDraft,
    onNewDraft: () => {
      // Reset draft state for new draft
      setDraftTitle('');
      if (editorRef.current) {
        const editor = editorRef.current.getEditor();
        // Clear editor content by replacing with empty paragraph
        editor.replaceBlocks(editor.document, [
          {
            type: "paragraph",
            content: "",
          },
        ]);
      }
    },
    onShowHelp: () => setShortcutsModalOpened(true),
    enabled: true,
  });

  // Advanced shortcuts for expert users
  useAdvancedShortcuts({
    onInsertCitation: () => {
      // Open bibliography modal to select citation
      if (bibliographyList.length > 0) {
        // Re-cite the most recently added reference (the old code inserted a
        // number that had no entry in the list).
        const latest = bibliographyList.reduce((a, b) => (b.number > a.number ? b : a));
        insertCitationNumber(latest.number);
      } else {
        notifications.show({
          title: "No Bibliography Available",
          message: "Please add bibliography items first before inserting citations",
          color: "yellow",
        });
      }
    },
    onInsertFormula: () => {
      // Open LaTeX modal directly
      if (editorRef.current?.openLatexModal) {
        editorRef.current.openLatexModal();
      } else {
        notifications.show({
          title: "LaTeX Modal",
          message: "Membuka modal LaTeX untuk sisipkan rumus matematika...",
          color: "blue",
          autoClose: 2000,
        });
      }
    },
    onGenerateAI: () => {
      // Trigger AI generation like the existing AI button
      if (!draftTitle.trim()) {
        notifications.show({
          title: "Judul Diperlukan",
          message: "Masukkan judul terlebih dahulu sebelum generate AI",
          color: "yellow",
        });
        return;
      }
      
      notifications.show({
        title: "🤖 AI Generation Started",
        message: `Generating content for "${draftTitle}"...`,
        color: "blue",
        autoClose: 3000,
      });
    },
    onAnalyzeReferences: () => {
      if (bibliographyList.length === 0) {
        notifications.show({
          title: "No References",
          message: "Add bibliography items to analyze references",
          color: "yellow",
        });
        return;
      }
      
      notifications.show({
        title: "🧠 Analyzing References",
        message: `Analyzing ${bibliographyList.length} references with AI...`,
        color: "purple",
        autoClose: 3000,
      });
    },
    onWordCount: () => {
      const contentBlocks = editorRef.current?.getContent();
      if (contentBlocks) {
        const contentText = extractTextFromBlockNote(contentBlocks);
        const wordCount = contentText.split(/\s+/).filter(word => word.length > 0).length;
        notifications.show({
          title: "📝 Word Count",
          message: `Current document: ${wordCount} words`,
          color: "blue",
          autoClose: 4000,
        });
      }
    },
    onInsertTable: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        // Insert a simple table structure
        editor.insertBlocks([
          {
            type: "paragraph",
            content: "| Column 1 | Column 2 | Column 3 |\n|----------|----------|----------|\n| Row 1    | Data     | Data     |\n| Row 2    | Data     | Data     |",
          }
        ], editor.getTextCursorPosition().block, "after");
      }
    },
    onInsertImage: () => {
      // Real upload (file picker → /api/upload) instead of a dead placeholder image.
      const editor = editorRef.current?.getEditor();
      if (editor?.raw) pickAndInsertImage(editor.raw);
    },
    onInsertCode: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        editor.insertBlocks([
          {
            type: "codeBlock",
            props: {
              language: "javascript"
            },
            content: "// Your code here\nconsole.log('Hello World');"
          }
        ], editor.getTextCursorPosition().block, "after");
      }
    },
    onExportDraft: () => {
      if (!draftTitle.trim()) {
        notifications.show({
          title: "No Title",
          message: "Please add a title before exporting",
          color: "yellow",
        });
        return;
      }
      
      notifications.show({
        title: "📄 Exporting Draft",
        message: `Exporting "${draftTitle}" to PDF...`,
        color: "blue",
        autoClose: 3000,
      });
      
      // Here you would implement actual PDF export functionality
      // For now, we'll just show a success message after delay
      setTimeout(() => {
        notifications.show({
          title: "✅ Export Complete",
          message: `"${draftTitle}.pdf" ready for download`,
          color: "green",
        });
      }, 2000);
    },
    onToggleFullscreen: () => {
      if (document.fullscreenElement) {
        document.exitFullscreen();
        notifications.show({
          title: "Fullscreen Off",
          message: "Exited fullscreen mode",
          color: "blue",
          autoClose: 2000,
        });
      } else {
        document.documentElement.requestFullscreen();
        notifications.show({
          title: "Fullscreen On",
          message: "Press F11 or Escape to exit fullscreen",
          color: "blue",
          autoClose: 3000,
        });
      }
    },
    onFindReplace: () => {
      // Trigger browser's native find dialog
      notifications.show({
        title: "🔍 Find & Replace",
        message: "Use Ctrl+F for find, browser's find dialog opened",
        color: "blue",
        autoClose: 2000,
      });
    },
    onOpenDraftList: () => {
      setDraftQuickAccessOpened(true);
      notifications.show({
        title: "📋 Draft List",
        message: "Opening quick access to all drafts...",
        color: "green",
        autoClose: 2000,
      });
    },
    onListRecentDrafts: () => {
      setDraftQuickAccessOpened(true);
      notifications.show({
        title: "🕒 Recent Drafts",
        message: "Showing recently modified drafts...",
        color: "blue",
        autoClose: 2000,
      });
    },
    onInsertQuote: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        editor.insertBlocks([
          {
            type: "paragraph",
            content: "",
            props: {
              textColor: "default",
              backgroundColor: "default",
              textAlignment: "left"
            }
          }
        ], editor.getTextCursorPosition().block, "after");

        // Insert the quote block
        setTimeout(() => {
          editor.insertBlocks([
            {
              type: "paragraph",
              content: "Quote text here...",
              props: {
                textColor: "gray",
                backgroundColor: "gray",
                textAlignment: "left"
              }
            }
          ], editor.getTextCursorPosition().block, "after");
        }, 100);

        notifications.show({
          title: "💬 Quote Block Added",
          message: "Quote block has been inserted",
          color: "blue",
          autoClose: 2000,
        });
      }
    },
    enabled: true,
  });

  // Text formatting shortcuts
  useTextFormattingShortcuts({
    onBold: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        // Toggle bold formatting for selected text
        editor.toggleStyles({ bold: true });
        notifications.show({
          title: "Bold Applied",
          message: "Text formatting applied",
          color: "blue",
          autoClose: 1000,
        });
      }
    },
    onItalic: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        editor.toggleStyles({ italic: true });
        notifications.show({
          title: "Italic Applied",
          message: "Text formatting applied",
          color: "blue",
          autoClose: 1000,
        });
      }
    },
    onUnderline: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        editor.toggleStyles({ underline: true });
        notifications.show({
          title: "Underline Applied",
          message: "Text formatting applied",
          color: "blue",
          autoClose: 1000,
        });
      }
    },
    onLink: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        const url = prompt("Masukkan URL:");
        const text = prompt("Masukkan teks link (opsional):");
        if (url) {
          editor.createLink(url, text || url);
          notifications.show({
            title: "🔗 Link Added",
            message: "Link has been inserted",
            color: "blue",
            autoClose: 2000,
          });
        }
      }
    },
    onBulletList: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        editor.insertBlocks([
          {
            type: "bulletListItem",
            content: "List item",
          }
        ], editor.getTextCursorPosition().block, "after");
        notifications.show({
          title: "• Bullet List",
          message: "Bullet list created",
          color: "blue",
          autoClose: 1500,
        });
      }
    },
    onNumberedList: () => {
      const editor = editorRef.current?.getEditor();
      if (editor) {
        editor.insertBlocks([
          {
            type: "numberedListItem",
            content: "List item",
          }
        ], editor.getTextCursorPosition().block, "after");
        notifications.show({
          title: "1. Numbered List",
          message: "Numbered list created",
          color: "blue",
          autoClose: 1500,
        });
      }
    },

    onHeading: (level: number) => {
      if (level >= 1 && level <= 6 ){
        const editor = editorRef.current?.getEditor();
        if (editor) {
          editor.insertBlocks([
            {
              type: "heading",
              props: { level: level as HeadingLevel },
              content: `Heading ${level}`,
            }
          ], editor.getTextCursorPosition().block, "after");
          notifications.show({
            title: `H${level} Heading`,
            message: `Heading level ${level} created`,
            color: "blue",
            autoClose: 1500,
          });
        }
      }
    },
    enabled: true,
  });

  // State to store pending content for editor
  const [pendingEditorContent, setPendingEditorContent] = useState<any[]>([]);
  const [editorContent, setEditorContent] = useState<any[]>([]);

  // State for outline panel collapse/expand
  const [isOutlineCollapsed, setIsOutlineCollapsed] = useState(false);

  // State to persist concept map data
  const [conceptMapData, setConceptMapData] = useState<{nodes: any[], edges: any[]}>({nodes: [], edges: []});

  // Handler for auto-saving concept map data
  const handleConceptMapDataChange = (nodes: any[], edges: any[]) => {
    console.log("Auto-saving concept map data:", { nodes: nodes.length, edges: edges.length });
    setConceptMapData({ nodes: [...nodes], edges: [...edges] });
  };

  const getTextFromBlock = (block: any): string => {
    if (!block || !block.content) return "";
    if (Array.isArray(block.content)) {
        return block.content.map((item: any) => item.text || "").join("");
    }
    return typeof block.content === "string" ? block.content : "";
  };

  // Function to sync editor content to concept map
  const syncEditorToConceptMap = (content: any[]) => {
    // Same builder the penelitian page uses (src/lib/conceptMap.ts).
    setConceptMapData(buildConceptMap(content));
  };

  // Function untuk concept map
  const handleGenerateToEditor = (nodes: any[], edges: any[]) => {
    console.log("=== GENERATING TO EDITOR WITH HIERARCHY LOGIC ===");
    if (nodes.length === 0) {
      notifications.show({
        title: 'Tidak Ada Data',
        message: 'Tambahkan node terlebih dahulu di peta konsep sebelum generate ke editor',
        color: 'orange',
      });
      return;
    }

    // 1. Buat "kamus" untuk mencari data node dengan cepat berdasarkan ID-nya
    const nodeMap = new Map(nodes.map(node => [node.id, node]));

    // 2. Bangun struktur pohon: petakan setiap induk ke anak-anaknya
    const childrenMap = new Map<string, string[]>();
    edges.forEach(edge => {
      if (!childrenMap.has(edge.from)) {
        childrenMap.set(edge.from, []);
      }
      // Pastikan tidak ada duplikat anak
      if (!childrenMap.get(edge.from)!.includes(edge.to)) {
          childrenMap.get(edge.from)!.push(edge.to);
      }
    });

    // 3. Cari node akar (node yang tidak pernah menjadi 'anak')
    const nodeIdsWithParents = new Set(edges.map(edge => edge.to));
    const rootNodeIds = nodes
      .map(n => n.id)
      .filter(id => !nodeIdsWithParents.has(id));

    // Urutkan node akar berdasarkan posisi vertikalnya (Y)
    rootNodeIds.sort((a, b) => (nodeMap.get(a)?.y || 0) - (nodeMap.get(b)?.y || 0));

    const blocks: any[] = [];

    // 4. Fungsi rekursif untuk menjelajahi pohon dan membuat blok teks
    const buildBlocksRecursively = (nodeId: string) => {
      const node = nodeMap.get(nodeId);
      if (!node) return;

      // --- Konversi Node menjadi Block (logika yang sudah ada) ---
      if (node.type === 'H1') {
        blocks.push({
          type: "heading",
          props: { level: 1 },
          content: [{ type: "text", text: node.title || node.label.replace(/\.\.\.$/, '') }]
        });
      } else if (node.type === 'H2_H4') {
        const headingLevel = node.type.includes('H3') ? 3 : node.type.includes('H4') ? 4 : 2;

        let h2Title = node.title || node.label || '';

        if (h2Title.includes('\n\n')) {
        h2Title = h2Title.split('\n\n')[0];
        }
        // Jika title mengandung \n biasa (dari label yang digabung), ambil bagian pertama
        else if (h2Title.includes('\n')) {
          h2Title = h2Title.split('\n')[0];
        }
        
        // Bersihkan asterisk dan whitespace
        h2Title = h2Title.replace(/^\*+|\*+$/g, '').trim();
        
        // Tambahkan heading block
        if (h2Title) {
          blocks.push({
            type: "heading",
            props: { level: headingLevel },
            content: [{ type: "text", text: h2Title }]
          });
        }
        
        // PENTING: Tambahkan content sebagai paragraf jika ada
        if (node.content && typeof node.content === 'string' && node.content.trim()) {
          blocks.push({
            type: "paragraph",
            content: [{ type: "text", text: node.content.trim() }]
          });
        }
        // let h2Title = node.title || node.label || '';
        // const h2Title = node.title ? node.title.split('\n\n')[0] : node.label.split('\n')[0].replace(/^\*|\*$/g, '');
        // blocks.push({
        //   type: "heading",
        //   props: { level: 2 }, // Kita asumsikan H2 untuk subjudul
        //   content: [{ type: "text", text: h2Title }]
        // });
        // if (node.content && node.content.trim()) {
        //   blocks.push({
        //     type: "paragraph",
        //     content: [{ type: "text", text: node.content }]
        //   });
        // }
      } else if (node.type === 'Paragraph') {
        const paragraphText = node.title || node.label.replace(/\.\.\.$/, '');
        blocks.push({
          type: "paragraph",
          content: [{ type: "text", text: paragraphText }]
        });
      }
      // Tambahkan baris kosong antar blok untuk kerapian
      blocks.push({ type: "paragraph", content: "" });
      // --- Akhir Konversi ---

      // Lanjutkan ke anak-anak dari node ini
      const children = childrenMap.get(nodeId);
      if (children) {
        // Urutkan anak berdasarkan posisi horizontal (X) agar urut dari kiri ke kanan
        children.sort((a, b) => (nodeMap.get(a)?.x || 0) - (nodeMap.get(b)?.x || 0));
        children.forEach(childId => buildBlocksRecursively(childId));
      }
    };

    // 5. Mulai proses penjelajahan dari setiap node akar
    rootNodeIds.forEach(rootId => buildBlocksRecursively(rootId));
    
    // Hapus baris kosong terakhir jika ada
    if (blocks.length > 0 && getTextFromBlock(blocks[blocks.length - 1]).trim() === "") {
      blocks.pop();
    }

    console.log("Generated blocks with hierarchy:", blocks);

    setPendingEditorContent(blocks);
    setActiveCentralView('editor');

    notifications.show({
      title: '✅ Generate Berhasil!',
      message: 'Teks berhasil disusun di editor sesuai struktur peta konsep.',
      color: 'green',
    });
  };

  // Effect to insert pending content when editor becomes available
  useEffect(() => {
    console.log("=== useEffect for pending content ===");
    console.log("activeCentralView:", activeCentralView);
    console.log("pendingEditorContent.length:", pendingEditorContent.length);
    console.log("editorRef.current:", !!editorRef.current);

    if (activeCentralView === 'editor' && pendingEditorContent.length > 0) {
      const insertPendingContent = () => {
        console.log("Attempting to insert pending content...");
        console.log("editorRef.current:", editorRef.current);

        if (editorRef.current) {
          console.log("Using setContent to replace all content");

          try {
            // Use setContent method instead of direct editor manipulation
            editorRef.current.setContent(pendingEditorContent);

            // Manually trigger content change to update outline panel
            setTimeout(() => {
              handleContentChange(pendingEditorContent);
            }, 100);

            // Clear pending content
            setPendingEditorContent([]);
            console.log("Pending content inserted successfully with setContent");
          } catch (error) {
            console.error("Error inserting pending content with setContent:", error);

            // Fallback: try with editor directly
            const editor = editorRef.current.getEditor();
            if (editor) {
              try {
                editor.replaceBlocks(editor.document, pendingEditorContent);
                setPendingEditorContent([]);
                console.log("Pending content inserted successfully with fallback");
              } catch (fallbackError) {
                console.error("Fallback insertion also failed:", fallbackError);
              }
            }
          }
        } else {
          console.log("editorRef.current is null, retrying...");
          setTimeout(insertPendingContent, 300);
        }
      };

      setTimeout(insertPendingContent, 500); // Increased delay
    }
  }, [activeCentralView, pendingEditorContent]);

  // Effect to save content when switching from editor to concept map
  useEffect(() => {
    if (activeCentralView === 'conceptMap' && editorRef.current) {
      // Save current editor content before switching away
      try {
        const currentContent = editorRef.current.getContent();
        console.log("Saving current editor content before switching to concept map:", currentContent);
        setEditorContent(currentContent); // Store in state
      } catch (error) {
        console.error("Error saving editor content:", error);
      }
    }
  }, [activeCentralView]);

  // Effect to restore content when switching back to editor (if no pending content)
  // FIXED: Removed editorContent from dependency to prevent infinite loop

  // ========================================================================
  // TAMBAHKAN useEffect BARU INI UNTUK MENGGANTIKAN YANG LAMA
  // ========================================================================
  useEffect(() => {
    // Hanya jalankan logika saat view diubah
    if (activeCentralView === 'editor') {
      // KASUS 1: Ada konten BARU dari Peta Konsep yang menunggu untuk dimasukkan.
      if (pendingEditorContent.length > 0) {
        // Gunakan setTimeout untuk memastikan komponen editor sudah sepenuhnya siap
        setTimeout(() => {
          if (editorRef.current) {
            console.log("AKSI: Memasukkan konten BARU dari Peta Konsep.");
            editorRef.current.setContent(pendingEditorContent);
            // Penting: Kosongkan antrian setelah konten dimasukkan
            setPendingEditorContent([]);
          }
        }, 100); // Delay singkat sudah cukup
      }
      // KASUS 2: Tidak ada konten baru, pengguna hanya kembali ke editor.
      else if (editorContent.length > 0 && editorRef.current) {
        console.log("AKSI: Memulihkan konten LAMA ke editor.");
        editorRef.current.setContent(editorContent);
      }
    } 
    // KASUS 3: Pengguna beralih DARI editor KE Peta Konsep.
    else if (activeCentralView === 'conceptMap' && editorRef.current) {
      // Simpan konten editor saat ini ke dalam state React.
      try {
        const currentContent = editorRef.current.getContent();
        console.log("AKSI: Menyimpan konten editor saat ini ke state.", currentContent.length, "blok");
        setEditorContent(currentContent);
      } catch (error) {
        console.error("Gagal menyimpan konten editor:", error);
      }
    }
  }, [activeCentralView]); // useEffect ini hanya bergantung pada perubahan view

  // useEffect(() => {
  //   if (activeCentralView === 'editor' && pendingEditorContent.length === 0 && editorContent.length > 0 && editorRef.current) {
  //     const restoreContent = () => {
  //       try {
  //         console.log("Restoring previous editor content:", editorContent.length, "blocks");
  //         editorRef.current?.setContent(editorContent);
  //       } catch (error) {
  //         console.error("Error restoring editor content:", error);
  //       }
  //     };

  //     // Only restore if not just loaded from draft (to avoid conflict)
  //     setTimeout(restoreContent, 350);
  //   }
  // }, [activeCentralView, pendingEditorContent.length]); // REMOVED editorContent to fix infinite loop

  // Node management handlers
  const handleNodeTypeSelection = (type: 'title' | 'subtitle' | 'paragraph') => {
    setSelectedNodeType(type);
    setNodeText(''); // Reset text
    setNodeTypeModalOpened(true);
  };

  const handleAddNode = () => {
    if (!nodeText.trim() || !selectedNodeType) return;

    const editor = editorRef.current?.getEditor();
    if (!editor) return;

    // Limit node text length to keep it short
    const maxLength = selectedNodeType === 'title' ? 50 : selectedNodeType === 'subtitle' ? 70 : 100;
    const truncatedText = nodeText.length > maxLength ?
      nodeText.substring(0, maxLength) + '...' : nodeText;

    let blockType: BlockNoteType = 'paragraph';
    let props = {};

    switch (selectedNodeType) {
      case 'title':
        blockType = 'heading';
        props = { level: 1 };
        break;
      case 'subtitle':
        blockType = 'heading';
        props = { level: 2 };
        break;
      case 'paragraph':
        blockType = 'paragraph';
        props = {};
        break;
    }

    editor.insertBlocks([
      {
        type: blockType,
        props,
        content: truncatedText,
      }
    ], editor.getTextCursorPosition().block, "after");

    // Close modal and reset
    setNodeTypeModalOpened(false);
    setNodeText('');
    setSelectedNodeType(null);

    notifications.show({
      title: "✅ Node Added",
      message: `${selectedNodeType} node has been added to the document`,
      color: "green",
      autoClose: 2000,
    });
  };

  const handleNodeClick = (nodeData: any) => {
    setSelectedNodeDetail(nodeData);
    setNodeDetailModalOpened(true);
  };

  // Additional editor shortcuts
  useKeyboardShortcuts({
    enabled: true,
    shortcuts: [
      // Search shortcuts
      {
        key: 'f',
        ctrl: true,
        description: 'Find in document',
        action: () => {
          // Trigger browser's native find dialog
          if (document.execCommand) {
            document.execCommand('find', false, undefined);
          }
          notifications.show({
            title: "🔍 Find",
            message: "Find dialog opened (Ctrl+F)",
            color: "blue",
            autoClose: 2000,
          });
        },
      },
      // Navigation shortcuts
      {
        key: 'Home',
        ctrl: true,
        description: 'Go to document start',
        action: () => {
          const editor = editorRef.current?.getEditor();
          if (editor) {
            const firstBlock = editor.document[0];
            if (firstBlock) {
              editor.setTextCursorPosition(firstBlock, "start");
              notifications.show({
                title: "⬆️ Document Start",
                message: "Moved to beginning of document",
                color: "blue",
                autoClose: 1500,
              });
            }
          }
        },
      },
      {
        key: 'End',
        ctrl: true,
        description: 'Go to document end',
        action: () => {
          const editor = editorRef.current?.getEditor();
          if (editor) {
            const lastBlock = editor.document[editor.document.length - 1];
            if (lastBlock) {
              editor.setTextCursorPosition(lastBlock, "end");
              notifications.show({
                title: "⬇️ Document End",
                message: "Moved to end of document",
                color: "blue",
                autoClose: 1500,
              });
            }
          }
        },
      },
      {
        key: 'g',
        ctrl: true,
        description: 'Go to line',
        action: () => {
          const lineNumber = prompt("Go to line number:");
          if (lineNumber && !isNaN(Number(lineNumber))) {
            const line = parseInt(lineNumber);
            const editor = editorRef.current?.getEditor();
            if (editor && editor.document[line - 1]) {
              editor.setTextCursorPosition(editor.document[line - 1], "start");
              notifications.show({
                title: `📍 Line ${line}`,
                message: `Moved to line ${line}`,
                color: "blue",
                autoClose: 2000,
              });
            } else {
              notifications.show({
                title: "❌ Invalid Line",
                message: `Line ${line} not found`,
                color: "red",
                autoClose: 2000,
              });
            }
          }
        },
      },
      // Editor actions
      {
        key: 'Enter',
        ctrl: true,
        description: 'Generate AI content',
        action: () => {
          notifications.show({
            title: "🤖 AI Content",
            message: "AI content generation triggered",
            color: "purple",
            autoClose: 2000,
          });
        },
      },
      {
        key: 'd',
        ctrl: true,
        description: 'Duplicate block',
        action: () => {
          const editor = editorRef.current?.getEditor();
          if (editor) {
            const currentBlock = editor.getTextCursorPosition().block;
            const duplicatedBlock = { ...currentBlock };
            editor.insertBlocks([duplicatedBlock], currentBlock, "after");
            notifications.show({
              title: "📋 Block Duplicated",
              message: "Current block has been duplicated",
              color: "blue",
              autoClose: 1500,
            });
          }
        },
      },
      {
        key: 'k',
        ctrl: true,
        shift: true,
        description: 'Delete line',
        action: () => {
          const editor = editorRef.current?.getEditor();
          if (editor) {
            const currentBlock = editor.getTextCursorPosition().block;
            editor.removeBlocks([currentBlock]);
            notifications.show({
              title: "🗑️ Line Deleted",
              message: "Current line has been deleted",
              color: "red",
              autoClose: 1500,
            });
          }
        },
      },
    ],
  });

  const startWriting = () => {
    console.log('🚀 Starting to write...');
    
    // Set default title if empty
    if (!draftTitle.trim()) {
      setDraftTitle('Draft Artikel Baru');
    }
    
    // Focus the editor
    const editor = editorRef.current?.getEditor();
    if (editor) {
      editor.focus();
      console.log('✅ Editor focused');
    }
    
    // Log activity
    logEdit('Mulai Menulis', 'Memulai penulisan draft artikel baru');
    
    // Show notification
    notifications.show({
      title: "Siap Menulis!",
      message: "Editor telah siap. Mulai tulis artikel Anda!",
      color: "blue",
    });
  };

  const addParagraph = () => {
    console.log('🔧 Adding paragraph...');
    const editor = editorRef.current?.getEditor();
    if (editor) {
      // Add a new paragraph block
      editor.insertBlocks([{
        type: "paragraph",
        content: "Paragraf baru dimulai di sini..."
      }], editor.getTextCursorPosition().block);
      logEdit('Paragraf Ditambah', 'Menambahkan paragraf baru ke dalam draft');
      console.log('✅ Paragraph added successfully');
    } else {
      console.error('❌ Editor not found');
      notifications.show({
        title: "Error",
        message: "Editor tidak ditemukan",
        color: "red",
      });
    }
  };

  const insertQuote = () => {
    console.log('🔧 Inserting quote...');
    const editor = editorRef.current?.getEditor();
    if (editor) {
      // Add a quote block
      editor.insertBlocks([{
        type: "paragraph",
        content: [
          { type: "text", text: "\"Ini adalah contoh kutipan dari referensi.\"", styles: { italic: true } },
          { type: "text", text: "\n— Sumber Referensi", styles: { bold: true } }
        ]
      }], editor.getTextCursorPosition().block);
      logEdit('Kutipan Disisipkan', 'Menambahkan kutipan ke dalam draft');
      console.log('✅ Quote inserted successfully');
    } else {
      console.error('❌ Editor not found');
      notifications.show({
        title: "Error", 
        message: "Editor tidak ditemukan",
        color: "red",
      });
    }
  };

  const addBulletList = () => {
    console.log('🔧 Adding bullet list...');
    const editor = editorRef.current?.getEditor();
    if (editor) {
      // Add bullet list blocks
      const bulletPoints: PartialBlock[] = [
        { type: "bulletListItem", content: "Poin pertama" },
        { type: "bulletListItem", content: "Poin kedua" },
        { type: "bulletListItem", content: "Poin ketiga" }
      ];
      
      editor.insertBlocks(bulletPoints, editor.getTextCursorPosition().block);
      logEdit('Daftar Poin Ditambah', 'Menambahkan daftar poin ke dalam draft');
      console.log('✅ Bullet list added successfully');
    } else {
      console.error('❌ Editor not found');
      notifications.show({
        title: "Error",
        message: "Editor tidak ditemukan", 
        color: "red",
      });
    }
  };

  /**
   * =================================================================================
   * FUNGSI UNTUK MENAMBAHKAN ARTIKEL KE DAFTAR PUSTAKA (FUNGSI 'CITE')
   * =================================================================================
   * Fungsi ini dipanggil ketika tombol "Cite" pada sebuah artikel di "Reference Manager"
   * ditekan. Logikanya:
   * 1. Cek apakah artikel ini sudah ada di daftar pustaka.
   * 2. Jika sudah ada, cukup masukkan nomor sitasinya ke dalam teks.
   * 3. Jika belum ada, buat entri daftar pustaka baru dari detail artikel,
   * tambahkan ke `bibliographyList`, dan masukkan nomor sitasi baru ke dalam teks.
   */
  const addArticleToBibliography = (articleItem: Article) => {
    // Cek apakah artikel sudah ada dalam daftar pustaka
    // One entry per source ARTICLE (several concept nodes come from the same paper).
    const sourceId = articleItem.article?.id ?? articleItem.id;
    const existingBibliography = bibliographyListRef.current.find(
      (b) => b.sourceId === sourceId || b.sourceId === articleItem.id
    );

    if (existingBibliography) {
      // Jika sudah ada, insert nomor sitasinya saja
      editorRef.current?.insertCitation?.(`[${existingBibliography.number}]`);
      notifications.show({
        title: "Sitasi Ditambahkan",
        message: `Nomor referensi [${existingBibliography.number}] telah dimasukkan ke dalam teks.`,
        color: "blue",
      });
      return;
    }

    // Next free number from the newest list (a collaborator may have cited
    // something a moment ago that this render hasn't seen yet).
    const citeNumber = Math.max(nextNumber, bibliographyListRef.current.reduce((max, b) => Math.max(max, b.number), 0) + 1);

    // Buat bibliography baru dari artikel
    // Real metadata of the source article (author/year/DOI from ingestion);
    // the old code put the node's "background" text in author and journal
    // and always used the current year.
    const source = articleItem.article;
    const doi = source?.doi?.trim() || undefined;
    const newBibliography: Bibliography = {
      id: Date.now().toString(),
      sourceId,
      number: citeNumber,
      author: source?.author?.trim() || "Tanpa nama penulis",
      title: cleanReferenceTitle(source?.title?.trim() || articleItem.title),
      year: source?.year?.trim() || "t.t.",
      // The DOI link only: att_url is the uploaded PDF on brain, not a citable source.
      url: doi ? `https://doi.org/${doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, "")}` : citableUrl(articleItem.att_url),
      doi,
      createdAt: new Date(),
    };

    setBibliographyList((prev) => [...prev, newBibliography]);
    editorRef.current?.insertCitation?.(`[${citeNumber}]`);
    setNextNumber(citeNumber + 1);
    notifications.show({
      title: "Referensi Baru Dibuat",
      message: `Referensi untuk "${articleItem.title}" telah dibuat dengan nomor [${citeNumber}] dan dimasukkan ke dalam teks.`,
      color: "green",
    });
  };

// PERBAIKAN 4: Sinkronkan ref dengan state (jika ref masih diperlukan)


  /**
   * Fungsi untuk jump ke heading tertentu (placeholder)
   * @param headingId - ID heading yang akan dituju
   */
  // const jumpToHeading = (headingId: string) => {
  //   const headingIndex = parseInt(headingId.split("-")[1]);
  //   const lines = content.split("\n");
  //   const targetLine = lines[headingIndex];
  //   if (targetLine) {
  //     // Implementasi sederhana - dalam aplikasi nyata akan scroll ke heading
  //     console.log("Jump to heading:", targetLine);
  //   }
  // };

  const jumpToHeading = (headingId: string) => {
    console.log("Jumping to heading ID (placeholder):", headingId);
    // The actual scroll implementation is in the heading's onClick in the JSX.
    // This function's body is cleared to prevent compile errors.
  };

  const convertEditorContentToPlainText = (blocks: any[]): string => {
    return blocks
      .map((block) =>
        (block.content || [])
          .map((item: any) => typeof item === "string" ? item : item.text || "")
          .join("")
      )
      .join('\n\n')
      .trim();
  };
  
  const extractTextFromBlockNote = (blocks: any[]): string => {
    return blocks
      .map((block) => {
        if (!block || !block.content) return "";
        if (typeof block.content === "string") return block.content;
        if (Array.isArray(block.content)) {
          return block.content
            .map((item: any) => typeof item === "string" ? item : item?.text || "")
            .join(" ");
        }
        return "";
      })
      .join("\n")
      .trim();
  };
  
  /**
   * Fungsi untuk menyimpan artikel final dengan pengecekan AI
   */
  const handleFinalSave = async () => {
    try {
      const blocks = editorRef.current?.getContent() || [];
      const contentText = extractTextFromBlockNote(blocks);

      if (!contentText || contentText.trim().length < 10) {
        notifications.show({
          title: "📝 Konten Tidak Mencukupi",
          message: "Konten artikel masih kosong atau terlalu pendek untuk dianalisis.\n\n💡 Tips:\n• Tulis minimal beberapa kalimat\n• Gunakan fitur AI Magic untuk bantuan\n• Import dari referensi pustaka",
          color: "orange",
          icon: <Text size="lg">⚠️</Text>,
          autoClose: 6000,
          withBorder: true,
          style: { 
            whiteSpace: 'pre-line',
            boxShadow: '0 10px 25px rgba(255, 165, 0, 0.15)',
            borderLeft: '4px solid #fd7e14'
          },
          styles: {
            root: {
              backgroundColor: 'rgba(255, 248, 242, 0.95)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(253, 126, 20, 0.2)'
            },
            title: {
              fontWeight: 600,
              fontSize: '16px',
              color: '#fd7e14'
            },
            description: {
              fontSize: '14px',
              lineHeight: 1.6,
              color: '#495057'
            }
          }
        });
        return;
      }

      const wordCount = contentText
        .split(/\s+/)
        .filter((word) => word.length > 0).length;

      if (wordCount < 10) {
        notifications.show({
          title: "📊 Jumlah Kata Tidak Mencukupi",
          message: `Konten saat ini hanya ${wordCount} kata. Diperlukan minimal 10 kata untuk analisis AI yang akurat.\n\n🚀 Saran:\n• Kembangkan ide dengan lebih detail\n• Gunakan AI Magic untuk ekspansi konten\n• Tambahkan contoh atau penjelasan`,
          color: "blue",
          icon: <Text size="lg">📊</Text>,
          autoClose: 6000,
          withBorder: true,
          style: { 
            whiteSpace: 'pre-line',
            boxShadow: '0 10px 25px rgba(34, 139, 230, 0.15)',
            borderLeft: '4px solid #228be6'
          },
          styles: {
            root: {
              backgroundColor: 'rgba(242, 248, 255, 0.95)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(34, 139, 230, 0.2)'
            },
            title: {
              fontWeight: 600,
              fontSize: '16px',
              color: '#228be6'
            },
            description: {
              fontSize: '14px',
              lineHeight: 1.6,
              color: '#495057'
            }
          }
        });
        return;
      }

      setIsScanning(true); // start overlay
      setScanningText("Menganalisis kalimat...");
      setScanningProgress(25);

      const result = await checkWithGPTZero(contentText);

      setScanningText("Memproses hasil akhir...");
      setScanningProgress(80);

      setAiCheckResult(result);
      setShowAIIndicators(true); // Aktifkan indikator warna AI
      openAIResultModal();

      setScanningProgress(100);
    } catch (error) {
      console.error("❌ Error in final save:", error);
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      let userMessage = "Terjadi kesalahan saat menganalisis artikel.";
      
      if (errorMessage.includes('API Key tidak valid')) {
        userMessage = "🔑 API Key GPTZero tidak valid atau expired. Sistem akan melanjutkan dengan mode simulasi.";
      } else if (errorMessage.includes('quota') || errorMessage.includes('403')) {
        userMessage = "📊 Quota API GPTZero habis atau akses ditolak. Sistem akan melanjutkan dengan mode simulasi.";
      } else if (errorMessage.includes('Server') || errorMessage.includes('500')) {
        userMessage = "🔧 Server GPTZero sedang bermasalah. Sistem akan melanjutkan dengan mode simulasi.";
      }
      
      notifications.show({
        title: "⚠️ Info Analisis AI",
        message: userMessage + "\n\n💡 Anda tetap dapat menyimpan draft, namun hasil analisis AI mungkin tidak akurat.",
        color: "orange",
        autoClose: 8000,
        style: { whiteSpace: 'pre-line' }
      });
      
      // Continue with simulation mode instead of stopping
      try {
        const blocks = editorRef.current?.getContent() || [];
        const contentText = extractTextFromBlockNote(blocks);
        
        if (contentText && contentText.trim().length >= 10) {
          setScanningText("Menggunakan mode simulasi...");
          setScanningProgress(50);
          
          // Use fallback simulation
          const simulationResult = await checkWithGPTZero(contentText);
          setAiCheckResult(simulationResult);
          setShowAIIndicators(true);
          openAIResultModal();
        }
      } catch (simulationError) {
        console.error("Simulation fallback failed:", simulationError);
        notifications.show({
          title: "❌ Error",
          message: "Analisis gagal sepenuhnya. Silakan periksa koneksi internet dan coba lagi.",
          color: "red",
          autoClose: 5000
        });
      }
    } finally {
      setTimeout(() => {
        setIsScanning(false);
        setScanningProgress(0);
        setScanningText("Memulai analisis...");
      }, 500); // beri sedikit delay agar smooth
    }
  };

  // const handleSaveDraft = async () => {
  //   const editorInstance = editorRef.current?.getEditor?.();
  //   const contentBlocks = editorInstance?.document;

  //   // Gabungkan semua isi jadi teks utuh
  //   const contentText = contentBlocks
  //     ?.map((block: any) => {
  //       if (typeof block.content === 'string') return block.content;
  //       if (Array.isArray(block.content)) {
  //         return block.content.map((c: any) => c.text || '').join('');
  //       }
  //       return '';
  //     })
  //     .join('\n')
  //     .trim();

  //   const wordCount = contentText?.split(/\s+/).filter(Boolean).length || 0;

  //   if (!contentText || wordCount === 0) {
  //     notifications.show({
  //       title: "Konten Kosong",
  //       message: "Silakan tulis konten terlebih dahulu!",
  //       color: "red",
  //     });
  //     return;
  //   }

  //   // ✨ Ambil judul dari heading pertama
  //   let title = "Judul Artikel " + draftCounter;
  //   const headingBlock = contentBlocks?.find(
  //     (block: any) => block.type === "heading"
  //   );

  //   if (headingBlock && Array.isArray(headingBlock.content)) {
  //     title = headingBlock.content.map((c: any) => c.text || '').join('').trim();
  //   }

  //   const draftEntry: HistoryItem = {
  //     id: Date.now().toString(),
  //     timestamp: new Date(),
  //     wordCount,
  //     title,
  //     version: `Versi ${draftCounter}`,
  //     type: "draft",
  //     aiPercentage: undefined,
  //   };

  //   setHistory((prev) => [draftEntry, ...prev]);
  //   setDraftCounter((prev) => prev + 1);

  //   notifications.show({
  //     title: "Berhasil",
  //     message: "Draf berhasil disimpan.",
  //     color: "green",
  //   });
  // };
  const handleSaveDraft = async () => {
    console.log('🚀 Starting handleSaveDraft...');
    
    // Try multiple methods to get editor content
    let contentBlocks = editorRef.current?.getContent?.();
    
    // Fallback method using getEditor if getContent doesn't work
    if (!contentBlocks || contentBlocks.length === 0) {
      const editorInstance = editorRef.current?.getEditor?.();
      contentBlocks = editorInstance?.document;
    }
    
    console.log('📝 Content blocks:', contentBlocks);

    if (!contentBlocks || contentBlocks.length === 0) {
      notifications.show({
        title: "Konten Kosong",
        message: "Silakan tulis konten terlebih dahulu!",
        color: "red",
      });
      return;
    }

    // Extract text menggunakan function yang sudah ada
    const contentText = extractTextFromBlockNote(contentBlocks);
    const wordCount = contentText.split(/\s+/).filter(Boolean).length;
    
    console.log('📊 Word count:', wordCount);
    console.log('📄 Content text preview:', contentText.substring(0, 100));

    if (wordCount === 0) {
      notifications.show({
        title: "Konten Kosong", 
        message: "Silakan tulis konten terlebih dahulu!",
        color: "red",
      });
      return;
    }

    // Extract title dari heading pertama
    let title = `Artikel ${draftCounter}`;
    const headingBlock = contentBlocks.find((block: any) => block.type === "heading");
  
    if (headingBlock && Array.isArray(headingBlock.content)) {
      const headingText = headingBlock.content
        .map((c: any) => c.text || "")
        .join("")
        .trim();
      if (headingText) {
        title = headingText;
      }
    }
    
    console.log('📰 Title:', title);

    // Validasi writerSession
    if (!writerSession?.id) {
      console.error('❌ Writer session not found:', writerSession);
      notifications.show({
        title: "Error",
        message: "Writer session tidak ditemukan!",
        color: "red",
      });
      return;
    }

    console.log('✅ Writer session found:', writerSession.id);

  try {
    setLoading(true);
    
    console.log('🔄 Sending data to API...');
    
    // Save to database
    const response = await fetch("/api/draft/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        writerSessionId: writerSession.id,
        title,
        contentBlocks,
        wordCount,
        bibliography: bibliographyListRef.current,
      }),
    });

    const result = await response.json();
    
    console.log('📥 API Response:', result);

    if (!response.ok) {
      throw new Error(result.message || "Failed to save draft");
    }

    // Update local history state
    const draftEntry: HistoryItem = {
      id: result.draft.id,
      timestamp: new Date(result.draft.createdAt),
      wordCount,
      title,
      version: `Versi ${draftCounter}`,
      type: "draft"
    };

    setHistory((prev) => [draftEntry, ...prev]);
    setDraftCounter((prev) => prev + 1);

    notifications.show({
      title: "Berhasil",
      message: `Draft "${title}" berhasil disimpan dengan ${result.sectionsCount} sections.`,
      color: "green",
    });

    // Log activity
    logSave(`Draft "${title}" disimpan`, wordCount);

    console.log('✅ Draft saved successfully:', result.draft);

  } catch (error) {
    console.error('❌ Error saving draft:', error);
    
    // Log error
    logError('Gagal menyimpan draft', error instanceof Error ? error.message : 'Unknown error');
    
    notifications.show({
      title: "Error",
      message: `Gagal menyimpan draft: ${error instanceof Error ? error.message : 'Unknown error'}`,
      color: "red",
    });
  } finally {
    setLoading(false);
  }
};

  const fetchNavbarUser = async () => {
    try {
      const res = await fetch("/api/user/profile", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });

      const data = await res.json();

      if (!data || data.error) {
        setNavUser(null);
        console.warn("No navbar user session found");
      } else {
        setNavUser(data);
      }
    } catch (err) {
      console.error("Failed to fetch navbar user:", err);
      setNavUser(null);
    }
  };

  useEffect(() => {
    fetchNavbarUser();
    fetchDropdownUser();
  }, []);

  useEffect(() => {
    if (activeTab !== 'chat') {
      // Reset context saat pindah dari chat ke tab lain
      setResetChatContext(true)
    }
  }, [activeTab]);

  // Enhanced headings state dengan level
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<string[]>([]);

  // Function to navigate to specific heading in editor
  const navigateToHeading = (headingId: string, headingText: string) => {
    if (isSmallScreen) setMobileView('tulis');
    console.log('🎯 OUTLINE NAVIGATION - Attempting to navigate to:', { headingId, headingText });
    
    try {
      const editor = editorRef.current?.getEditor();
      if (!editor) {
        console.log('❌ OUTLINE NAVIGATION - No editor reference available');
        return;
      }

      console.log('🔍 OUTLINE NAVIGATION - Searching through editor blocks...');
      const blocks = editor.document;
      
      // Find the block by ID first
      let targetBlock = blocks.find(block => block.id === headingId);
      
      // If not found by ID, find by heading content
      if (!targetBlock) {
        console.log('🔍 OUTLINE NAVIGATION - Block not found by ID, searching by content...');
        targetBlock = blocks.find(block => {
          const content = block.content as any[] | undefined;
          if (block.type === 'heading' && content && content.length > 0) {
            const blockText = content.map((item: any) => item.text || "").join("").trim();
            return blockText === headingText;
          }
          return false;
        });
      }

      if (targetBlock) {
        console.log('✅ OUTLINE NAVIGATION - Target block found:', targetBlock);
        
        // Focus the editor first
        editor.focus();
        
        // Set text cursor to the heading block
        editor.setTextCursorPosition(targetBlock, "start");
        
        // Also scroll the block into view
        setTimeout(() => {
          const blockElement = document.querySelector(`[data-id="${targetBlock.id}"]`) as HTMLElement;
          if (blockElement) {
            console.log('📍 OUTLINE NAVIGATION - Scrolling to block element');
            blockElement.scrollIntoView({ 
              behavior: 'smooth', 
              block: 'center' 
            });
            
            // Add highlight effect
            blockElement.style.background = 'rgba(59, 130, 246, 0.15)';
            blockElement.style.borderLeft = '4px solid #3b82f6';
            blockElement.style.borderRadius = '0 8px 8px 0';
            blockElement.style.transition = 'all 0.3s ease';
            
            setTimeout(() => {
              blockElement.style.background = '';
              blockElement.style.borderLeft = '';
              blockElement.style.borderRadius = '';
            }, 2500);
          } else {
            console.log('⚠️ OUTLINE NAVIGATION - Block element not found in DOM');
          }
        }, 100);
        
        console.log('✅ OUTLINE NAVIGATION - Successfully navigated to heading');
      } else {
        console.log('❌ OUTLINE NAVIGATION - Target block not found in editor document');
        console.log('📝 Available blocks:', blocks.map(b => ({ id: b.id, type: b.type, content: b.content })));
      }
    } catch (error) {
      console.error('❌ OUTLINE NAVIGATION - Error during navigation:', error);
    }
  };

  const handleContentChange = (content: any[]) => {
    handleContentChangeRef.current = handleContentChange;
    console.log('🔄 CONTENT CHANGE - Received content update:', content.length, 'blocks');
    setEditorContent(content);

    // ✅ IMMEDIATE HEADING EXTRACTION (no debounce for outline updates)
    const extractedHeadings: { id: string; text: string; level: number }[] = [];
    let firstH1Title = "";
    let hasAnyContent = false;

    content.forEach((block, index) => {
      // Check if ada content apapun
      if (block.content && block.content.length > 0) {
        const hasText = block.content.some((item: any) => {
          const text = typeof item === "string" ? item : (item.text || "");
          return text.trim().length > 0;
        });
        if (hasText) {
          hasAnyContent = true;
        }
      }

      if (block.type === "heading" && block.content?.length > 0) {
        const text = block.content.map((item: any) => item.text || "").join("");
        if (text.trim()) {
          const level = block.props?.level || 1;

          console.log(`📝 HEADING FOUND - Level ${level}: "${text.trim()}" (ID: ${block.id})`);

          extractedHeadings.push({
            id: block.id || `heading-${Math.random().toString(36).substr(2, 9)}`,
            text: text.trim(),
            level: level,
          });

          // Auto-update fileName dengan H1 pertama yang ditemukan
          if (level === 1 && !firstH1Title) {
              firstH1Title = text.trim();
          }
        }
      }
    });

    console.log('🗂️ OUTLINE UPDATE - Extracted headings:', extractedHeadings);

    // IMMEDIATE UPDATE - No delays for outline
    setHeadings(extractedHeadings);

    // Force outline panel re-render
    setTimeout(() => {
      console.log('🔄 OUTLINE UPDATE - Forcing panel refresh with', extractedHeadings.length, 'headings');
    }, 50);

    // ✅ MODIFICATION: Trigger bibliography sync when content changes
    syncBibliographyWithContent();

    // ✅ Sync editor content to concept map / activity log — real trailing
    // debounces (each change restarts the timer) instead of a fresh timer per
    // keystroke that was never cancelled.
    clearTimeout(conceptMapSyncTimer.current);
    conceptMapSyncTimer.current = setTimeout(() => {
      syncEditorToConceptMap(content);
    }, 1000);

    const contentText = extractTextFromBlockNote(content);
    const wordCount = contentText.split(/\s+/).filter(Boolean).length;
    clearTimeout(editLogTimer.current);
    if (wordCount > 0) {
      editLogTimer.current = setTimeout(() => {
        logEdit('Konten diubah', undefined, undefined, wordCount);
      }, 2000);
    }

    // Title derived ONLY from the shared document, so every collaborator
    // shows the same one: first H1, else the session title, else "Tidak ada
    // judul" for an empty canvas. (This used to be skipped entirely whenever
    // the editor had any words — an early `return` above it — so each tab
    // kept whatever title its own history happened to leave behind.)
    if (manualTitleRef.current) {
      setFileName(manualTitleRef.current);
    } else if (!hasAnyContent) {
      setFileName("📝 Tidak ada judul");
    } else if (firstH1Title) {
      setFileName(firstH1Title);
    } else {
      setFileName(draftTitleFor(writerSession?.title));
    }
        // const plainText = extractTextFromBlockNote(content);
        // setContent(plainText);
  };

  const handleSaveFinal = () => {
    console.log("Final:", editorContent);
    alert("Artikel final disimpan!");
  };

  //Tambahan Untuk List of Note
  const params = useParams();
  const rawSessionId = params?.id;
  const sessionIdN = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;
  
  //for reset
  const [resetChatContext, setResetChatContext] = useState(false);
  const handleContextReset = () => {
    setResetChatContext(false);
  }

  const [selectedNode, setSelectedNode] = useState<ExtendedNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<ExtendedEdge | null>(null);

  // Show loading screen until client is ready to prevent hydration errors
  if (!isClient) {
    return (
      <div
        style={{
          height: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f8f9fa"
        }}
      >
        <Text size="lg" c="dimmed">Loading...</Text>
      </div>
    );
  }

  return (
    <AppShell
      header={{ height: isMobile ? 60 : 90 }}
      padding={isMobile ? 8 : "md"}
    >
      <AppShell.Header
        style={{
          backgroundColor:
              computedColorScheme === "dark" ? "#1a1b1e" : "white",
            borderBottom: `1px solid ${computedColorScheme === 'dark' ? '#2a2a2a' : '#e0e0e0'}`,
            paddingLeft: rem(isMobile ? 10 : 16),
            paddingRight: rem(isMobile ? 10 : 16),
        }}
      >
        <Container 
          size="responsive" 
          className={classes.responsiveContainer}
          style={{ height: "100%" }}
        >
          <Flex 
            align="center" 
            justify="space-between" 
            h="100%" 
            wrap="nowrap" 
            gap="sm" 
            style={{
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
          >
            <Group align="center" gap="sm" style={{ flexShrink: 0}}>
              <Image
                src='/images/logoSRE_Tulis.png'
                alt="Logo SRE"
                h={isMobile ? 38 : 60}
                w="auto"
                fit="contain"
                style={{ objectFit: 'contain' }}
              />
              {!isMobile && <div style={{
                width: '1px',
                height: '40px',
                backgroundColor: computedColorScheme === 'dark' ? '#444' : '#ddd',
                marginLeft: '10px',
                marginRight: '10px'
              }}
              />}
            </Group>

            <div style={{ display: isMobile ? 'none' : undefined, flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}>
              {navUser ? (
                <div style={{ lineHeight: 1.3 }}>
                  <Text
                    size="lg"
                    fw={600}
                    style={{
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                      overflow: 'hidden',
                      color: dark ? 'white' : '#1c1c1c',
                    }}
                  >
                    Halo, {dropdownUser?.name ? dropdownUser.name.split('@')[0] : 'Guest'} — Selamat datang di MySRE
                  </Text>
                  <Text size="sm" c="dimmed" style={{ marginTop: 2 }}>
                    Group {navUser.group}
                  </Text>
                </div>
              ) : (
                <Text size="sm" c="dimmed">Memuat data pengguna...</Text>
              )}
            </div>

            <Group gap={isMobile ? 6 : "sm"} style={{ flexShrink: 0, whiteSpace: 'nowrap' }} suppressHydrationWarning>
              <Tooltip
                label="Panduan Penggunaan"
              >
                <ActionIcon
                  variant="gradient"
                  gradient={{ from: "blue", to: "cyan", deg: 45 }}
                  onClick={openHelp}
                  size="lg"
                  radius="md"
                  style={{
                    transition: "all 0.2s ease",
                    animation: "pulse 2s infinite, pulse-glow-strong 1.2s ease-in-out infinite"
                  }}
                  styles={{ root: { '&:hover': { transform: 'scale(1.16)' } } }}
                >
                  <IconHelp size={18} />
                </ActionIcon>
              </Tooltip>

              <Tooltip label={dark ? 'Mode terang' : 'Mode gelap'}>
                <ActionIcon
                  variant="light"
                  color={dark ? 'yellow' : 'blue'}
                  onClick={toggleColorScheme}
                  size="lg"
                  radius="md"
                  suppressHydrationWarning
                  style={{ transition: "all 0.2s ease" }}
                  styles={{ root: { '&:hover': { transform: 'scale(1.16)' } } }}
                >
                  {dark ? <IconSun size={18} /> : <IconMoon size={18} />}
                </ActionIcon>
              </Tooltip>

              {!isMobile && (<>
              <Tooltip label="Akses Cepat Draft (Ctrl + Shift + D)">
                <ActionIcon
                  variant="light"
                  color="green"
                  size="lg"
                  onClick={() => setDraftQuickAccessOpened(true)}
                  suppressHydrationWarning
                  style={{ transition: "all 0.2s ease" }}
                  styles={{ root: { '&:hover': { transform: 'scale(1.16)' } } }}
                >
                  <IconFileText size={18} />
                </ActionIcon>
              </Tooltip>

              <Tooltip label="Pintasan Keyboard (Ctrl + /)">
                <ActionIcon
                  variant="light"
                  color="blue"
                  size="lg"
                  onClick={() => setShortcutsModalOpened(true)}
                  suppressHydrationWarning
                  style={{ transition: "all 0.2s ease" }}
                  styles={{ root: { '&:hover': { transform: 'scale(1.16)' } } }}
                >
                  <IconKeyboard size={18} />
                </ActionIcon>
              </Tooltip>

              <Tooltip label="Pengaturan">
                <ActionIcon
                  variant="light"
                  color="gray"
                  size="lg"
                  suppressHydrationWarning
                  style={{ transition: "all 0.2s ease" }}
                  styles={{ root: { '&:hover': { transform: 'scale(1.16) rotate(30deg)' } } }}
                >
                  <IconSettings size={18} />
                </ActionIcon>
              </Tooltip>
              </>)}

              <Menu shadow="lg" width={220} position="bottom-end" offset={10}>
                <Menu.Target>
                  <ActionIcon
                    variant="light"
                    size="lg"
                    radius="xl"
                    suppressHydrationWarning
                    style={{ transition: "all 0.2s ease" }}
                    styles={{ root: { '&:hover': { transform: 'scale(1.08)' } } }}
                  >
                    <Avatar
                      size="sm"
                      radius="xl"
                      variant="gradient"
                      gradient={{ from: 'blue', to: 'cyan', deg: 45 }}
                      style={{ cursor: 'pointer' }}
                    >
                      <IconUser size={16} />
                    </Avatar>
                  </ActionIcon>
                </Menu.Target>
            
                <Menu.Dropdown>
                  <Menu.Label>
                    <Group gap="xs">
                      <Avatar size="xs" color="blue">U</Avatar>
                      <Text size="sm">Signed in as</Text>
                    </Group>
                  </Menu.Label>
                  <Menu.Item>
                    <Text size="sm" fw={600}>{(dropdownUser?.name)?.split('@')[0]}</Text>
                    <Text size="xs" c="dimmed">{dropdownUser?.email}</Text>
                  </Menu.Item>
                  {isMobile && (
                    <>
                      <Menu.Divider />
                      <Menu.Item leftSection={<IconFileText size={16} />} onClick={() => setDraftQuickAccessOpened(true)}>
                        Akses cepat draft
                      </Menu.Item>
                    </>
                  )}
                  <Menu.Divider />
                  <Menu.Item 
                      leftSection={<IconLogout size={16} />}
                      color="red" 
                      onClick={handleLogout}
                  >
                    Sign out
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Flex>
        </Container>
      </AppShell.Header>
      <Modal
        opened={helpOpened}
        onClose={closeHelp}
        centered
        size="90%" // Lebar modal (90% layar)
        radius="lg"
        padding="xl"
        shadow="xl"
        overlayProps={{ backgroundOpacity: 0.55, blur: 4 }}
        title={
          <Group gap="sm">
            <IconHelpCircle size={28} color="blue" />
            <Text fw={700} size="xl" c="blue">
              Pusat Bantuan Tulis
            </Text>
          </Group>
        }
      >
        <Tabs defaultValue="panduan" variant="pills" radius="md">
          <Tabs.List grow mb="lg">
            <Tabs.Tab value="panduan" leftSection={<IconBook size={16} />}>
              Panduan Umum
            </Tabs.Tab>
              {/* <Tabs.Tab value="faq" leftSection={<IconQuestionMark size={16} />}>
                FAQ
              </Tabs.Tab>
              <Tabs.Tab value="video" leftSection={<IconVideo size={16} />}>
                Video Tutorial
              </Tabs.Tab> */}
            <Tabs.Tab value="cs" leftSection={<IconMessageCircle size={16} />}>
              Pusat Bantuan RISET
            </Tabs.Tab>
          </Tabs.List>

          {/* ================== PANDUAN ================== */}
          <Tabs.Panel value="panduan" pt="md">
            <Grid gap="xl" align="stretch">
              {/* Panel Kiri */}
              <Grid.Col span={{ base: 12, md: 4 }}>
                <Paper
                  shadow="xl"
                  p="xl"
                  radius="lg"
                  withBorder
                  style={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    background: "linear-gradient(135deg, #e3f2fd, #ffffff)",
                    transition: "all 0.3s ease",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-8px)")}
                  onMouseLeave={(e) => (e.currentTarget.style.transform = "translateY(0)")}
                >
                  <ThemeIcon size={60} radius="xl" variant="gradient" gradient={{ from: "blue", to: "cyan" }}>
                    <IconHeading size={30} />
                  </ThemeIcon>
                  <Title order={4} mt="sm">Panel Kiri</Title>
                  <Box
                    mt="md"
                    style={{
                      width: "100%",
                      height: 80,
                      background: "#f9fbff",
                      border: "1px dashed #90caf9",
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8
                    }}
                  >
                    <Box w={20} h={20} bg="blue" style={{ borderRadius: "50%" }} />
                    <Box w={15} h={15} bg="orange" style={{ borderRadius: "50%" }} />
                    <Box w={15} h={15} bg="green" style={{ borderRadius: "50%" }} />
                  </Box>
                  <Text c="dimmed" size="sm" mt="xs">
                    Panel kiri berfungsi sebagai <b>struktur kerangka tulisan</b> Anda. 
                    Di dalam panel ini, Anda bisa menambahkan heading utama <b>(H1)</b>, 
                    subjudul <b>(H2)</b>, hingga subheading <b>(H3)</b> untuk membantu 
                    mengorganisir alur artikel. Bagian ini akan mempermudah Anda dalam 
                    menyusun ide secara sistematis sebelum menuliskannya lebih lanjut 
                    di panel tengah. Jika outline sudah tersusun dengan baik, proses 
                    menulis akan lebih cepat, terarah, dan tidak keluar jalur.
                  </Text>
                </Paper>
              </Grid.Col>

              {/* Panel Tengah */}
              <Grid.Col span={{ base: 12, md: 4 }}>
                <Paper
                  shadow="xl"
                  p="xl"
                  radius="lg"
                  withBorder
                  style={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    background: "linear-gradient(135deg, #e8f5e9, #ffffff)",
                    transition: "all 0.3s ease",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-8px)")}
                  onMouseLeave={(e) => (e.currentTarget.style.transform = "translateY(0)")}
                >
                  <ThemeIcon size={60} radius="xl" variant="gradient" gradient={{ from: "teal", to: "lime" }}>
                    <IconArticle size={30} />
                  </ThemeIcon>
                  <Title order={4} mt="sm">Panel Tengah</Title>
                  <Box
                    mt="md"
                    style={{
                      width: "100%",
                      height: 80,
                      background: "#f6fff9",
                      border: "1px dashed #81c784",
                      borderRadius: 12,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      alignItems: "center"
                    }}
                  >
                    <Text size="xs" c="dimmed">/ perintah AI</Text>
                    <Text size="xs" fw={500}>Konten Artikel</Text>
                    <Box w={60} h={6} bg="teal" mt={4} style={{ borderRadius: 4 }} />
                  </Box>
                  <Text c="dimmed" size="sm" mt="xs">
                    Panel tengah merupakan <b>ruang utama penulisan artikel</b>. 
                    Di sinilah Anda mengetik konten inti tulisan dengan bebas. 
                    Untuk mempercepat proses menulis, Anda bisa mengaktifkan 
                    <b> AI Assist</b> cukup dengan mengetik simbol <b>‘/’</b> pada area teks. 
                    Selain itu, terdapat tombol <b>Save Draft</b> untuk menyimpan tulisan sementara, 
                    serta <b>Save Final</b> untuk menyelesaikan artikel dan menyimpannya sebagai versi akhir.  
                    Anda juga bisa menggunakan fitur <b>AI Checker</b> untuk mengecek tingkat keaslian tulisan 
                    agar tidak terlalu mirip dengan konten yang dihasilkan AI. Panel ini dirancang untuk 
                    mendukung produktivitas, fleksibilitas, sekaligus menjaga kualitas artikel yang Anda tulis.
                  </Text>
                </Paper>
              </Grid.Col>

              {/* Panel Kanan */}
              <Grid.Col span={{ base: 12, md: 4 }}>
                <Paper
                  shadow="xl"
                  p="xl"
                  radius="lg"
                  withBorder
                  style={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    background: "linear-gradient(135deg, #f3e5f5, #ffffff)",
                    transition: "all 0.3s ease",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-8px)")}
                  onMouseLeave={(e) => (e.currentTarget.style.transform = "translateY(0)")}
                >
                  <ThemeIcon size={60} radius="xl" variant="gradient" gradient={{ from: "violet", to: "grape" }}>
                  <IconBooks size={30} />
                  </ThemeIcon>
                  <Title order={4} mt="sm">Panel Kanan</Title>
                  <Box
                    mt="md"
                    style={{
                      width: "100%",
                      height: 80,
                      background: "#fcf7ff",
                      border: "1px dashed #ba68c8",
                      borderRadius: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      padding: 6
                    }}
                  >
                    <Box w="100%" h={6} bg="violet" style={{ borderRadius: 4 }} />
                    <Box w="100%" h={6} bg="grape" style={{ borderRadius: 4 }} />
                    <Box w="60%" h={6} bg="pink" style={{ borderRadius: 4 }} />
                  </Box>
                  <Text c="dimmed" size="sm" mt="xs">
                    Panel kanan difokuskan untuk <b>pengelolaan referensi dan catatan</b>. 
                    Anda dapat menambahkan daftar pustaka, mengelola kutipan (cite), 
                    serta menyimpan catatan penting yang relevan dengan tulisan Anda. 
                    Selain itu, sistem juga menyimpan <b>riwayat penyimpanan</b> agar Anda bisa 
                    melacak perubahan atau versi sebelumnya. Fitur ini sangat membantu 
                    terutama ketika menulis artikel ilmiah atau karya akademis yang membutuhkan 
                    referensi yang jelas. Dengan panel kanan, proses pengelolaan literatur menjadi 
                    lebih terstruktur, cepat, dan profesional.
                  </Text>
                </Paper>
              </Grid.Col>                                <Grid.Col span={12}>
                {/* <Flex justify="center" mt="lg">
                  <Button
                    size="md"
                    gradient={{ from: "blue", to: "cyan" }}
                    variant="gradient"
                    radius="xl"
                    style={{ paddingLeft: 28, paddingRight: 28 }}
                    onClick={openTour}
                  >
                    🚀 Mulai Eksplorasi Fitur Writer
                  </Button>
                </Flex> */}
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

            {/* ================== FAQ ================== */}
            {/* <Tabs.Panel value="faq" pt="md">
              <Accordion variant="separated" radius="md">
                <Accordion.Item value="faq-1">
                  <Accordion.Control>Bagaimana cara memulai menulis?</Accordion.Control>
                  <Accordion.Panel>
                    Klik panel tengah dan mulai menulis. Gunakan <b>/</b> untuk memunculkan AI assist.
                  </Accordion.Panel>
                </Accordion.Item>
                <Accordion.Item value="faq-2">
                  <Accordion.Control>Apa itu AI Checker?</Accordion.Control>
                  <Accordion.Panel>
                    AI Checker memeriksa tingkat keaslian tulisan Anda dibanding AI.
                  </Accordion.Panel>
                </Accordion.Item>
              </Accordion>
            </Tabs.Panel> */}

            {/* ================== VIDEO ================== */}
            {/* <Tabs.Panel value="video" pt="md">
              <Center>
                <iframe
                  width="100%"
                  height="400"
                  src="https://www.youtube.com/embed/abcd1234"
                  title="Video Tutorial"
                  frameBorder="0"
                  allowFullScreen
                  style={{ borderRadius: "12px", boxShadow: "0 4px 12px rgba(0,0,0,0.2)" }}
                ></iframe>
              </Center>
            </Tabs.Panel> */}

          {/* ================== CUSTOMER SERVICE ================== */}
          <Tabs.Panel value="cs" pt="md">
            <Center>
              <Button
                size="lg"
                gradient={{ from: "blue", to: "cyan" }}
                variant="gradient"
                radius="md"
                leftSection={<IconHeadset size={18} />}
                onClick={() => router.push("/customer-service")}
              >
               Hubungi Customer Service
              </Button>
            </Center>
          </Tabs.Panel>
        </Tabs>
      </Modal>
      <AppShell.Main
        className={isMobile ? "writer-mobile-main" : undefined}
        style={{ position: "relative", height: isMobile ? "100dvh" : "100vh", overflow: "hidden" }}
      >
         
        <div style={{ position: "relative", zIndex: 11, height: "100%", display: isMobile ? "flex" : undefined, flexDirection: "column" }}>
          <Flex
            direction={isMobile ? "column" : "row"}
            justify="space-between"
            align="stretch"
            style={{ height: "100%", flexGrow: 1}}
            gap="md"
          >
            {leftPanelCollapsed && !isMobile && (
              <Tooltip label="Buka Outline" position="right">
                <ActionIcon
                  variant="default"
                  onClick={() => setLeftPanelCollapsed(false)}
                  size="lg"
                  style={{
                    alignSelf: 'flex-start',
                    marginTop: '20px',
                    borderTopLeftRadius: 0,
                    borderBottomLeftRadius: 0,
                    transition: 'all 0.2s ease',
                  }}
                  styles={{ root: { '&:hover': { transform: 'scale(1.16)' } } }}
                >
                  <IconLayoutSidebarRightCollapse size={18} />
                </ActionIcon>
              </Tooltip>
            )}
            {/* Panel Kiri */}
            <Box
              data-onboarding-tour-id="panel-kiri-tour" 
              style={{
                width: isMobile ? '100%' : leftPanelCollapsed ? 0 : (isTablet ? 240 : 280),
                flexShrink: 0,
                transition: 'width 0.3s ease, padding 0.3s ease',
                visibility: !isMobile && leftPanelCollapsed ? 'hidden' : 'visible',
                minHeight: isMobile ? 0 : 'auto',
                flexGrow: isMobile ? 1 : 0,
                // flexBasis: 280,
                border: `1px solid ${computedColorScheme === 'dark' ? '#404040' : '#e9ecef'}`,
                borderRadius: '12px', // Lebih rounded
                backgroundColor: computedColorScheme === 'dark' ? '#1a1b1e' : '#ffffff',
                padding: isMobile ? '14px' : leftPanelCollapsed ? 0 : '20px', // Padding lebih besar
                display: isMobile && mobileView !== 'outline' ? 'none' : 'flex',
                flexDirection: 'column',
                maxHeight: isMobile ? 'none' : 'calc(100vh - 140px)',
                overflow: 'hidden', // Ubah ke hidden untuk container utama
                boxSizing: "border-box",
                boxShadow: computedColorScheme === 'dark' 
                  ? '0 4px 20px rgba(0, 0, 0, 0.3)' 
                  : '0 4px 20px rgba(0, 0, 0, 0.08)',
              }}
            >
              <Box mb="lg">
                <Group align="center" justify="space-between" mb="md">
                  <Group align="center" gap="sm">
                    <Box
                      style={{
                        background: 'linear-gradient(135deg, #007BFF, #0056b3)',
                        borderRadius: '8px',
                        padding: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <IconFileText size={18} color="white" />
                    </Box>
                    <Text size="md" fw={700} c={computedColorScheme === 'dark' ? '#ffffff' : '#1a1b1e'}>
                      Outline Artikel
                    </Text>
                  </Group>

                  {/* [TAMBAHKAN INI] Tombol untuk menutup panel */}
                  <Tooltip label="Tutup Outline" position="bottom">
                    <ActionIcon
                      variant="default"
                      onClick={() => (isMobile ? setMobileView('tulis') : setLeftPanelCollapsed(true))}
                      style={{ transition: 'all 0.2s ease' }}
                      styles={{ root: { '&:hover': { transform: 'scale(1.16)' } } }}
                    >
                      <IconLayoutSidebarLeftCollapse size={18} />
                    </ActionIcon>
                  </Tooltip>

                </Group>

                {/* Title Input dengan styling yang diperbaiki */}
                <TextInput
                  value={fileName}
                  onChange={(e) => handleTitleRename(e.currentTarget.value)}
                  onFocus={(e) => {
                    // Placeholder title: select it so typing replaces it.
                    if (!manualTitleRef.current) e.currentTarget.select();
                  }}
                  onBlur={() => {
                    // Left empty → back to the automatic title (first H1 / project).
                    if (manualTitleRef.current) return;
                    const ed = editorRef.current?.getEditor();
                    if (ed) handleContentChange(ed.document);
                  }}
                  aria-label="Judul artikel (bisa diganti)"
                  variant="filled"
                  size="md"
                  placeholder="Judul artikel..."
                  styles={{
                    input: {
                      fontWeight: 600,
                      fontSize: '16px',
                      padding: '12px 16px',
                      borderRadius: '10px',
                      backgroundColor: computedColorScheme === 'dark' ? '#2d3748' : '#f8f9fa',
                      border: `1px solid ${computedColorScheme === 'dark' ? '#4a5568' : '#dee2e6'}`,
                      color: computedColorScheme === 'dark' ? '#ffffff' : '#1a1b1e',
                      transition: 'all 0.2s ease',
                      '&:focus': {
                        borderColor: '#007BFF',
                        backgroundColor: computedColorScheme === 'dark' ? '#1a202c' : '#ffffff',
                      }
                    },
                  }}
                />
              </Box>

              {/* Container untuk headings dengan scroll yang tepat */}
              <Box style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <ScrollArea 
                  style={{ 
                    flex: 1,
                    paddingRight: '8px', // Space untuk scrollbar
                  }}
                  scrollbarSize={6}
                  scrollHideDelay={500}
                >
                  <Stack gap={6}>
                    {headings.length === 0 ? (
                      <Box ta="center" py="xl">
                        <Paper
                          style={{
                            background: computedColorScheme === 'dark'
                              ? 'linear-gradient(135deg, #2d3748, #4a5568)'
                              : 'linear-gradient(135deg, #f8f9fa, #e9ecef)',
                            borderRadius: '12px',
                            padding: '24px',
                            border: `2px dashed ${computedColorScheme === 'dark' ? '#4a5568' : '#dee2e6'}`,
                            transition: 'all 0.25s ease',
                          }}
                          styles={{
                            root: {
                              '&:hover': {
                                borderColor: '#007BFF',
                                transform: 'translateY(-4px)',
                              },
                            },
                          }}
                        >
                          <IconBulb
                            size={32}
                            color={computedColorScheme === 'dark' ? '#a0aec0' : '#6c757d'}
                            style={{ marginBottom: '12px', animation: 'gentle-float 2s ease-in-out infinite' }}
                          />
                          <Text size="sm" fw={600} c="dimmed" mb="xs">
                            Outline Kosong
                          </Text>
                          <Text size="xs" c="dimmed" ta="center" lh={1.4}>
                            Mulai menulis dengan heading atau gunakan AI untuk membuat struktur artikel
                          </Text>
                        </Paper>
                      </Box>
                    ) : (
                      headings.map(({ id, text, level }) => {
                        // Enhanced styling untuk setiap level
                        const getHeadingConfig = () => {
                          switch(level) {
                            case 1: 
                              return {
                                icon: '📝',
                                color: '#1971c2',
                                bgColor: computedColorScheme === 'dark' ? 'rgba(25, 113, 194, 0.1)' : 'rgba(25, 113, 194, 0.05)',
                                borderColor: 'rgba(25, 113, 194, 0.2)',
                                fontSize: '14px',
                                fontWeight: 700,
                                padding: '12px 16px',
                              };
                            case 2: 
                              return {
                                icon: '📌',
                                color: '#2f9e44',
                                bgColor: computedColorScheme === 'dark' ? 'rgba(47, 158, 68, 0.1)' : 'rgba(47, 158, 68, 0.05)',
                                borderColor: 'rgba(47, 158, 68, 0.2)',
                                fontSize: '13px',
                                fontWeight: 600,
                                padding: '10px 14px',
                              };
                            case 3: 
                              return {
                                icon: '🔸',
                                color: '#f76707',
                                bgColor: computedColorScheme === 'dark' ? 'rgba(247, 103, 7, 0.1)' : 'rgba(247, 103, 7, 0.05)',
                                borderColor: 'rgba(247, 103, 7, 0.2)',
                                fontSize: '12px',
                                fontWeight: 500,
                                padding: '8px 12px',
                              };
                            default: 
                              return {
                                icon: '▪',
                                color: '#7048e8',
                                bgColor: computedColorScheme === 'dark' ? 'rgba(112, 72, 232, 0.1)' : 'rgba(112, 72, 232, 0.05)',
                                borderColor: 'rgba(112, 72, 232, 0.2)',
                                fontSize: '11px',
                                fontWeight: 500,
                                padding: '6px 10px',
                              };
                          }
                        };
                        
                        const config = getHeadingConfig();
                        const indentation = (level - 1) * 16;

                        return (
                          <Box
                            key={id}
                            style={{ 
                              marginLeft: indentation,
                              maxWidth: `calc(100% - ${indentation}px)`,
                            }}
                          >
                            <Paper
                              p={0}
                              style={{
                                cursor: 'pointer',
                                borderRadius: '8px',
                                transition: 'all 0.2s ease',
                                backgroundColor: config.bgColor,
                                border: `1px solid ${config.borderColor}`,
                                overflow: 'hidden',
                              }}
                              styles={{
                                root: {
                                  '&:hover': {
                                    transform: 'translateY(-3px)',
                                    boxShadow: `0 4px 12px ${config.borderColor}`,
                                    backgroundColor: config.bgColor,
                                  },
                                },
                              }}
                              onClick={() => {
                                try {
                                  // Enhanced scroll dengan highlight
                                  const blockElement = document.querySelector(`[data-id="${id}"]`) as HTMLElement;
                                  if (blockElement) {
                                    blockElement.scrollIntoView({ 
                                      behavior: 'smooth', 
                                      block: 'center' 
                                    });
                                    
                                    // Temporary highlight effect
                                    blockElement.style.background = 'rgba(59, 130, 246, 0.15)';
                                    blockElement.style.borderLeft = '4px solid #3b82f6';
                                    blockElement.style.borderRadius = '0 8px 8px 0';
                                    blockElement.style.transition = 'all 0.3s ease';
                                    
                                    setTimeout(() => {
                                      blockElement.style.background = '';
                                      blockElement.style.borderLeft = '';
                                      blockElement.style.borderRadius = '';
                                    }, 2500);
                                  }
                                } catch (error) {
                                  console.error('Error scrolling to heading:', error);
                                }
                              }}
                            >
                              <Box style={{ padding: config.padding }}>
                                <Group gap="sm" align="center" wrap="nowrap">
                                  <Text size="sm" style={{ flexShrink: 0 }}>
                                    {config.icon}
                                  </Text>
                                  
                                  <Box style={{ flex: 1, minWidth: 0 }}>
                                    <Text
                                      size={config.fontSize}
                                      fw={config.fontWeight}
                                      style={{
                                        color: config.color,
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        lineHeight: 1.3,
                                      }}
                                      title={text}
                                    >
                                      {text}
                                    </Text>
                                  </Box>
                                  
                                  <Badge 
                                    size="xs" 
                                    color={config.color.replace('#', '')}
                                    variant="light"
                                    style={{ 
                                      flexShrink: 0,
                                      fontSize: '10px',
                                      fontWeight: 600,
                                    }}
                                  >
                                    H{level}
                                  </Badge>
                                </Group>
                              </Box>
                            </Paper>
                          </Box>
                        );
                      })
                    )}
                  </Stack>
                </ScrollArea>
              </Box>

{/* <Text size="xs" fw={600} c="dimmed" mb="sm" ml="sm">
                Daftar Artikel
              </Text>

              <TextInput
                value={fileName}
                onChange={(e) => setFileName(e.currentTarget.value)}
                variant="unstyled"
                styles={{
                  input: {
                    fontWeight: 600,
                    fontSize: '17px',
                    padding: '6px 12px',
                    borderRadius: '20px',
                    backgroundColor: computedColorScheme === 'dark' ? '#007BFF' : '#007BFF',
                    marginBottom: '12px',
                    color: 'white',
                  },
                }}
              />

              {/* En              hanced Daftar heading dengan navigation dan level */}
              {/* <Stack ml="sm" gap={8}>
                {headings.length === 0 ? (
                  <Box ta="center" py="md">
                    <Text size="xs" c="dimmed" mb="xs">
                      Outline artikel akan muncul di sini
                    </Text>
                    <Text size="xs" c="dimmed">
                      Gunakan AI untuk membuat konten dengan heading
                    </Text>
                  </Box>
                ) : (
                  headings.map(({ id, text, level }) => {
                    // Get icon berdasarkan level
                    const getHeadingIcon = () => {
                      switch(level) {
                        case 1: return '📝';
                        case 2: return '📌';
                        case 3: return '🔸';
                        case 4: return '▪️';
                        default: return '•';
                      }
                    };
                    
                    // Get indentation berdasarkan level
                    const getIndentation = () => {
                      return (level - 1) * 12;
                    };
                    
                    // Get color berdasarkan level
                    const getTextColor = () => {
                      switch(level) {
                        case 1: return '#1971c2';
                        case 2: return '#2f9e44';
                        case 3: return '#f76707';
                        case 4: return '#7048e8';
                        default: return '#495057';
                      }
                    };

                    return (
                      <Group
                        key={id}
                        gap="xs"
                        p="xs"
                        style={{ 
                          cursor: 'pointer',
                          marginLeft: getIndentation(),
                          borderRadius: 6,
                          transition: 'all 0.2s ease',
                          border: '1px solid transparent',
                          maxWidth: "100%", // ✅ cegah Group memaksa melebar
                          overflow: "hidden",
                        }}
                        className="hover:bg-gray-50 dark:hover:bg-gray-800 hover:border-blue-200"
                        onClick={() => {
                          // Enhanced scroll function
                          try {
                            // Method 1: Cari berdasarkan block ID
                            const blockElement = document.querySelector(`[data-id="${id}"]`) as HTMLElement;
                            if (blockElement) {
                              blockElement.scrollIntoView({ 
                                behavior: 'smooth', 
                                block: 'center' 
                              });
                              
                              // Highlight sementara
                              blockElement.style.background = 'rgba(59, 130, 246, 0.1)';
                              blockElement.style.borderLeft = '4px solid #3b82f6';
                              blockElement.style.borderRadius = '0 8px 8px 0';
                              setTimeout(() => {
                                blockElement.style.background = '';
                                blockElement.style.borderLeft = '';
                                blockElement.style.borderRadius = '';
                              }, 2000);
                              return;
                            }
                            
                            // Method 2: Fallback ke method lama
                            const element = document.getElementById(id) as HTMLElement;
                            if (element) {
                              element.scrollIntoView({ 
                                behavior: 'smooth', 
                                block: 'start' 
                              });
                            }
                          } catch (error) {
                            console.error('Error scrolling to heading:', error);
                          }
                        }}
                      >
                        <Text size="xs" style={{ minWidth: 16 }}>
                          {getHeadingIcon()}
                        </Text>
                        <Text
                          size="sm"
                          fw={level <= 2 ? 600 : 500}
                          style={{
                            color: getTextColor(),
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '130px', // ⬅️ Batasi panjang maksimal heading
                            display: 'inline-block',
                            lineHeight: '1.2',
                          }}
                          title={text}
                        >
                          {text}
                        </Text>
                        <Text size="xs" c="dimmed">
                          H{level}
                        </Text>
                      </Group>
                    );
                  })
                )}
              </Stack> */} 
            </Box>

            {isSmallScreen ? (
              // Mobile: one screen at a time (Outline / Tulis / Panel), picked
              // from the bottom bar. Panels are hidden, never unmounted, so the
              // editor, its collab room and the voice assistant stay alive.
              <Box style={{ flex: 1, minHeight: 0, width: '100%', display: mobileView === 'outline' ? 'none' : 'flex', flexDirection: 'column' }}>
                  <Box
                    className="writer-mobile-pane"
                    style={{
                    display: mobileView === 'tulis' ? 'flex' : 'none',
                    flexDirection: 'column',
                    flex: 1,
                    minHeight: 0,
                    width: '100%',
                    boxSizing: 'border-box',
                  }}>
                    {/* Panel Tengah */}
                    <Box
                      style={{
                        width: '100%',
                        border: `1px solid ${computedColorScheme === 'dark' ? '#3a3a3a' : '#e3e6ea'}`,
                        borderRadius: '12px',
                        backgroundColor: computedColorScheme === 'dark' ? '#1f1f22' : '#ffffff',
                        padding: 8,
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        minHeight: 0,
                        minWidth: 0,
                        boxSizing: "border-box",
                      }}
                    >
                      
                      <Box style={{ flex: 1, overflow: "hidden", position: "relative" }}>
                        {/* BlockNote Editor Component dengan AI Indonesia */}
                          <PlateEditorComponent
                            ref={editorRef}
                            onContentChange={handleContentChange}
                            style={{
                              flex: 1,
                              overflow: 'hidden',
                              display: 'flex',
                              flexDirection: 'column',
                            }}
                            mcpContext={mcpContext}
                            writerSession={writerSession}
                            projectId={projectId}
                            isFromBrainstorming={isFromBrainstorming}
                            nodesData={article}
                            collaboration={collaborationConfig}
                            onReferenceCommand={handleReferenceVoiceCommand}
                          />


                          {/* AI Detection Indicators Overlay */}
                          {showAIIndicators && aiCheckResult && !isScanning && (
                            <Box
                              style={{
                                position: "absolute",
                                top: 10,
                                right: 10,
                                zIndex: 9999, // Tingkatkan z-index agar di atas slash menu
                                pointerEvents: "auto",
                              }}
                            >
                              <Badge
                                variant="filled"
                                color={aiCheckResult.percentage > 80 ? "red" : aiCheckResult.percentage > 50 ? "orange" : "yellow"}
                                size="lg"
                                style={{
                                  boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
                                  cursor: "pointer",
                                  border: "2px solid white",
                                  fontSize: "12px",
                                  minWidth: "80px",
                                }}
                                onClick={() => openAIResultModal()}
                              >
                                <Group gap={4}>
                                  <IconRobot size={14} />
                                  <Text size="xs" fw={600}>
                                    AI: {aiCheckResult.percentage}%
                                  </Text>
                                </Group>
                              </Badge>
                              <Group justify="center" gap={4} mt={4}>
                                <Text 
                                  size="xs" 
                                  c="dimmed" 
                                  style={{
                                    background: computedColorScheme === 'dark' ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.9)',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    fontSize: '10px'
                                  }}
                                >
                                  Indikator aktif
                                </Text>
                                <ActionIcon
                                  size="xs"
                                  variant="subtle"
                                  color="gray"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowAIIndicators(false);
                                  }}
                                  title="Sembunyikan indikator AI"
                                >
                                  <IconX size={10} />
                                </ActionIcon>
                              </Group>
                            </Box>
                          )}
                          
                          {/* Alternative AI Indicator (Bottom Right) - Backup jika yang atas tertutup */}
                          {showAIIndicators && aiCheckResult && !isScanning && (
                            <Box
                              style={{
                                position: "absolute",
                                bottom: 20,
                                right: 20,
                                zIndex: 9999,
                                pointerEvents: "auto",
                              }}
                            >
                              <Badge
                                variant="light"
                                color={aiCheckResult.percentage > 80 ? "red" : aiCheckResult.percentage > 50 ? "orange" : "yellow"}
                                size="sm"
                                style={{
                                  cursor: "pointer",
                                  opacity: 0.8,
                                }}
                                onClick={() => openAIResultModal()}
                                title={`AI Detection: ${aiCheckResult.percentage}% - Klik untuk detail`}
                              >
                                <Group gap={2}>
                                  <Text size="xs">🤖 {aiCheckResult.percentage}%</Text>
                                </Group>
                              </Badge>
                            </Box>
                          )}
                          
                          {isScanning && (
                            /* Scanning Overlay */
                            <Box
                              style={{
                                position: "absolute",
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                background: "rgba(0, 123, 255, 0.05)",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "center",
                                alignItems: "center",
                                zIndex: 1000,
                                backdropFilter: "blur(2px)",
                              }}
                            >
                              <Stack align="center" gap="xl">
                                <Box
                                  style={{
                                    background: "linear-gradient(135deg, #007BFF, #0056b3)",
                                    borderRadius: "50%",
                                    padding: "30px",
                                    boxShadow: "0 8px 32px rgba(0, 123, 255, 0.3)",
                                    animation: "pulse 2s infinite",
                                  }}
                                >
                                  <IconScan size={48} color="white" />
                                </Box>

                                <Stack align="center" gap="md">
                                  <Title order={3} c="blue" ta="center">
                                    Deteksi AI Sedang Berjalan
                                  </Title>

                                  <Text size="lg" c="dimmed" ta="center">
                                    {scanningText}
                                  </Text>

                                  <Progress
                                    value={scanningProgress}
                                    size="lg"
                                    radius="xl"
                                    style={{ width: "300px" }}
                                    color="blue"
                                    striped
                                    animated
                                  />

                                  <Text size="sm" c="dimmed" ta="center">
                                    {scanningProgress}% Complete
                                  </Text>
                                </Stack>

                                <Group gap="xs" align="center">
                                  <IconRobot size={16} color="#007BFF" />
                                  <Text size="xs" c="dimmed">
                                    Didukung oleh Deteksi AI GPTZero
                                  </Text>
                                </Group>
                              </Stack>
                            </Box>
                          )}
                      </Box>

                      {/* Action Buttons (mobile: one row of three) */}
                      <Group className="writer-mobile-actions" justify="flex-end" mt={6} gap={6} wrap="nowrap">
                        <Button
                          variant="outline"
                          color="blue"
                          leftSection={
                            isScanning ? (
                              <Loader size={18} color="white" />
                            ) : (
                              <IconFileText size={18} />
                            )
                          }
                          radius="md"
                          size="sm"
                          px={8}
                          onClick={handleSaveDraft}
                          style={{
                            transition: 'all 0.2s ease',
                          }}
                          styles={{ root: { '&:hover': { transform: 'translateY(-3px)' } } }}
                          disabled={isScanning || loading}
                          loading={loading}
                        >
                          {loading ? 'Menyimpan…' : 'Versi'}
                        </Button>

                        <Button
                          variant="light"
                          color="grape"
                          leftSection={<IconUsers size={18} />}
                          radius="md"
                          size="sm"
                          disabled={!writerSession?.id}
                          onClick={() => setShareModalOpened(true)}
                          style={{ transition: 'all 0.2s ease' }}
                          styles={{ root: { '&:hover': { transform: 'translateY(-3px)' } } }}
                        >
                          Kolab
                        </Button>

                        <Button
                          variant="gradient"
                          gradient={{ from: 'blue', to: 'cyan', deg: 45 }}
                          leftSection={
                            isScanning ? (
                              <Loader size={18} color="white" />
                            ) : (
                              <IconUpload size={18} />
                            )
                          }
                          radius="md"
                          size="sm"
                          px={8}
                          onClick={handleFinalSave}
                          style={{
                            transition: 'all 0.2s ease',
                          }}
                          styles={{ root: { '&:hover': { transform: 'translateY(-3px)' } } }}
                          disabled={isScanning}
                        >
                          {isScanning ? "Cek AI…" : "Final"}
                        </Button>
                      </Group>
                    </Box>
                  </Box>
                  <Box
                    className="writer-mobile-pane"
                    style={{
                    display: mobileView === 'panel' ? 'flex' : 'none',
                    flexDirection: 'column',
                    flex: 1,
                    minHeight: 0,
                    width: '100%',
                    boxSizing: 'border-box',
                  }}>
                    {/* Panel Kanan */}
                    <Box
                      style={{
                        width: "100%",
                        border: `1px solid ${computedColorScheme === 'dark' ? '#3a3a3a' : '#e3e6ea'}`,
                        borderRadius: "12px",
                        backgroundColor: computedColorScheme === "dark" ? "#1f1f22" : "#ffffff",
                        padding: "12px",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "flex-start",
                        flex: 1,
                        minHeight: 0,
                        overflow: "auto",
                        boxShadow: "0 2px 6px rgba(0,0,0,0.05)",
                        boxSizing: "border-box",
                        flexShrink: 0,
                      }}
                    >
                      <Box
                        style={{
                          display: 'flex',
                          justifyContent: 'center',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: isTablet ? '6px' : '10px',
                          marginBottom: '16px',
                          padding: '8px 10px',
                          borderRadius: '20px',
                          backgroundColor: computedColorScheme === "dark" ? "rgba(0, 123, 255, 0.08)" : "rgba(0, 123, 255, 0.15)",
                          marginInline: 0,
                          boxShadow: '0 4px 12px rgba(0, 123, 255, 0.15)',
                          backdropFilter: 'blur(12px)',
                          WebkitBackdropFilter: 'blur(12px)',
                        }}
                      >
                        {[
                          // { icon: <IconHighlight size={20} />, value: "knowledge" },
                          { icon: <IconGraph size={isTablet ? 18 : 22} />, value: "chat", label: "Referensi Pustaka", color: "blue" },
                          { icon: <IconList size={isTablet ? 18 : 22} />, value: "bibliography", label: "Daftar Pustaka", color: "teal" },
                          { icon: <IconHistory size={isTablet ? 18 : 22} />, value: "history", label: "Riwayat", color: "grape" },
                          { icon: <IconHighlight size={isTablet ? 18 : 22} />, value: "annotation", label: "Catatan", color: "yellow" },
                          { icon: <IconEdit size={isTablet ? 18 : 22} />, value: "draft", label: "Tulis Draft Artikel", color: "blue" },
                          { icon: <IconActivity size={isTablet ? 18 : 22} />, value: "activity", label: "Log Aktivitas", special: true },
                        ].map((item) => {
                          const active = item.value !== "activity" && activeTab === item.value;
                          return (
                          <Tooltip
                            key={item.value}
                            label={item.label}
                            withArrow
                            position="bottom"
                            color="#007BFF"
                            transitionProps={{ transition: 'pop', duration: 200 }}
                            arrowOffset={8}
                            offset={6}
                          >
                            <ActionIcon
                              // key={item.value}
                              onClick={() => {
                                if (item.value === "activity") {
                                  openActivityLog();
                                } else {
                                  setActiveTab(item.value);
                                }
                              }}
                              radius="xl"
                              size={isTablet ? "md" : "lg"}
                              variant={
                                item.value === "activity"
                                  ? "gradient"
                                  : active
                                    ? "filled"
                                    : "light"
                              }
                              color={item.value === "activity" ? "orange" : item.color}
                              gradient={item.value === "activity" ? { from: 'orange', to: 'red' } : undefined}
                              styles={{
                                root: {
                                  transition: 'all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
                                  animation: active ? 'tab-active-glow 1.6s ease-in-out infinite' : undefined,
                                  transform: active ? 'scale(1.16)' : 'scale(1)',
                                  '&:hover': {
                                    transform: 'scale(1.22)',
                                  },
                                },
                              }}
                            >
                              {item.icon}
                            </ActionIcon>
                          </Tooltip>
                          );
                        })}
                      </Box>

                      <div
                        style={{
                          width: "100%",
                          height: "1px",
                          backgroundColor: "#ccc",
                          marginBottom: "12px",
                        }}
                      />
                      {/* offsetScrollbars: keep the scrollbar beside the content
                          instead of on top of it (it used to cover the "+" button) */}
                      <ScrollArea style={{ flex: 1 }} offsetScrollbars="y">
                        {activeTab === "annotation" && (
                          <Box style={{ flex: 1, overflow: 'auto' }}>
                            <AnnotationPanel sessionId={sessionIdN} />
                          </Box>
                        )}
                        {activeTab === "draft" && (
                          <>
                            {/* Header dengan info draft */}
                            <Group align="center" justify="space-between" mb="md">
                              <Group align="center" gap="sm">
                                <Box
                                  style={{
                                    borderRadius: "12px",
                                    backgroundColor: "#007BFF",
                                    padding: "8px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  <IconEdit size={18} color="#fff" />
                                </Box>
                                <div>
                                  <Title
                                    order={4}
                                    size="sm"
                                    style={{
                                      color: "#007BFF",
                                      fontWeight: 600,
                                    }}
                                  >
                                    Tulis Draft Artikel
                                  </Title>
                                  <Text size="xs" c="dimmed" mt={-4}>
                                    Buat draft artikel berdasarkan referensi
                                  </Text>
                                </div>
                              </Group>
                            </Group>

                            {/* Area untuk menulis draft */}
                            <Box
                              p="lg"
                              style={{
                                // height: '600px',
                                border: `1px solid ${computedColorScheme === 'dark' ? '#2C2E33' : '#e9ecef'}`,
                                borderRadius: '8px',
                                // padding: '16px',
                                backgroundColor: computedColorScheme === 'dark' ? '#1A1B1E' : '#f8f9fa'
                              }}
                            >
                              <Stack gap="md">
                                <TextInput
                                  placeholder="Judul artikel..."
                                  size="md"
                                  value={draftTitle}
                                  onChange={(e) => handleDraftTitleChange(e.target.value)}
                                  styles={{
                                    input: {
                                      fontSize: '18px',
                                      fontWeight: 600,
                                      border: 'none',
                                      backgroundColor: 'transparent'
                                    }
                                  }}
                                />
                                
                                <Box mt="md">
                                  <Group gap="xs" align="flex-start">
                                    <IconBulb size={16} color="orange" />
                                    <Text size="sm" c="dimmed">Tips: Gunakan referensi dari tab "Referensi Pustaka" dan sitasi dari "Daftar Pustaka" untuk memperkuat artikel Anda.</Text>
                                  </Group>
                                </Box>

                                {/* AI MAGIC BUTTONS! */}
                                <Alert
                                  icon={<IconSparkles size={16} />}
                                  color="blue"
                                  variant="light"
                                  mb="md"
                                  mt="lg"
                                >
                                  <Text size="sm" fw={600} c="blue">AI Magic Buttons:</Text>
                                </Alert>
                                
                                <Group gap="sm" mb="md">
                                  <Button 
                                    leftSection={<IconSparkles size={16} />} 
                                    variant="gradient"
                                    gradient={{ from: 'blue', to: 'cyan' }}
                                    size="sm"
                                    onClick={() => {
                                      if (!draftTitle.trim()) {
                                        notifications.show({
                                          title: "⚠️ Judul artikel required",
                                          message: "Silakan masukkan judul artikel terlebih dahulu untuk mulai generate draft",
                                          color: "orange",
                                          icon: <IconAlertCircle size={20} />,
                                          autoClose: 4000,
                                          withBorder: true,
                                        });
                                        return;
                                      }
                                      
                                      // Show elegant AI generation notification
                                      notifications.show({
                                        id: 'ai-generate',
                                        title: "🚀 AI Magic Started!",
                                        message: `Sedang membuat draft artikel "${draftTitle}" dengan kecerdasan artificial...`,
                                        color: "blue",
                                        icon: <IconSparkles size={20} />,
                                        loading: true,
                                        autoClose: false,
                                        withBorder: true,
                                      });

                                      // Simulate AI generation process
                                      setTimeout(() => {
                                        notifications.update({
                                          id: 'ai-generate',
                                          title: "✨ Draft berhasil dibuat!",
                                          message: `Draft artikel "${draftTitle}" telah selesai dan siap untuk diedit lebih lanjut`,
                                          color: "green",
                                          icon: <IconCircleCheck size={20} />,
                                          loading: false,
                                          autoClose: 5000,
                                          withBorder: true,
                                        });

                                        // Add generated content to draft area
                                        const generatedContent = `# ${draftTitle}

## Pendahuluan

Artikel ini membahas tentang ${draftTitle.toLowerCase()} dengan pendekatan yang komprehensif dan mudah dipahami.

## Poin Utama

### 1. Konsep Dasar
Pembahasan fundamental mengenai topik ini mencakup aspek-aspek penting yang perlu dipahami.

### 2. Implementasi Praktis
Langkah-langkah praktis yang dapat diterapkan dalam konteks nyata.

### 3. Best Practices
Rekomendasi dan praktik terbaik berdasarkan pengalaman dan penelitian.

## Kesimpulan

Ringkasan dari pembahasan ${draftTitle.toLowerCase()} beserta rekomendasi untuk langkah selanjutnya.

---
*Draft ini dibuat dengan bantuan AI Magic dan siap untuk dikembangkan lebih lanjut.*`;

                                        // Insert content into draft area
                                        setDraftContent(generatedContent);
                                        
                                        // Log to activity
                                        addActivity(
                                          'save',
                                          'AI Draft Generated',
                                          `Draft artikel "${draftTitle}" berhasil dibuat dengan AI`,
                                          undefined,
                                          'success'
                                        );
                                      }, 3000);
                                    }}
                                  >
                                    Generate dengan AI
                                  </Button>
                                  <Button 
                                    leftSection={<IconFileText size={16} />} 
                                    variant="light"
                                    color="green"
                                    size="sm"
                                    onClick={() => {
                                      notifications.show({
                                        title: "📝 Template AI Coming Soon",
                                        message: "Fitur pemilihan template AI sedang dalam pengembangan dan akan segera tersedia!",
                                        color: "green",
                                        icon: <IconFileText size={20} />,
                                        autoClose: 4000,
                                        withBorder: true,
                                      });
                                    }}
                                  >
                                    Pilih Template AI
                                  </Button>
                                  <Button 
                                    leftSection={<IconBrain size={16} />} 
                                    variant="light"
                                    color="purple"
                                    size="sm"
                                    onClick={() => {
                                      if (!draftTitle.trim()) {
                                        notifications.show({
                                          title: "⚠️ Judul artikel required",
                                          message: "Masukkan judul artikel untuk mulai auto-draft berdasarkan referensi",
                                          color: "orange",
                                          icon: <IconAlertCircle size={20} />,
                                          autoClose: 4000,
                                          withBorder: true,
                                        });
                                        return;
                                      }

                                      notifications.show({
                                        id: 'auto-draft',
                                        title: "🧠✨ Auto-Draft Magic!",
                                        message: `Menganalisis referensi pustaka dan membuat draft "${draftTitle}" berdasarkan sumber yang tersedia...`,
                                        color: "purple",
                                        icon: <IconBrain size={20} />,
                                        loading: true,
                                        autoClose: false,
                                        withBorder: true,
                                      });

                                      setTimeout(() => {
                                        notifications.update({
                                          id: 'auto-draft',
                                          title: "📚 Draft berhasil dibuat dari referensi!",
                                          message: `Draft artikel "${draftTitle}" telah dibuat berdasarkan analisis referensi pustaka`,
                                          color: "green",
                                          icon: <IconCircleCheck size={20} />,
                                          loading: false,
                                          autoClose: 5000,
                                          withBorder: true,
                                        });

                                        // Log to activity
                                        addActivity(
                                          'transform',
                                          'Auto-Draft dari Referensi',
                                          `Draft "${draftTitle}" dibuat berdasarkan referensi pustaka`,
                                          undefined,
                                          'success'
                                        );
                                      }, 4000);
                                    }}
                                  >
                                    Auto-Draft dari Referensi
                                  </Button>
                                </Group>

                                <Divider label="Tools Manual" labelPosition="center" mb="md" />

                                <Group gap="md">
                                  <Button 
                                    leftSection={<IconPlus size={16} />} 
                                    variant="light"
                                    size="sm"
                                    onClick={addParagraph}
                                  >
                                    Tambah Paragraf
                                  </Button>
                                  <Button 
                                    leftSection={<IconQuote size={16} />} 
                                    variant="light"
                                    color="teal"
                                    size="sm"
                                    onClick={insertQuote}
                                  >
                                    Sisipkan Kutipan
                                  </Button>
                                  <Button 
                                    leftSection={<IconList size={16} />} 
                                    variant="light"
                                    color="grape"
                                    size="sm"
                                    onClick={addBulletList}
                                  >
                                    Daftar Poin
                                  </Button>
                                </Group>

                              </Stack>
                            </Box>
                          </>
                        )}
                        {activeTab === "chat" && (
                          <>
                            {/* Header + search stay pinned while the list scrolls,
                                so the "+" (upload) is never scrolled away or covered */}
                            <Box
                              style={{
                                position: "sticky",
                                top: 0,
                                zIndex: 5,
                                backgroundColor: computedColorScheme === "dark" ? "#2a2a2a" : "#f9f9f9",
                                paddingTop: 4,
                                paddingRight: 12,
                              }}
                            >
                            {/* Header section dengan informasi */}
                            <Group align="center" justify="space-between" mb="md" wrap="nowrap">
                              <Group align="center" gap="sm">
                                <Paper
                                  style={{
                                    backgroundColor: "#007BFF",
                                    padding: "8px",
                                    borderRadius: "12px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    transition: "all 0.2s ease",
                                  }}
                                  styles={{
                                    root: {
                                      "&:hover": { transform: "scale(1.08) rotate(-3deg)" },
                                    },
                                  }}
                                >
                                  <IconList size={18} color="#fff" />
                                </Paper>
                                <Box>
                                  <Title
                                    order={4}
                                    style={{
                                      margin: 0,
                                      color: "#007BFF",
                                      fontWeight: 700,
                                    }}
                                  >
                                    Referensi Pustaka ({article.length})
                                  </Title>
                                  <Text size="xs" c="dimmed" mt={-4}>
                                    Kelola reference manager
                                  </Text>
                                </Box>
                              </Group>
                              <Tooltip label="Unggah referensi (PDF)" withArrow>
                                <ActionIcon
                                  variant="filled"
                                  color="blue"
                                  radius="md"
                                  size="lg"
                                  aria-label="Unggah referensi"
                                  onClick={() => setReferenceUploadOpen(true)}
                                >
                                  <IconPlus size={18} />
                                </ActionIcon>
                              </Tooltip>
                            </Group>

                            <div
                              style={{
                                width: "100%",
                                height: "1px",
                                backgroundColor: "#ccc",
                                marginBottom: "12px",
                              }}
                            />

                            {/* Search box untuk pencarian artikel */}
                            <Box mb="md">
                              <TextInput
                                placeholder="Cari Artikel"
                                variant="filled"
                                leftSection={<IconSearch size={16} />}
                                value={isClient ? searchQuery : ""}
                                suppressHydrationWarning={true}
                                styles={{
                                  input: {
                                    backgroundColor:
                                      computedColorScheme === "dark"
                                        ? "#2a2a2a"
                                        : "#f8f9fa",
                                    transition: "all 0.2s ease",
                                    "&:focus": {
                                      borderColor: "#007BFF",
                                      boxShadow: "0 0 0 3px rgba(0, 123, 255, 0.15)",
                                    },
                                  },
                                }}
                                onChange={(e) => {
                                  setSearchQuery(e.currentTarget.value);
                                }}
                              />
                              {searchQuery && (
                                <Text size="xs" c="dimmed" mt="xs">
                                  Ditemukan {filteredArticles.length} artikel
                                </Text>
                              )}
                            </Box>
                            </Box>

                            {/* Area daftar artikel dengan scroll */}
                            <ScrollArea
                              style={{
                                flex: 1,
                                minHeight: "400px",
                                overflow: "auto",
                              }}
                            >
                              {filteredArticles.length === 0 ? (
                                <Box ta="center" py="xl">
                                  <Box
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      width: 56,
                                      height: 56,
                                      borderRadius: "50%",
                                      backgroundColor: computedColorScheme === "dark" ? "rgba(0,123,255,0.12)" : "rgba(0,123,255,0.08)",
                                      marginBottom: 12,
                                      animation: "gentle-float 2s ease-in-out infinite",
                                    }}
                                  >
                                    <IconSearch size={24} color="#007BFF" />
                                  </Box>
                                  <Text size="sm" c="dimmed">
                                    {searchQuery
                                      ? "Tidak ditemukan artikel yang sesuai dengan pencarian Anda"
                                      : "Tidak ada sumber yang ditemukan"}
                                  </Text>
                                  {searchQuery && (
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      mt="sm"
                                      onClick={() => setSearchQuery("")}
                                    >
                                      Hapus pencarian
                                    </Button>
                                  )}
                                </Box>
                              ) : (
                                <Stack gap="md">
                                  {filteredArticles.map((item, i) => (
                                    <Paper
                                      key={item.id}
                                      p="md"
                                      style={{
                                        backgroundColor:
                                          computedColorScheme === "dark"
                                            ? "#1a1a1a"
                                            : "#ffffff",
                                        borderRadius: "8px",
                                        border: `1px solid ${
                                          computedColorScheme === "dark"
                                            ? "#333"
                                            : "#e9ecef"
                                        }`,
                                        cursor: "pointer",
                                        transition: "all 0.2s ease",
                                      }}
                                      styles={{
                                        root: {
                                          "&:hover": {
                                            transform: "translateY(-4px)",
                                            boxShadow: computedColorScheme === "dark"
                                              ? "0 6px 16px rgba(0,0,0,0.4)"
                                              : "0 6px 16px rgba(0,0,0,0.08)",
                                            backgroundColor:
                                              computedColorScheme === "dark"
                                                ? "#2a2a2a"
                                                : "#f8f9fa",
                                            borderColor:
                                              computedColorScheme === "dark"
                                                ? "#444"
                                                : "#dee2e6",
                                          },
                                        },
                                      }}
                                      onClick={() => {
                                        // Handle artikel diklik
                                        console.log("Clicked article:", item);
                                      }}
                                    >
                                      {/* Icon artikel dan konten */}
                                      <Group gap="sm" align="flex-start">
                                        {/* Icon dokumen */}
                                        <Box
                                          style={{
                                            width: "20px",
                                            height: "20px",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            flexShrink: 0,
                                            marginTop: "2px",
                                          }}
                                        >
                                          <IconFileText
                                            size={16}
                                            color={
                                              computedColorScheme === "dark"
                                                ? "#888"
                                                : "#6c757d"
                                            }
                                          />
                                        </Box>

                                        {/* Konten artikel */}
                                        <Box style={{ flex: 1, minWidth: 0 }}>
                                          {/* Judul artikel */}
                                          <Title
                                            order={6}
                                            style={{
                                              margin: 0,
                                              lineHeight: 1.4,
                                              fontWeight: 600,
                                              fontSize: "14px",
                                              color:
                                                computedColorScheme === "dark"
                                                  ? "#fff"
                                                  : "#212529",
                                            }}
                                          >
                                            {item.title}
                                          </Title>

                                          {/* Deskripsi/background artikel */}
                                          {item.att_background && (
                                            <Text
                                              size="xs"
                                              c="dimmed"
                                              mt={4}
                                              style={{
                                                lineHeight: 1.4,
                                                fontSize: "12px",
                                                overflow: "hidden",
                                                display: "-webkit-box",
                                                WebkitLineClamp: 2,
                                                WebkitBoxOrient: "vertical",
                                              }}
                                            >
                                              {item.att_background}
                                            </Text>
                                          )}

                                          {/* Metadata artikel */}
                                          <Text
                                            size="xs"
                                            c="dimmed"
                                            mt={2}
                                            style={{
                                              lineHeight: 1.3,
                                              fontSize: "12px",
                                            }}
                                          >
                                            ID: {item.id}
                                          </Text>
                                        </Box>

                                        {/* Icon star/favorite */}
                                        <ActionIcon
                                          variant="subtle"
                                          size="sm"
                                          color="yellow"
                                          style={{ flexShrink: 0 }}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            console.log("Star article:", item);
                                          }}
                                        >
                                          <IconStar size={16} />
                                        </ActionIcon>
                                      </Group>

                                      {/* Tombol aksi artikel */}
                                      <Group gap="md" mt="sm">
                                        {/* Tombol cite - tambah ke bibliography */}
                                        <Button
                                          variant="subtle"
                                          color="blue"
                                          size="compact-sm"
                                          leftSection={<IconPlus size={14} />}
                                          style={{ padding: 0, height: "auto" }}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            addArticleToBibliography(item);
                                          }}
                                        >
                                          Cite
                                        </Button>

                                        {/* Tombol view - buka URL artikel */}
                                        <Button
                                          variant="subtle"
                                          color="gray"
                                          size="compact-sm"
                                          leftSection={<IconExternalLink size={14} />}
                                          style={{ padding: 0, height: "auto" }}
                                          disabled={!item.att_url}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (item.att_url) {
                                            // Cek apakah URL adalah PDF
                                              const isPDF = item.att_url.toLowerCase().includes('.pdf') || item.att_url.includes('pdf');
                                    
                                            if (isPDF) {
                                              // Jika PDF, buka di modal
                                              handlePdfOpen(item.att_url);
                                            } else {
                                              // Jika bukan PDF, buka di tab baru
                                              window.open(item.att_url, "_blank");
                                    }
                                  }
                                }}
                                        >
                                          View
                                        </Button>
                                        {lacksPdf(item) && (
                                          <Button
                                            variant="subtle"
                                            color="teal"
                                            size="compact-sm"
                                            leftSection={<IconUpload size={14} />}
                                            style={{ padding: 0, height: "auto" }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setAttachPdfTo(item);
                                            }}
                                          >
                                            Lampirkan PDF
                                          </Button>
                                        )}
                                        {needsAiAnalysis(item) && (
                                          <Button
                                            variant="subtle"
                                            color="violet"
                                            size="compact-sm"
                                            leftSection={<IconSparkles size={14} />}
                                            style={{ padding: 0, height: "auto" }}
                                            loading={analyzingArticleId === item.article?.id}
                                            disabled={!!analyzingArticleId && analyzingArticleId !== item.article?.id}
                                            title="Ringkasan AI belum dibuat untuk PDF ini — klik untuk menganalisis ulang"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              void reanalyzeReference(item);
                                            }}
                                          >
                                            Analisis AI
                                          </Button>
                                        )}
                                        {item.article && (
                                          <Button
                                            variant="subtle"
                                            color="gray"
                                            size="compact-sm"
                                            leftSection={<IconEdit size={14} />}
                                            style={{ padding: 0, height: "auto" }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openEditRef(item);
                                            }}
                                          >
                                            Edit
                                          </Button>
                                        )}

                                        {/* Tombol AI chat - analisis dengan AI
                                        <Button
                                          variant="subtle"
                                          color="gray"
                                          size="compact-sm"
                                          leftSection={<IconMessageCircle size={14} />}
                                          style={{ padding: 0, height: "auto" }}
                                          onClick={async (e) => {
                                            e.stopPropagation();
                                            const prompt = `Analyze this article: ${item.title} - ${item.att_background}`;
                                            alert(
                                              `AI Analysis feature will be available soon.`
                                            );
                                          }}
                                        >
                                          AI Chat
                                        </Button> */}
                                      </Group>
                                    </Paper>
                                  ))}
                                </Stack>
                              )}
                            </ScrollArea>
                          </>
                        )}
                        {activeTab === "bibliography" && (
                          <>
                            {/* Header dengan info jumlah bibliography */}
                            <Group align="center" justify="space-between" mb="md">
                              <Group align="center" gap="sm">
                                <Box
                                  style={{
                                    backgroundColor: "#007BFF",
                                    padding: "8px",
                                    borderRadius: "12px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  <IconList size={18} color="#fff" />
                                </Box>
                                <Box>
                                  <Title
                                    order={4}
                                    style={{
                                      margin: 0,
                                      color: "#007BFF",
                                      fontWeight: 700,
                                    }}
                                  >
                                    Daftar Pustaka ({bibliographyList.length})
                                  </Title>
                                  <Text size="xs" c="dimmed" mt={-4}>
                                    Kelola sitasi Anda
                                  </Text>
                                </Box>
                              </Group>
                            </Group>

                            {/* Area daftar bibliography dengan scroll */}
                            <ScrollArea
                              style={{
                                flex: 1,
                                border: "1px solid #ccc",
                                borderRadius: "8px",
                                padding: "8px",
                                backgroundColor:
                                  computedColorScheme === "dark" ? "#1e1e1e" : "#fff",
                                minHeight: "200px",
                                maxHeight: "350px",
                                overflow: "auto",
                              }}
                            >
                              {bibliographyList.length === 0 ? (
                                <Text size="xs" c="dimmed" ta="center" mt="xl">
                                  Belum ada daftar pustaka. Gunakan tombol "Cite" pada
                                  artikel referensi untuk menambah.
                                </Text>
                              ) : (
                                <Stack gap="xs">
                                  {bibliographyList
                                    .sort((a, b) => a.number - b.number)
                                    .map((bibliography) => (
                                      <Paper
                                        key={bibliography.id}
                                        p="sm"
                                        withBorder
                                        style={{
                                          backgroundColor:
                                            computedColorScheme === "dark"
                                              ? "#2a2a2a"
                                              : "#fff",
                                          cursor: "pointer",
                                          borderLeft: "4px solid #007BFF",
                                          transition: "all 0.2s ease",
                                        }}
                                        onClick={() => insertCitation(bibliography)}
                                      >
                                        <Group
                                          justify="space-between"
                                          align="flex-start"
                                        >
                                          <Box style={{ flex: 1 }}>
                                            {/* Badge nomor dan tipe */}
                                            <Group gap="xs" mb="xs">
                                              <Badge
                                                size="sm"
                                                color="blue"
                                                variant="filled"
                                                style={{ borderRadius: "4px" }}
                                              >
                                                [{bibliography.number}]
                                              </Badge>
                                              <Badge
                                                size="xs"
                                                color="gray"
                                                variant="light"
                                              >
                                                {bibliography.journal
                                                  ? "Jurnal"
                                                  : bibliography.publisher
                                                  ? "Buku"
                                                  : "Lainnya"}
                                              </Badge>
                                            </Group>

                                            {/* Informasi penulis */}
                                            <Text
                                              size="sm"
                                              fw={600}
                                              lineClamp={1}
                                              mb="xs"
                                            >
                                              {bibliography.author}
                                            </Text>

                                            {/* Judul dan tahun */}
                                            <Text
                                              size="xs"
                                              c="dimmed"
                                              lineClamp={2}
                                              mb="xs"
                                            >
                                              {bibliography.title} ({bibliography.year})
                                            </Text>

                                            {/* Publisher atau journal */}
                                            {(bibliography.publisher ||
                                              bibliography.journal) && (
                                              <Text size="xs" c="dimmed" lineClamp={1}>
                                                {bibliography.journal ||
                                                  bibliography.publisher}
                                              </Text>
                                            )}
                                          </Box>

                                          {/* Menu aksi untuk setiap bibliography */}
                                          <Menu shadow="md" width={120}>
                                            <Menu.Target>
                                              <ActionIcon
                                                variant="subtle"
                                                color="gray"
                                                size="sm"
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <IconDotsVertical size={14} />
                                              </ActionIcon>
                                            </Menu.Target>
                                            <Menu.Dropdown>
                                              {/* Insert nomor sitasi */}
                                              <Menu.Item
                                                leftSection={<IconNumber size={14} />}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  insertCitation(bibliography);
                                                }}
                                              >
                                                Insert [{bibliography.number}]
                                              </Menu.Item>
                                              <Menu.Divider />
                                              {/* Hapus bibliography */}
                                              <Menu.Item
                                                color="red"
                                                leftSection={<IconTrash size={14} />}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleDeleteBibliography(
                                                    bibliography
                                                  );
                                                }}
                                              >
                                                Delete
                                              </Menu.Item>
                                            </Menu.Dropdown>
                                          </Menu>
                                        </Group>
                                      </Paper>
                                    ))}
                                </Stack>
                              )}
                            </ScrollArea>

                            {/* Preview daftar pustaka terformat */}
                            {bibliographyList.length > 0 && (
                              <>
                                <Divider my="md" />
                                <Group justify="space-between" align="center" mb="sm">
                                  <Text size="sm" fw={600} c="#007BFF">
                                    Preview Daftar Pustaka
                                  </Text>
                                  <Group gap={4} wrap="nowrap">
                                  {/* Tombol copy ke clipboard */}
                                  <Tooltip label="Salin bibliografi">
                                    <ActionIcon
                                      variant="subtle"
                                      size="sm"
                                      onClick={() => {
                                        copyBibliography();
                                        notifications.show({ title: "Disalin", message: "Daftar pustaka disalin ke clipboard.", color: "teal" });
                                      }}
                                    >
                                      <IconFileText size={16} />
                                    </ActionIcon>
                                  </Tooltip>
                                  <Tooltip label="Unduh RIS (Zotero / Mendeley / EndNote)">
                                    <Button
                                      variant="light"
                                      color="teal"
                                      size="compact-xs"
                                      leftSection={<IconDownload size={14} />}
                                      onClick={() => downloadRis(bibliographyList, fileName)}
                                    >
                                      RIS
                                    </Button>
                                  </Tooltip>
                                  </Group>
                                </Group>

                                {/* Area preview bibliography terformat */}
                                {/* Autosize: grows with the list up to `mah`, then scrolls (a
                                    plain ScrollArea ignores maxHeight in style and just clips). */}
                                <ScrollArea.Autosize
                                  mah={320}
                                  type="auto"
                                  offsetScrollbars
                                  style={{
                                    border: "1px solid #ddd",
                                    borderRadius: "6px",
                                    padding: "8px",
                                    backgroundColor:
                                      computedColorScheme === "dark"
                                        ? "#1e1e1e"
                                        : "#f8f9fa",
                                  }}
                                >
                                  <Text
                                    size="xs"
                                    style={{
                                      fontFamily: "monospace",
                                      lineHeight: 1.4,
                                      whiteSpace: "pre-wrap",
                                      // Long PDF/DOI links wrap instead of scrolling sideways.
                                      overflowWrap: "anywhere",
                                    }}
                                  >
                                    <ItalicText text={generateFullBibliography()} />
                                  </Text>
                                </ScrollArea.Autosize>
                              </>
                            )}

                            <Text size="xs" c="dimmed" ta="center" mt="sm">
                              Klik item untuk insert [nomor] ke teks
                            </Text>
                          </>
                        )}
                        {activeTab === "history" && (
                          <>
                            {/* Header dengan info jumlah riwayat */}
                            <Group align="center" justify="space-between" mb="md">
                              <Group align="center" gap="sm">
                                <Box
                                  style={{
                                    backgroundColor: "#007BFF",
                                    padding: "8px",
                                    borderRadius: "12px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  <IconHistory size={18} color="#fff" />
                                </Box>
                                <Box>
                                  <Title
                                    order={4}
                                    style={{
                                      margin: 0,
                                      color: "#007BFF",
                                      fontWeight: 700,
                                    }}
                                  >
                                    Riwayat ({history.length})
                                  </Title>
                                  <Text size="xs" c="dimmed" mt={-4}>
                                    Lihat riwayat penyimpanan
                                  </Text>
                                </Box>
                              </Group>
                            </Group>

                            {/* Area daftar riwayat dengan scroll */}
                            <ScrollArea style={{ flex: 1, minHeight: "400px" }}>
                              {history.length === 0 ? (
                                <Text size="xs" c="dimmed" ta="center" py="sm">
                                  Belum ada riwayat. Klik "Simpan Final" untuk membuat
                                  catatan.
                                </Text>
                              ) : (
                                <Stack gap="xs">
                                  {history.map((item) => (
                                    <Paper
                                      key={item.id}
                                      p="xs"
                                      withBorder
                                      style={{
                                        backgroundColor:
                                          computedColorScheme === "dark"
                                            ? "#1e1e1e"
                                            : "#fff",
                                        cursor: item.type === "draft" && item.draftId ? "pointer" : "default",
                                      }}
                                      onClick={() => {
                                        if (item.type === "draft" && item.draftId) {
                                          loadDraftContent(item.draftId);
                                        }
                                      }}
                                    >
                                      <Group justify="space-between" align="flex-start">
                                      <Box style={{ flex: 1 }}>
                                        <Group gap="xs" mb="xs" style={{ maxWidth: '100%', overflow: 'hidden' }}>
                                          <Text
                                            size="xs"
                                            fw={500}
                                            style={{
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              whiteSpace: "nowrap",
                                              maxWidth: "calc(100% - 50px)", // sisakan ruang untuk badge
                                              display: "block",
                                            }}
                                            title={item.title}
                                          >
                                            {item.title}
                                          </Text>
                                          <Badge
                                            size="xs"
                                            color={
                                              item.type === "final" ? "green" : "blue"
                                            }
                                            variant="filled"
                                          >
                                            {item.version}
                                          </Badge>
                                        </Group>

                                        <Text size="xs" c="dimmed" mb="xs">
                                          {item.timestamp.toLocaleDateString()} -{" "}
                                          {item.wordCount} kata
                                        </Text>

                                        {item.assignmentCode && (
                                          <Text size="xs" c="blue">
                                            Kode: {item.assignmentCode}
                                          </Text>
                                        )}
                                      </Box>

                                      {/* Hanya tampilkan badge AI percentage untuk final */}
                                      {item.type === "final" &&
                                        item.aiPercentage !== undefined && (
                                          <Badge
                                            size="sm"
                                            color={
                                              item.aiPercentage <= 10
                                                ? "green"
                                                : item.aiPercentage <= 30
                                                ? "yellow"
                                                : "red"
                                            }
                                            variant="filled"
                                          >
                                            {item.aiPercentage}%
                                          </Badge>
                                        )}
                                    </Group>
                                    </Paper>
                                  ))}
                                </Stack>
                              )}
                            </ScrollArea>
                          </>
                        )}
                      </ScrollArea>
                    </Box>
                  </Box>
              </Box>
            ) : (
              <Split 
                className="split"
                sizes={[70, 30]}
                minSize={[300, 260]}
                maxSize={[Infinity, 400]}
                expandToMin={false}
                gutterSize={10}
                gutterAlign="center"
                snapOffset={30}
                dragInterval={1}
                direction="horizontal"
                cursor="col-resize"
                style={{ display: 'flex', width: '100%',  flexGrow: 1, overflow: 'hidden', minWidth: 0,}}
              >
                {/* Panel Tengah */}
                <Box
                  style={{
                    width: isMobile ? '100%' : 280,
                    border: '1px solid #ccc',
                    borderRadius: '8px',
                    backgroundColor: computedColorScheme === 'dark' ? '#2a2a2a' : '#f9f9f9',
                    padding: rem(16),
                    flexGrow: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'auto',
                    maxHeight: 'calc(100vh - 140px)',
                    height: '100%',
                    minHeight: isMobile ? 200 : 'auto',
                    minWidth: 0,
                    boxSizing: "border-box",
                  }}
                >

                  {/* Toggle untuk switch antara Concept Map dan Editor, plus slot
                      untuk indikator riwayat/autosave dari PlateEditor */}
                  <Group mb="md" justify="space-between" wrap="wrap" gap="sm">
                    <SegmentedControl
                      value={activeCentralView}
                      onChange={setActiveCentralView}
                      radius="md"
                      color="blue"
                      transitionDuration={200}
                      transitionTimingFunction="ease"
                      styles={{
                        root: { transition: 'box-shadow 0.2s ease' },
                        label: { transition: 'transform 0.2s ease' },
                      }}
                      data={[
                        {
                          value: 'conceptMap',
                          label: (
                            <Center style={{ transform: activeCentralView === 'conceptMap' ? 'scale(1.12)' : 'scale(1)', transition: 'transform 0.2s ease' }}>
                              <IconMap2 size={16} />
                              <Box ml="sm">Peta Konsep</Box>
                            </Center>
                          ),
                        },
                        {
                          value: 'editor',
                          label: (
                            <Center style={{ transform: activeCentralView === 'editor' ? 'scale(1.12)' : 'scale(1)', transition: 'transform 0.2s ease' }}>
                              <IconEdit size={16} />
                              <Box ml="sm">Editor Teks</Box>
                            </Center>
                          ),
                        },
                      ]}
                    />
                    <Box ref={setEditorStatusSlot} />
                  </Group>

                  {/* Tampilkan konten berdasarkan state activeCentralView */}
                  {activeCentralView === 'conceptMap' ? (
                    // Tampilan Peta Konsep
                    <Box style={{ flex: 1, minHeight: 0 }}>
                      <ConceptMap
                        onGenerateToEditor={handleGenerateToEditor}
                        initialData={conceptMapData}
                        onDataChange={handleConceptMapDataChange}
                      />
                    </Box>
                  ) : (
                    <>
                      {/* Tampilan Editor yang sudah ada */}
                      <Box style={{ flex: 1, overflow: "hidden", position: "relative",}}>
                    {/* BlockNote Editor Component dengan AI Indonesia */}
                    {isClient ? (
                      <PlateEditorComponent
                        ref={editorRef}
                        onContentChange={handleContentChange}
                        onLogFormula={logFormula}
                        onLogEdit={logEdit}
                        style={{
                          flex: 1,
                          overflow: 'hidden',
                          display: 'flex',
                          flexDirection: 'column',
                        }}
                        mcpContext={mcpContext}
                        writerSession={writerSession}
                        projectId={projectId}
                        isFromBrainstorming={isFromBrainstorming}
                        nodesData={article}
                        collaboration={collaborationConfig}
                        onReferenceCommand={handleReferenceVoiceCommand}
                        statusSlot={editorStatusSlot}
                      />
                    ) : (
                      <Box
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          height: '400px'
                        }}
                      >
                        <Text size="sm" c="dimmed">Loading editor...</Text>
                      </Box>
                    )}


                      {isScanning && (
                        /* Scanning Overlay */
                        <Box
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            background: "rgba(0, 123, 255, 0.05)",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "center",
                            alignItems: "center",
                            zIndex: 1000,
                            backdropFilter: "blur(2px)",
                          }}
                        >
                          <Stack align="center" gap="xl">
                            <Box
                              style={{
                                background: "linear-gradient(135deg, #007BFF, #0056b3)",
                                borderRadius: "50%",
                                padding: "30px",
                                boxShadow: "0 8px 32px rgba(0, 123, 255, 0.3)",
                                animation: "pulse 2s infinite",
                              }}
                            >
                              <IconScan size={48} color="white" />
                            </Box>

                            <Stack align="center" gap="md">
                              <Title order={3} c="blue" ta="center">
                                Deteksi AI Sedang Berjalan
                              </Title>

                              <Text size="lg" c="dimmed" ta="center">
                                {scanningText}
                              </Text>

                              <Progress
                                value={scanningProgress}
                                size="lg"
                                radius="xl"
                                style={{ width: "300px" }}
                                color="blue"
                                striped
                                animated
                              />

                              <Text size="sm" c="dimmed" ta="center">
                                {scanningProgress}% Complete
                              </Text>
                            </Stack>

                            <Group gap="xs" align="center">
                              <IconRobot size={16} color="#007BFF" />
                              <Text size="xs" c="dimmed">
                                Didukung oleh Deteksi AI GPTZero
                              </Text>
                            </Group>
                          </Stack>
                        </Box>
                      )}
                      </Box>

                      {/* Action Buttons - hanya untuk editor mode */}
                      <Group justify="flex-end" mt="sm" gap={isTablet ? "xs" : "md"} wrap="wrap">
                        <Button
                          variant="outline"
                          color="blue"
                          leftSection={
                            isScanning ? (
                              <Loader size={18} color="white" />
                            ) : (
                              <IconFileText size={18} />
                            )
                          }
                          radius="md"
                          size={isTablet ? "sm" : "md"}
                          px={isTablet ? 14 : 24}
                          onClick={handleSaveDraft}
                          style={{
                            transition: 'all 0.2s ease',
                          }}
                          styles={{ root: { '&:hover': { transform: 'translateY(-3px)' } } }}
                          disabled={isScanning || loading}
                          loading={loading}
                        >
                          {loading ? 'Menyimpan...' : 'Simpan Versi'}
                        </Button>

                        <Button
                          variant="light"
                          color="grape"
                          leftSection={<IconUsers size={18} />}
                          radius="md"
                          size={isTablet ? "sm" : "md"}
                          disabled={!writerSession?.id}
                          onClick={() => setShareModalOpened(true)}
                          style={{ transition: 'all 0.2s ease' }}
                          styles={{ root: { '&:hover': { transform: 'translateY(-3px)' } } }}
                        >
                          Kolaborator
                        </Button>

                        <Button
                          variant="gradient"
                          gradient={{ from: 'blue', to: 'cyan', deg: 45 }}
                          leftSection={
                            isScanning ? (
                              <Loader size={18} color="white" />
                            ) : (
                              <IconUpload size={18} />
                            )
                          }
                          radius="md"
                          size={isTablet ? "sm" : "md"}
                          px={isTablet ? 14 : 24}
                          onClick={handleFinalSave}
                          style={{
                            transition: 'all 0.2s ease',
                          }}
                          styles={{ root: { '&:hover': { transform: 'translateY(-3px)' } } }}
                          disabled={isScanning}
                        >
                          {isScanning ? "AI Checker..." : "Simpan Final"}
                        </Button>
                      </Group>
                    </>
                  )}
                </Box>
                {/* Panel Kanan */}
                <Box
                  style={{
                    width: isMobile ? "100%" : isTablet ? 260 : 300,
                    border: "1px solid #ccc",
                    borderRadius: "8px",
                    backgroundColor: computedColorScheme === "dark" ? "#2a2a2a" : "#f9f9f9",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-start",
                    maxHeight: "calc(100vh - 140px)", // samakan tinggi dengan panel tengah
                    height: "100%",              // 🟢 FIX INI
                    minHeight: isMobile ? 200 : 'auto',
                    overflow: "auto",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.05)",
                    boxSizing: "border-box",
                    flexShrink: 0,
                  }}
                >
                  <Box
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: isTablet ? '6px' : '10px',
                      marginBottom: '16px',
                      padding: '8px 10px',
                      borderRadius: '20px',
                      backgroundColor: computedColorScheme === "dark" ? "rgba(0, 123, 255, 0.08)" : "rgba(0, 123, 255, 0.15)",
                      marginInline: 0,
                      boxShadow: '0 4px 12px rgba(0, 123, 255, 0.15)',
                      backdropFilter: 'blur(12px)',
                      WebkitBackdropFilter: 'blur(12px)',
                    }}
                  >
                    {[
                      // { icon: <IconHighlight size={20} />, value: "knowledge" },
                      { icon: <IconGraph size={isTablet ? 18 : 22} />, value: "chat", label: "Referensi Pustaka", color: "blue" },
                      { icon: <IconList size={isTablet ? 18 : 22} />, value: "bibliography", label: "Daftar Pustaka", color: "teal" },
                      { icon: <IconHistory size={isTablet ? 18 : 22} />, value: "history", label: "Riwayat", color: "grape" },
                      { icon: <IconHighlight size={isTablet ? 18 : 22} />, value: "annotation", label: "Catatan", color: "yellow" },
                      { icon: <IconEdit size={isTablet ? 18 : 22} />, value: "draft", label: "Tulis Draft Artikel", color: "blue" },
                      { icon: <IconActivity size={isTablet ? 18 : 22} />, value: "activity", label: "Log Aktivitas", special: true },
                    ].map((item) => {
                      const active = item.value !== "activity" && activeTab === item.value;
                      return (
                      <Tooltip
                        key={item.value}
                        label={item.label}
                        withArrow
                        position="bottom"
                        color="#007BFF"
                        transitionProps={{ transition: 'pop', duration: 200 }}
                        arrowOffset={8}
                        offset={6}
                      >
                        <ActionIcon
                          // key={item.value}
                          onClick={() => {
                            if (item.value === "activity") {
                              openActivityLog();
                            } else {
                              setActiveTab(item.value);
                            }
                          }}
                          radius="xl"
                          size={isTablet ? "md" : "lg"}
                          variant={
                            item.value === "activity"
                              ? "gradient"
                              : active
                                ? "filled"
                                : "light"
                          }
                          color={item.value === "activity" ? "orange" : item.color}
                          gradient={item.value === "activity" ? { from: 'orange', to: 'red' } : undefined}
                          styles={{
                            root: {
                              transition: 'all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
                              animation: active ? 'tab-active-glow 1.6s ease-in-out infinite' : undefined,
                              transform: active ? 'scale(1.16)' : 'scale(1)',
                              '&:hover': {
                                transform: 'scale(1.22)',
                              },
                            },
                          }}
                        >
                          {item.icon}
                        </ActionIcon>
                      </Tooltip>
                      );
                    })}
                  </Box>

                  <div
                    style={{
                      width: "100%",
                      height: "1px",
                      backgroundColor: "#ccc",
                      marginBottom: "12px",
                    }}
                  />
                  {/* offsetScrollbars: keep the scrollbar beside the content
                      instead of on top of it (it used to cover the "+" button) */}
                  <ScrollArea style={{ flex: 1 }} offsetScrollbars="y">
                    {activeTab === "annotation" && (
                      <Box style={{ flex: 1, overflow: 'auto' }}>
                        <AnnotationPanel sessionId={sessionIdN} />
                      </Box>
                    )}
                    {activeTab === "draft" && (
                      <>
                        {/* Header dengan info draft */}
                        <Group align="center" justify="space-between" mb="md">
                          <Group align="center" gap="sm">
                            <Box
                              style={{
                                borderRadius: "12px",
                                backgroundColor: "#007BFF",
                                padding: "8px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <IconEdit size={18} color="#fff" />
                            </Box>
                            <div>
                              <Title
                                order={4}
                                size="sm"
                                style={{
                                  color: "#007BFF",
                                  fontWeight: 600,
                                }}
                              >
                                Tulis Draft Artikel
                              </Title>
                              <Text size="xs" c="dimmed" mt={-4}>
                                Buat draft artikel berdasarkan referensi
                              </Text>
                            </div>
                          </Group>
                        </Group>

                        {/* Area untuk menulis draft */}
                        <ScrollArea
                          style={{
                            height: '600px',
                            border: '1px solid #e9ecef',
                            borderRadius: '8px',
                            padding: '16px',
                            backgroundColor: '#f8f9fa'
                          }}
                        >
                          <Stack gap="md">
                            <TextInput
                              placeholder="Judul artikel..."
                              size="md"
                              styles={{
                                input: {
                                  fontSize: '18px',
                                  fontWeight: 600,
                                  border: 'none',
                                  backgroundColor: 'transparent'
                                }
                              }}
                            />
                            
                            <Box mt="md">
                              <Group gap="xs" align="flex-start">
                                <IconBulb size={16} color="orange" />
                                <Text size="sm" c="dimmed">Tips: Gunakan referensi dari tab "Referensi Pustaka" dan sitasi dari "Daftar Pustaka" untuk memperkuat artikel Anda.</Text>
                              </Group>
                            </Box>

                            {/* AI MAGIC BUTTONS - SECOND INSTANCE */}
                            <Alert
                              icon={<IconSparkles size={16} />}
                              color="blue"
                              variant="light"
                              mb="md"
                              mt="lg"
                            >
                              <Text size="sm" fw={600} c="blue">AI Magic Buttons:</Text>
                            </Alert>
                            
                            {/* VISUAL PROGRESS INDICATOR */}
                            {isGeneratingDraft && (
                              <Box
                                p="md"
                                mb="lg"
                                style={{
                                  border: '1px solid var(--mantine-color-blue-3)',
                                  borderRadius: '8px',
                                  backgroundColor: 'var(--mantine-color-blue-0)'
                                }}
                              >
                                <Group justify="space-between" align="center" mb="md">
                                  <Text fw={600} size="sm" c="blue">
                                    Generating Draft Article...
                                  </Text>
                                  <Text size="sm" fw={700} c="blue">
                                    {draftProgress}%
                                  </Text>
                                </Group>
                                
                                <Progress 
                                  value={draftProgress} 
                                  color="blue" 
                                  size="lg" 
                                  radius="xl"
                                  mb="xs"
                                  striped 
                                  animated
                                />
                                
                                <Text size="xs" c="dimmed" ta="center">
                                  {draftStage}
                                </Text>
                                
                                <Group justify="center" mt="md">
                                  <RingProgress
                                    size={60}
                                    thickness={4}
                                    sections={[{ value: draftProgress, color: 'blue' }]}
                                    label={
                                      <Center>
                                        <IconSparkles size={16} color="blue" />
                                      </Center>
                                    }
                                  />
                                </Group>
                              </Box>
                            )}
                            
                            <Group gap="sm" mb="md">
                              <Button 
                                leftSection={<IconSparkles size={16} />} 
                                variant="gradient"
                                gradient={{ from: 'blue', to: 'cyan' }}
                                size="sm"
                                onClick={async () => {
                                  // BEBAS INPUT DETECTION: Cari input dari Draft panel yang sedang diketik user
                                  let currentTopic = '';
                                  
                                  // BEBAS TOTAL: Ambil input user ORIGINAL tanpa prefix apapun
                                  const cleanInput = (text: string) => {
                                    if (!text) return '';
                                    const original = text;
                                    const cleaned = text
                                      .replace(/^Draft:\s*/gi, '')  // Hapus "Draft:" di awal
                                      .replace(/^📝\s*/gi, '')      // Hapus emoji
                                      .replace(/^Tidak ada judul/gi, '') // Hapus placeholder text
                                      .trim();
                                    
                                    console.log('🧹 CLEANING INPUT:', { original, cleaned });
                                    return cleaned;
                                  };
                                  
                                  // Priority 1: FOKUS PADA RIGHT PANEL - Input field "tutor php" di bagian Tulis Draft Artikel
                                  const rightPanelInputs = Array.from(document.querySelectorAll('input')).filter(input => {
                                    const hasRightPanelContext = input.closest('[style*="height: 600px"]') || // Right panel container
                                                                input.closest('.mantine-Stack-root') ||
                                                                (input.placeholder && input.placeholder.toLowerCase().includes('artikel'));
                                    
                                    const cleanValue = cleanInput(input.value);
                                    const isNotLeftPanel = !input.closest('[data-testid="outline"]') && 
                                                         !input.value.includes('Draft: testing') &&
                                                         !input.value.includes('Outline');
                                    
                                    console.log('🔍 Checking input:', {
                                      placeholder: input.placeholder,
                                      value: input.value,
                                      cleanValue,
                                      hasRightPanelContext,
                                      isNotLeftPanel,
                                      parentElement: input.parentElement?.className
                                    });
                                    
                                    return cleanValue.length > 0 && 
                                           hasRightPanelContext &&
                                           isNotLeftPanel;
                                  });
                                  
                                  if (rightPanelInputs.length > 0) {
                                    currentTopic = cleanInput(rightPanelInputs[0].value);
                                    console.log('SUCCESS - Pakai input right panel CLEAN:', currentTopic);
                                  } else {
                                    // Priority 2: HINDARI LEFT PANEL - Input manapun KECUALI yang di outline artikel
                                    const safeInputs = Array.from(document.querySelectorAll('input')).filter(input => {
                                      const cleanValue = cleanInput(input.value);
                                      const isLeftPanelInput = input.value.includes('Draft:') || 
                                                             input.value.includes('Outline') ||
                                                             input.value.includes('testing');
                                      
                                      return cleanValue.length > 1 && !isLeftPanelInput;
                                    });
                                    
                                    console.log('DEBUG - Safe inputs (bukan dari left panel):', safeInputs.map(i => ({
                                      placeholder: i.placeholder,
                                      originalValue: i.value,
                                      cleanValue: cleanInput(i.value)
                                    })));
                                    
                                    if (safeInputs.length > 0) {
                                      currentTopic = cleanInput(safeInputs[0].value);
                                      console.log('SUCCESS - Pakai safe input CLEAN:', currentTopic);
                                    } else {
                                      currentTopic = 'Tutorial Bebas';
                                      console.log('FALLBACK - Tidak ada safe input, pakai default');
                                    }
                                  }
                                  
                                  console.log('🎯 FINAL CLEAN TOPIC:', currentTopic);
                                  console.log('🧪 TOPIC LENGTH:', currentTopic.length);
                                  console.log('🔍 TOPIC CONTAINS DRAFT?:', currentTopic.includes('Draft'));
                                  
                                  // Start visual progress
                                  setIsGeneratingDraft(true);
                                  setDraftProgress(0);
                                  setDraftStage('Memulai proses AI generation...');
                                  
                                  // Show initial loading notification  
                                  const notificationId = notifications.show({
                                    title: 'AI Magic sedang bekerja...',
                                    message: `Sedang menganalisis topik "${currentTopic}" (0%)`,
                                    color: 'blue',
                                    loading: true,
                                    autoClose: false,
                                    icon: <IconSparkles size={16} />,
                                  });

                                  // Progressive loading with percentage
                                  const stages = [
                                    { progress: 15, message: `Menganalisis topik "${currentTopic}" (15%)`, stage: 'Menganalisis topik dan kata kunci...', delay: 800 },
                                    { progress: 30, message: `Menyusun kerangka artikel (30%)`, stage: 'Menyusun outline dan struktur artikel...', delay: 1000 },
                                    { progress: 50, message: `Menulis konten utama (50%)`, stage: 'Menulis paragraf dan konten utama...', delay: 1200 },
                                    { progress: 70, message: `Menambahkan contoh kode (70%)`, stage: 'Menambahkan contoh kode dan snippet...', delay: 1000 },
                                    { progress: 85, message: `Memformat struktur artikel (85%)`, stage: 'Memformat dan menyusun struktur final...', delay: 800 },
                                    { progress: 95, message: `Finalisasi draft (95%)`, stage: 'Finalisasi dan quality check...', delay: 600 },
                                    { progress: 100, message: `Draft artikel "${currentTopic}" siap digunakan`, stage: 'Draft artikel siap digunakan!', delay: 400 }
                                  ];

                                  // Execute progressive loading
                                  for (let i = 0; i < stages.length; i++) {
                                    // Update visual progress
                                    setDraftProgress(stages[i].progress);
                                    setDraftStage(stages[i].stage);
                                    
                                    await new Promise(resolve => setTimeout(resolve, stages[i].delay));
                                    
                                    if (i < stages.length - 1) {
                                      // Update progress notification
                                      notifications.update({
                                        id: notificationId,
                                        title: 'AI Magic sedang bekerja...',
                                        message: stages[i].message,
                                        color: 'blue',
                                        loading: true,
                                        autoClose: false,
                                        icon: <IconSparkles size={16} />,
                                      });
                                    } else {
                                      // Final success notification
                                      notifications.update({
                                        id: notificationId,
                                        title: 'Draft artikel berhasil dibuat!',
                                        message: stages[i].message,
                                        color: 'green',
                                        loading: false,
                                        autoClose: 5000,
                                        icon: <IconCheck size={16} />,
                                      });
                                      
                                      // Hide visual progress after completion
                                      setTimeout(() => {
                                        setIsGeneratingDraft(false);
                                        setDraftProgress(0);
                                        setDraftStage('');
                                      }, 2000);
                                    }
                                  }
                                    
                                    // Generate TRULY dynamic content based on ANY topic
                                    const generateDynamicContent = (topic: string) => {
                                      // Detect topic type and create relevant content
                                      const topicLower = topic.toLowerCase();
                                      let codeLanguage = 'javascript';
                                      let exampleCode = '';
                                      let specificContent = '';
                                      
                                      if (topicLower.includes('php')) {
                                        codeLanguage = 'php';
                                        exampleCode = `<?php
// Tutorial ${topic}
echo "Hello, World!";

// Variabel dan tipe data
$nama = "PHP";
$versi = 8.2;

// Function
function greeting($name) {
    return "Hello, " . $name . "!";
}

echo greeting($nama);
?>`;
                                        specificContent = 'PHP adalah bahasa pemrograman server-side yang sangat populer untuk pengembangan web. Mudah dipelajari dan memiliki sintaks yang sederhana.';
                                      } else if (topicLower.includes('python')) {
                                        codeLanguage = 'python';
                                        exampleCode = `# Tutorial ${topic}
print("Hello, World!")

# Variables dan types
name = "Python"
version = 3.11

# Function
def greeting(name):
    return f"Hello, {name}!"

print(greeting(name))`;
                                        specificContent = 'Python adalah bahasa pemrograman yang sangat versatile, cocok untuk web development, data science, AI, dan automation.';
                                      } else if (topicLower.includes('react')) {
                                        codeLanguage = 'jsx';
                                        exampleCode = `// Tutorial ${topic}
import React, { useState } from 'react';

function App() {
  const [count, setCount] = useState(0);
  
  return (
    <div>
      <h1>Hello, React!</h1>
      <p>Counter: {count}</p>
      <button onClick={() => setCount(count + 1)}>
        Increment
      </button>
    </div>
  );
}

export default App;`;
                                        specificContent = 'React adalah library JavaScript untuk membangun user interface. Menggunakan konsep component-based dan virtual DOM untuk performa yang optimal.';
                                      } else {
                                        // Default generic code
                                        exampleCode = `// Tutorial ${topic}
console.log("Learning ${topic}");

// Basic example
function start${topic.replace(/\s+/g, '')}() {
  console.log("Starting ${topic} tutorial...");
  
  // Your code implementation here
  return "Success!";
}

// Execute
start${topic.replace(/\s+/g, '')}();`;
                                        specificContent = `${topic} adalah topik yang sangat relevan dalam dunia teknologi modern. Artikel ini akan membahas konsep fundamental dan implementasi praktis.`;
                                      }
                                      
                                      return `# ${topic}

## Pengenalan

${specificContent}

## Langkah-langkah Dasar

1. Memahami konsep dasar ${topic.toLowerCase()}
2. Setup environment dan tools yang diperlukan
3. Implementasi praktis dengan contoh kode
4. Testing dan debugging aplikasi

## Konsep Utama

Berikut adalah konsep-konsep utama yang perlu dipahami dalam ${topic.toLowerCase()}:

- **Konsep Fundamental**: Pemahaman dasar tentang cara kerja sistem
- **Best Practices**: Praktik terbaik yang direkomendasikan oleh komunitas
- **Tools dan Framework**: Alat-alat yang membantu development
- **Performance Optimization**: Tips untuk optimasi performa

## Contoh Implementasi

\`\`\`${codeLanguage}
${exampleCode}
\`\`\`

## Tips dan Trik

1. **Mulai dari yang sederhana** - Pelajari konsep dasar terlebih dahulu
2. **Praktik secara konsisten** - Lakukan coding practice secara rutin
3. **Join komunitas** - Bergabung dengan komunitas developer untuk sharing knowledge
4. **Stay updated** - Ikuti perkembangan terbaru dalam teknologi

## Kesimpulan

${topic} merupakan skill yang sangat valuable dalam dunia teknologi modern. Dengan memahami konsep-konsep yang telah dibahas, Anda dapat mengimplementasikan solusi yang efektif dan efisien.

## Referensi

- Dokumentasi resmi
- Tutorial online terpercaya
- Best practice dari komunitas developer
- Studi kasus implementasi di industri`;
                                    };
                                    
                                    console.log('🔥 GENERATING CONTENT WITH TOPIC:', currentTopic);
                                    const mockContent = generateDynamicContent(currentTopic);
                                    console.log('📄 GENERATED CONTENT PREVIEW:', mockContent.substring(0, 100));
                                    
                                    // Insert ke editor utama - PROPERLY FIXED
                                    try {
                                      const editor = editorRef.current?.getEditor();
                                      if (editor) {
                                        // Split content jadi array of blocks yang proper
                                        const contentBlocks: PartialBlock[] = mockContent.split('\n\n').filter(text => text.trim()).map(paragraph => {
                                          if (paragraph.startsWith('# ')) {
                                            return {
                                              type: "heading",
                                              props: { level: 1 },
                                              content: paragraph.substring(2)
                                            };
                                          } else if (paragraph.startsWith('## ')) {
                                            return {
                                              type: "heading", 
                                              props: { level: 2 },
                                              content: paragraph.substring(3)
                                            };
                                          } else if (paragraph.startsWith('```')) {
                                            return {
                                              type: "codeBlock",
                                              props: { language: "dockerfile" },
                                              content: paragraph.replace(/```\w*\n?|\n?```$/g, '')
                                            };
                                          } else {
                                            return {
                                              type: "paragraph",
                                              content: paragraph
                                            };
                                          }
                                        });
                                        
                                        // Replace semua blocks di editor
                                        editor.replaceBlocks(editor.document, contentBlocks);
                                        
                                        // UPDATE TITLE IN LEFT PANEL - CLEAN TANPA PREFIX!
                                        // Add small delay to ensure content change is processed
                                        setTimeout(() => {
                                          setFileName(currentTopic); // Langsung pakai topic clean tanpa prefix "Draft:"
                                        }, 100);
                                        
                                        console.log('BERHASIL! Draft artikel masuk ke editor utama dan panel kiri!');
                                      } else {
                                        console.log('Editor belum ready');
                                      }
                                    } catch (err) {
                                      console.log('Error insert:', err);
                                      console.log('Draft Content for Manual Copy:');
                                      console.log(mockContent);
                                    }
                                }}
                              >
                                Generate dengan AI
                              </Button>
                              <Button 
                                leftSection={<IconFileText size={16} />} 
                                variant="light"
                                color="green"
                                size="sm"
                                onClick={() => {
                                  notifications.show({
                                    title: "Template AI",
                                    message: "Fitur template AI akan segera hadir!",
                                    color: "green"
                                  })
                                }}
                              >
                                Pilih Template AI
                              </Button>
                              <Button 
                                leftSection={<IconBrain size={16} />} 
                                variant="light"
                                color="purple"
                                size="sm"
                                onClick={() => {
                                  notifications.show({
                                    title: "Auto-Draft Magic! ✨",
                                    message: "Generating draft berdasarkan referensi pustaka...",
                                    color: "purple",
                                    autoClose: 3000
                                  })
                                }}
                              >
                                Auto-Draft dari Referensi
                              </Button>
                            </Group>

                            <Divider label="Manual Tools" labelPosition="center" mb="md" />

                            <Group gap="md">
                              <Button 
                                leftSection={<IconPlus size={16} />} 
                                variant="light"
                                size="sm"
                                onClick={addParagraph}
                              >
                                Tambah Paragraf
                              </Button>
                              <Button 
                                leftSection={<IconQuote size={16} />} 
                                variant="light"
                                color="teal"
                                size="sm"
                                onClick={insertQuote}
                              >
                                Sisipkan Kutipan
                              </Button>
                              <Button 
                                leftSection={<IconList size={16} />} 
                                variant="light"
                                color="grape"
                                size="sm"
                                onClick={addBulletList}
                              >
                                Daftar Poin
                              </Button>
                            </Group>

                          </Stack>
                        </ScrollArea>
                      </>
                    )}
                    {activeTab === "chat" && (
                      <>
                        {/* Header + search stay pinned while the list scrolls,
                            so the "+" (upload) is never scrolled away or covered */}
                        <Box
                          style={{
                            position: "sticky",
                            top: 0,
                            zIndex: 5,
                            backgroundColor: computedColorScheme === "dark" ? "#2a2a2a" : "#f9f9f9",
                            paddingTop: 4,
                            paddingRight: 12,
                          }}
                        >
                        {/* Header section dengan informasi */}
                        <Group align="center" justify="space-between" mb="md" wrap="nowrap">
                          <Group align="center" gap="sm">
                            <Paper
                              style={{
                                backgroundColor: "#007BFF",
                                padding: "8px",
                                borderRadius: "12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                transition: "all 0.2s ease",
                              }}
                              styles={{
                                root: {
                                  "&:hover": { transform: "scale(1.08) rotate(-3deg)" },
                                },
                              }}
                            >
                              <IconList size={18} color="#fff" />
                            </Paper>
                            <Box>
                              <Title
                                order={4}
                                style={{
                                  margin: 0,
                                  color: "#007BFF",
                                  fontWeight: 700,
                                }}
                              >
                                Referensi Pustaka ({article.length})
                              </Title>
                              <Text size="xs" c="dimmed" mt={-4}>
                                Kelola reference manager
                              </Text>
                            </Box>
                          </Group>
                          <Tooltip label="Unggah referensi (PDF)" withArrow>
                            <ActionIcon
                              variant="filled"
                              color="blue"
                              radius="md"
                              size="lg"
                              aria-label="Unggah referensi"
                              onClick={() => setReferenceUploadOpen(true)}
                            >
                              <IconPlus size={18} />
                            </ActionIcon>
                          </Tooltip>
                        </Group>

                        <div
                          style={{
                            width: "100%",
                            height: "1px",
                            backgroundColor: "#ccc",
                            marginBottom: "12px",
                          }}
                        />

                        {/* Search box untuk pencarian artikel */}
                        <Box mb="md">
                          <TextInput
                            placeholder="Cari Artikel"
                            variant="filled"
                            leftSection={<IconSearch size={16} />}
                            value={isClient ? searchQuery : ""}
                            suppressHydrationWarning={true}
                            styles={{
                              input: {
                                backgroundColor:
                                  computedColorScheme === "dark"
                                    ? "#2a2a2a"
                                    : "#f8f9fa",
                                transition: "all 0.2s ease",
                                "&:focus": {
                                  borderColor: "#007BFF",
                                  boxShadow: "0 0 0 3px rgba(0, 123, 255, 0.15)",
                                },
                              },
                            }}
                            onChange={(e) => {
                              setSearchQuery(e.currentTarget.value);
                            }}
                          />
                          {searchQuery && (
                            <Text size="xs" c="dimmed" mt="xs">
                              Ditemukan {filteredArticles.length} artikel
                            </Text>
                          )}
                        </Box>
                        </Box>

                        {/* Area daftar artikel dengan scroll */}
                        <ScrollArea
                          style={{
                            flex: 1,
                            minHeight: "400px",
                            overflow: "auto",
                          }}
                        >
                          {filteredArticles.length === 0 ? (
                            <Box ta="center" py="xl">
                              <Box
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 56,
                                  height: 56,
                                  borderRadius: "50%",
                                  backgroundColor: computedColorScheme === "dark" ? "rgba(0,123,255,0.12)" : "rgba(0,123,255,0.08)",
                                  marginBottom: 12,
                                  animation: "gentle-float 2s ease-in-out infinite",
                                }}
                              >
                                <IconSearch size={24} color="#007BFF" />
                              </Box>
                              <Text size="sm" c="dimmed">
                                {searchQuery
                                  ? "Tidak ditemukan artikel yang sesuai dengan pencarian Anda"
                                  : "Tidak ada sumber yang ditemukan"}
                              </Text>
                              {searchQuery && (
                                <Button
                                  variant="subtle"
                                  size="xs"
                                  mt="sm"
                                  onClick={() => setSearchQuery("")}
                                >
                                  Hapus pencarian
                                </Button>
                              )}
                            </Box>
                          ) : (
                            <Stack gap="md">
                              {filteredArticles.map((item, i) => (
                                <Paper
                                  key={item.id}
                                  p="md"
                                  style={{
                                    backgroundColor:
                                      computedColorScheme === "dark"
                                        ? "#1a1a1a"
                                        : "#ffffff",
                                    borderRadius: "8px",
                                    border: `1px solid ${
                                      computedColorScheme === "dark"
                                        ? "#333"
                                        : "#e9ecef"
                                    }`,
                                    cursor: "pointer",
                                    transition: "all 0.2s ease",
                                  }}
                                  styles={{
                                    root: {
                                      "&:hover": {
                                        transform: "translateY(-4px)",
                                        boxShadow: computedColorScheme === "dark"
                                          ? "0 6px 16px rgba(0,0,0,0.4)"
                                          : "0 6px 16px rgba(0,0,0,0.08)",
                                        backgroundColor:
                                          computedColorScheme === "dark"
                                            ? "#2a2a2a"
                                            : "#f8f9fa",
                                        borderColor:
                                          computedColorScheme === "dark"
                                            ? "#444"
                                            : "#dee2e6",
                                      },
                                    },
                                  }}
                                  onClick={() => {
                                    // Handle artikel diklik
                                    console.log("Clicked article:", item);
                                  }}
                                >
                                  {/* Icon artikel dan konten */}
                                  <Group gap="sm" align="flex-start">
                                    {/* Icon dokumen */}
                                    <Box
                                      style={{
                                        width: "20px",
                                        height: "20px",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        flexShrink: 0,
                                        marginTop: "2px",
                                      }}
                                    >
                                      <IconFileText
                                        size={16}
                                        color={
                                          computedColorScheme === "dark"
                                            ? "#888"
                                            : "#6c757d"
                                        }
                                      />
                                    </Box>

                                    {/* Konten artikel */}
                                    <Box style={{ flex: 1, minWidth: 0 }}>
                                      {/* Judul artikel */}
                                      <Title
                                        order={6}
                                        style={{
                                          margin: 0,
                                          lineHeight: 1.4,
                                          fontWeight: 600,
                                          fontSize: "14px",
                                          color:
                                            computedColorScheme === "dark"
                                              ? "#fff"
                                              : "#212529",
                                        }}
                                      >
                                        {item.title}
                                      </Title>

                                      {/* Deskripsi/background artikel */}
                                      {item.att_background && (
                                        <Text
                                          size="xs"
                                          c="dimmed"
                                          mt={4}
                                          style={{
                                            lineHeight: 1.4,
                                            fontSize: "12px",
                                            overflow: "hidden",
                                            display: "-webkit-box",
                                            WebkitLineClamp: 2,
                                            WebkitBoxOrient: "vertical",
                                          }}
                                        >
                                          {item.att_background}
                                        </Text>
                                      )}

                                      {/* Metadata artikel */}
                                      <Text
                                        size="xs"
                                        c="dimmed"
                                        mt={2}
                                        style={{
                                          lineHeight: 1.3,
                                          fontSize: "12px",
                                        }}
                                      >
                                        ID: {item.id}
                                      </Text>
                                    </Box>

                                    {/* Icon star/favorite */}
                                    <ActionIcon
                                      variant="subtle"
                                      size="sm"
                                      color="yellow"
                                      style={{ flexShrink: 0 }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        console.log("Star article:", item);
                                      }}
                                    >
                                      <IconStar size={16} />
                                    </ActionIcon>
                                  </Group>

                                  {/* Tombol aksi artikel */}
                                  <Group gap="md" mt="sm">
                                    {/* Tombol cite - tambah ke bibliography */}
                                    <Button
                                      variant="subtle"
                                      color="blue"
                                      size="compact-sm"
                                      leftSection={<IconPlus size={14} />}
                                      style={{ padding: 0, height: "auto" }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        addArticleToBibliography(item);
                                      }}
                                    >
                                      Cite
                                    </Button>

                                    {/* Tombol view - buka URL artikel */}
                                    <Button
                                      variant="subtle"
                                      color="gray"
                                      size="compact-sm"
                                      leftSection={<IconExternalLink size={14} />}
                                      style={{ padding: 0, height: "auto" }}
                                      disabled={!item.att_url}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (item.att_url) {
                                        // Cek apakah URL adalah PDF
                                          const isPDF = item.att_url.toLowerCase().includes('.pdf') || item.att_url.includes('pdf');
                                
                                        if (isPDF) {
                                          // Jika PDF, buka di modal
                                          handlePdfOpen(item.att_url);
                                        } else {
                                          // Jika bukan PDF, buka di tab baru
                                          window.open(item.att_url, "_blank");
                                }
                              }
                            }}
                                    >
                                      View
                                    </Button>
                                    {lacksPdf(item) && (
                                      <Button
                                        variant="subtle"
                                        color="teal"
                                        size="compact-sm"
                                        leftSection={<IconUpload size={14} />}
                                        style={{ padding: 0, height: "auto" }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setAttachPdfTo(item);
                                        }}
                                      >
                                        Lampirkan PDF
                                      </Button>
                                    )}
                                    {needsAiAnalysis(item) && (
                                      <Button
                                        variant="subtle"
                                        color="violet"
                                        size="compact-sm"
                                        leftSection={<IconSparkles size={14} />}
                                        style={{ padding: 0, height: "auto" }}
                                        loading={analyzingArticleId === item.article?.id}
                                        disabled={!!analyzingArticleId && analyzingArticleId !== item.article?.id}
                                        title="Ringkasan AI belum dibuat untuk PDF ini — klik untuk menganalisis ulang"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void reanalyzeReference(item);
                                        }}
                                      >
                                        Analisis AI
                                      </Button>
                                    )}
                                    {item.article && (
                                      <Button
                                        variant="subtle"
                                        color="gray"
                                        size="compact-sm"
                                        leftSection={<IconEdit size={14} />}
                                        style={{ padding: 0, height: "auto" }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openEditRef(item);
                                        }}
                                      >
                                        Edit
                                      </Button>
                                    )}

                                    {/* Tombol AI chat - analisis dengan AI
                                    <Button
                                      variant="subtle"
                                      color="gray"
                                      size="compact-sm"
                                      leftSection={<IconMessageCircle size={14} />}
                                      style={{ padding: 0, height: "auto" }}
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        const prompt = `Analyze this article: ${item.title} - ${item.att_background}`;
                                        alert(
                                          `AI Analysis feature will be available soon.`
                                        );
                                      }}
                                    >
                                      AI Chat
                                    </Button> */}
                                  </Group>
                                </Paper>
                              ))}
                            </Stack>
                          )}
                        </ScrollArea>
                      </>
                    )}
                    {activeTab === "bibliography" && (
                      <>
                        {/* Header dengan info jumlah bibliography */}
                        <Group align="center" justify="space-between" mb="md">
                          <Group align="center" gap="sm">
                            <Box
                              style={{
                                backgroundColor: "#007BFF",
                                padding: "8px",
                                borderRadius: "12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <IconList size={18} color="#fff" />
                            </Box>
                            <Box>
                              <Title
                                order={4}
                                style={{
                                  margin: 0,
                                  color: "#007BFF",
                                  fontWeight: 700,
                                }}
                              >
                                Daftar Pustaka ({bibliographyList.length})
                              </Title>
                              <Text size="xs" c="dimmed" mt={-4}>
                                Kelola sitasi Anda
                              </Text>
                            </Box>
                          </Group>
                        </Group>

                        {/* Area daftar bibliography dengan scroll */}
                        <ScrollArea
                          style={{
                            flex: 1,
                            border: "1px solid #ccc",
                            borderRadius: "8px",
                            padding: "8px",
                            backgroundColor:
                              computedColorScheme === "dark" ? "#1e1e1e" : "#fff",
                            minHeight: "200px",
                            maxHeight: "350px",
                            overflow: "auto",
                          }}
                        >
                          {bibliographyList.length === 0 ? (
                            <Text size="xs" c="dimmed" ta="center" mt="xl">
                              Belum ada daftar pustaka. Gunakan tombol "Cite" pada
                              artikel referensi untuk menambah.
                            </Text>
                          ) : (
                            <Stack gap="xs">
                              {bibliographyList
                                .sort((a, b) => a.number - b.number)
                                .map((bibliography) => (
                                  <Paper
                                    key={bibliography.id}
                                    p="sm"
                                    withBorder
                                    style={{
                                      backgroundColor:
                                        computedColorScheme === "dark"
                                          ? "#2a2a2a"
                                          : "#fff",
                                      cursor: "pointer",
                                      borderLeft: "4px solid #007BFF",
                                      transition: "all 0.2s ease",
                                    }}
                                    onClick={() => insertCitation(bibliography)}
                                  >
                                    <Group
                                      justify="space-between"
                                      align="flex-start"
                                    >
                                      <Box style={{ flex: 1 }}>
                                        {/* Badge nomor dan tipe */}
                                        <Group gap="xs" mb="xs">
                                          <Badge
                                            size="sm"
                                            color="blue"
                                            variant="filled"
                                            style={{ borderRadius: "4px" }}
                                          >
                                            [{bibliography.number}]
                                          </Badge>
                                          <Badge
                                            size="xs"
                                            color="gray"
                                            variant="light"
                                          >
                                            {bibliography.journal
                                              ? "Jurnal"
                                              : bibliography.publisher
                                              ? "Buku"
                                              : "Lainnya"}
                                          </Badge>
                                        </Group>

                                        {/* Informasi penulis */}
                                        <Text
                                          size="sm"
                                          fw={600}
                                          lineClamp={1}
                                          mb="xs"
                                        >
                                          {bibliography.author}
                                        </Text>

                                        {/* Judul dan tahun */}
                                        <Text
                                          size="xs"
                                          c="dimmed"
                                          lineClamp={2}
                                          mb="xs"
                                        >
                                          {bibliography.title} ({bibliography.year})
                                        </Text>

                                        {/* Publisher atau journal */}
                                        {(bibliography.publisher ||
                                          bibliography.journal) && (
                                          <Text size="xs" c="dimmed" lineClamp={1}>
                                            {bibliography.journal ||
                                              bibliography.publisher}
                                          </Text>
                                        )}
                                      </Box>

                                      {/* Menu aksi untuk setiap bibliography */}
                                      <Menu shadow="md" width={120}>
                                        <Menu.Target>
                                          <ActionIcon
                                            variant="subtle"
                                            color="gray"
                                            size="sm"
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            <IconDotsVertical size={14} />
                                          </ActionIcon>
                                        </Menu.Target>
                                        <Menu.Dropdown>
                                          {/* Insert nomor sitasi */}
                                          <Menu.Item
                                            leftSection={<IconNumber size={14} />}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              insertCitation(bibliography);
                                            }}
                                          >
                                            Insert [{bibliography.number}]
                                          </Menu.Item>
                                          <Menu.Divider />
                                          {/* Hapus bibliography */}
                                          <Menu.Item
                                            color="red"
                                            leftSection={<IconTrash size={14} />}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDeleteBibliography(
                                                bibliography
                                              );
                                            }}
                                          >
                                            Delete
                                          </Menu.Item>
                                        </Menu.Dropdown>
                                      </Menu>
                                    </Group>
                                  </Paper>
                                ))}
                            </Stack>
                          )}
                        </ScrollArea>

                        {/* Preview daftar pustaka terformat */}
                        {bibliographyList.length > 0 && (
                          <>
                            <Divider my="md" />
                            <Group justify="space-between" align="center" mb="sm">
                              <Text size="sm" fw={600} c="#007BFF">
                                Preview Daftar Pustaka
                              </Text>
                              <Group gap={4} wrap="nowrap">
                              {/* Tombol copy ke clipboard */}
                              <Tooltip label="Salin bibliografi">
                                <ActionIcon
                                  variant="subtle"
                                  size="sm"
                                  onClick={() => {
                                    copyBibliography();
                                    notifications.show({ title: "Disalin", message: "Daftar pustaka disalin ke clipboard.", color: "teal" });
                                  }}
                                >
                                  <IconFileText size={16} />
                                </ActionIcon>
                              </Tooltip>
                              <Tooltip label="Unduh RIS (Zotero / Mendeley / EndNote)">
                                <Button
                                  variant="light"
                                  color="teal"
                                  size="compact-xs"
                                  leftSection={<IconDownload size={14} />}
                                  onClick={() => downloadRis(bibliographyList, fileName)}
                                >
                                  RIS
                                </Button>
                              </Tooltip>
                              </Group>
                            </Group>

                            {/* Area preview bibliography terformat */}
                            {/* Autosize: grows with the list up to `mah`, then scrolls (a
                                plain ScrollArea ignores maxHeight in style and just clips). */}
                            <ScrollArea.Autosize
                              mah={320}
                              type="auto"
                              offsetScrollbars
                              style={{
                                border: "1px solid #ddd",
                                borderRadius: "6px",
                                padding: "8px",
                                backgroundColor:
                                  computedColorScheme === "dark"
                                    ? "#1e1e1e"
                                    : "#f8f9fa",
                              }}
                            >
                              <Text
                                size="xs"
                                style={{
                                  fontFamily: "monospace",
                                  lineHeight: 1.4,
                                  whiteSpace: "pre-wrap",
                                  // Long PDF/DOI links wrap instead of scrolling sideways.
                                  overflowWrap: "anywhere",
                                }}
                              >
                                <ItalicText text={generateFullBibliography()} />
                              </Text>
                            </ScrollArea.Autosize>
                          </>
                        )}

                        <Text size="xs" c="dimmed" ta="center" mt="sm">
                          Klik item untuk insert [nomor] ke teks
                        </Text>
                      </>
                    )}
                    {activeTab === "history" && (
                      <>
                        {/* Header dengan info jumlah riwayat */}
                        <Group align="center" justify="space-between" mb="md">
                          <Group align="center" gap="sm">
                            <Box
                              style={{
                                backgroundColor: "#007BFF",
                                padding: "8px",
                                borderRadius: "12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <IconHistory size={18} color="#fff" />
                            </Box>
                            <Box>
                              <Title
                                order={4}
                                style={{
                                  margin: 0,
                                  color: "#007BFF",
                                  fontWeight: 700,
                                }}
                              >
                                Riwayat ({history.length})
                              </Title>
                              <Text size="xs" c="dimmed" mt={-4}>
                                Lihat riwayat penyimpanan
                              </Text>
                            </Box>
                          </Group>
                        </Group>

                        {/* Area daftar riwayat dengan scroll */}
                        <ScrollArea style={{ flex: 1, minHeight: "400px" }}>
                          {history.length === 0 ? (
                            <Text size="xs" c="dimmed" ta="center" py="sm">
                              Belum ada riwayat. Klik "Simpan Final" untuk membuat
                              catatan.
                            </Text>
                          ) : (
                            <Stack gap="xs">
                              {history.map((item) => (
                                <Paper
                                  key={item.id}
                                  p="xs"
                                  withBorder
                                  style={{
                                    backgroundColor:
                                      computedColorScheme === "dark"
                                        ? "#1e1e1e"
                                        : "#fff",
                                    cursor: item.type === "draft" && item.draftId ? "pointer" : "default",
                                  }}
                                  onClick={() => {
                                    if (item.type === "draft" && item.draftId) {
                                      loadDraftContent(item.draftId);
                                    }
                                  }}
                                >
                                  <Group justify="space-between" align="flex-start">
                                  <Box style={{ flex: 1 }}>
                                    <Group gap="xs" mb="xs" style={{ maxWidth: '100%', overflow: 'hidden' }}>
                                      <Text
                                        size="xs"
                                        fw={500}
                                        style={{
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                          whiteSpace: "nowrap",
                                          maxWidth: "calc(100% - 50px)", // sisakan ruang untuk badge
                                          display: "block",
                                        }}
                                        title={item.title}
                                      >
                                        {item.title}
                                      </Text>
                                      <Badge
                                        size="xs"
                                        color={
                                          item.type === "final" ? "green" : "blue"
                                        }
                                        variant="filled"
                                      >
                                        {item.version}
                                      </Badge>
                                    </Group>

                                    <Text size="xs" c="dimmed" mb="xs">
                                      {item.timestamp.toLocaleDateString()} -{" "}
                                      {item.wordCount} kata
                                    </Text>

                                    {item.assignmentCode && (
                                      <Text size="xs" c="blue">
                                        Kode: {item.assignmentCode}
                                      </Text>
                                    )}
                                  </Box>

                                  {/* Hanya tampilkan badge AI percentage untuk final */}
                                  {item.type === "final" &&
                                    item.aiPercentage !== undefined && (
                                      <Badge
                                        size="sm"
                                        color={
                                          item.aiPercentage <= 10
                                            ? "green"
                                            : item.aiPercentage <= 30
                                            ? "yellow"
                                            : "red"
                                        }
                                        variant="filled"
                                      >
                                        {item.aiPercentage}%
                                      </Badge>
                                    )}
                                </Group>
                                </Paper>
                              ))}
                            </Stack>
                          )}
                        </ScrollArea>
                      </>
                    )}
                  </ScrollArea>
                </Box>
              </Split>
            )}

            {/* <Split
              className="split"
              sizes={[70, 30]}
              minSize={[300, 260]}
              maxSize={[Infinity, 400]}
              expandToMin={false}
              gutterSize={10}
              gutterAlign="center"
              snapOffset={30}
              dragInterval={1}
              direction="horizontal"
              cursor="col-resize"
              style={{ display: 'flex', width: '100%',  flexGrow: 1, overflow: 'hidden', minWidth: 0,}}
            >
               

              
            </Split> */}
          </Flex>
        </div>

        {/* ============================
            MODAL - AI RESULT
            ============================ */}
        <Modal
          opened={aiResultModalOpened}
          onClose={closeAIResultModal}
          title={null}
          size="xl"
          centered
          withCloseButton={false}
          overlayProps={{ opacity: 0.5, blur: 3 }}
          styles={{
            content: {
              background: `linear-gradient(135deg, ${
                computedColorScheme === "dark"
                  ? "rgba(26, 27, 30, 0.95)"
                  : "rgba(255, 255, 255, 0.95)"
              }, ${
                computedColorScheme === "dark"
                  ? "rgba(42, 42, 42, 0.9)"
                  : "rgba(248, 249, 250, 0.9)"
              })`,
              border: aiCheckResult?.isHuman
                ? "2px solid #40c057"
                : "2px solid #fa5252",
              borderRadius: "16px",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
            },
          }}
        >
          {aiCheckResult && (
            <Stack gap="xl" p="md">
              {/* Header */}
              <Center>
                <Stack align="center" gap="md">
                  <Box
                    style={{
                      background: aiCheckResult.isHuman
                        ? "linear-gradient(135deg, #40c057, #51cf66)"
                        : "linear-gradient(135deg, #fa5252, #ff6b6b)",
                      borderRadius: "50%",
                      padding: "20px",
                      boxShadow: "0 8px 32px rgba(0, 0, 0, 0.2)",
                    }}
                  >
                    {aiCheckResult.isHuman ? (
                      <IconShieldCheck size={48} color="white" />
                    ) : (
                      <IconAlertTriangle size={48} color="white" />
                    )}
                  </Box>

                  <Stack align="center" gap="xs">
                    <Title
                      order={2}
                      style={{
                        color: aiCheckResult.isHuman ? "#40c057" : "#fa5252",
                        textAlign: "center",
                        fontWeight: 700,
                      }}
                    >
                      {aiCheckResult.isHuman
                        ? "✅ Konten Original"
                        : "⚠️ Perlu Revisi"}
                    </Title>

                    <Text size="lg" c="dimmed" ta="center">
                      Hasil Analisis GPTZero
                    </Text>
                  </Stack>
                </Stack>
              </Center>

              {/* Two Column Layout */}
              <Grid>
                {/* Left Column - Analysis Results */}
                <Grid.Col span={6}>
                  <Stack gap="lg">
                    {/* Ring Progress */}
                    <Center>
                      <RingProgress
                        size={160}
                        thickness={12}
                        sections={[
                          {
                            value: aiCheckResult.percentage,
                            color: aiCheckResult.isHuman
                              ? "#40c057"
                              : "#fa5252",
                          },
                        ]}
                        label={
                          <Center>
                            <Stack align="center" gap={4}>
                              <Text
                                size="xl"
                                fw={700}
                                style={{
                                  color: aiCheckResult.isHuman
                                    ? "#40c057"
                                    : "#fa5252",
                                }}
                              >
                                {aiCheckResult.percentage}%
                              </Text>
                              <Text size="xs" c="dimmed" ta="center">
                                AI Detected
                              </Text>
                            </Stack>
                          </Center>
                        }
                      />
                    </Center>

                    {/* Sentence Analysis Summary */}
                    <Paper
                      p="md"
                      withBorder
                      style={{
                        backgroundColor:
                          computedColorScheme === "dark"
                            ? "#2a2a2a"
                            : "#f8f9fa",
                        borderRadius: "12px",
                      }}
                    >
                      <Stack gap="sm">
                        <Text size="sm" fw={600} mb="xs">
                          📊 Analisis Kalimat
                        </Text>

                        <Group justify="space-between">
                          <Group gap="xs">
                            <Box
                              style={{
                                width: "12px",
                                height: "12px",
                                borderRadius: "2px",
                                backgroundColor: "#51cf66",
                              }}
                            />
                            <Text size="sm">Human</Text>
                          </Group>
                          <Text size="sm" fw={500}>
                            {aiCheckResult.analysis.humanSentences} kalimat
                          </Text>
                        </Group>

                        <Group justify="space-between">
                          <Group gap="xs">
                            <Box
                              style={{
                                width: "12px",
                                height: "12px",
                                borderRadius: "2px",
                                backgroundColor: "#ffd43b",
                              }}
                            />
                            <Text size="sm">Mixed</Text>
                          </Group>
                          <Text size="sm" fw={500}>
                            {aiCheckResult.analysis.mixedSentences} kalimat
                          </Text>
                        </Group>

                        <Group justify="space-between">
                          <Group gap="xs">
                            <Box
                              style={{
                                width: "12px",
                                height: "12px",
                                borderRadius: "2px",
                                backgroundColor: "#ff6b6b",
                              }}
                            />
                            <Text size="sm">AI</Text>
                          </Group>
                          <Text size="sm" fw={500}>
                            {aiCheckResult.analysis.aiSentences} kalimat
                          </Text>
                        </Group>
                      </Stack>
                    </Paper>

                    {/* Detail analisis */}
                    <Paper
                      p="md"
                      withBorder
                      style={{
                        backgroundColor:
                          computedColorScheme === "dark"
                            ? "#2a2a2a"
                            : "#f8f9fa",
                        borderRadius: "12px",
                      }}
                    >
                      <Stack gap="sm">
                        <Text size="sm" fw={600} mb="xs">
                          📝 Detail Analisis
                        </Text>

                        <Group justify="space-between">
                          <Text size="sm" fw={500}>
                            📝 Panjang Teks:
                          </Text>
                          <Text size="sm">
                            {aiCheckResult.analysis.textLength.toLocaleString()}{" "}
                            karakter
                          </Text>
                        </Group>

                        <Group justify="space-between">
                          <Text size="sm" fw={500}>
                            📊 Jumlah Kalimat:
                          </Text>
                          <Text size="sm">
                            {aiCheckResult.analysis.sentences}
                          </Text>
                        </Group>

                        <Group justify="space-between">
                          <Text size="sm" fw={500}>
                            📏 Rata-rata Panjang:
                          </Text>
                          <Text size="sm">
                            {aiCheckResult.analysis.avgSentenceLength} kata
                          </Text>
                        </Group>

                        <Group justify="space-between">
                          <Text size="sm" fw={500}>
                            🎯 Kompleksitas:
                          </Text>
                          <Badge
                            color={
                              aiCheckResult.analysis.complexity === "High"
                                ? "red"
                                : aiCheckResult.analysis.complexity === "Medium"
                                ? "yellow"
                                : "green"
                            }
                            variant="filled"
                          >
                            {aiCheckResult.analysis.complexity}
                          </Badge>
                        </Group>

                        <Group justify="space-between">
                          <Text size="sm" fw={500}>
                            🔍 Confidence:
                          </Text>
                          <Text size="sm" fw={600} c="blue">
                            {aiCheckResult.confidence}%
                          </Text>
                        </Group>
                      </Stack>
                    </Paper>
                  </Stack>
                </Grid.Col>

                {/* Right Column - Text Highlight Preview */}
                <Grid.Col span={6}>
                  <Stack gap="md">
                    <Paper
                      p="md"
                      withBorder
                      style={{
                        backgroundColor:
                          computedColorScheme === "dark"
                            ? "#2a2a2a"
                            : "#f8f9fa",
                        borderRadius: "12px",
                        height: "400px",
                      }}
                    >
                      <Stack gap="sm" style={{ height: "100%" }}>
                        <Group justify="space-between" align="center">
                          <Text size="sm" fw={600}>
                            🎨 Highlighted Text Preview
                          </Text>
                          <Group gap="xs">
                            <Group gap="xs">
                              <Box
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "2px",
                                  backgroundColor: "#51cf66",
                                }}
                              />
                              <Text size="xs">Human</Text>
                            </Group>
                            <Group gap="xs">
                              <Box
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "2px",
                                  backgroundColor: "#ffd43b",
                                }}
                              />
                              <Text size="xs">Mixed</Text>
                            </Group>
                            <Group gap="xs">
                              <Box
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "2px",
                                  backgroundColor: "#ff6b6b",
                                }}
                              />
                              <Text size="xs">AI</Text>
                            </Group>
                          </Group>
                        </Group>

                        <ScrollArea
                          style={{
                            flex: 1,
                            border: "1px solid #ddd",
                            borderRadius: "8px",
                            padding: "12px",
                            backgroundColor:
                              computedColorScheme === "dark"
                                ? "#1a1a1a"
                                : "#ffffff",
                          }}
                        >
                          <div
                            style={{
                              fontSize: "13px",
                              lineHeight: 1.6,
                              fontFamily:
                                "system-ui, -apple-system, sans-serif",
                            }}
                            dangerouslySetInnerHTML={{
                              __html: aiCheckResult.highlightedContent,
                            }}
                          />
                        </ScrollArea>

                        <Text size="xs" c="dimmed" ta="center">
                          Kalimat dengan warna menunjukkan tingkat deteksi AI
                        </Text>
                      </Stack>
                    </Paper>
                  </Stack>
                </Grid.Col>
              </Grid>

              {/* Rekomendasi */}
              <Alert
                color={aiCheckResult.isHuman ? "green" : "orange"}
                title="💡 Rekomendasi"
                icon={<IconBulb size={20} />}
                styles={{ root: { borderRadius: "12px" } }}
              >
                <Text size="sm">{aiCheckResult.recommendation}</Text>
              </Alert>

              {/* Conditional content berdasarkan hasil AI */}
              {aiCheckResult.isHuman ? (
              /* Jika AI detection <= 10% - tampilkan input assignment code */
              <Stack gap="md">
                <Alert
                  color="green"
                  title="🎉 Konten Anda Lolos!"
                  icon={<IconCircleCheck size={20} />}
                  styles={{
                    root: {
                      borderRadius: "12px",
                      background:
                        "linear-gradient(135deg, rgba(64, 192, 87, 0.1), rgba(81, 207, 102, 0.1))",
                      border: "1px solid rgba(64, 192, 87, 0.3)",
                    },
                  }}
                >
                  <Text size="sm">
                    Artikel Anda terdeteksi sebagai konten original dan siap
                    untuk dikirim. Mohon masukkan kode assignment untuk
                    melanjutkan proses pengiriman.
                  </Text>
                </Alert>

                {/* Enhanced Assignment Code Input dengan Validasi */}
                <Stack gap="xs">
                  <TextInput
                    label="Kode Assignment"
                    placeholder="Masukkan kode assignment..."
                    value={assignmentCode}
                    onChange={(e) => setAssignmentCode(e.currentTarget.value)}
                    size="md"
                    styles={{
                      input: { 
                        borderRadius: "8px", 
                        fontSize: "16px",
                        borderColor: codeValidation.valid ? '#40c057' : (codeValidation.message && !codeValidation.valid ? '#fa5252' : undefined)
                      },
                      label: { fontWeight: 600, marginBottom: "8px" },
                    }}
                    leftSection={<IconNumber size={18} />}
                    rightSection={isValidatingCode && <Loader size={16} />}
                    required
                  />
      
                  {/* Validation Message */}
                  {codeValidation.message && (
                    <Text 
                      size="sm" 
                      c={codeValidation.valid ? "green" : "red"}
                      style={{ 
                        marginTop: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      {codeValidation.valid ? '✅' : '❌'} {" "} {codeValidation.message}
                    </Text>
                  )}

                  {/* Assignment Details jika valid */}
                  {codeValidation.valid && codeValidation.assignment && (
                    <Paper
                      p="sm"
                      withBorder
                      style={{
                        backgroundColor: 'rgba(64, 192, 87, 0.05)',
                        borderColor: 'rgba(64, 192, 87, 0.2)',
                        borderRadius: "8px",
                      }}
                    >
                      <Stack gap="xs">
                        <Group justify="space-between">
                          <Text size="sm" fw={600}>📚 {codeValidation.assignment?.title}</Text>
                          <Badge color="green" variant="light" size="sm">
                            Minggu {codeValidation.assignment?.weekNumber}
                          </Badge>
                        </Group>
                        
                        {codeValidation.assignment.dueDate && (
                          <Text size="xs" c="dimmed">
                            📅 Due: {new Date(codeValidation.assignment.dueDate).toLocaleDateString('id-ID', {
                              weekday: 'long',
                              year: 'numeric', 
                              month: 'long',
                              day: 'numeric'
                            })}
                            {codeValidation.assignment.isOverdue && (
                              <Text span c="red" fw={500}> (Terlambat)</Text>
                            )}
                          </Text>
                        )}
                      </Stack>
                    </Paper>
                  )}
                </Stack>

                <Group justify="center" mt="lg" gap="md">
                  <Button
                    variant="outline"
                    color="gray"
                    size="md"
                    radius="md"
                    px={32}
                    leftSection={<IconX size={18} />}
                    onClick={closeAIResultModal}
                  >
                    Cancel
                  </Button>

                  <Button
                    variant="filled"
                    color="green"
                    size="md"
                    radius="md"
                    px={32}
                    leftSection={<IconSend size={18} />}
                    onClick={handleSubmitToTeacher}
                    disabled={!codeValidation.valid || isSubmitting}
                    loading={isSubmitting}
                    style={{
                      background: codeValidation.valid 
                        ? "linear-gradient(135deg, #40c057, #51cf66)"
                        : "linear-gradient(135deg, #868e96, #adb5bd)",
                      boxShadow: codeValidation.valid 
                        ? "0 4px 16px rgba(64, 192, 87, 0.3)"
                        : "none",
                    }}
                  >
                    {isSubmitting ? "Mengirim..." : "Kirim Sekarang"}
                  </Button>
                </Group>
              </Stack>
            ) : (
                /* Jika AI detection > 10% - tampilkan pesan revisi */
                <Stack gap="md">
                  <Alert
                    color="red"
                    title="❌ Mohon untuk Direvisi"
                    icon={<IconAlertCircle size={20} />}
                    styles={{
                      root: {
                        borderRadius: "12px",
                        background:
                          "linear-gradient(135deg, rgba(250, 82, 82, 0.1), rgba(255, 107, 107, 0.1))",
                        border: "1px solid rgba(250, 82, 82, 0.3)",
                      },
                    }}
                  >
                    <Text size="sm">
                      Konten Anda terdeteksi menggunakan AI yang berlebihan (
                      {aiCheckResult.percentage}%). Silakan revisi artikel Anda
                      dengan fokus pada bagian yang disorot merah dan kuning
                      sebelum dapat dikirim.
                    </Text>
                  </Alert>

                  <Paper
                    p="md"
                    withBorder
                    style={{
                      backgroundColor:
                        computedColorScheme === "dark" ? "#2a2a2a" : "#fff5f5",
                      borderRadius: "12px",
                      border: "1px solid rgba(250, 82, 82, 0.2)",
                    }}
                  >
                    <Stack gap="xs">
                      <Text size="sm" fw={600} c="red">
                        💡 Tips untuk Mengurangi Deteksi AI:
                      </Text>
                      <Text size="xs" c="dimmed">
                        • Fokus pada bagian yang disorot merah (AI) dan kuning
                        (Mixed)
                      </Text>
                      <Text size="xs" c="dimmed">
                        • Gunakan gaya penulisan yang lebih personal dan natural
                      </Text>
                      <Text size="xs" c="dimmed">
                        • Variasikan panjang kalimat dan struktur paragraf
                      </Text>
                      <Text size="xs" c="dimmed">
                        • Tambahkan pengalaman atau perspektif pribadi
                      </Text>
                      <Text size="xs" c="dimmed">
                        • Gunakan contoh spesifik dan detail yang relevan
                      </Text>
                    </Stack>
                  </Paper>

                  <Center mt="lg">
                    <Button
                      variant="filled"
                      color="blue"
                      size="md"
                      radius="md"
                      px={32}
                      leftSection={<IconEdit size={18} />}
                      onClick={handleBackToRevision}
                      style={{
                        background: "linear-gradient(135deg, #007BFF, #0056b3)",
                        boxShadow: "0 4px 16px rgba(0, 123, 255, 0.3)",
                      }}
                    >
                      Kembali untuk Revisi
                    </Button>
                  </Center>
                </Stack>
              )}

              {/* Footer dengan branding */}
              <Center>
                <Group gap="xs" align="center">
                  <IconRobot size={16} color="#007BFF" />
                  <Text size="xs" c="dimmed">
                    Powered by GPTZero AI Detection
                  </Text>
                </Group>
              </Center>
            </Stack>
          )}
        </Modal>

        {/* ============================
            MODAL - BIBLIOGRAPHY
            ============================ */}
        <Modal
          opened={bibliographyModalOpened}
          onClose={closeBibliographyModal}
          title={
            <Group align="center" gap="sm">
              <IconList size={20} color="#007BFF" />
              <Text fw={600} size="lg">
                {editingBibliography
                  ? "Edit Daftar Pustaka"
                  : "Tambah Daftar Pustaka"}
              </Text>
            </Group>
          }
          size="lg"
          centered
        >
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              Isi informasi untuk menambah ke daftar pustaka. Item akan diberi
              nomor [{editingBibliography?.number || nextNumber}].
            </Text>

            <TextInput
              label="Penulis*"
              placeholder="Nama penulis"
              value={bibliographyForm.author}
              onChange={(e) =>
                setBibliographyForm((prev) => ({
                  ...prev,
                  author: e.currentTarget.value,
                }))
              }
              required
            />

            <TextInput
              label="Judul*"
              placeholder="Judul karya"
              value={bibliographyForm.title}
              onChange={(e) =>
                setBibliographyForm((prev) => ({
                  ...prev,
                  title: e.currentTarget.value,
                }))
              }
              required
            />

            <Group grow>
              <TextInput
                label="Tahun*"
                placeholder="Tahun publikasi"
                value={bibliographyForm.year}
                onChange={(e) =>
                  setBibliographyForm((prev) => ({
                    ...prev,
                    year: e.currentTarget.value,
                  }))
                }
                required
              />
              <TextInput
                label="Penerbit"
                placeholder="Nama penerbit"
                value={bibliographyForm.publisher}
                onChange={(e) =>
                  setBibliographyForm((prev) => ({
                    ...prev,
                    publisher: e.currentTarget.value,
                  }))
                }
              />
            </Group>

            <TextInput
              label="Jurnal"
              placeholder="Nama jurnal (jika artikel jurnal)"
              value={bibliographyForm.journal}
              onChange={(e) =>
                setBibliographyForm((prev) => ({
                  ...prev,
                  journal: e.currentTarget.value,
                }))
              }
            />

            <Group grow>
              <TextInput
                label="Volume"
                placeholder="Volume"
                value={bibliographyForm.volume}
                onChange={(e) =>
                  setBibliographyForm((prev) => ({
                    ...prev,
                    volume: e.currentTarget.value,
                  }))
                }
              />
              <TextInput
                label="Halaman"
                placeholder="Rentang halaman"
                value={bibliographyForm.pages}
                onChange={(e) =>
                  setBibliographyForm((prev) => ({
                    ...prev,
                    pages: e.currentTarget.value,
                  }))
                }
              />
            </Group>

            <TextInput
              label="URL"
              placeholder="Alamat website (jika sumber online)"
              value={bibliographyForm.url}
              onChange={(e) =>
                setBibliographyForm((prev) => ({
                  ...prev,
                  url: e.currentTarget.value,
                }))
              }
            />

            <TextInput
              label="DOI"
              placeholder="Digital Object Identifier"
              value={bibliographyForm.doi}
              onChange={(e) =>
                setBibliographyForm((prev) => ({
                  ...prev,
                  doi: e.currentTarget.value,
                }))
              }
            />

            {/* Preview */}
            {bibliographyForm.author &&
              bibliographyForm.title &&
              bibliographyForm.year && (
                <Paper
                  p="sm"
                  style={{
                    backgroundColor:
                      computedColorScheme === "dark" ? "#2a2a2a" : "#f8f9fa",
                  }}
                >
                  <Text size="xs" fw={600} mb="xs">
                    Preview:
                  </Text>
                  <Text size="xs" style={{ fontFamily: "monospace" }}>
                    [{editingBibliography?.number || nextNumber}]{" "}
                    <ItalicText text={formatBibliography({
                      id: "",
                      number: editingBibliography?.number || nextNumber,
                      ...bibliographyForm,
                      createdAt: new Date(),
                    } as Bibliography)} />
                  </Text>
                </Paper>
              )}

            <Group justify="flex-end" mt="md">
              <Button variant="outline" onClick={closeBibliographyModal}>
                Batal
              </Button>
              <Button
                onClick={saveBibliography}
                disabled={
                  !bibliographyForm.author ||
                  !bibliographyForm.title ||
                  !bibliographyForm.year
                }
              >
                {editingBibliography ? "Update" : "Simpan"}
              </Button>
            </Group>
          </Stack>
        </Modal>

        <Modal
          opened={opened}
          onClose={handlePdfClose}
          title="Lihat Artikel"
          size="90%"
          padding="sm"
          centered
          overlayProps={{ blur: 3 }}
          styles={{
            content: {
              height: '90vh',
              display: 'flex',
              flexDirection: 'column',
              padding: 0,
              position: 'relative',
            },
            body: {
              flex: 1,
              overflow: 'hidden',
              padding: 0,
              position: 'relative',
            },
          }}
        >
          {selectedPDF && (
            <div style={{ height: '100%', position: 'relative' }}>
              <WebViewer
                fileUrl={selectedPDF} 
                onAnalytics={handleAnalytics} 
              />
            </div>
          )}
        </Modal>

        {/* ============================
            CSS ANIMATIONS
            ============================ */}
        <style jsx global>{`
          @keyframes pulse {
            0% {
              transform: scale(1);
              box-shadow: 0 8px 32px rgba(0, 123, 255, 0.3);
            }
            50% {
              transform: scale(1.12);
              box-shadow: 0 12px 40px rgba(0, 123, 255, 0.5);
            }
            100% {
              transform: scale(1);
              box-shadow: 0 8px 32px rgba(0, 123, 255, 0.3);
            }
          }
        `}</style>

        {/* Mobile bottom bar: switch between Outline, the editor and the
            side panel (references, bibliography, history, notes). */}
        {isMobile && (
          <nav
            className="writer-mobile-nav"
            aria-label="Navigasi writer"
            data-scheme={computedColorScheme}
          >
            {([
              { key: 'outline', label: 'Outline', icon: <IconList size={20} /> },
              { key: 'tulis', label: 'Tulis', icon: <IconEdit size={20} /> },
              { key: 'panel', label: 'Referensi', icon: <IconBooks size={20} /> },
            ] as const).map((item) => (
              <button
                key={item.key}
                type="button"
                className="writer-mobile-nav-btn"
                data-active={mobileView === item.key || undefined}
                aria-current={mobileView === item.key ? 'page' : undefined}
                onClick={() => setMobileView(item.key)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.key === 'outline' && headings.length > 0 && (
                  <span className="writer-mobile-nav-count">{headings.length}</span>
                )}
                {item.key === 'panel' && bibliographyList.length > 0 && (
                  <span className="writer-mobile-nav-count">{bibliographyList.length}</span>
                )}
              </button>
            ))}
          </nav>
        )}
      </AppShell.Main>

      {/* Activity Log Modal */}
      {isClient && (
        <ActivityLog
          opened={activityLogOpened}
          onClose={closeActivityLog}
          activities={activities}
          onClearAll={() => {
            clearActivityLog();
            logTransform('Log Dibersihkan', 'Semua riwayat aktivitas telah dihapus');
          }}
          onExport={exportLog}
          onRunVoiceCommand={async (name, args) => {
            // Close the log so the result is visible in the editor.
            closeActivityLog();
            const editor = editorRef.current;
            if (!editor) return { ok: false, message: 'Editor belum siap.' };
            return editor.runVoiceCommand(name, args);
          }}
        />
      )}

      {/* Keyboard Shortcuts Modal */}
      <KeyboardShortcutsModal
        opened={shortcutsModalOpened}
        onClose={() => setShortcutsModalOpened(false)}
      />

      {/* Draft Quick Access Modal */}
      <DraftQuickAccessModal
        opened={draftQuickAccessOpened}
        onClose={() => setDraftQuickAccessOpened(false)}
        onSelectDraft={(draftId) => {
          // Navigate to selected draft
          router.push(`/project/${sessionIdN}/draft?draftId=${draftId}`);
        }}
        onCreateNew={() => {
          // Clear current draft and create new
          setDraftTitle('');
          setDraftContent('');
          setOutlineData([]);
          setBibliographyList([]);
          setSelectedSection('');
          setGeneratedContent('');
          
          if (editorRef.current) {
            const editor = editorRef.current.getEditor();
            editor.replaceBlocks(editor.document, [
              {
                type: "paragraph",
                content: "",
              },
            ]);
          }
          
          // Close modal and show notification
          setDraftQuickAccessOpened(false);
          notifications.show({
            title: "📝 Draft Baru Dibuat",
            message: "Siap untuk mulai menulis draft baru Anda!",
            color: "green",
            autoClose: 3000,
          });
        }}
      />

      {/* Node Text Input Modal */}
      <Modal
        opened={nodeTypeModalOpened}
        onClose={() => setNodeTypeModalOpened(false)}
        title={`Tambah ${selectedNodeType === 'title' ? 'Judul' : selectedNodeType === 'subtitle' ? 'Sub-Judul' : 'Paragraf'}`}
        centered
        size="md"
      >
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            Masukkan teks untuk {selectedNodeType === 'title' ? 'judul' : selectedNodeType === 'subtitle' ? 'sub-judul' : 'paragraf'} baru:
          </Text>

          <TextInput
            placeholder={`Tulis ${selectedNodeType === 'title' ? 'judul' : selectedNodeType === 'subtitle' ? 'sub-judul' : 'paragraf'} di sini...`}
            value={nodeText}
            onChange={(e) => setNodeText(e.target.value)}
            data-autofocus
            size="md"
            maxLength={selectedNodeType === 'title' ? 50 : selectedNodeType === 'subtitle' ? 70 : 100}
          />

          <Text size="xs" c="dimmed">
            Maksimal {selectedNodeType === 'title' ? '50' : selectedNodeType === 'subtitle' ? '70' : '100'} karakter
            ({nodeText.length} karakter)
          </Text>

          <Group justify="space-between" mt="md">
            <Button variant="light" onClick={() => setNodeTypeModalOpened(false)}>
              Kembali
            </Button>
            <Button
              onClick={handleAddNode}
              disabled={!nodeText.trim()}
              color={selectedNodeType === 'title' ? 'green' : selectedNodeType === 'subtitle' ? 'yellow' : 'gray'}
            >
              Tambah {selectedNodeType === 'title' ? 'Judul' : selectedNodeType === 'subtitle' ? 'Sub-Judul' : 'Paragraf'}
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Node Detail Modal */}
      <Modal
        opened={nodeDetailModalOpened}
        onClose={() => setNodeDetailModalOpened(false)}
        title="Detail Node"
        centered
        size="lg"
      >
        <Stack gap="md">
          {selectedNodeDetail && (
            <>
              <Text size="lg" fw={600}>{selectedNodeDetail.text}</Text>
              <Badge color="blue" variant="light">
                Level: H{selectedNodeDetail.level}
              </Badge>
              <Text size="sm" c="dimmed">
                ID: {selectedNodeDetail.id}
              </Text>
              <Divider />
              <Text size="sm">
                Node ini merupakan {selectedNodeDetail.level === 1 ? 'judul utama' :
                selectedNodeDetail.level === 2 ? 'sub-judul' : 'heading level ' + selectedNodeDetail.level}
                dalam struktur artikel Anda.
              </Text>
            </>
          )}

          <Group justify="flex-end" mt="md">
            <Button variant="light" onClick={() => setNodeDetailModalOpened(false)}>
              Tutup
            </Button>
          </Group>
        </Stack>
      </Modal>

      <ShareDraftModal
        opened={shareModalOpened}
        onClose={() => setShareModalOpened(false)}
        writerSessionId={writerSession?.id ?? ''}
        isOwner={!!writerSession && !!dropdownUser && writerSession.userId === dropdownUser.id}
      />

      <ReferenceUploadModal
        opened={referenceUploadOpen || !!attachPdfTo}
        onClose={() => {
          setReferenceUploadOpen(false);
          setAttachPdfTo(null);
        }}
        projectId={writerSession?.id ?? projectId}
        attachTo={
          attachPdfTo?.article
            ? {
                articleId: attachPdfTo.article.id,
                title: attachPdfTo.article.title || attachPdfTo.title,
                author: attachPdfTo.article.author,
                year: attachPdfTo.article.year,
                doi: attachPdfTo.article.doi,
                abstract: attachPdfTo.article.abstract,
                keywords: attachPdfTo.article.keywords,
              }
            : null
        }
        onUploaded={({ articleId, replacedArticleId }) => {
          // Citations of the old PDF-less reference now point at the new one.
          if (replacedArticleId && articleId) {
            setBibliographyList((prev) =>
              remapBibliographySource(prev, replacedArticleId, articleId)
            );
          }
          if (articleId) {
            broadcastRefChange(
              replacedArticleId
                ? { kind: 'replace', articleId, replacedArticleId, title: attachPdfTo?.article?.title || attachPdfTo?.title || '' }
                : { kind: 'add', articleId, title: '' }
            );
          }
          void getArticle();
        }}
      />

      <ReferenceUploadModal
        opened={!!editRefOf?.article}
        onClose={() => setEditRefOf(null)}
        projectId={writerSession?.id ?? projectId}
        editOf={
          editRefOf?.article
            ? {
                articleId: editRefOf.article.id,
                title: editRefOf.article.title || editRefOf.title,
                author: editRefOf.article.author,
                year: editRefOf.article.year,
                doi: editRefOf.article.doi,
                abstract: editRefOf.article.abstract,
                keywords: editRefOf.article.keywords,
              }
            : null
        }
        onUploaded={() => {}}
        citedAs={
          editRefOf?.article
            ? bibliographyList.filter((b) => b.sourceId === editRefOf.article?.id).map((b) => b.number)
            : []
        }
        startWithDeleteConfirm={editRefConfirmDelete}
        onEdited={(updated) => {
          if (updated) {
            applyEditedReference(updated);
            broadcastRefChange({ kind: 'edit', articleId: updated.id, title: updated.title, article: updated });
          }
          void getArticle();
        }}
        onDeleted={(articleId) => {
          const title = editRefOf?.article?.title || editRefOf?.title || '';
          // Daftar Pustaka entries are kept as they are (they hold their own
          // copy of the details), so existing citations [n] don't change.
          setArticle((prev) => prev.filter((a) => a.article?.id !== articleId));
          setEditRefOf(null);
          broadcastRefChange({ kind: 'delete', articleId, title });
        }}
      />


    </AppShell>
  );
}

/** Daftar Pustaka text with its "*…*" marks shown as italics (not as asterisks). */
function ItalicText({ text }: { text: string }) {
  return (
    <>
      {italicParts(text).map((part, i) =>
        part.italic ? <em key={i}>{part.text}</em> : <Fragment key={i}>{part.text}</Fragment>
      )}
    </>
  );
}
