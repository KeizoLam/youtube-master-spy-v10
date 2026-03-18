export interface AppSettings {
  youtubeApiKey: string;
  geminiApiKey: string;
  storageApiKey?: string;
  scanLimit?: number;
  showTooltips?: boolean;
}

export interface VideoItem {
  id: string;
  title: string;
  thumbnail: string;
  publishedAt: string;
  viewCount?: string; // Note: YouTube API returns strings for stats
  channelTitle: string;
  description: string;
  duration?: string;
  likeCount?: string;
  commentCount?: string;
  selected?: boolean;
}

export interface ChannelInfo {
  id: string;
  title: string;
  handle?: string;
  thumbnail?: string;
  description?: string;
  keywords?: string[];
  subscriberCount?: string;
  videoCount?: string;
  viewCount?: string;
  publishedAt?: string;
  uploadsPlaylistId?: string;
}

export interface AnalysisResult {
  niche: string;
  contentPillars: {
    title: string;
    videoCount: number;
    percentage: number;
    videoIds: string[];
  }[];
  keywordGroups?: { category: string; keywords: string[] }[];
  titleFormulaGroups?: { category: string; formulas: string[] }[];
  pillarGroups?: { category: string; pillars: string[] }[];
  proposedChannelName: string;
  channelNameRationale: string;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  type: 'channel' | 'video';
  query: string; // The URL or ID used
  channelTitle?: string;
  videoCount: number;
  // Persistent filters
  filterMinViews?: number;
  filterMinVpd?: number;
  filterDays?: number;
  filterMinOutlier?: number;
}
