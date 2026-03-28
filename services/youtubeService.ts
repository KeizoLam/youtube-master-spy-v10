import { VideoItem, ChannelInfo } from '../types';

const BASE_URL = 'https://www.googleapis.com/youtube/v3';

const parseISODuration = (isoDuration: string): string => {
  const matches = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!matches) return '00:00:00';
  
  const hours = parseInt(matches[1] || '0', 10);
  const minutes = parseInt(matches[2] || '0', 10);
  const seconds = parseInt(matches[3] || '0', 10);
  
  return [hours, minutes, seconds]
    .map(v => v.toString().padStart(2, '0'))
    .join(':');
};

export const extractChannelIdOrHandle = (url: string): { type: 'handle' | 'id' | 'video', value: string } | null => {
  try {
    const urlObj = new URL(url);
    
    // Check for video ID first (standard watch URL)
    if (urlObj.searchParams.has('v')) {
      return { type: 'video', value: urlObj.searchParams.get('v')! };
    }
    
    // Short links (youtu.be)
    if (urlObj.hostname === 'youtu.be') {
      return { type: 'video', value: urlObj.pathname.slice(1) };
    }

    const pathSegments = urlObj.pathname.split('/').filter(Boolean);

    // YouTube Shorts
    if (pathSegments[0] === 'shorts') {
      return { type: 'video', value: pathSegments[1] };
    }

    // Check for channel handle/ID
    if (pathSegments[0] === 'channel') {
      return { type: 'id', value: pathSegments[1] };
    }
    if (pathSegments[0].startsWith('@')) {
      return { type: 'handle', value: pathSegments[0] };
    }
    if (pathSegments[0] === 'c' || pathSegments[0] === 'user') {
       return { type: 'handle', value: pathSegments[1] };
    }
    
    return null;
  } catch (e) {
    return null;
  }
};

export const fetchChannelDetails = async (identifier: string, type: 'handle' | 'id' | 'video', apiKey: string): Promise<ChannelInfo> => {
  let channelId = identifier;

  // If input is a video ID, we need to fetch the video first to get the channel ID
  if (type === 'video') {
    const videoUrl = `${BASE_URL}/videos?part=snippet&id=${identifier}&key=${apiKey}`;
    const videoResp = await fetch(videoUrl);
    
    if (!videoResp.ok) throw new Error('Failed to fetch video details');
    const videoData = await videoResp.json();
    
    if (!videoData.items || videoData.items.length === 0) throw new Error('Video not found');
    
    // Resolve channel ID from video
    channelId = videoData.items[0].snippet.channelId;
  }

  let url = `${BASE_URL}/channels?part=snippet,contentDetails,statistics,brandingSettings&key=${apiKey}`;
  
  if (type === 'handle') {
    url += `&forHandle=${identifier}`;
  } else {
    // type is 'id' or we resolved 'video' -> 'id'
    url += `&id=${channelId}`;
  }

  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch channel details');
  
  const data = await response.json();
  if (!data.items || data.items.length === 0) throw new Error('Channel not found');

  const item = data.items[0];
  
  // Parse keywords from brandingSettings
  const keywordString = item.brandingSettings?.channel?.keywords || '';
  // Keywords are often space separated, sometimes quoted if they contain spaces
  const keywords = keywordString.match(/"[^"]+"|[^\s]+/g)?.map((k: string) => k.replace(/"/g, '')) || [];

  return {
    id: item.id,
    title: item.snippet.title,
    handle: item.snippet.customUrl,
    thumbnail: item.snippet.thumbnails.default.url,
    description: item.snippet.description,
    keywords,
    subscriberCount: item.statistics.subscriberCount,
    videoCount: item.statistics.videoCount,
    viewCount: item.statistics.viewCount,
    publishedAt: item.snippet.publishedAt,
    uploadsPlaylistId: item.contentDetails.relatedPlaylists.uploads
  };
};

export const fetchChannelVideos = async (channelId: string, apiKey: string, maxResults: number = 50, uploadsPlaylistId?: string): Promise<VideoItem[]> => {
  let playlistId = uploadsPlaylistId;

  // If we don't have the uploads playlist ID, we need to fetch it first
  if (!playlistId) {
    const channelUrl = `${BASE_URL}/channels?part=contentDetails&id=${channelId}&key=${apiKey}`;
    const channelResp = await fetch(channelUrl);
    const channelData = await channelResp.json();
    if (channelData.items && channelData.items.length > 0) {
      playlistId = channelData.items[0].contentDetails.relatedPlaylists.uploads;
    }
  }

  if (!playlistId) throw new Error('Could not find uploads playlist for this channel');

  let allVideos: VideoItem[] = [];
  let nextPageToken = '';
  const batchSize = 50; // API limit per request

  while (allVideos.length < maxResults) {
    const fetchCount = Math.min(batchSize, maxResults - allVideos.length);
    const url = `${BASE_URL}/playlistItems?part=snippet,contentDetails&playlistId=${playlistId}&maxResults=${fetchCount}&pageToken=${nextPageToken}&key=${apiKey}`;
    
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to fetch videos from playlist');
    
    const data = await response.json();
    if (!data.items || data.items.length === 0) break;

    const videoIds = data.items.map((item: any) => item.contentDetails.videoId).join(',');
    
    // Fetch statistics for these videos
    const statsUrl = `${BASE_URL}/videos?part=statistics,snippet,contentDetails&id=${videoIds}&key=${apiKey}`;
    const statsResponse = await fetch(statsUrl);
    const statsData = await statsResponse.json();

    const batchVideos = statsData.items.map((item: any) => ({
      id: item.id,
      title: item.snippet.title,
      thumbnail: item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url,
      publishedAt: item.snippet.publishedAt,
      viewCount: item.statistics.viewCount,
      likeCount: item.statistics.likeCount,
      commentCount: item.statistics.commentCount,
      channelTitle: item.snippet.channelTitle,
      description: item.snippet.description,
      duration: item.contentDetails?.duration ? parseISODuration(item.contentDetails.duration) : '00:00:00',
      selected: false,
    }));

    allVideos = [...allVideos, ...batchVideos];
    nextPageToken = data.nextPageToken;

    if (!nextPageToken) break;
  }

  return allVideos;
};

