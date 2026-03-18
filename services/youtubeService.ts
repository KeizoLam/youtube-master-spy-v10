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
