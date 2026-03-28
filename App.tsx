import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings, Search, Youtube, BarChart3,
  FileText, Download, CheckSquare, Square,
  RefreshCw, ChevronRight, History, Zap, ChevronDown, ChevronUp,
  Eye, Calendar, Filter, Hash, Database,
  LayoutDashboard, X, Check, Link,
  Anchor, Clock, TrendingUp, Heart, Trash2, Image, Copy
} from 'lucide-react';

import { AppSettings, VideoItem, ChannelInfo, AnalysisResult, HistoryItem } from './types';
import { extractChannelIdOrHandle, fetchChannelDetails, fetchChannelVideos, searchYouTubeChannels } from './services/youtubeService';
import { secureSave, secureLoad } from './services/storageUtils';

// --- Theme Constants ---
const THEME = {
  bg: 'bg-[#0B1121]', // Deep Navy
  sidebar: 'bg-[#0f1623]',
  card: 'bg-[#151e2e]',
  cardHover: 'hover:bg-[#1a2436]',
  border: 'border-[#243045]',
  accent: 'text-yellow-400',
  accentBg: 'bg-yellow-400',
  accentHover: 'hover:bg-yellow-300',
  textMain: 'text-slate-100',
  textMuted: 'text-slate-400',
};

// --- Sub-components ---

const Modal = ({ isOpen, onClose, title, children }: { isOpen: boolean; onClose: () => void; title: string; children?: React.ReactNode }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className={`${THEME.card} border ${THEME.border} rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden transform transition-all`}>
        <div className={`p-5 border-b ${THEME.border} flex justify-between items-center`}>
          <h3 className={`font-bold ${THEME.accent} tracking-wide uppercase flex items-center gap-2`}>
            <Settings size={18} /> {title}
          </h3>
          <button onClick={onClose} className={`${THEME.textMuted} hover:text-white transition-colors`}>
            <X size={20} />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

const SectionHeader = ({ title, icon: Icon, rightContent, children }: { title: string; icon: any; rightContent?: React.ReactNode; children?: React.ReactNode }) => (
  <div className={`flex items-center justify-between mb-6 pb-2 border-b ${THEME.border}`}>
    <div className="flex items-center gap-3">
      <div className={`p-2 rounded-lg bg-yellow-400/10 ${THEME.accent}`}>
        <Icon size={20} />
      </div>
      <h2 className="text-xl font-bold text-white tracking-tight uppercase">{title}</h2>
      {children}
    </div>
    {rightContent}
  </div>
);

const HighlightText = ({ text, highlight }: { text: string; highlight: string }) => {
  if (!highlight.trim()) return <>{text}</>;
  const regex = new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, i) =>
        regex.test(part) ? (
          <mark key={i} className="bg-yellow-400 text-black rounded-sm px-0.5">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
};

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  const d = date.getDate().toString().padStart(2, '0');
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
};

const getDaysAgo = (dateStr: string) => {
  const date = new Date(dateStr);
  const now = new Date();
  const diffTime = Math.abs(now.getTime() - date.getTime());
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
};

const ProfileItem = ({ label, value, icon: Icon }: { label: string; value: string; icon?: any }) => (
  <div className="space-y-1">
    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider flex items-center gap-1.5">
      {Icon && <Icon size={10} />} {label}
    </div>
    <div className="text-sm text-slate-200 leading-relaxed min-h-[1.25rem]">{value || '---'}</div>
  </div>
);

// --- Constants ---
const EMPTY_ANALYSIS: AnalysisResult = {
  niche: '',
  contentPillars: [],
  keywordGroups: [],
  titleFormulaGroups: [],
  pillarGroups: [],
  proposedChannelName: '',
  channelNameRationale: ''
};

const DATE_STEPS = [7, 30, 90, 120, 180, 360];
const VPD_STEPS = [0, 100, 500, 1000, 1500, 2000];
const VIEWS_STEPS = [0, 200000, 400000, 600000, 800000, 1000000];

// --- Main App ---