export const fetchLatestVideoInfo = async (channelId: string, apiKey: string): Promise<{ thumbnail: string; publishedAt: string }> => {
  // First get the uploads playlist ID
  const channelUrl = `${BASE_URL}/channels?part=contentDetails&id=${channelId}&key=${apiKey}`;
  const channelResp = await fetch(channelUrl);
  const channelData = await channelResp.json();
  
  if (!channelData.items || channelData.items.length === 0) return { thumbnail: '', publishedAt: '' };
  const uploadsPlaylistId = channelData.items[0].contentDetails.relatedPlaylists.uploads;

  // Then get the first item from that playlist
  const playlistUrl = `${BASE_URL}/playlistItems?part=snippet&playlistId=${uploadsPlaylistId}&maxResults=1&key=${apiKey}`;
  const playlistResp = await fetch(playlistUrl);
  const playlistData = await playlistResp.json();

  if (!playlistData.items || playlistData.items.length === 0) return { thumbnail: '', publishedAt: '' };
  const item = playlistData.items[0].snippet;
  return {
    thumbnail: item.thumbnails.medium?.url || item.thumbnails.default?.url || '',
    publishedAt: item.publishedAt
  };
};

export const searchYouTubeChannels = async (
  query: string, 
  apiKey: string, 
  maxResults: number = 6,
  minVideos: number = 70,
  minSubs: number = 4000,
  maxDays: number = 15
): Promise<{ 
  title: string; 
  id: string; 
  thumbnail: string; 
  videoThumbnail: string;
  stats: {
    videoCount: string;
    subscriberCount: string;
    lastVideoDays: number | null;
    handle?: string;
  }
}[]> => {
  // Use a higher internal limit to find channels that meet the criteria
  const searchLimit = 50;
  const url = `${BASE_URL}/search?part=snippet&q=${encodeURIComponent(query)}&type=channel&maxResults=${searchLimit}&key=${apiKey}`;
  const response = await fetch(url);
  
  if (!response.ok) throw new Error('Failed to search YouTube channels');
  
  const data = await response.json();
  if (!data.items) return [];

  const initialChannels = data.items.map((item: any) => ({
    title: item.snippet.title,
    id: item.id.channelId || item.snippet.channelId,
    thumbnail: item.snippet.thumbnails.default?.url || item.snippet.thumbnails.medium?.url
  }));

  // Fetch stats and latest video info for each channel
  const now = new Date();
  const enrichedChannels = await Promise.all(initialChannels.map(async (c: any) => {
    try {
      // 1. Fetch Stats and Snippet (title, videoCount, subscriberCount)
      const statsUrl = `${BASE_URL}/channels?part=statistics,snippet&id=${c.id}&key=${apiKey}`;
      const statsResp = await fetch(statsUrl);
      const statsData = await statsResp.json();
      const channelInfo = statsData.items?.[0];
      const stats = channelInfo?.statistics || {};
      const actualTitle = channelInfo?.snippet?.title || c.title;

      // 2. Fetch Latest Video Info
      const videoInfo = await fetchLatestVideoInfo(c.id, apiKey);
      
      let lastVideoDays = null;
      if (videoInfo.publishedAt) {
        const publishedDate = new Date(videoInfo.publishedAt);
        const diffTime = Math.abs(now.getTime() - publishedDate.getTime());
        lastVideoDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      }

      return {
        ...c,
        title: actualTitle, // Use the canonical title
        videoThumbnail: videoInfo.thumbnail,
        stats: {
          videoCount: stats.videoCount || '0',
          subscriberCount: stats.subscriberCount || '0',
          lastVideoDays,
          handle: channelInfo?.snippet?.customUrl || ''
        }
      };
    } catch (e) {
      return { 
        ...c, 
        videoThumbnail: '', 
        stats: { videoCount: '0', subscriberCount: '0', lastVideoDays: null } 
      };
    }
  }));

  // Filter channels based on the new criteria: subs > minSubs, videoCount > minVideos, lastVideoDays < maxDays
  const filteredChannels = enrichedChannels.filter(c => {
    const subs = parseInt(c.stats.subscriberCount, 10);
    const vids = parseInt(c.stats.videoCount, 10);
    const lastVidDays = c.stats.lastVideoDays;
    return subs > minSubs && vids > minVideos && lastVidDays !== null && lastVidDays < maxDays;
  });

  // Return at most maxResults
  return filteredChannels.slice(0, maxResults);
};;
