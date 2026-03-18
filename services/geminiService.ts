import { GoogleGenAI, Type } from "@google/genai";
import { VideoItem, AnalysisResult } from '../types';

export const analyzeCompetitorContent = async (
  selectedVideos: VideoItem[],
  allVideos: VideoItem[], // Keep for signature compatibility but focus on selected
  channelHashtags: string[],
  apiKey: string
): Promise<AnalysisResult> => {
  const ai = new GoogleGenAI({ apiKey });

  // Context for Analysis (ONLY Selected Videos)
  const selectedVideoContext = selectedVideos.map((v, i) =>
    `Video ${i + 1}: "${v.title}" (Views: ${v.viewCount || 'N/A'})\nDescription: ${v.description.substring(0, 150)}...`
  ).join('\n\n');

  const hashtagsContext = channelHashtags.join(', ');

  const systemPrompt = `
    You are an expert YouTube Strategist. 
    Analyze the provided list of SELECTED videos to extract success secrets and create a replication workflow.
    
    Translate your analysis into VIETNAMESE (Tiếng Việt) for text fields (niche, detailedPrompt, visualSuggestions, contentPillars, proposedChannelName, channelNameRationale, remakeContent, remakeNew).
    
    CRITICAL: For the "topic" field in both remakeContent and remakeNew, you MUST categorize the channel into EXACTLY ONE of these categories: "Sức Khỏe", "Tôn giáo", "Kể chuyện", "STOIC", or "ASMR".
    
    CRITICAL: For "channelName" in remakeContent and remakeNew:
    - They MUST be different from each other.
    - They MUST NOT use any words from the original channel name.
    - Use the language of the target market (Vietnamese if market is Vietnam, otherwise English).

    CRITICAL: For "rationale" (Ẩn ý trong tên kênh):
    - Provide a descriptive and meaningful explanation of the hidden logic or emotional connection in the name.
    - Example: For "Hearthside Echoes", the rationale could be "Những câu chuyện mang lại sự ấm áp và kết nối tâm hồn".
    - Aim for a balance of clarity and depth.
    - Language: Vietnamese (Tiếng Việt).
    
    IMPORTANT: The "keywords" field MUST ALWAYS be in ENGLISH (Tiếng Anh).
  `;

  const prompt = `
    CHANNEL HASHTAGS:
    ${hashtagsContext}

    SELECTED VIDEOS FOR ANALYSIS:
    ${selectedVideoContext}

    Perform a Deep Analysis (ONLY BASED ON THE SELECTED VIDEOS ABOVE):
    1. **Content Pillars**: Identify the main content themes (pillars) found WITHIN the selected videos. 
       For each pillar:
       - **title**: Name of the pillar (Vietnamese).
       - **videoCount**: Count how many videos from the SELECTED list belong to this pillar.
       - **percentage**: (videoCount / ${selectedVideos.length}) * 100.
       - **videoIndices**: An array of integers representing the 1-based indices of the videos from the SELECTED list that belong to this pillar.
    2. **Channel Idea & Niche**: Core value proposition based on these videos.
    3. **Proposed Channel Names**: Suggest 4 unique and compelling names for a new channel idea.
       - **CRITICAL RULES for Channel Names**:
         - The language of the name must match the target market (e.g., English for Global, Vietnamese for Vietnam).
         - DO NOT use any words, terms, or phrases from the original channel's name.
         - Provide the best possible names for a fresh start in that niche.
    4. **Channel Name Rationale**: Explain the hidden meanings or logic behind EACH suggested name (Vietnamese). 
       - Provide descriptive and meaningful explanations (e.g., "Những câu chuyện mang lại sự ấm áp và kết nối tâm hồn").
    5. **Remake Profiles**: Provide two profiles:
       - **remakeContent**: Analysis of the ORIGINAL content/channel based on selected videos.
       - **remakeNew**: Proposed strategy for the NEW remake channel.
       Each profile must include:
       - **topic**: Topic/Field (Chủ đề/Lĩnh vực). MANDATORY: Choose the most relevant category from this list: [Sức Khỏe, Tôn giáo, Kể chuyện, STOIC, ASMR]. If none fit perfectly, choose the closest one.
       - **nameOptions**: An array of 4 objects, each with:
         - **name**: A unique channel name.
         - **rationale**: Hidden meaning/logic in the name (Descriptive and meaningful).
       - **channelName**: The BEST name from the nameOptions.
       - **rationale**: The rationale for the BEST name (Descriptive and meaningful).
       - **market**: Target market. MANDATORY: Default to "Mỹ".
       - **age**: Target age range.
       - **gender**: Target gender. MANDATORY: Choose from ["Nam", "Nữ", "Nam và Nữ"].
       - **income**: Target income level. MANDATORY: Choose from ["Thấp", "Trung bình", "Cao"].
       - **painPoints**: Pain points and desires of the audience.
    6. **Insights**: Psychological triggers.

    Return valid JSON.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-flash-lite-latest',
      contents: prompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            proposedChannelName: { type: Type.STRING },
            channelNameRationale: { type: Type.STRING },
            niche: { type: Type.STRING },
            contentPillars: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  videoCount: { type: Type.NUMBER },
                  percentage: { type: Type.NUMBER },
                  videoIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } }
                }
              }
            },
            remakeContent: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                channelName: { type: Type.STRING },
                rationale: { type: Type.STRING },
                market: { type: Type.STRING },
                age: { type: Type.STRING },
                gender: { type: Type.STRING },
                income: { type: Type.STRING },
                painPoints: { type: Type.STRING },
                nameOptions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      rationale: { type: Type.STRING }
                    }
                  }
                }
              }
            },
            remakeNew: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                channelName: { type: Type.STRING },
                rationale: { type: Type.STRING },
                market: { type: Type.STRING },
                age: { type: Type.STRING },
                gender: { type: Type.STRING },
                income: { type: Type.STRING },
                painPoints: { type: Type.STRING },
                nameOptions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      rationale: { type: Type.STRING }
                    }
                  }
                }
              }
            },
            insights: { type: Type.STRING }
          }
        }
      }
    });

    if (response.text) {
      const data = JSON.parse(response.text);

      const mappedPillars = (data.contentPillars || []).map((pillar: any) => ({
        ...pillar,
        videoIds: (pillar.videoIndices || []).map((idx: number) => selectedVideos[idx - 1]?.id).filter(Boolean)
      }));

      return {
        niche: data.niche || '',
        proposedChannelName: data.proposedChannelName || '',
        channelNameRationale: data.channelNameRationale || '',
        remakeContent: data.remakeContent || {
          topic: '', channelName: '', rationale: '', nameOptions: [], market: 'Mỹ', age: '', gender: '', income: '', painPoints: ''
        },
        remakeNew: data.remakeNew || {
          topic: '', channelName: '', rationale: '', nameOptions: [], market: 'Mỹ', age: '', gender: '', income: '', painPoints: ''
        },
        keywordGroups: [],
        titleFormulaGroups: [],
        pillarGroups: [],
        ...data,
        contentPillars: mappedPillars
      };
    }
    throw new Error("No data returned from Gemini");

  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    throw error;
  }
};