export default function App() {
  // State: Settings
  const [settings, setSettings] = useState<AppSettings>({ youtubeApiKey: '', geminiApiKey: '', storageApiKey: '', scanLimit: 50, showTooltips: true });
  const [showSettings, setShowSettings] = useState(false);

  // State: Input & Data
  const [urlInput, setUrlInput] = useState('');
  const [channelInfo, setChannelInfo] = useState<ChannelInfo | null>(null);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // State: Filtering
  const [filterMinViews, setFilterMinViews] = useState(0);
  const [filterMinVpd, setFilterMinVpd] = useState(0);
  const [filterDays, setFilterDays] = useState(90); // Default 3 months
  const [filterMinOutlier, setFilterMinOutlier] = useState(0);
  const [titleSearch, setTitleSearch] = useState('');

  // State: Analysis
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult>(EMPTY_ANALYSIS);
  const [selectedReportVideoIds, setSelectedReportVideoIds] = useState<string[]>([]);
  const [selectedPillarIndices, setSelectedPillarIndices] = useState<number[]>([]);
  const [activeTab, setActiveTab] = useState<'data' | 'keywords' | 'report'>('data');

  // State: History
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(true);

  const [showKeywordModal, setShowKeywordModal] = useState(false);
  const [keywordRawText, setKeywordRawText] = useState('');
  const [selectedKeywords, setSelectedKeywords] = useState<Set<string>>(new Set());
  const [isKeywordsCollapsed, setIsKeywordsCollapsed] = useState(false);

  const [showTitleFormulaModal, setShowTitleFormulaModal] = useState(false);
  const [titleFormulaRawText, setTitleFormulaRawText] = useState('');
  const [selectedTitleFormulas, setSelectedTitleFormulas] = useState<Set<string>>(new Set());
  const [isTitleFormulasCollapsed, setIsTitleFormulasCollapsed] = useState(false);

  const [showPillarModal, setShowPillarModal] = useState(false);
  const [pillarRawText, setPillarRawText] = useState('');
  const [selectedPillars, setSelectedPillars] = useState<Set<string>>(new Set());
  const [isPillarsCollapsed, setIsPillarsCollapsed] = useState(false);
  const [isSearchingKeyword, setIsSearchingKeyword] = useState<string | null>(null);
  const [collapsedFormulaCategories, setCollapsedFormulaCategories] = useState<Set<string>>(new Set());
  const [maxChannelsPerSearch, setMaxChannelsPerSearch] = useState(6);
  const [minVideosFilter, setMinVideosFilter] = useState(70);
  const [minSubsFilter, setMinSubsFilter] = useState(4000);
  const [maxLatestVideoDays, setMaxLatestVideoDays] = useState(15);

  const parseKeywords = (text: string) => {
    const lines = text.split('\n');
    const groups: { category: string; keywords: string[] }[] = [];
    let currentCategory = 'Chung';
    let currentKeywords: string[] = [];

    lines.forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const isCategory = trimmed.endsWith(':') || trimmed.startsWith('#') || (/^[A-ZÀ-Ỹ\s0-9]+$/.test(trimmed) && !trimmed.startsWith('-') && !trimmed.startsWith('*') && trimmed.length > 3);

      if (isCategory) {
        if (currentKeywords.length > 0 || (currentCategory !== 'Chung' && currentCategory !== '')) {
          groups.push({ category: currentCategory.replace(/[:#]/g, '').trim(), keywords: currentKeywords });
        }
        currentCategory = trimmed;
        currentKeywords = [];
      } else {
        const kw = trimmed.replace(/^[-*•]\s*/, '').trim();
        if (kw) currentKeywords.push(kw);
      }
    });

    if (currentKeywords.length > 0 || (currentCategory !== 'Chung' && currentCategory !== '')) {
      groups.push({ category: currentCategory.replace(/[:#]/g, '').trim(), keywords: currentKeywords });
    }

    return groups;
  };

  const formatKeywordGroups = (groups: { category: string; keywords: string[] }[]) => {
    return groups.map(g => `${g.category}:\n${g.keywords.map(k => `- ${k}`).join('\n')}`).join('\n\n');
  };

  const formatTitleFormulaGroups = (groups: { category: string; formulas: string[] }[]) => {
    return groups.map(g => `${g.category}:\n${g.formulas.join('\n')}`).join('\n\n');
  };

  const handleKeywordSave = () => {
    if (!analysisResult) return;
    const groups = parseKeywords(keywordRawText);
    setAnalysisResult({ ...analysisResult, keywordGroups: groups });

    // Auto-select all new keywords
    const next = new Set(selectedKeywords);
    groups.forEach(g => {
      g.keywords.forEach(kw => next.add(`${g.category}:${kw}`));
    });
    setSelectedKeywords(next);

    setShowKeywordModal(false);
  };

  const deleteKeyword = (category: string, keyword: string) => {
    if (!analysisResult) return;

    // 1. Update Keyword Groups
    const nextGroups = (analysisResult.keywordGroups || []).map(group => {
      if (group.category === category) {
        return {
          ...group,
          keywords: group.keywords.filter(kw => kw !== keyword)
        };
      }
      return group;
    }).filter(group => group.keywords.length > 0);

    // 2. Update Title Formula Groups (Remove the entire group for this keyword)
    const nextFormulaGroups = (analysisResult.titleFormulaGroups || []).filter(group => group.category !== keyword);

    // Update state
    setAnalysisResult({
      ...analysisResult,
      keywordGroups: nextGroups,
      titleFormulaGroups: nextFormulaGroups
    });

    // Sync raw texts for both dialogs
    setKeywordRawText(formatKeywordGroups(nextGroups));
    setTitleFormulaRawText(formatTitleFormulaGroups(nextFormulaGroups));

    // 3. Update selection states
    const nextSelectedKeywords = new Set(selectedKeywords);
    nextSelectedKeywords.delete(`${category}:${keyword}`);
    setSelectedKeywords(nextSelectedKeywords);

    const nextSelectedFormulas = new Set(selectedTitleFormulas);
    const groupToBeDeleted = (analysisResult.titleFormulaGroups || []).find(g => g.category === keyword);
    if (groupToBeDeleted) {
      groupToBeDeleted.formulas.forEach(f => nextSelectedFormulas.delete(`${keyword}:${f}`));
    }
    setSelectedTitleFormulas(nextSelectedFormulas);
  };

  const toggleKeyword = (category: string, keyword: string) => {
    const key = `${category}:${keyword}`;
    const next = new Set(selectedKeywords);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedKeywords(next);
  };

  const searchKeywordChannels = async (groupCategory: string, keyword: string) => {
    if (!settings.youtubeApiKey) {
      setShowSettings(true);
      return;
    }
    setIsSearchingKeyword(keyword);
    try {
      const results = await searchYouTubeChannels(keyword, settings.youtubeApiKey, maxChannelsPerSearch, minVideosFilter, minSubsFilter, maxLatestVideoDays);
      if (results.length === 0) {
        alert('Không tìm thấy kênh nào cho từ khóa này.');
        return;
      }

      const formatNumber = (num: string) => {
        const n = parseInt(num, 10);
        if (isNaN(n)) return '0';
        if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
        return n.toString();
      };

      const formulas = results.map(r => {
        const statsStr = `${formatNumber(r.stats.videoCount)} video, ${formatNumber(r.stats.subscriberCount)} subs, ${r.stats.lastVideoDays !== null ? `${r.stats.lastVideoDays} ngày trước` : 'N/A'}`;
        const displayName = r.stats.handle ? `${r.title} (${r.stats.handle})` : r.title;
        return `${displayName}\nhttps://www.youtube.com/channel/${r.id}\n${statsStr}||${r.videoThumbnail || r.thumbnail}`;
      });
      const newGroup = { category: keyword, formulas };

      const nextGroups = [...(analysisResult.titleFormulaGroups || [])];
      const existingIdx = nextGroups.findIndex(g => g.category === keyword);
      if (existingIdx >= 0) {
        nextGroups[existingIdx] = { ...newGroup };
      } else {
        nextGroups.push(newGroup);
      }

      // 4. Clear existing formula selections for this keyword to avoid invalid states
      const nextSelectedFormulas = new Set(selectedTitleFormulas);
      const groupToClear = (analysisResult.titleFormulaGroups || []).find(g => g.category === keyword);
      if (groupToClear) {
        groupToClear.formulas.forEach(f => nextSelectedFormulas.delete(`${keyword}:${f}`));
      }
      setSelectedTitleFormulas(nextSelectedFormulas);

      const nextResult = { ...analysisResult, titleFormulaGroups: nextGroups };
      setAnalysisResult(nextResult);
      setTitleFormulaRawText(formatTitleFormulaGroups(nextGroups));
      
      // Auto-check the keyword checkbox after search
      const nextSelected = new Set(selectedKeywords);
      nextSelected.add(`${groupCategory}:${keyword}`); // We need groupCategory here
      setSelectedKeywords(nextSelected);

      alert(`Đã thêm ${results.length} kênh tìm kiếm được vào mục "Kết quả search từ khóa"`);
    } catch (err: any) {
      alert(`Lỗi khi tìm kiếm: ${err.message}`);
    } finally {
      setIsSearchingKeyword(null);
    }
  };

  const handleTitleFormulaSave = () => {
    if (!analysisResult) return;
    const rawGroups = parseKeywords(titleFormulaRawText);
    
    // Pair up Title + Link for the UI
    const groups = rawGroups.map(g => {
      const paired: string[] = [];
      const items = g.keywords; // coming from parseKeywords, which are the formula lines
      for (let i = 0; i < items.length; i++) {
        const current = items[i];
        const next = items[i + 1];
        const third = items[i + 2];
        
        // If current is NOT a link and NEXT is a link, look for a THIRD line (stats)
        if (next && (next.startsWith('http') || next.startsWith('www.')) && !(current.startsWith('http') || current.startsWith('www.'))) {
          let pairedStr = `${current}\n${next}`;
          if (third && (third.includes('video') || third.includes('subs') || third.includes('ngày trước'))) {
            pairedStr += `\n${third}`;
            i += 2;
          } else {
            i += 1;
          }
          paired.push(pairedStr);
        } else {
          paired.push(current);
        }
      }
      return {
        category: g.category,
        formulas: paired
      };
    });

    setAnalysisResult({ ...analysisResult, titleFormulaGroups: groups });

    // Auto-select all new formulas
    const next = new Set(selectedTitleFormulas);
    groups.forEach(g => {
      g.formulas.forEach(f => next.add(`${g.category}:${f}`));
    });
    setSelectedTitleFormulas(next);

    setShowTitleFormulaModal(false);
  };

  const toggleFormulaCategoryCollapse = (category: string) => {
    const next = new Set(collapsedFormulaCategories);
    if (next.has(category)) next.delete(category);
    else next.add(category);
    setCollapsedFormulaCategories(next);
  };

  const deleteTitleFormula = (category: string, formula: string) => {
    if (!analysisResult || !analysisResult.titleFormulaGroups) return;

    const nextGroups = analysisResult.titleFormulaGroups.map(group => {
      if (group.category === category) {
        return {
          ...group,
          formulas: group.formulas.filter(f => f !== formula)
        };
      }
      return group;
    }).filter(group => group.formulas.length > 0);

    setAnalysisResult({ ...analysisResult, titleFormulaGroups: nextGroups });
    setTitleFormulaRawText(formatTitleFormulaGroups(nextGroups));

    // Also remove from selected set
    const nextSelected = new Set(selectedTitleFormulas);
    nextSelected.delete(`${category}:${formula}`);
    setSelectedTitleFormulas(nextSelected);
  };

  const toggleTitleFormula = (category: string, formula: string) => {
    const key = `${category}:${formula}`;
    const next = new Set(selectedTitleFormulas);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedTitleFormulas(next);
  };

  const toggleTitleFormulaCategory = (category: string, formulas: string[]) => {
    const next = new Set(selectedTitleFormulas);
    const allSelected = formulas.every(f => next.has(`${category}:${f}`));

    if (allSelected) {
      formulas.forEach(f => next.delete(`${category}:${f}`));
    } else {
      formulas.forEach(f => next.add(`${category}:${f}`));
    }
    setSelectedTitleFormulas(next);
  };

  const handlePillarSetSave = () => {
    if (!analysisResult) return;
    const groups = parseKeywords(pillarRawText).map(g => ({
      category: g.category,
      pillars: g.keywords
    }));
    setAnalysisResult({ ...analysisResult, pillarGroups: groups });

    // Auto-select all new pillars
    const next = new Set(selectedPillars);
    groups.forEach(g => {
      g.pillars.forEach(p => next.add(`${g.category}:${p}`));
    });
    setSelectedPillars(next);

    setShowPillarModal(false);
  };

  const togglePillarSetItem = (category: string, pillar: string) => {
    const key = `${category}:${pillar}`;
    const next = new Set(selectedPillars);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedPillars(next);
  };

  const togglePillarSetCategory = (category: string, pillars: string[]) => {
    const next = new Set(selectedPillars);
    const allSelected = pillars.every(p => next.has(`${category}:${p}`));

    if (allSelected) {
      pillars.forEach(p => next.delete(`${category}:${p}`));
    } else {
      pillars.forEach(p => next.add(`${category}:${p}`));
    }
    setSelectedPillars(next);
  };

  const toggleCategory = (category: string, keywords: string[]) => {
    const next = new Set(selectedKeywords);
    const allSelected = keywords.every(kw => next.has(`${category}:${kw}`));

    if (allSelected) {
      keywords.forEach(kw => next.delete(`${category}:${kw}`));
    } else {
      keywords.forEach(kw => next.add(`${category}:${kw}`));
    }
    setSelectedKeywords(next);
  };

  // --- Effects ---
  const [appLoaded, setAppLoaded] = useState(false);

  // Load preserved Tab 2 and general state
  useEffect(() => {
    const savedSettings = secureLoad<AppSettings>('master_spy_settings_secure');
    if (savedSettings) {
      setSettings(savedSettings);
    } else {
      // Fallback to legacy if available (for migration/first time)
      const legacySettings = localStorage.getItem('master_spy_settings');
      if (legacySettings) setSettings(JSON.parse(legacySettings));
    }

    const savedHistory = secureLoad<HistoryItem[]>('master_spy_history_secure');
    if (savedHistory) {
      setHistory(savedHistory);
    } else {
      // Legacy fallback
      const legacyHistory = localStorage.getItem('master_spy_history');
      if (legacyHistory) setHistory(JSON.parse(legacyHistory));
    }

    // Load preserved Tab 2 and general state
    const savedAppState = secureLoad<any>('master_spy_app_state_secure');
    console.log('Persistence: loading state', savedAppState);
    if (savedAppState) {
      if (savedAppState.analysisResult) setAnalysisResult(savedAppState.analysisResult);
      if (savedAppState.selectedKeywords) setSelectedKeywords(new Set(savedAppState.selectedKeywords));
      if (savedAppState.selectedTitleFormulas) setSelectedTitleFormulas(new Set(savedAppState.selectedTitleFormulas));
      if (savedAppState.keywordRawText !== undefined) setKeywordRawText(savedAppState.keywordRawText);
      if (savedAppState.titleFormulaRawText !== undefined) setTitleFormulaRawText(savedAppState.titleFormulaRawText);
      if (savedAppState.isKeywordsCollapsed !== undefined) setIsKeywordsCollapsed(savedAppState.isKeywordsCollapsed);
      if (savedAppState.isTitleFormulasCollapsed !== undefined) setIsTitleFormulasCollapsed(savedAppState.isTitleFormulasCollapsed);
      if (savedAppState.collapsedFormulaCategories) setCollapsedFormulaCategories(new Set(savedAppState.collapsedFormulaCategories));
      if (savedAppState.activeTab) setActiveTab(savedAppState.activeTab);
      if (savedAppState.channelInfo) setChannelInfo(savedAppState.channelInfo);
      if (savedAppState.videos) setVideos(savedAppState.videos);
      if (savedAppState.urlInput !== undefined) setUrlInput(savedAppState.urlInput);
      if (savedAppState.selectedReportVideoIds) setSelectedReportVideoIds(savedAppState.selectedReportVideoIds);
      if (savedAppState.selectedPillarIndices) setSelectedPillarIndices(savedAppState.selectedPillarIndices);
      if (savedAppState.maxChannelsPerSearch !== undefined) setMaxChannelsPerSearch(savedAppState.maxChannelsPerSearch);
      if (savedAppState.minVideosFilter !== undefined) setMinVideosFilter(savedAppState.minVideosFilter);
      if (savedAppState.minSubsFilter !== undefined) setMinSubsFilter(savedAppState.minSubsFilter);
      if (savedAppState.maxLatestVideoDays !== undefined) setMaxLatestVideoDays(savedAppState.maxLatestVideoDays);
    }
    
    setAppLoaded(true);
  }, []);

  // Save Tab 2 and general state on changes
  useEffect(() => {
    // Prevent overwriting if we haven't loaded yet
    if (!appLoaded) return;
    
    const dataToSave = {
      analysisResult,
      selectedKeywords: Array.from(selectedKeywords),
      selectedTitleFormulas: Array.from(selectedTitleFormulas),
      keywordRawText,
      titleFormulaRawText,
      isKeywordsCollapsed,
      isTitleFormulasCollapsed,
      collapsedFormulaCategories: Array.from(collapsedFormulaCategories),
      activeTab,
      channelInfo,
      videos,
      urlInput,
      selectedReportVideoIds,
      selectedPillarIndices,
      maxChannelsPerSearch,
      minVideosFilter,
      minSubsFilter,
      maxLatestVideoDays
    };
    secureSave('master_spy_app_state_secure', dataToSave);
  }, [
    appLoaded,
    analysisResult,
    selectedKeywords,
    selectedTitleFormulas,
    keywordRawText,
    titleFormulaRawText,
    isKeywordsCollapsed,
    isTitleFormulasCollapsed,
    collapsedFormulaCategories,
    activeTab,
    channelInfo,
    videos,
    urlInput,
    selectedReportVideoIds,
    selectedPillarIndices,
    maxChannelsPerSearch,
    minVideosFilter,
    minSubsFilter,
    maxLatestVideoDays
  ]);


  // Reset video selections when filters change
  useEffect(() => {
    setVideos(prev => prev.map(v => ({ ...v, selected: false })));
  }, [filterMinViews, filterMinVpd, filterDays, titleSearch, filterMinOutlier]);

  const saveSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    secureSave('master_spy_settings_secure', newSettings);
    // Remove legacy to keep it clean
    localStorage.removeItem('master_spy_settings');
    setShowSettings(false);
  };

  const addToHistory = (info: ChannelInfo, vidCount: number) => {
    setHistory(prev => {
      // Remove existing entry for this channel if it exists
      const filtered = prev.filter(item => item.query !== info.id);

      const newItem: HistoryItem = {
        id: Date.now().toString(),
        timestamp: Date.now(),
        type: 'channel',
        query: info.id,
        channelTitle: info.title,
        videoCount: vidCount,
        filterMinViews,
        filterMinVpd,
        filterDays,
        filterMinOutlier
      };

      const newHistory = [newItem, ...filtered].slice(0, 15);
      secureSave('master_spy_history_secure', newHistory);
      localStorage.removeItem('master_spy_history'); // Clean legacy
      return newHistory;
    });
  };

  // --- Actions ---

  const executeScan = async (identifier: string) => {
    if (!settings.youtubeApiKey) {
      setShowSettings(true);
      return;
    }

    setIsLoading(true);
    setError(null);
    setChannelInfo(null);
    setVideos([]);
    setAnalysisResult(EMPTY_ANALYSIS);
    setActiveTab('data');

    try {
      let type: 'id' | 'handle' | 'video' = 'id';
      let value = identifier;

      if (identifier.includes('.') || identifier.includes('/')) {
        const extracted = extractChannelIdOrHandle(identifier);
        if (!extracted) throw new Error("Invalid YouTube URL");
        type = extracted.type;
        value = extracted.value;
      }

      const info = await fetchChannelDetails(value, type, settings.youtubeApiKey);
      setChannelInfo(info);

      const vids = await fetchChannelVideos(info.id, settings.youtubeApiKey, settings.scanLimit || 50, info.uploadsPlaylistId);
      setVideos(vids);

      addToHistory(info, vids.length);

    } catch (err: any) {
      setError(err.message || "Failed to scan channel");
    } finally {
      setIsLoading(false);
    }
  };

  const handleScanClick = () => {
    if (!urlInput.trim()) return;
    executeScan(urlInput);
  };

  const handleHistoryClick = (item: HistoryItem) => {
    setUrlInput(item.query);
    // Restore filters if they exist in history
    if (item.filterMinViews !== undefined) setFilterMinViews(item.filterMinViews);
    if (item.filterMinVpd !== undefined) setFilterMinVpd(item.filterMinVpd);
    if (item.filterDays !== undefined) setFilterDays(item.filterDays);
    if (item.filterMinOutlier !== undefined) setFilterMinOutlier(item.filterMinOutlier);
    
    executeScan(item.query);
  };

  const deleteHistoryItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setHistory(prev => {
      const newHistory = prev.filter(item => item.id !== id);
      secureSave('master_spy_history_secure', newHistory);
      return newHistory;
    });
  };

  const filteredVideos = videos.filter(v => {
    const pubDate = new Date(v.publishedAt);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - filterDays);
    const views = parseInt(v.viewCount || '0', 10);

    // Calculate views per day
    const daysSincePublished = Math.max(1, Math.floor((new Date().getTime() - pubDate.getTime()) / (1000 * 60 * 60 * 24)));
    const vpd = views / daysSincePublished;

    // Calculate Outlier Score
    let outlierScore = 0;
    if (channelInfo) {
      const avgViews = parseInt(channelInfo.viewCount || '0') / (parseInt(channelInfo.videoCount || '1') || 1);
      outlierScore = views / avgViews;
    }

    const matchesTitle = v.title.toLowerCase().includes(titleSearch.toLowerCase());
    return pubDate >= cutoffDate && views >= filterMinViews && vpd >= filterMinVpd && outlierScore >= filterMinOutlier && matchesTitle;
  });

  const toggleSelectVideo = (id: string) => {
    setVideos(prev => prev.map(v => v.id === id ? { ...v, selected: !v.selected } : v));
  };

  const toggleSelectAll = () => {
    const allSelected = filteredVideos.every(v => v.selected);
    setVideos(prev => prev.map(v =>
      filteredVideos.find(fv => fv.id === v.id)
        ? { ...v, selected: !allSelected }
        : v
    ));
  };


  const toggleReportVideo = (id: string) => {
    setSelectedReportVideoIds(prev =>
      prev.includes(id) ? prev.filter(vid => vid !== id) : [...prev, id]
    );
  };

  const togglePillar = (index: number) => {
    setSelectedPillarIndices(prev =>
      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
    );
  };

  const exportData = (format: 'txt' | 'json') => {
    if (!analysisResult) return;

    const dataToExport = {
      ...analysisResult
    };

    let content = '';
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `SpyReport_${channelInfo?.title || 'Export'}_${dateStr}.${format}`;

    if (format === 'json') {
      const filteredGroups = (analysisResult.keywordGroups || []).map(g => ({
        ...g,
        keywords: g.keywords.filter(kw => selectedKeywords.has(`${g.category}:${kw}`))
      })).filter(g => g.keywords.length > 0);

      const filteredTitleGroups = (analysisResult.titleFormulaGroups || []).map(g => ({
        ...g,
        formulas: g.formulas.filter(f => selectedTitleFormulas.has(`${g.category}:${f}`))
      })).filter(g => g.formulas.length > 0);

      const filteredPillarGroups = (analysisResult.pillarGroups || []).map(g => ({
        ...g,
        pillars: g.pillars.filter(p => selectedPillars.has(`${g.category}:${p}`))
      })).filter(g => g.pillars.length > 0);

      content = JSON.stringify({ ...dataToExport, keywordGroups: filteredGroups, titleFormulaGroups: filteredTitleGroups, pillarGroups: filteredPillarGroups }, null, 2);
    } else {
      content = `SPY REPORT: ${channelInfo?.title}\n`;
      content += `PILLARS: ${dataToExport.contentPillars.map(p => `${p.title} (${p.percentage}%)`).join(', ')}\n`;
      content += `PROPOSED CHANNEL NAME: ${dataToExport.proposedChannelName}\n`;
      content += `CHANNEL NAME RATIONALE: ${dataToExport.channelNameRationale}\n\n`;

      content += `==================================================\n`;
      content += `AUTO-CREATION PLAN:\n\n`;
      (analysisResult as any).generatedContent?.forEach((item: any, idx: number) => {
        content += `#${idx + 1} REF: ${item.originalTitle}\n`;
        content += `NEW TITLE: ${item.newTitle}\n`;
        content += `PROMPT:\n${item.detailedPrompt}\n`;
        content += `VISUALS: ${item.visualSuggestions}\n`;
        content += `\n--------------------------------------------------\n\n`;
      });
    }

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadThumbnails = async () => {
    const selectedVideos = videos.filter(v => v.selected);
    if (selectedVideos.length === 0) {
      alert('Vui lòng chọn ít nhất một video!');
      return;
    }

    const btn = document.activeElement as HTMLButtonElement;
    const target = btn?.tagName === 'BUTTON' ? btn : (btn?.closest('button') as HTMLButtonElement);
    const textSpan = target?.querySelector('span');
    const originalText = textSpan?.innerText || 'SAVE THUMBNAILS';
    
    if (target && textSpan) {
      target.disabled = true;
      textSpan.innerText = 'Starting...';
    }

    let successCount = 0;
    try {
      for (let i = 0; i < selectedVideos.length; i++) {
        const video = selectedVideos[i];
        if (textSpan) textSpan.innerText = `Saving ${i + 1}/${selectedVideos.length}`;
        
        const fileName = `Thumb_${i + 1}.png`;
        const tryUrls = [
          `https://img.youtube.com/vi/${video.id}/maxresdefault.jpg`,
          `https://img.youtube.com/vi/${video.id}/sddefault.jpg`,
          `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`
        ];

        let loaded = false;
        // We use weserv.nl as a proxy to bypass CORS, resize to 1280x720, and convert to PNG
        for (const originalUrl of tryUrls) {
          try {
            const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(originalUrl)}&w=1280&h=720&output=png&fit=cover&a=attention`;
            const response = await fetch(proxyUrl);
            if (!response.ok) continue;

            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);

            const link = document.createElement('a');
            link.download = fileName;
            link.href = blobUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            // Allow some time for the browser to register the download before revoking
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
            
            loaded = true;
            successCount++;
            await new Promise(r => setTimeout(r, 400)); // Slightly longer delay for stability
            break;
          } catch (e) {
            continue;
          }
        }
      }
      
      if (successCount === 0) {
        alert('Không thể tải hình ảnh. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau!');
      } else if (textSpan) {
        textSpan.innerText = `Saved ${successCount}!`;
      }
    } catch (error) {
      console.error('Download error:', error);
      alert('Đã xảy ra lỗi trong quá trình tải hình ảnh!');
      if (textSpan) textSpan.innerText = 'Error!';
    } finally {
      if (target && textSpan) {
        target.disabled = false;
        setTimeout(() => { if (textSpan) textSpan.innerText = originalText; }, 2000);
      }
    }
  };

  const handleSaveChannelInfo = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!channelInfo) return;
    const info = [
      `CHANNEL: ${channelInfo.title}`,
      `HANDLE: ${channelInfo.handle}`,
      `SUBSCRIBERS: ${parseInt(channelInfo.subscriberCount || '0').toLocaleString()}`,
      `TOTAL VIDEOS: ${parseInt(channelInfo.videoCount || '0').toLocaleString()}`,
      `TOTAL VIEWS: ${parseInt(channelInfo.viewCount || '0').toLocaleString()}`,
      `AVG VIEWS/VIDEO: ${(() => {
        const views = parseInt(channelInfo.viewCount || '0', 10);
        const vids = parseInt(channelInfo.videoCount || '0', 10);
        return vids > 0 ? Math.floor(views / vids).toLocaleString() : '0';
      })()}`,
      `PUBLISHED AT: ${channelInfo.publishedAt ? formatDate(channelInfo.publishedAt) : 'N/A'}`,
      `DESCRIPTION: ${channelInfo.description || 'N/A'}`,
      `KEYWORDS: ${channelInfo.keywords?.join(', ') || 'N/A'}`
    ].join('\n');
    
    navigator.clipboard.writeText(info);
    
    const btn = e.currentTarget;
    const textSpan = btn.querySelector('span');
    if (textSpan) {
      const originalText = textSpan.innerText;
      textSpan.innerText = 'COPIED!';
      setTimeout(() => { if (textSpan) textSpan.innerText = originalText; }, 2000);
    }
  };

  return (
    <div className={`min-h-screen ${THEME.bg} ${THEME.textMain} flex flex-col md:flex-row h-screen font-sans selection:bg-yellow-500/30 selection:text-yellow-200`}>

      {/* --- Sidebar (History) --- */}
      <div className={`
        fixed md:relative z-20 h-full ${THEME.sidebar} border-r ${THEME.border} transition-all duration-300 ease-in-out flex flex-col shadow-2xl
        ${showHistory ? 'w-72 translate-x-0' : 'w-0 -translate-x-full md:w-0 md:translate-x-0 overflow-hidden'}
      `}>
        <div className={`p-5 border-b ${THEME.border} flex justify-between items-center bg-[#0d121c]`}>
          <h2 className={`font-bold text-sm tracking-widest uppercase flex items-center gap-2 ${THEME.textMuted}`}>
            <History size={16} className={THEME.accent} /> Recent Scans
          </h2>
          <button onClick={() => setShowHistory(false)} className="md:hidden text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 p-3 space-y-2 scrollbar-thin">
          {history.length === 0 && (
            <div className="text-center text-slate-600 text-sm py-10 px-4 italic">
              No scan history found. Start by entering a channel URL.
            </div>
          )}
          {history.map(item => (
            <div
              key={item.id}
              onClick={() => handleHistoryClick(item)}
              className={`w-full text-left p-3 rounded-xl hover:bg-[#1a2333] group border border-transparent hover:border-slate-700/50 transition-all cursor-pointer flex items-center gap-3`}
            >
              <div className="flex-1 min-w-0">
                <div className={`font-medium text-sm text-slate-300 group-hover:text-yellow-400 truncate transition-colors`}>
                  {item.channelTitle || item.query}
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-1">
                  {new Date(item.timestamp).toLocaleDateString()}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1 shrink-0">
                <button
                  onClick={(e) => deleteHistoryItem(e, item.id)}
                  className="p-1.5 text-slate-600 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all hover:bg-rose-500/10 rounded-lg"
                  title="Delete scan history"
                >
                  <Trash2 size={13} />
                </button>
                <span className="text-[9px] bg-yellow-500/10 text-yellow-500/80 px-1.5 py-0.5 rounded font-bold uppercase tracking-tighter">
                  {item.videoCount} vids
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* --- Main Content --- */}
      <div className="flex-1 flex flex-col h-full relative overflow-hidden">

        {/* Top Navbar */}
        <header className={`h-16 border-b ${THEME.border} flex items-center justify-between px-6 bg-[#0B1121]/95 backdrop-blur z-10 shrink-0`}>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowHistory(!showHistory)}
              className={`p-2 hover:bg-[#1a2333] rounded-lg ${THEME.textMuted} hover:text-white transition-colors`}
            >
              {showHistory ? <ChevronRight className="rotate-180" size={20} /> : <LayoutDashboard size={20} />}
            </button>
            <div>
              <h1 className="text-xl font-black italic tracking-tighter text-white flex items-center gap-2">
                <span className="text-yellow-400">///</span> MASTER SPY
              </h1>
            </div>
          </div>
          <button
            onClick={() => setShowSettings(true)}
            className="flex items-center gap-2 px-3 py-1.5 bg-[#1a2333] hover:bg-[#243045] rounded-lg border border-[#243045] text-xs font-bold text-slate-300 transition-all hover:text-yellow-400"
          >
            <Settings size={14} /> CONFIG
          </button>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8 space-y-8 scroll-smooth scrollbar-thin">

          {/* STEP 1: Input */}
          <section className="max-w-[1152px] mx-auto w-full">
            <div className={`p-1.5 rounded-2xl bg-gradient-to-br from-[#243045] to-[#0f1623] shadow-2xl`}>
              <div className={`${THEME.card} rounded-xl p-1 flex items-center`}>
                <div className="pl-4 pr-2 text-slate-500"><Youtube size={20} /></div>
                <input
                  type="text"
                  placeholder="Paste YouTube Channel, Video, or Shorts URL..."
                  className="flex-1 bg-transparent border-none outline-none text-slate-200 placeholder-slate-600 p-3 font-medium"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleScanClick()}
                />
                <button
                  onClick={handleScanClick}
                  disabled={isLoading}
                  className={`${THEME.accentBg} hover:bg-yellow-300 text-black px-6 py-3 rounded-lg font-bold flex items-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  {isLoading ? <RefreshCw className="animate-spin" size={18} /> : <Search size={18} />}
                  ANALYZE
                </button>
              </div>
            </div>
            {error && (
              <div className="mt-4 p-4 bg-red-950/20 border border-red-900/50 text-red-400 rounded-xl text-sm flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
                <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></div>{error}
              </div>
            )}
          </section>

          {/* TABS NAVIGATION */}
          {channelInfo && (
            <div className="max-w-[1440px] mx-auto w-full flex gap-1 border-b border-[#243045] mb-8">
              <button
                onClick={() => setActiveTab('data')}
                className={`pb-4 px-6 text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2 transition-all relative ${activeTab === 'data' ? 'text-yellow-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <span className="opacity-50">01.</span> Research Data
                {activeTab === 'data' && <div className="absolute bottom-0 left-0 w-full h-0.5 bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.5)]"></div>}
              </button>
              <button
                onClick={() => setActiveTab('keywords')}
                className={`pb-4 px-6 text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2 transition-all relative ${activeTab === 'keywords' ? 'text-yellow-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <span className="opacity-50">02.</span> Research Keywords
                {activeTab === 'keywords' && <div className="absolute bottom-0 left-0 w-full h-0.5 bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.5)]"></div>}
              </button>
              <button
                onClick={() => setActiveTab('report')}
                className={`pb-4 px-6 text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2 transition-all relative ${activeTab === 'report' ? 'text-yellow-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <span className="opacity-50">03.</span> Analysis Report
                {activeTab === 'report' && <div className="absolute bottom-0 left-0 w-full h-0.5 bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.5)]"></div>}
              </button>
            </div>
          )}

          {/* STEP 2: Channel Info & Filters */}
          {activeTab === 'data' && channelInfo && (
            <section className="max-w-[1440px] mx-auto w-full animate-in slide-in-from-bottom-4 duration-500">
              <div className="flex flex-col lg:flex-row gap-6">

                {/* Channel Card */}
                <div className={`lg:w-[30%] ${THEME.card} border ${THEME.border} rounded-2xl p-6 flex flex-col items-center text-center shadow-lg relative overflow-hidden group`}>
                  <button
                    onClick={handleSaveChannelInfo}
                    className="absolute top-4 right-4 flex items-center gap-1.5 px-2.5 py-1.5 text-[9px] font-bold text-slate-500 hover:text-yellow-400 transition-all bg-[#0B1121]/50 rounded-lg border border-[#243045] hover:border-yellow-500/30 z-10"
                    title="Save channel information to clipboard"
                  >
                    <Copy size={12} />
                    <span>SAVE INFO</span>
                  </button>
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-yellow-500 to-transparent opacity-30 group-hover:opacity-100 transition-opacity"></div>
                  <img src={channelInfo.thumbnail} alt={channelInfo.title} className="w-20 h-20 rounded-full border-2 border-[#243045] mb-4 shadow-xl" />
                  <h2 className="text-xl font-bold text-white mb-1">{channelInfo.title}</h2>
                  <div className="flex items-center gap-2 mb-6">
                    <p className="text-slate-500 text-xs font-mono bg-[#0B1121] px-2 py-1 rounded">{channelInfo.handle}</p>
                    {channelInfo.publishedAt && (
                      <p className="text-slate-500 text-[10px] font-mono bg-[#0B1121] px-2 py-1 rounded flex items-center gap-1">
                        <Calendar size={10} className="text-yellow-500/50" />
                        {formatDate(channelInfo.publishedAt)}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 w-full">
                    <div className="bg-[#0B1121] p-3 rounded-xl border border-[#1e293b]">
                      <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Subscribers</div>
                      <div className={`font-bold ${THEME.accent} text-lg`}>{parseInt(channelInfo.subscriberCount || '0').toLocaleString()}</div>
                    </div>
                    <div className="bg-[#0B1121] p-3 rounded-xl border border-[#1e293b]">
                      <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Total Videos</div>
                      <div className="font-bold text-white text-lg">{parseInt(channelInfo.videoCount || '0').toLocaleString()}</div>
                    </div>
                    <div className="bg-[#0B1121] p-3 rounded-xl border border-[#1e293b]">
                      <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Total Views</div>
                      <div className={`font-bold ${THEME.accent} text-lg`}>{parseInt(channelInfo.viewCount || '0').toLocaleString()}</div>
                    </div>
                    <div className="bg-[#0B1121] p-3 rounded-xl border border-[#1e293b]">
                      <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Average Views/Video</div>
                      <div className="font-bold text-white text-lg">
                        {(() => {
                          const views = parseInt(channelInfo.viewCount || '0', 10);
                          const vids = parseInt(channelInfo.videoCount || '0', 10);
                          return vids > 0 ? Math.floor(views / vids).toLocaleString() : '0';
                        })()}
                      </div>
                    </div>
                    <div className="col-span-2 bg-[#0B1121] p-3 rounded-xl border border-[#1e293b]">
                      <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Videos Found (Scanned)</div>
                      <div className="font-bold text-yellow-500/80 text-lg">{videos.length}</div>
                    </div>
                    {channelInfo.description && (
                      <div className="col-span-2 bg-[#0B1121] p-3 rounded-xl border border-[#1e293b] text-left">
                        <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Channel Description</div>
                        <div className="text-[11px] text-slate-400 leading-relaxed line-clamp-4 overflow-y-auto max-h-[100px] scrollbar-thin">
                          {channelInfo.description}
                        </div>
                      </div>
                    )}
                    {channelInfo.keywords && channelInfo.keywords.length > 0 && (
                      <div className="col-span-2 bg-[#0B1121] p-3 rounded-xl border border-[#1e293b] text-left">
                        <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-2">Channel Hashtags</div>
                        <div className="flex flex-wrap gap-1.5">
                          {channelInfo.keywords?.map((tag, i) => (
                            <span key={i} className="text-[9px] bg-[#1a2436] text-slate-400 px-2 py-0.5 rounded border border-[#243045] hover:border-yellow-500/30 transition-colors">
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Filters & Listbox */}
                <div className={`lg:w-[70%] flex flex-col gap-6`}>
                  {/* Filter Controls */}
                  <div className={`${THEME.card} border ${THEME.border} rounded-2xl p-6 shadow-lg`}>
                    <div className="flex items-center gap-2 mb-6 text-slate-300 font-bold border-b border-[#243045] pb-3 uppercase text-xs tracking-wider">
                      <Filter size={14} className={THEME.accent} /> Intelligent Filters
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="space-y-8">
                        <div>
                          <label className="text-xs text-slate-400 mb-3 flex items-center justify-between font-bold">
                            <span className="flex items-center gap-2"><Eye size={14} /> MINIMUM VIEWS</span>
                            <span className={THEME.accent}>{filterMinViews.toLocaleString()}</span>
                          </label>
                          <input
                            type="range" min="0" max={VIEWS_STEPS.length - 1} step="1"
                            value={VIEWS_STEPS.indexOf(filterMinViews)}
                            onChange={(e) => setFilterMinViews(VIEWS_STEPS[Number(e.target.value)])}
                            className="w-full h-1.5 bg-[#0B1121] rounded-lg appearance-none cursor-pointer accent-yellow-400"
                          />
                          <div className="flex justify-between mt-2 px-1">
                            {VIEWS_STEPS.map((step) => (
                              <span key={step} className="text-[8px] text-slate-600 font-mono">{step === 1000000 ? '1M' : (step === 0 ? '0' : `${step / 1000}k`)}</span>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="text-xs text-slate-400 mb-3 flex items-center justify-between font-bold">
                            <span className="flex items-center gap-2"><Zap size={14} /> MINIMUM VIEWS/DAY</span>
                            <span className={THEME.accent}>{filterMinVpd.toLocaleString()}</span>
                          </label>
                          <input
                            type="range" min="0" max={VPD_STEPS.length - 1} step="1"
                            value={VPD_STEPS.indexOf(filterMinVpd)}
                            onChange={(e) => setFilterMinVpd(VPD_STEPS[Number(e.target.value)])}
                            className="w-full h-1.5 bg-[#0B1121] rounded-lg appearance-none cursor-pointer accent-yellow-400"
                          />
                          <div className="flex justify-between mt-2 px-1">
                            {VPD_STEPS.map((step) => (
                              <span key={step} className="text-[8px] text-slate-600 font-mono">{step >= 1000 ? `${step / 1000}k` : step}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-8">
                        <div>
                          <label className="text-xs text-slate-400 mb-3 flex items-center justify-between font-bold">
                            <span className="flex items-center gap-2"><Calendar size={14} /> DATE RANGE</span>
                            <span className={THEME.accent}>{filterDays} Days</span>
                          </label>
                          <input
                            type="range" min="0" max={DATE_STEPS.length - 1} step="1"
                            value={DATE_STEPS.indexOf(filterDays)}
                            onChange={(e) => setFilterDays(DATE_STEPS[Number(e.target.value)])}
                            className="w-full h-1.5 bg-[#0B1121] rounded-lg appearance-none cursor-pointer accent-yellow-400"
                          />
                          <div className="flex justify-between mt-2 px-1">
                            {DATE_STEPS.map((step) => (
                              <span key={step} className="text-[8px] text-slate-600 font-mono">{step}d</span>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="text-xs text-slate-400 mb-3 flex items-center justify-between font-bold">
                            <span className="flex items-center gap-2"><TrendingUp size={14} /> MIN OUTLIER SCORE [GROWTH]</span>
                            <span className={THEME.accent}>x{filterMinOutlier}</span>
                          </label>
                          <input
                            type="range" min="0" max="10" step="2"
                            value={filterMinOutlier}
                            onChange={(e) => setFilterMinOutlier(Number(e.target.value))}
                            className="w-full h-1.5 bg-[#0B1121] rounded-lg appearance-none cursor-pointer accent-yellow-400"
                          />
                          <div className="flex justify-between mt-2 px-1">
                            {[0, 2, 4, 6, 8, 10].map((step) => (
                              <span key={step} className="text-[8px] text-slate-600 font-mono">x{step}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Video Listbox (Compact Selection) */}
                  <div className={`${THEME.card} border ${THEME.border} rounded-2xl p-6 shadow-lg flex-1 flex flex-col min-h-[750px]`}>
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                      <div className="flex items-center gap-2 text-slate-300 font-bold uppercase text-xs tracking-wider">
                        <CheckSquare size={14} className={THEME.accent} /> Video Selection List
                      </div>
                      <div className="relative flex-1 max-w-md">
                        <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-slate-500">
                          <Search size={14} />
                        </div>
                        <input
                          type="text"
                          placeholder="Filter by title..."
                          className="w-full bg-[#0B1121] border border-[#243045] rounded-lg pl-10 pr-4 py-2 text-sm text-slate-200 outline-none focus:border-yellow-500 transition-colors"
                          value={titleSearch}
                          onChange={(e) => setTitleSearch(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="flex justify-between items-center mb-2 px-2">
                      <div className="flex items-center gap-4">
                        <button
                          onClick={toggleSelectAll}
                          className={`text-[10px] font-bold ${THEME.accent} hover:text-white uppercase tracking-widest transition-colors`}
                        >
                          {filteredVideos.length > 0 && filteredVideos.every(v => v.selected) ? 'Deselect All' : 'Select All'}
                        </button>
                        <button
                          onClick={(e) => {
                            const selectedLinks = videos.filter(v => v.selected).map(v => `https://www.youtube.com/watch?v=${v.id}`).join('\n');
                            if (selectedLinks) {
                              navigator.clipboard.writeText(selectedLinks);
                              const textSpan = e.currentTarget.querySelector('span');
                              if (textSpan) {
                                const originalText = textSpan.innerText;
                                textSpan.innerText = 'Copied!';
                                setTimeout(() => { if (textSpan) textSpan.innerText = originalText; }, 2000);
                              }
                            } else {
                              alert('Vui lòng chọn ít nhất một video!');
                            }
                          }}
                          className={`flex items-center gap-1.5 text-[10px] font-bold text-slate-400 hover:text-white uppercase tracking-widest transition-colors group`}
                          title="Copy selected video links"
                        >
                          <Link size={12} className="group-hover:text-yellow-400 transition-colors" />
                          <span>Save Video Link</span>
                        </button>


                        <button
                          onClick={(e) => {
                            const selectedContent = videos
                              .filter(v => v.selected)
                              .map((v, i) => {
                                const views = parseInt(v.viewCount || '0', 10);
                                const avgViews = channelInfo ? (parseInt(channelInfo.viewCount || '0') / (parseInt(channelInfo.videoCount || '1') || 1)) : 0;
                                const score = avgViews > 0 ? (views / avgViews) : 0;
                                return `${i + 1}. ${v.title}, Views: ${v.viewCount || '0'}, Growth: x${score.toFixed(1)}`;
                              })
                              .join('\n');
                            if (selectedContent) {
                              navigator.clipboard.writeText(selectedContent);
                              const textSpan = e.currentTarget.querySelector('span');
                              if (textSpan) {
                                const originalText = textSpan.innerText;
                                textSpan.innerText = 'Copied!';
                                setTimeout(() => { if (textSpan) textSpan.innerText = originalText; }, 2000);
                              }
                            } else {
                              alert('Vui lòng chọn ít nhất một video!');
                            }
                          }}
                          className={`flex items-center gap-1.5 text-[10px] font-bold text-slate-400 hover:text-white uppercase tracking-widest transition-colors group border-l border-[#243045] pl-4`}
                          title="Copy selected video titles, views and growth"
                        >
                          <TrendingUp size={12} className="group-hover:text-yellow-400 transition-colors" />
                          <span>SAVE TITLE-VIEWS-GROWTH</span>
                        </button>

                        <button
                          onClick={downloadThumbnails}
                          className={`flex items-center gap-1.5 text-[10px] font-bold text-slate-400 hover:text-white uppercase tracking-widest transition-colors group border-l border-[#243045] pl-4`}
                          title="Download selected video thumbnails as HD PNG"
                        >
                          <Image size={12} className="group-hover:text-yellow-400 transition-colors" />
                          <span>SAVE THUMBNAILS</span>
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono uppercase">
                        Showing <span className="text-yellow-400">{filteredVideos.length}</span> of {videos.length}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto border border-[#243045] rounded-xl bg-[#0B1121]/50 scrollbar-thin max-h-[650px]">
                      {filteredVideos.length === 0 ? (
                        <div className="p-10 text-center text-slate-600 italic text-sm">
                          No videos match your filters.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#243045]">
                          {filteredVideos.map((video, idx) => (
                            <div
                              key={video.id}
                              onClick={() => toggleSelectVideo(video.id)}
                              className={`flex items-center gap-4 p-3 hover:bg-[#1a2436] cursor-pointer transition-colors group ${video.selected ? 'bg-yellow-500/5' : ''}`}
                            >
                              <div className="shrink-0 w-6 text-[10px] font-mono text-slate-500 text-center">
                                {(idx + 1).toString().padStart(2, '0')}
                              </div>
                              <div className="shrink-0">
                                {video.selected
                                  ? <CheckSquare className="text-yellow-400" size={18} />
                                  : <Square className="text-slate-600 group-hover:text-slate-400" size={18} />
                                }
                              </div>
                              <img src={video.thumbnail} alt="" className="w-12 h-8 object-cover rounded border border-[#243045]" />
                              <div className="flex-1 min-w-0">
                                <div className={`text-sm font-medium truncate ${video.selected ? 'text-yellow-400' : 'text-slate-300'}`}>
                                  <HighlightText text={video.title} highlight={titleSearch} />
                                </div>
                                <div className="flex items-center gap-3 text-[10px] text-slate-500 font-mono mt-0.5">
                                  {/* Views Tooltip */}
                                  <div className="group/tooltip relative">
                                    <span className="flex items-center gap-1 hover:text-white transition-colors">
                                      <Eye size={10} /> {parseInt(video.viewCount || '0').toLocaleString()}
                                    </span>
                                    {settings.showTooltips !== false && (
                                      <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-40 p-2 bg-slate-900 border border-yellow-500/30 rounded shadow-2xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all duration-200 z-50 pointer-events-none text-center">
                                        <p className="text-[10px] text-slate-200 font-sans normal-case leading-tight">
                                          <span className="text-yellow-400 font-bold block mb-0.5">Lượt xem</span>
                                          Tổng lượng người xem video tính đến hiện tại.
                                        </p>
                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-yellow-500/30"></div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Date Tooltip */}
                                  <div className="group/tooltip relative">
                                    <span className="flex items-center gap-1 hover:text-white transition-colors">
                                      <Calendar size={10} />
                                      {formatDate(video.publishedAt)}
                                      <span className="opacity-60 ml-1">({getDaysAgo(video.publishedAt)}d)</span>
                                    </span>
                                    {settings.showTooltips !== false && (
                                      <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-40 p-2 bg-slate-900 border border-yellow-500/30 rounded shadow-2xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all duration-200 z-50 pointer-events-none text-center">
                                        <p className="text-[10px] text-slate-200 font-sans normal-case leading-tight">
                                          <span className="text-yellow-400 font-bold block mb-0.5">Thời gian</span>
                                          Ngày đăng và số ngày video đã trôi qua.
                                        </p>
                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-yellow-500/30"></div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Duration Tooltip */}
                                  <div className="group/tooltip relative">
                                    <span className="flex items-center gap-1 text-sky-400/80 hover:text-sky-300 transition-colors">
                                      <Clock size={10} />
                                      {video.duration || '00:00:00'}
                                    </span>
                                    {settings.showTooltips !== false && (
                                      <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-40 p-2 bg-slate-900 border border-yellow-500/30 rounded shadow-2xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all duration-200 z-50 pointer-events-none text-center">
                                        <p className="text-[10px] text-slate-200 font-sans normal-case leading-tight">
                                          <span className="text-sky-400 font-bold block mb-0.5">Độ dài</span>
                                          Tổng thời gian phát của video (H:M:S).
                                        </p>
                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-sky-400/30"></div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Speed Tooltip */}
                                  <div className="group/tooltip relative">
                                    <span className="flex items-center gap-1 text-yellow-500/70 hover:text-yellow-400 transition-colors">
                                      <Zap size={10} />
                                      {(() => {
                                        const views = parseInt(video.viewCount || '0', 10);
                                        const days = Math.max(1, Math.floor((new Date().getTime() - new Date(video.publishedAt).getTime()) / (1000 * 60 * 60 * 24)));
                                        const vpd = views / days;
                                        return vpd >= 1000 ? `${(vpd / 1000).toFixed(1)}K/day` : `${Math.floor(vpd)}/day`;
                                      })()}
                                    </span>
                                    {settings.showTooltips !== false && (
                                      <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-40 p-2 bg-slate-900 border border-yellow-500/30 rounded shadow-2xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all duration-200 z-50 pointer-events-none text-center">
                                        <p className="text-[10px] text-slate-200 font-sans normal-case leading-tight">
                                          <span className="text-yellow-500 font-bold block mb-0.5">Tốc độ</span>
                                          Số lượt xem trung bình nhận được mỗi ngày.
                                        </p>
                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-yellow-500/30"></div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Outlier Tooltip */}
                                  {channelInfo && (
                                    <div className="group/tooltip relative">
                                      <span className={`flex items-center gap-1 transition-colors ${(() => {
                                        const views = parseInt(video.viewCount || '0', 10);
                                        const avgViews = parseInt(channelInfo.viewCount || '0') / (parseInt(channelInfo.videoCount || '1') || 1);
                                        const score = views / avgViews;
                                        return score > 2 ? 'text-green-400 font-bold hover:text-green-300' : 'text-slate-500/80 hover:text-slate-300';
                                      })()}`}>
                                        <TrendingUp size={10} />
                                        {(() => {
                                          const views = parseInt(video.viewCount || '0', 10);
                                          const avgViews = parseInt(channelInfo.viewCount || '0') / (parseInt(channelInfo.videoCount || '1') || 1);
                                          const score = views / avgViews;
                                          return `x${score.toFixed(1)}`;
                                        })()}
                                      </span>
                                      {settings.showTooltips !== false && (
                                        <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-40 p-2 bg-slate-900 border border-yellow-500/30 rounded shadow-2xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all duration-200 z-50 pointer-events-none text-center">
                                        <p className="text-[10px] text-slate-200 font-sans normal-case leading-tight">
                                            <span className="text-green-400 font-bold block mb-0.5">Đột phá</span>
                                            Chỉ số tăng trưởng so với trung bình kênh.
                                          </p>
                                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-yellow-500/30"></div>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Engagement Tooltip */}
                                  <div className="group/tooltip relative">
                                    <span className="flex items-center gap-1 text-pink-500/80 hover:text-pink-400 transition-colors">
                                      <Heart size={10} />
                                      {(() => {
                                        const views = parseInt(video.viewCount || '0', 10);
                                        const likes = parseInt(video.likeCount || '0', 10);
                                        const comments = parseInt(video.commentCount || '0', 10);
                                        if (views === 0) return '0%';
                                        const rate = ((likes + comments) / views) * 100;
                                        return `${rate.toFixed(1)}%`;
                                      })()}
                                    </span>
                                    {settings.showTooltips !== false && (
                                      <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-40 p-2 bg-slate-900 border border-yellow-500/30 rounded shadow-2xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all duration-200 z-50 pointer-events-none text-center">
                                        <p className="text-[10px] text-slate-200 font-sans normal-case leading-tight">
                                          <span className="text-pink-500 font-bold block mb-0.5">Tương tác</span>
                                          Tỉ lệ (Like + Comment) trên tổng lượt xem.
                                        </p>
                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-pink-500/30"></div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* STEP 3: Video Grid View (Optional, keep for visual reference) */}
          {activeTab === 'data' && filteredVideos.length > 0 && (
            <section className="max-w-[1440px] mx-auto w-full">
              <div className="flex items-center gap-2 mb-4 text-slate-400 text-xs font-bold uppercase tracking-widest">
                <LayoutDashboard size={14} /> Visual Grid View
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredVideos.map(video => (
                  <div
                    key={video.id}
                    onClick={() => toggleSelectVideo(video.id)}
                    className={`
                      relative group cursor-pointer border rounded-xl overflow-hidden transition-all duration-200
                      ${video.selected
                        ? 'border-yellow-500 bg-[#162032] shadow-[0_0_0_1px_rgba(250,204,21,0.5)]'
                        : `${THEME.card} ${THEME.border} hover:border-slate-600`}
                    `}
                  >
                    {/* Selection Indicator */}
                    <div className="absolute top-2 right-2 z-10 transition-transform duration-200 group-hover:scale-110">
                      {video.selected
                        ? <CheckSquare className="text-yellow-400 fill-black bg-black rounded" size={20} />
                        : <Square className="text-black/50 fill-slate-400" size={20} />
                      }
                    </div>

                    <div className="aspect-video w-full overflow-hidden relative">
                      <img src={video.thumbnail} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90 group-hover:opacity-100" />
                      <div className="absolute bottom-2 right-2 bg-black/80 backdrop-blur-sm text-white text-[10px] font-bold px-1.5 py-0.5 rounded border border-white/10">
                        {formatDate(video.publishedAt)} ({getDaysAgo(video.publishedAt)}d)
                      </div>
                    </div>

                    <div className="p-4">
                      <h3 className={`font-semibold text-sm line-clamp-2 ${video.selected ? 'text-white' : 'text-slate-300'} group-hover:text-yellow-400 transition-colors mb-2`}>
                        <HighlightText text={video.title} highlight={titleSearch} />
                      </h3>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <div className="flex items-center gap-1.5">
                          <BarChart3 size={12} />
                          <span>{parseInt(video.viewCount || '0').toLocaleString()}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1 text-sky-400/80">
                            <Clock size={10} />
                            <span>{video.duration || '00:00:00'}</span>
                          </div>
                          <div className="flex items-center gap-1 text-yellow-500/70">
                            <Zap size={10} />
                            {(() => {
                              const views = parseInt(video.viewCount || '0', 10);
                              const days = Math.max(1, Math.floor((new Date().getTime() - new Date(video.publishedAt).getTime()) / (1000 * 60 * 60 * 24)));
                              const vpd = views / days;
                              return vpd >= 1000 ? `${(vpd / 1000).toFixed(1)}K/d` : `${Math.floor(vpd)}/d`;
                            })()}
                          </div>
                          {channelInfo && (
                            <>
                              <div className={`flex items-center gap-1 ${(() => {
                                const views = parseInt(video.viewCount || '0', 10);
                                const avgViews = parseInt(channelInfo.viewCount || '0') / (parseInt(channelInfo.videoCount || '1') || 1);
                                const score = views / avgViews;
                                return score > 2 ? 'text-green-400 font-bold' : 'text-slate-500/80';
                              })()}`}>
                                <TrendingUp size={10} />
                                <span>{(() => {
                                  const views = parseInt(video.viewCount || '0', 10);
                                  const avgViews = parseInt(channelInfo.viewCount || '0') / (parseInt(channelInfo.videoCount || '1') || 1);
                                  const score = views / avgViews;
                                  return `x${score.toFixed(1)}`;
                                })()}</span>
                              </div>
                              <div className="flex items-center gap-1 text-pink-500/80">
                                <Heart size={10} />
                                <span>{(() => {
                                  const views = parseInt(video.viewCount || '0', 10);
                                  const likes = parseInt(video.likeCount || '0', 10);
                                  const comments = parseInt(video.commentCount || '0', 10);
                                  if (views === 0) return '0%';
                                  const rate = ((likes + comments) / views) * 100;
                                  return `${rate.toFixed(1)}%`;
                                })()}</span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="sticky bottom-8 mt-8 flex justify-center z-30 pointer-events-none">
                <div className="pointer-events-auto bg-[#0f1623] border border-yellow-500/20 p-4 rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.5)] flex items-center gap-4 backdrop-blur-md">
                  <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    <span className="text-white text-base mr-1.5">{filteredVideos.filter(v => v.selected).length}</span> videos selected
                  </div>
                </div>
              </div>
            </section>
          )}
          {activeTab === 'keywords' && (
            <section className="max-w-[1440px] mx-auto w-full animate-in slide-in-from-bottom-8 fade-in duration-700 pb-20">
              <SectionHeader
                title="Research Keywords"
                icon={Hash}
              />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* KEYWORD SET (LISTBOX STYLE) */}
                <div className={`${THEME.card} border ${THEME.border} p-5 rounded-2xl bg-gradient-to-br from-[#151e2e] to-[#1a2436]`}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-yellow-400 text-[10px] font-black uppercase tracking-widest flex items-center gap-2">
                      <Hash size={12} /> Bộ từ khóa
                    </h3>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => {
                          const raw = formatKeywordGroups(analysisResult.keywordGroups || []);
                          setKeywordRawText(raw);
                          setShowKeywordModal(true);
                        }}
                        className="text-[10px] font-bold text-yellow-500 hover:text-yellow-400 uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                      >
                        <RefreshCw size={12} /> Dán/Sửa bộ từ khóa
                      </button>

                      <button
                        onClick={() => setIsKeywordsCollapsed(!isKeywordsCollapsed)}
                        className="text-[10px] font-bold text-slate-400 hover:text-white uppercase tracking-wider flex items-center gap-1.5 transition-colors border-l border-[#243045] pl-3"
                        title={isKeywordsCollapsed ? "Mở rộng" : "Thu gọn"}
                      >
                        {isKeywordsCollapsed ? (
                          <><ChevronDown size={14} /> Mở rộng</>
                        ) : (
                          <><ChevronUp size={14} /> Thu gọn</>
                        )}
                      </button>
                    </div>
                  </div>

                  {!isKeywordsCollapsed && (
                    <div className="overflow-x-auto animate-in slide-in-from-top-2 duration-200">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#243045]">
                            <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider w-10">#</th>
                            <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider">Nhóm từ khóa</th>
                            <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider text-right w-24">
                              <div className="flex flex-col items-end gap-1">
                                <span>Bộ lọc Kênh kết quả</span>
                                <div className="flex items-center gap-1.5 bg-[#0f172a] border border-[#243045] rounded px-1.5 py-0.5 group-hover/header:border-yellow-500/50 transition-colors">
                                  <div className="flex items-center gap-1">
                                    <span className="text-[7px] text-slate-600 font-bold uppercase whitespace-nowrap">Min Vids:</span>
                                    <input 
                                      type="number" 
                                      min="0" 
                                      max="10000" 
                                      value={minVideosFilter}
                                      onChange={(e) => setMinVideosFilter(parseInt(e.target.value) || 0)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-10 bg-transparent border-none outline-none text-[9px] text-white font-bold text-center p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </div>
                                  <div className="w-[1px] h-3 bg-[#243045]"></div>
                                  <div className="flex items-center gap-1">
                                    <span className="text-[7px] text-slate-600 font-bold uppercase whitespace-nowrap">Min Subs:</span>
                                    <input 
                                      type="number" 
                                      min="0" 
                                      max="10000000" 
                                      value={minSubsFilter}
                                      onChange={(e) => setMinSubsFilter(parseInt(e.target.value) || 0)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-16 bg-transparent border-none outline-none text-[9px] text-white font-bold text-center p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </div>
                                  <div className="w-[1px] h-3 bg-[#243045]"></div>
                                  <div className="flex items-center gap-1">
                                    <span className="text-[7px] text-slate-600 font-bold uppercase whitespace-nowrap">Max Days:</span>
                                    <input 
                                      type="number" 
                                      min="1" 
                                      max="365" 
                                      value={maxLatestVideoDays}
                                      onChange={(e) => setMaxLatestVideoDays(parseInt(e.target.value) || 1)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-8 bg-transparent border-none outline-none text-[9px] text-white font-bold text-center p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </div>
                                  <div className="w-[1px] h-3 bg-[#243045]"></div>
                                  <div className="flex items-center gap-1">
                                    <span className="text-[7px] text-slate-600 font-bold uppercase whitespace-nowrap">Max:</span>
                                    <input 
                                      type="number" 
                                      min="1" 
                                      max="50" 
                                      value={maxChannelsPerSearch}
                                      onChange={(e) => setMaxChannelsPerSearch(parseInt(e.target.value) || 1)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-6 bg-transparent border-none outline-none text-[9px] text-yellow-500 font-black text-center p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </div>
                                </div>
                              </div>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#243045]/50">
                          {(!analysisResult.keywordGroups || analysisResult.keywordGroups.length === 0) ? (
                            <tr>
                              <td colSpan={3} className="py-8 text-center text-slate-600 italic text-xs">
                                Chưa có bộ từ khóa. Nhấn "Dán/Sửa bộ từ khóa" để thêm.
                              </td>
                            </tr>
                          ) : (
                            analysisResult.keywordGroups.map((group, i) => {
                              const allSelected = group.keywords.every(kw => selectedKeywords.has(`${group.category}:${kw}`));
                              const someSelected = group.keywords.some(kw => selectedKeywords.has(`${group.category}:${kw}`));

                              return (
                                <React.Fragment key={i}>
                                  <tr className="group hover:bg-white/5 transition-colors">
                                    <td className="py-4 text-[10px] font-mono text-slate-500">
                                      <div className="flex items-center gap-2">
                                        <input
                                          type="checkbox"
                                          className="w-3 h-3 rounded border-[#243045] bg-[#0B1121] text-yellow-500 focus:ring-yellow-500/20"
                                          checked={allSelected}
                                          ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                                          onChange={() => toggleCategory(group.category, group.keywords)}
                                        />
                                        {i + 1}
                                      </div>
                                    </td>
                                    <td className="py-4 pr-4">
                                      <div
                                        className="text-sm font-bold text-slate-200 group-hover:text-white transition-colors cursor-pointer flex items-center gap-2"
                                        onClick={() => toggleCategory(group.category, group.keywords)}
                                      >
                                        {group.category}
                                      </div>
                                    </td>
                                    <td className="py-4 text-right">
                                      <span className="text-[10px] font-mono text-yellow-400/80 bg-yellow-500/10 px-2 py-1 rounded border border-yellow-500/20">
                                        {group.keywords.length} từ khóa
                                      </span>
                                    </td>
                                  </tr>
                                  <tr>
                                    <td colSpan={3} className="pb-4 pt-1 px-4">
                                      <div className="bg-[#0B1121]/50 rounded-xl border border-[#243045]/50 p-3 flex flex-col gap-1.5 ml-8">
                                        {group.keywords.map((kw, j) => (
                                          <div
                                            key={j}
                                            className={`flex items-center justify-between group/kw text-[11px] px-3 py-1.5 rounded-lg transition-all select-none w-full ${selectedKeywords.has(`${group.category}:${kw}`)
                                              ? 'bg-yellow-500/10 text-yellow-400'
                                              : 'text-slate-500 hover:bg-white/5'
                                              }`}
                                          >
                                            <label className="flex items-center gap-3 cursor-default flex-1 min-w-0">
                                              <input
                                                type="checkbox"
                                                className="w-3 h-3 rounded-sm border-[#243045] bg-black/20 text-yellow-500 focus:ring-0 opacity-50 cursor-not-allowed"
                                                checked={selectedKeywords.has(`${group.category}:${kw}`)}
                                                readOnly
                                              />
                                              <span className="truncate">{kw}</span>
                                            </label>
                                            <div className="flex items-center gap-1.5 opacity-100 transition-all">
                                              <button
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  searchKeywordChannels(group.category, kw);
                                                }}
                                                disabled={isSearchingKeyword === kw}
                                                className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold transition-all ${isSearchingKeyword === kw
                                                  ? 'bg-yellow-500/10 text-yellow-400 animate-pulse'
                                                  : 'bg-yellow-500/10 text-yellow-500 hover:bg-yellow-500/20 active:scale-95'
                                                  }`}
                                                title="Tìm kiếm kênh"
                                              >
                                                {isSearchingKeyword === kw ? <RefreshCw size={10} className="animate-spin" /> : <Search size={10} />}
                                                <span>SEARCH</span>
                                              </button>
                                              <button
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  deleteKeyword(group.category, kw);
                                                }}
                                                className="opacity-0 group-hover/kw:opacity-100 p-1 hover:text-rose-500 transition-all"
                                                title="Xóa từ khóa"
                                              >
                                                <Trash2 size={12} />
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </td>
                                  </tr>
                                </React.Fragment>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* TITLE FORMULA SET (LISTBOX STYLE) */}
                <div className={`${THEME.card} border ${THEME.border} p-5 rounded-2xl bg-gradient-to-br from-[#151e2e] to-[#1a2436]`}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-yellow-400 text-[10px] font-black uppercase tracking-widest flex items-center gap-2">
                      <Hash size={12} /> Kết quả search từ khóa
                    </h3>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => {
                          const raw = formatTitleFormulaGroups(analysisResult.titleFormulaGroups || []);
                          setTitleFormulaRawText(raw);
                          setShowTitleFormulaModal(true);
                        }}
                        className="text-[10px] font-bold text-yellow-500 hover:text-yellow-400 uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                      >
                        <RefreshCw size={12} /> Dán/Sửa kết quả search từ khóa
                      </button>

                      <button
                        onClick={() => setIsTitleFormulasCollapsed(!isTitleFormulasCollapsed)}
                        className="text-[10px] font-bold text-slate-400 hover:text-white uppercase tracking-wider flex items-center gap-1.5 transition-colors border-l border-[#243045] pl-3"
                        title={isTitleFormulasCollapsed ? "Mở rộng" : "Thu gọn"}
                      >
                        {isTitleFormulasCollapsed ? (
                          <><ChevronDown size={14} /> Mở rộng</>
                        ) : (
                          <><ChevronUp size={14} /> Thu gọn</>
                        )}
                      </button>
                    </div>
                  </div>

                  {!isTitleFormulasCollapsed && (
                    <div className="overflow-x-auto animate-in slide-in-from-top-2 duration-200">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#243045]">
                            <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider w-10">#</th>
                            <th colSpan={2} className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider">Nhóm kết quả</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#243045]/50">
                          {(!analysisResult.titleFormulaGroups || analysisResult.titleFormulaGroups.length === 0) ? (
                            <tr>
                              <td colSpan={3} className="py-8 text-center text-slate-600 italic text-xs">
                                Chưa có kết quả search từ khóa. Nhấn "Dán/Sửa kết quả search từ khóa" để thêm.
                              </td>
                            </tr>
                          ) : (
                            analysisResult.titleFormulaGroups.map((group, i) => {
                              const allSelected = group.formulas.every(f => selectedTitleFormulas.has(`${group.category}:${f}`));
                              const someSelected = group.formulas.some(f => selectedTitleFormulas.has(`${group.category}:${f}`));

                              return (
                                <React.Fragment key={i}>
                                  <tr className="group hover:bg-white/5 transition-colors">
                                    <td className="py-4 text-[10px] font-mono text-slate-500">
                                      <div className="flex items-center gap-2">
                                        <input
                                          type="checkbox"
                                          className="w-3 h-3 rounded border-[#243045] bg-[#0B1121] text-yellow-500 focus:ring-yellow-500/20"
                                          checked={allSelected}
                                          ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                                          onChange={() => toggleTitleFormulaCategory(group.category, group.formulas)}
                                        />
                                        {i + 1}
                                      </div>
                                    </td>
                                    <td className="py-4 pr-4">
                                      <div
                                        className="text-sm font-bold text-slate-200 group-hover:text-white transition-colors cursor-pointer flex items-center"
                                        onClick={() => toggleTitleFormulaCategory(group.category, group.formulas)}
                                      >
                                        <span className="shrink-0">{group.category}</span>
                                        <span className="ml-[50px] text-[10px] font-mono text-yellow-400/80 bg-yellow-500/10 px-2 py-1 rounded border border-[#344158]">
                                           {group.formulas.length} kết quả
                                         </span>
                                       </div>
                                     </td>
                                     <td className="py-4 text-right pr-4">
                                       <button
                                         onClick={(e) => {
                                           e.stopPropagation();
                                           toggleFormulaCategoryCollapse(group.category);
                                         }}
                                         className="p-1 px-2 text-[10px] font-bold text-slate-400 hover:text-yellow-400 hover:bg-yellow-500/10 rounded transition-all flex items-center gap-1 ml-auto"
                                         title={collapsedFormulaCategories.has(group.category) ? "Mở rộng" : "Thu gọn"}
                                       >
                                         {collapsedFormulaCategories.has(group.category) ? (
                                           <><ChevronDown size={14} /> Mở rộng</>
                                         ) : (
                                           <><ChevronUp size={14} /> Thu gọn</>
                                         )}
                                       </button>
                                     </td>
                                   </tr>
                                   {!collapsedFormulaCategories.has(group.category) && (
                                     <tr>
                                       <td colSpan={3} className="pb-4 pt-1 px-4">
                                         <div className="bg-[#0B1121]/50 rounded-xl border border-[#243045]/50 p-3 flex flex-col gap-1.5 ml-8">
                                         {group.formulas.map((f, j) => {
                                           const parts = f.split('||');
                                           const lines = parts[0].split('\n');
                                           const thumbnail = parts[1] || '';
                                           const title = lines[0];
                                           const link = lines[1];
                                           const stats = lines[2];

                                           return (
                                             <div
                                               key={j}
                                               className={`flex items-center justify-between group/tf text-[11px] px-3 py-2 rounded-lg transition-all select-none w-full ${selectedTitleFormulas.has(`${group.category}:${f}`)
                                                 ? 'bg-yellow-500/10 text-yellow-400'
                                                 : 'text-slate-500 hover:bg-white/5'
                                                 }`}
                                             >
                                               <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                                                 <input
                                                   type="checkbox"
                                                   className="w-3 h-3 rounded-sm border-[#243045] bg-black/20 text-yellow-500 focus:ring-0"
                                                   checked={selectedTitleFormulas.has(`${group.category}:${f}`)}
                                                   onChange={() => toggleTitleFormula(group.category, f)}
                                                 />
                                                 <div className="flex items-center gap-3 flex-1 min-w-0">
                                                   {thumbnail && (
                                                     <img src={thumbnail} alt="" className="w-20 aspect-video rounded-lg border border-[#243045] object-cover shrink-0" />
                                                   )}
                                                   <div className="flex flex-col min-w-0 gap-0.5">
                                                     <span className="text-[11px] font-bold text-slate-200 truncate">{title}</span>
                                                     {link && (
                                                       <span className="truncate text-sky-400 group-hover/tf:text-sky-300 text-[10px] opacity-80 font-mono">
                                                         <a href={link} target="_blank" rel="noopener noreferrer" className="hover:underline" onClick={(e) => e.stopPropagation()}>{link}</a>
                                                       </span>
                                                     )}
                                                     {stats && (
                                                       <span className="text-[10px] text-slate-400 font-medium truncate italic pb-0.5">
                                                         {stats}
                                                       </span>
                                                     )}
                                                     {!link && !stats && lines.slice(1).map((line, idx) => (
                                                       <span key={idx} className={`truncate ${line.startsWith('http') ? 'text-sky-400 group-hover/tf:text-sky-300 text-[10px] opacity-80' : ''}`}>
                                                         {line.startsWith('http') ? (
                                                           <a href={line} target="_blank" rel="noopener noreferrer" className="hover:underline" onClick={(e) => e.stopPropagation()}>{line}</a>
                                                         ) : line}
                                                       </span>
                                                     ))}
                                                   </div>
                                                 </div>
                                               </label>
                                               <button
                                                 onClick={(e) => {
                                                   e.stopPropagation();
                                                   deleteTitleFormula(group.category, f);
                                                 }}
                                                 className="opacity-0 group-hover/tf:opacity-100 p-1 hover:text-rose-500 transition-all"
                                                 title="Xóa công thức"
                                               >
                                                 <Trash2 size={12} />
                                               </button>
                                             </div>
                                           );
                                         })}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* STEP 5: Analysis Results */}
          {activeTab === 'report' && (
            <section className="max-w-[1440px] mx-auto w-full animate-in slide-in-from-bottom-8 fade-in duration-700 pb-20">
              <SectionHeader
                title="Analysis Report"
                icon={FileText}
                rightContent={
                  <div className="flex gap-2">
                    <button onClick={() => exportData('txt')} className="px-3 py-1.5 bg-[#1e293b] hover:bg-[#243045] rounded-md text-xs font-bold text-slate-100 flex items-center gap-2 border border-[#243045] transition-colors">
                      <FileText size={14} /> .TXT
                    </button>
                    <button onClick={() => exportData('json')} className="px-3 py-1.5 bg-[#1e293b] hover:bg-[#243045] rounded-md text-xs font-bold text-slate-100 flex items-center gap-2 border border-[#243045] transition-colors">
                      <Download size={14} /> .JSON
                    </button>
                  </div>
                }
              />

              <div className="w-full">
                {/* CONTENT PILLARS */}
                <div className={`${THEME.card} border ${THEME.border} p-5 rounded-2xl bg-gradient-to-br from-[#151e2e] to-[#1a2436]`}>
                  <h3 className="text-yellow-400 text-[10px] font-black uppercase tracking-widest mb-4 flex items-center gap-2">
                    <LayoutDashboard size={12} /> Content Pillars
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#243045]">
                          <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider w-8 text-center">
                            <div className="flex justify-center">
                              <div
                                className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors cursor-pointer ${selectedPillarIndices.length === (analysisResult?.contentPillars?.length || 0) && (analysisResult?.contentPillars?.length || 0) > 0 ? 'bg-yellow-500 border-yellow-500' : 'border-[#243045] hover:border-yellow-500/50'}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (selectedPillarIndices.length === (analysisResult?.contentPillars?.length || 0)) {
                                    setSelectedPillarIndices([]);
                                  } else {
                                    setSelectedPillarIndices(analysisResult?.contentPillars?.map((_, i) => i) || []);
                                  }
                                }}
                              >
                                {selectedPillarIndices.length === (analysisResult?.contentPillars?.length || 0) && (analysisResult?.contentPillars?.length || 0) > 0 && <Check size={8} className="text-black font-black" />}
                              </div>
                            </div>
                          </th>
                          <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider w-10">#</th>
                          <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider">Tuyến nội dung trụ cột</th>
                          <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider text-center w-16">Videos</th>
                          <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider text-center w-16">Tỉ lệ</th>
                          <th className="pb-3 text-[9px] font-black text-slate-500 uppercase tracking-wider text-right w-24">Hiệu quả</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#243045]/50">
                        {analysisResult.contentPillars?.map((pillar, i) => {
                          const successLevel = pillar.percentage > 30 ? 'Cao' : pillar.percentage >= 20 ? 'Trung bình' : 'Thấp';
                          const successColor = pillar.percentage > 30 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : pillar.percentage >= 20 ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20' : 'bg-rose-500/10 text-rose-400 border-rose-500/20';
                          const isPillarSelected = selectedPillarIndices.includes(i);

                          return (
                            <React.Fragment key={i}>
                              <tr
                                className={`group transition-colors cursor-pointer ${isPillarSelected ? 'bg-yellow-500/5' : 'hover:bg-white/5'}`}
                                onClick={() => togglePillar(i)}
                              >
                                <td className="py-4 text-center">
                                  <div className="flex justify-center">
                                    <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${isPillarSelected ? 'bg-yellow-500 border-yellow-500' : 'border-[#243045] group-hover:border-yellow-500/50'}`}>
                                      {isPillarSelected && <Check size={8} className="text-black font-black" />}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-4 text-[10px] font-mono text-slate-500">{i + 1}</td>
                                <td className="py-4 pr-4">
                                  <div className={`text-sm font-bold transition-colors ${isPillarSelected ? 'text-yellow-400' : 'text-slate-200 group-hover:text-white'}`}>{pillar.title}</div>
                                  <div className="mt-2 w-full h-1 bg-[#0B1121] rounded-full overflow-hidden max-w-[200px]">
                                    <div
                                      className={`h-full transition-all duration-500 ${pillar.percentage > 30 ? 'bg-emerald-500' : pillar.percentage >= 20 ? 'bg-yellow-500' : 'bg-rose-500'}`}
                                      style={{ width: `${pillar.percentage}%` }}
                                    ></div>
                                  </div>
                                </td>
                                <td className="py-4 text-center text-[10px] font-mono text-white">{pillar.videoCount}</td>
                                <td className="py-4 text-center text-[10px] font-mono text-yellow-400/80">{pillar.percentage}%</td>
                                <td className="py-4 text-right">
                                  <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded border ${successColor}`}>
                                    {successLevel}
                                  </span>
                                </td>
                              </tr>
                              {/* Video List for this Pillar */}
                              {pillar.videoIds && pillar.videoIds.length > 0 && (
                                <tr>
                                  <td colSpan={6} className="pb-4 pt-1 px-4">
                                    <div className="bg-[#0B1121]/50 rounded-xl border border-[#243045]/50 p-3 space-y-1.5 ml-8">
                                      {pillar.videoIds.map(vidId => {
                                        const video = videos.find(v => v.id === vidId);
                                        if (!video) return null;
                                        const isVideoSelected = selectedReportVideoIds.includes(vidId);
                                        return (
                                          <div
                                            key={vidId}
                                            className={`flex items-center gap-3 p-2 rounded-lg transition-colors cursor-pointer group/vid ${isVideoSelected ? 'bg-yellow-500/10 border border-yellow-500/20' : 'hover:bg-white/5 border border-transparent'}`}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleReportVideo(vidId);
                                            }}
                                          >
                                            <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${isVideoSelected ? 'bg-yellow-500 border-yellow-500' : 'border-[#243045] group-hover/vid:border-yellow-500/50'}`}>
                                              {isVideoSelected && <Check size={8} className="text-black font-black" />}
                                            </div>
                                            <span className={`text-xs leading-tight transition-colors ${isVideoSelected ? 'text-slate-200' : 'text-slate-500 group-hover/vid:text-slate-300'}`}>
                                              {video.title}
                                            </span>
                                            {isVideoSelected && <Zap size={10} className="text-yellow-500 ml-auto opacity-50" />}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </section>
          )}



        </main>
      </div>

      {/* Settings Modal */}
      <Modal isOpen={showSettings} onClose={() => setShowSettings(false)} title="System Configuration">
        <div className="space-y-6">
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wide">YouTube Data API Key</label>
            <input
              type="password"
              className="w-full bg-[#0B1121] border border-[#243045] rounded-lg px-4 py-3 text-white focus:border-yellow-500 outline-none transition-colors font-mono text-sm placeholder-slate-700"
              placeholder="AIzaSy..."
              value={settings.youtubeApiKey}
              onChange={(e) => setSettings({ ...settings, youtubeApiKey: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wide flex justify-between items-center">
              <span>Gemini API Key</span>
              <span className="text-yellow-500/80 font-mono text-[10px] lowercase tracking-normal bg-[#0B1121] px-2 py-0.5 rounded border border-[#243045]">Model: gemini-flash-lite-latest</span>
            </label>
            <input
              type="password"
              className="w-full bg-[#0B1121] border border-[#243045] rounded-lg px-4 py-3 text-white focus:border-yellow-500 outline-none transition-colors font-mono text-sm placeholder-slate-700"
              placeholder="AIzaSy..."
              value={settings.geminiApiKey}
              onChange={(e) => setSettings({ ...settings, geminiApiKey: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wide flex items-center gap-2">
              <Database size={12} /> Storage API Key (Optional)
            </label>
            <input
              type="password"
              className="w-full bg-[#0B1121] border border-[#243045] rounded-lg px-4 py-3 text-white focus:border-yellow-500 outline-none transition-colors font-mono text-sm placeholder-slate-700"
              placeholder="Key..."
              value={settings.storageApiKey || ''}
              onChange={(e) => setSettings({ ...settings, storageApiKey: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wide flex items-center justify-between">
              <span>Scan Depth (Max Videos)</span>
              <span className="text-yellow-400">{settings.scanLimit || 50}</span>
            </label>
            <select
              className="w-full bg-[#0B1121] border border-[#243045] rounded-lg px-4 py-3 text-white focus:border-yellow-500 outline-none transition-colors font-mono text-sm"
              value={settings.scanLimit || 50}
              onChange={(e) => setSettings({ ...settings, scanLimit: Number(e.target.value) })}
            >
              <option value={50}>50 Videos (Fast)</option>
              <option value={100}>100 Videos</option>
              <option value={200}>200 Videos</option>
              <option value={300}>300 Videos</option>
              <option value={400}>400 Videos</option>
              <option value={500}>500 Videos</option>
              <option value={600}>600 Videos</option>
              <option value={700}>700 Videos</option>
              <option value={800}>800 Videos</option>
              <option value={900}>900 Videos</option>
              <option value={1000}>1000 Videos (Slow)</option>
            </select>
            <p className="text-[10px] text-slate-500 mt-2 italic">Note: Fetching more videos consumes more API quota and takes longer.</p>
          </div>

          <div className="flex items-center justify-between p-3 bg-[#0B1121] border border-[#243045] rounded-lg">
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-bold text-slate-300 uppercase tracking-widest cursor-pointer select-none" htmlFor="tooltip-toggle">
                ToolTips
              </label>
              <div className="px-1.5 py-0.5 rounded bg-yellow-400/10 border border-yellow-500/20 text-[9px] text-yellow-500 font-mono">
                Bật/Tắt chú thích
              </div>
            </div>
            <input
              id="tooltip-toggle"
              type="checkbox"
              className="w-5 h-5 rounded border-[#243045] bg-[#0B1121] text-yellow-500 focus:ring-yellow-500/20 cursor-pointer"
              checked={settings.showTooltips ?? true}
              onChange={(e) => setSettings({ ...settings, showTooltips: e.target.checked })}
            />
          </div>
          <button
            onClick={() => saveSettings(settings)}
            className="w-full bg-yellow-400 hover:bg-yellow-300 text-black font-black py-3.5 rounded-lg mt-2 uppercase tracking-widest transition-all shadow-lg hover:shadow-yellow-400/20"
          >
            Save Settings
          </button>
        </div>
      </Modal>

      {/* Title Formula Input Modal */}
      <Modal isOpen={showTitleFormulaModal} onClose={() => setShowTitleFormulaModal(false)} title="Dán/Sửa bộ công thức tiêu đề">
        <div className="space-y-4">
          <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider leading-relaxed">
            Nhập hoặc dán bộ công thức tiêu đề. Định dạng:<br />
            - Tên nhóm kết thúc bằng dấu ":" hoặc bắt đầu bằng "#"<br />
            - Các công thức nằm bên dưới (có hoặc không có dấu gạch đầu dòng)
          </div>
          <textarea
            className="w-full h-64 bg-[#0B1121] border border-[#243045] rounded-xl p-4 text-sm text-slate-200 focus:border-yellow-500 outline-none transition-colors resize-none scrollbar-thin"
            value={titleFormulaRawText}
            onChange={(e) => setTitleFormulaRawText(e.target.value)}
            placeholder="Ví dụ:&#10;Nhóm 1:&#10;- công thức A&#10;- công thức B&#10;&#10;# Nhóm 2&#10;công thức C&#10;công thức D"
          />
          <div className="flex gap-3">
            <button
              onClick={() => setShowTitleFormulaModal(false)}
              className="flex-1 px-4 py-3 rounded-xl border border-[#243045] text-slate-400 font-bold text-xs uppercase tracking-widest hover:bg-white/5 transition-colors"
            >
              Hủy
            </button>
            <button
              onClick={handleTitleFormulaSave}
              className="flex-1 px-4 py-3 rounded-xl bg-yellow-500 text-black font-black text-xs uppercase tracking-widest hover:bg-yellow-400 transition-all shadow-[0_0_20px_rgba(234,179,8,0.3)]"
            >
              Lưu bộ công thức
            </button>
          </div>
        </div>
      </Modal>

      {/* Pillar Input Modal */}
      <Modal isOpen={showPillarModal} onClose={() => setShowPillarModal(false)} title="Dán/Sửa bộ trụ cột nội dung">
        <div className="space-y-4">
          <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider leading-relaxed">
            Nhập hoặc dán bộ trụ cột nội dung. Định dạng:<br />
            - Tên nhóm kết thúc bằng dấu ":" hoặc bắt đầu bằng "#"<br />
            - Các trụ cột nằm bên dưới (có hoặc không có dấu gạch đầu dòng)
          </div>
          <textarea
            className="w-full h-64 bg-[#0B1121] border border-[#243045] rounded-xl p-4 text-sm text-slate-200 focus:border-sky-500 outline-none transition-colors resize-none scrollbar-thin"
            value={pillarRawText}
            onChange={(e) => setPillarRawText(e.target.value)}
            placeholder="Ví dụ:&#10;Nhóm 1:&#10;- trụ cột A&#10;- trụ cột B&#10;&#10;# Nhóm 2&#10;trụ cột C&#10;trụ cột D"
          />
          <div className="flex gap-3">
            <button
              onClick={() => setShowPillarModal(false)}
              className="flex-1 px-4 py-3 rounded-xl border border-[#243045] text-slate-400 font-bold text-xs uppercase tracking-widest hover:bg-white/5 transition-colors"
            >
              Hủy
            </button>
            <button
              onClick={handlePillarSetSave}
              className="flex-1 px-4 py-3 rounded-xl bg-sky-500 text-black font-black text-xs uppercase tracking-widest hover:bg-sky-400 transition-all shadow-[0_0_20px_rgba(14,165,233,0.3)]"
            >
              Lưu bộ trụ cột
            </button>
          </div>
        </div>
      </Modal>

      {/* Keyword Input Modal */}
      <Modal isOpen={showKeywordModal} onClose={() => setShowKeywordModal(false)} title="Dán/Sửa bộ từ khóa">
        <div className="space-y-4">
          <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider leading-relaxed">
            Nhập hoặc dán bộ từ khóa. Định dạng:<br />
            - Tên nhóm kết thúc bằng dấu ":" hoặc bắt đầu bằng "#"<br />
            - Các từ khóa nằm bên dưới (có hoặc không có dấu gạch đầu dòng)
          </div>
          <textarea
            className="w-full h-64 bg-[#0B1121] border border-[#243045] rounded-xl p-4 text-sm text-slate-200 focus:border-yellow-500 outline-none transition-colors resize-none scrollbar-thin"
            value={keywordRawText}
            onChange={(e) => setKeywordRawText(e.target.value)}
            placeholder="Ví dụ:&#10;Nhóm 1:&#10;- từ khóa A&#10;- từ khóa B&#10;&#10;# Nhóm 2&#10;từ khóa C&#10;từ khóa D"
          />
          <div className="flex gap-3">
            <button
              onClick={() => setShowKeywordModal(false)}
              className="flex-1 px-4 py-3 rounded-xl border border-[#243045] text-slate-400 font-bold text-xs uppercase tracking-widest hover:bg-white/5 transition-colors"
            >
              Hủy
            </button>
            <button
              onClick={handleKeywordSave}
              className="flex-1 bg-yellow-400 hover:bg-yellow-300 text-black font-bold py-3 rounded-xl transition-all uppercase tracking-widest text-sm shadow-lg shadow-yellow-400/20"
            >
              Lưu & Phân tích
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
}