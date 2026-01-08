import React, { useEffect, useMemo, useState, useRef, useCallback } from "react";
import Mustache from "mustache";
import { API_BASE_URL, apiRoutes } from "../config/api";

const PLACEHOLDER_IMG = "https://i.ibb.co/Q3Sfmftc/faviconk.jpg";

const groupItems = (items = []) =>
  items.reduce((acc, item) => {
    const key = item.category || "other";
    if (!acc[key]) {
      acc[key] = [];
    }
    acc[key].push(item);
    return acc;
  }, {});

const imageOrPlaceholder = (value) => value || PLACEHOLDER_IMG;

// Format current date in EST timezone (e.g., "November 3rd, 2025")
const getCurrentDateEST = () => {
  // Use Intl.DateTimeFormat to get date in America/New_York timezone (handles EST/EDT automatically)
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  
  const parts = formatter.formatToParts(now);
  const month = parts.find(p => p.type === "month")?.value || "";
  const day = parseInt(parts.find(p => p.type === "day")?.value || "0", 10);
  const year = parts.find(p => p.type === "year")?.value || "";
  
  // Add ordinal suffix (1st, 2nd, 3rd, 4th, etc.)
  const getOrdinalSuffix = (n) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  };
  
  return `${month} ${day}${getOrdinalSuffix(day)}, ${year}`;
};

const formatCurrency = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return value ? `$${value}` : "$—";
  }
  if (num >= 1_000_000) {
    return `$${(num / 1_000_000).toFixed(2)}M`;
  }
  if (num >= 1_000) {
    return `$${(num / 1_000).toFixed(1)}K`;
  }
  return `$${num.toFixed(2)}`;
};

const formatPercent = (value, { signed = false } = {}) => {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return value ? `${value}` : "—";
  }
  const result = `${Math.round(num <= 1 ? num * 100 : num)}%`;
  if (!signed) return result;
  if (num > 0) return `+${result}`;
  if (num < 0 && !result.startsWith("-")) return `-${result}`;
  return result;
};

const buildTitle = (data = {}) =>
  data.title || data.market_title || data.market || data.event || "Untitled market";

const injectBaseHref = (html) => {
  if (!html) return "";
  const baseTag = `<base href="${API_BASE_URL}/template-assets/">`;
  if (/<base/i.test(html)) {
    return html.replace(/<base[^>]*>/i, baseTag);
  }
  if (/<head>/i.test(html)) {
    return html.replace(/<head>/i, `<head>${baseTag}`);
  }
  return `${baseTag}${html}`;
};


const Home = ({
  menuItems = [],
  selections = [],
  onToggleSelection,
  formState,
  onFormChange,
  templateHtml,
  templateError,
  onRefreshTemplate,
}) => {
  // Define the order categories should appear (matching template order)
  // Category order matching the Kalshi Column template sections
  // Note: Kalshi API returns "biggest_movers" but we map it to "breaking_news" for template compatibility
  const CATEGORY_ORDER = [
    "hot_markets",       // 02 / TRENDING
    "biggest_movers",    // 03 / BIG MOVERS (mapped to BREAKING_NEWS in template)
    "just_listed",       // 04 / JUST LISTED
    "ending_soon",       // 05 / NEARING RESOLUTION
    "sports_events",     // 06 / SPORTS
  ];

  const grouped = useMemo(() => groupItems(menuItems), [menuItems]);
  const categoryEntries = useMemo(() => {
    const entries = Object.entries(grouped);
    // Filter out top_comments and trending_comments from Market Library
    const filtered = entries.filter(([category]) => 
      category !== "top_comments" && category !== "trending_comments"
    );
    // Sort entries by the defined category order
    return filtered.sort(([catA], [catB]) => {
      const indexA = CATEGORY_ORDER.indexOf(catA);
      const indexB = CATEGORY_ORDER.indexOf(catB);
      // If category not in order list, put it at the end
      if (indexA === -1 && indexB === -1) return 0;
      if (indexA === -1) return 1;
      if (indexB === -1) return -1;
      return indexA - indexB;
    });
  }, [grouped]);
  const [activeCategory, setActiveCategory] = useState(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPostingToSubstack, setIsPostingToSubstack] = useState(false);
  const selectedItems = useMemo(() => {
    if (!selections.length) return [];
    const map = new Map(menuItems.map((entry) => [entry.id, entry]));
    const items = selections.map((id) => map.get(id)).filter(Boolean);
    return items;
  }, [menuItems, selections]);

  const resolvedCategory =
    activeCategory && grouped[activeCategory]
      ? activeCategory
      : categoryEntries[0]?.[0] || null;

  const activeItems = resolvedCategory ? grouped[resolvedCategory] : [];
  const activeCategoryLabel = activeItems[0]?.label || resolvedCategory || "Markets";

  const fallbackTopStory = {
    headline: formState.topStoryHeadline || "",
    body: formState.topStoryBody || "",
    link: formState.topStoryLink || "",
  };
  const topStoriesState =
    formState.topStories && formState.topStories.length
      ? formState.topStories
      : [fallbackTopStory];

  const getCurrentTopStories = () =>
    formState.topStories && formState.topStories.length ? [...formState.topStories] : [...topStoriesState];

  const handleTopStoryChange = (index, field, value) => {
    const next = getCurrentTopStories();
    if (!next[index]) {
      next[index] = { headline: "", body: "", link: "" };
    }
    next[index] = { ...next[index], [field]: value };
    onFormChange?.("topStories", next);
  };

  const handleAddTopStory = () => {
    const next = getCurrentTopStories();
    next.push({ headline: "", body: "", link: "" });
    onFormChange?.("topStories", next);
  };

  const handleRemoveTopStory = (index) => {
    const next = getCurrentTopStories().filter((_, idx) => idx !== index);
    if (next.length === 0) {
      next.push({ headline: "", body: "", link: "" });
    }
    onFormChange?.("topStories", next);
  };

  // Top News handlers - no default empty entry, start with empty array
  const topNewsState = formState.topNews || [];

  const getCurrentTopNews = () => formState.topNews || [];

  const handleTopNewsChange = (index, field, value) => {
    const next = getCurrentTopNews();
    if (!next[index]) {
      next[index] = { imageUrl: "", title: "", description: "", link: "" };
    }
    next[index] = { ...next[index], [field]: value };
    onFormChange?.("topNews", next);
  };

  const handleAddTopNews = () => {
    const next = getCurrentTopNews();
    next.push({ imageUrl: "", title: "", description: "", link: "" });
    onFormChange?.("topNews", next);
  };

  const handleRemoveTopNews = (index) => {
    const next = getCurrentTopNews().filter((_, idx) => idx !== index);
    onFormChange?.("topNews", next);
  };

  // Top Comments handlers
  const topCommentsState = formState.topComments || [];

  // Autofill date with current date in EST if empty
  useEffect(() => {
    if (!formState.date && onFormChange) {
      const currentDateEST = getCurrentDateEST();
      onFormChange("date", currentDateEST);
    }
  }, []); // Only run once on mount
  const handleTopCommentChange = (index, field, value) => {
    const next = [...topCommentsState];
    if (!next[index]) {
      next[index] = { imageUrl: "", marketUrl: "" };
    }
    next[index] = { ...next[index], [field]: value };
    onFormChange?.("topComments", next);
  };

  const handleAddTopComment = () => {
    const next = [...topCommentsState];
    next.push({ imageUrl: "", marketUrl: "" });
    onFormChange?.("topComments", next);
  };

  const handleRemoveTopComment = (index) => {
    const next = topCommentsState.filter((_, idx) => idx !== index);
    onFormChange?.("topComments", next);
  };

  // Last Word handlers - no default empty entry, start with empty array
  const lastWordState = formState.lastWord || [];

  const getCurrentLastWord = () => formState.lastWord || [];

  const handleLastWordChange = (index, field, value) => {
    const next = getCurrentLastWord();
    if (!next[index]) {
      next[index] = { imageUrl: "", title: "", description: "", link: "" };
    }
    next[index] = { ...next[index], [field]: value };
    onFormChange?.("lastWord", next);
  };

  const handleAddLastWord = () => {
    const next = getCurrentLastWord();
    next.push({ imageUrl: "", title: "", description: "", link: "" });
    onFormChange?.("lastWord", next);
  };

  const handleRemoveLastWord = (index) => {
    const next = getCurrentLastWord().filter((_, idx) => idx !== index);
    onFormChange?.("lastWord", next);
  };

  const selectionsByCategory = useMemo(() => {
    const grouped = selectedItems.reduce((acc, entry) => {
      const key = entry.category || "other";
      if (!acc[key]) acc[key] = [];
      acc[key].push(entry);
      return acc;
    }, {});
    return grouped;
  }, [selectedItems]);


  const pickEntries = (key, limit = 3, fallbackKey) => {
    const selected = selectionsByCategory[key];
    if (selected?.length) {
      return selected.slice(0, limit);
    }
    // Only use fallback if there are NO selections at all across all categories
    // This ensures that when user selects items, only those show up
    const hasAnySelections = Object.keys(selectionsByCategory).length > 0;
    if (hasAnySelections) {
      return [];
    }
    // Only fall back to grouped items if user hasn't made any selections yet
    const primary = grouped[key];
    if (primary?.length) {
      const result = primary.slice(0, limit);
      if (key === "breaking_news") {
        console.log("[pickEntries] Breaking news entries from grouped:", result.map(e => ({ 
          id: e.id, 
          url: e.url, 
          urlType: typeof e.url,
          hasUrl: !!e.url,
          fullEntry: e
        })));
      }
      return result;
    }
    if (fallbackKey) {
      const fallback = grouped[fallbackKey];
      if (fallback?.length) {
        return fallback.slice(0, limit);
      }
    }
    return [];
  };

  const buildSection = (key, mapper, limit = 3, fallbackKey) =>
    pickEntries(key, limit, fallbackKey)
      .map((entry) => mapper(entry.data || {}, entry))
      .filter(Boolean);

  const templateContext = useMemo(() => {
    console.log("[Template Context] Building context, menuItems count:", menuItems.length);
    console.log("[Template Context] Sample menuItem:", menuItems[0]);
    
    const manualStories =
      formState.topStories && formState.topStories.length
        ? formState.topStories
            .map((story) => ({
              HEADLINE: (story.headline || "").trim(),
              BODY: story.body || "",
              URL: story.link || "#",
            }))
            .filter((story) => story.HEADLINE)
        : [];

    if (formState.topStoryHeadline) {
      manualStories.unshift({
        HEADLINE: formState.topStoryHeadline,
        BODY: formState.topStoryBody || "",
        URL: formState.topStoryLink || "#",
      });
    }

    const fallbackTopStories = pickEntries("ending_soon", 3).map((entry) => {
      const data = entry.data || {};
      // Always construct URL from data fields
      const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
      const storyUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
      return {
        HEADLINE: buildTitle(data),
        BODY: data.time_remaining ? `Ends in ${data.time_remaining}` : data.slug || "",
        URL: storyUrl,
      };
    });

    // Big Movers (03 / BIG MOVERS) - uses biggest_movers category from Kalshi API
    // Maps to BREAKING_NEWS in template for ticker-style display
    const breakingNews = buildSection(
      "biggest_movers",  // Kalshi API category name
      (data, entry) => {
        // Kalshi API provides current_price and price_change as cents (1-99)
        const formatPercentageDirect = (value) => {
          const num = Number(value);
          if (!Number.isFinite(num)) return "0%";
          return `${Math.round(num)}%`;
        };
        
        const formatPercentageSigned = (value) => {
          const num = Number(value);
          if (!Number.isFinite(num)) return "0%";
          const rounded = Math.round(num);
          if (rounded > 0) return `+${rounded}%`;
          if (rounded < 0) return `${rounded}%`;
          return "0%";
        };
        
        // Kalshi uses current_price (last_price in API) and price_change
        const oddsValue = data.current_price ?? data.last_price ?? data.yes_bid ?? 0;
        const changeValue = data.price_change ?? 0;
        const changeNum = Number(changeValue);
        const isPositive = Number.isFinite(changeNum) && changeNum > 0;
        const isNegative = Number.isFinite(changeNum) && changeNum < 0;
        
        // Green for positive, red for negative (Kalshi green: #09C285)
        const changeColor = isPositive ? "#27AE60" : isNegative ? "#EB5757" : "#27AE60";
        
        // Always construct URL from data fields
        const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
        const marketUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
        
        return {
          IMAGE_URL: imageOrPlaceholder(data.image),
          TITLE: buildTitle(data),
          ODDS: formatPercentageDirect(oddsValue),
          CHANGE_PERCENT: formatPercentageSigned(changeValue),
          CHANGE_COLOR: changeColor,
          URL: marketUrl,
        };
      },
      3,
      "ending_soon"
    );

    // Nearing Resolution (05 / NEARING RESOLUTION) - horizontal bar style
    const endingSoon = buildSection(
      "ending_soon",
      (data, entry) => {
        // Always construct URL from data fields
        const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
        const marketUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
        // Format odds from last_price (cents)
        const odds = data.last_price ?? data.yes_bid ?? 0;
        return {
          IMAGE_URL: imageOrPlaceholder(data.image),
          TITLE: buildTitle(data),
          ODDS: `${Math.round(odds)}%`,
          TIME_REMAINING: data.time_remaining || "—",
          URL: marketUrl,
        };
      },
      4
    );

    // Just Listed (04 / JUST LISTED) - horizontal bar style
    const justListed = buildSection(
      "just_listed",
      (data, entry) => {
        // Always construct URL from data fields
        const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
        const marketUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
        // Format odds from last_price (cents)
        const odds = data.last_price ?? data.yes_bid ?? 0;
        return {
          IMAGE_URL: imageOrPlaceholder(data.image),
          TITLE: buildTitle(data),
          ODDS: `${Math.round(odds)}%`,
          TIME_SINCE: data.time_since || "—",
          URL: marketUrl,
        };
      },
      3,
      "ending_soon"
    );

    // Trending / Hot Markets (02 / TRENDING) - card grid style with volume + title
    const hotMarkets = buildSection(
      "hot_markets",
      (data, entry) => {
        // Always construct URL from data fields
        const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
        const marketUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
        return {
          TITLE: buildTitle(data),
          VOLUME: formatCurrency(data.volume_24h ?? data.volume ?? data.liquidity ?? 0),
          URL: marketUrl,
        };
      },
      2,  // 2-column grid, so show 2 items
      "ending_soon"
    );

    // Sports (06 / SPORTS) - horizontal bar style
    const sportsEvents = buildSection(
      "sports_events",
      (data, entry) => {
        // Always construct URL from data fields
        const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
        const marketUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
        // Format odds from last_price (cents)
        const odds = data.last_price ?? data.yes_bid ?? 0;
        return {
          IMAGE_URL: imageOrPlaceholder(data.image),
          TITLE: buildTitle(data),
          ODDS: `${Math.round(odds)}%`,
          SPORT: data.sport || "Sports",
          TIME_REMAINING: data.time_remaining || "—",
          URL: marketUrl,
        };
      },
      2,
      "ending_soon"
    );

    // Note: Whale Moves is NOT used in Kalshi Column (Kalshi API doesn't expose trader identity)
    // Keeping empty array for template compatibility
    const whaleMoves = [];

    // Top comments are now manually entered (image URL + market URL)
    const topComments = (formState.topComments || []).map((comment) => ({
      IMAGE_URL: imageOrPlaceholder(comment.imageUrl),
      MARKET_URL: comment.marketUrl || "#",
    }));

    // Last Word: Use manual entries if available
    const lastWord =
      formState.lastWord && formState.lastWord.length
        ? formState.lastWord
            .map((item) => {
              const result = {
                LAST_WORD_TITLE: (item.title || "").trim(),
                LAST_WORD_DESCRIPTION: item.description || "",
                URL: item.link || "#",
              };
              // Only include image if there's an actual URL (not placeholder)
              if (item.imageUrl && item.imageUrl.trim()) {
                result.LAST_WORD_IMAGE = item.imageUrl.trim();
              }
              return result;
            })
            .filter((item) => item.LAST_WORD_TITLE) // Only include if title exists
        : [];

    const topStories = manualStories.length ? manualStories : fallbackTopStories;

    // Top News: Use manual entries if available, otherwise use buildSection
    const manualTopNews =
      formState.topNews && formState.topNews.length
        ? formState.topNews
            .map((news) => ({
              TOP_NEWS_IMAGE: imageOrPlaceholder(news.imageUrl || ""),
              TOP_NEWS_TITLE: (news.title || "").trim(),
              TOP_NEWS_DESCRIPTION: news.description || "",
              URL: news.link || "#",
            }))
            .filter((news) => news.TOP_NEWS_TITLE) // Only include if title exists
        : [];

    const fallbackTopNews = buildSection(
      "top_news",
      (data, entry) => {
        // Always construct URL from data fields
        const seriesTicker = data.series_ticker || data.event_ticker || data.slug || "";
        const newsUrl = seriesTicker ? `https://kalshi.com/markets/${seriesTicker.toLowerCase()}` : "https://kalshi.com";
        return {
          TOP_NEWS_IMAGE: imageOrPlaceholder(data.top_news_image || data.image || data.market_image),
          TOP_NEWS_TITLE: data.title || data.market || buildTitle(data),
          TOP_NEWS_DESCRIPTION: data.description || data.summary || data.body || "",
          URL: newsUrl,
        };
      },
      1,  // Limit to 1 top news item
      "hot_markets"  // Fallback to hot markets if no top_news category
    );

    const topNews = manualTopNews.length > 0 ? manualTopNews : fallbackTopNews;

    console.log("[Template Context] Final context BREAKING_NEWS URLs:", 
      breakingNews.map(item => ({ title: item.TITLE, url: item.URL, urlType: typeof item.URL }))
    );
    console.log("[Template Context] Sample BREAKING_NEWS item:", breakingNews[0]);

    // Helper function to process text with links and line breaks for email rendering
    // Supports markdown-style links [text](url) and auto-detects plain URLs
    // Applies email-client-friendly styling with inline styles
    const processTextWithLinks = (text) => {
      if (!text) return "";
      
      // Email-friendly link styling (matches Kalshi brand color #09C285)
      // Using inline styles for maximum email client compatibility
      const linkStyle = 'color:#09C285;text-decoration:none;';
      
      // Step 1: Convert markdown-style links [text](url) to HTML
      // This regex matches [text](url) and captures both parts
      text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, linkText, url) => {
        // Ensure URL is properly formatted with protocol if needed
        let finalUrl = url.trim();
        if (!finalUrl.match(/^https?:\/\//i) && !finalUrl.match(/^mailto:/i)) {
          finalUrl = `https://${finalUrl}`;
        }
        // Return email-friendly link with inline styles and proper attributes
        return `<a href="${finalUrl}" style="${linkStyle}" target="_blank" rel="noopener noreferrer">${linkText}</a>`;
      });
      
      // Step 2: Auto-detect remaining plain URLs (but not ones already in <a> tags)
      // Process text in segments, avoiding existing HTML tags
      const tagRegex = /<[^>]+>/g;
      const segments = [];
      let lastIndex = 0;
      let match;
      
      // Find all HTML tags and split text around them
      while ((match = tagRegex.exec(text)) !== null) {
        // Add text segment before this tag
        if (match.index > lastIndex) {
          segments.push({
            type: 'text',
            content: text.substring(lastIndex, match.index)
          });
        }
        // Add the HTML tag
        segments.push({
          type: 'html',
          content: match[0]
        });
        lastIndex = match.index + match[0].length;
      }
      
      // Add remaining text after last tag
      if (lastIndex < text.length) {
        segments.push({
          type: 'text',
          content: text.substring(lastIndex)
        });
      }
      
      // If no HTML tags found, treat entire text as one segment
      if (segments.length === 0) {
        segments.push({
          type: 'text',
          content: text
        });
      }
      
      // Process each segment: convert URLs in text segments, leave HTML segments unchanged
      const processedSegments = segments.map(segment => {
        if (segment.type === 'html') {
          return segment.content; // Keep HTML tags as-is
        }
        
        // Convert URLs in plain text segments
        // Pattern matches http://, https://, or www. followed by valid URL characters
        const urlPattern = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
        return segment.content.replace(urlPattern, (url) => {
          let finalUrl = url.trim();
          if (finalUrl.startsWith('www.')) {
            finalUrl = `https://${finalUrl}`;
          }
          // Return email-friendly link with inline styles
          return `<a href="${finalUrl}" style="${linkStyle}" target="_blank" rel="noopener noreferrer">${url}</a>`;
        });
      });
      
      text = processedSegments.join('');
      
      // Step 3: Convert newlines to <br> tags for email compatibility
      text = text.replace(/\n/g, '<br>');
      
      return text;
    };

    return {
      DATE: formState.date || "November 3rd, 2025",
      INTRO_TEXT: processTextWithLinks(formState.intro || ""),
      OUTRO_TEXT: processTextWithLinks(formState.outro || ""),
      TOP_STORIES: topStories,
      TOP_NEWS: topNews.length > 0 ? topNews : false,
      HAS_TOP_NEWS: topNews.length > 0,
      // Set sections to false if empty so Mustache conditionals don't render them
      BREAKING_NEWS: breakingNews.length > 0 ? breakingNews : false,
      ENDING_SOON: endingSoon.length > 0 ? endingSoon : false,
      JUST_LISTED: justListed.length > 0 ? justListed : false,
      HOT_MARKETS: hotMarkets.length > 0 ? hotMarkets : false,
      SPORTS_EVENTS: sportsEvents.length > 0 ? sportsEvents : false,
      WHALE_MOVES: whaleMoves.length > 0 ? whaleMoves : false,
      TOP_COMMENTS: topComments.length > 0 ? topComments : false,
      LAST_WORD: lastWord.length > 0 ? lastWord : false,
      // Helper flags to check if sections have items (for wrapping headings/see_all without looping)
      HAS_BREAKING_NEWS: breakingNews.length > 0,
      HAS_ENDING_SOON: endingSoon.length > 0,
      HAS_JUST_LISTED: justListed.length > 0,
      HAS_HOT_MARKETS: hotMarkets.length > 0,
      HAS_SPORTS_EVENTS: sportsEvents.length > 0,
      HAS_WHALE_MOVES: whaleMoves.length > 0,
      HAS_TOP_COMMENTS: topComments.length > 0,
      HAS_LAST_WORD: lastWord.length > 0,
      SEE_ALL_BREAKING_NEWS: "https://kalshi.com/markets",
      SEE_ALL_ENDING_SOON: "https://kalshi.com/markets",
      SEE_ALL_JUST_LISTED: "https://kalshi.com/markets",
      SEE_ALL_HOT_MARKETS: "https://kalshi.com/markets",
      SEE_ALL_SPORTS_EVENTS: "https://kalshi.com/markets",
    };
  }, [formState, selectionsByCategory, grouped]);

  // Debounced preview HTML - updates 400ms after formState stops changing
  const [debouncedTemplateContext, setDebouncedTemplateContext] = useState(templateContext);
  
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTemplateContext(templateContext);
    }, 400);
    return () => clearTimeout(timer);
  }, [templateContext]);

  const previewHtml = useMemo(() => {
    if (!templateHtml) {
      return "";
    }
    try {
      console.log("[Preview HTML] Rendering with context, BREAKING_NEWS count:", debouncedTemplateContext.BREAKING_NEWS?.length);
      console.log("[Preview HTML] Sample BREAKING_NEWS item:", debouncedTemplateContext.BREAKING_NEWS?.[0]);
      
      const rendered = Mustache.render(templateHtml, debouncedTemplateContext);
      
      // Check what URLs were actually rendered
      const urlMatches = rendered.match(/href="([^"]+)"/g);
      console.log("[Preview HTML] All href attributes found:", urlMatches?.slice(0, 10));
      
      // Check specifically for breaking news section in rendered HTML
      const breakingNewsSection = rendered.match(/<div class="breaking_news">[\s\S]*?<\/div>\s*<\/div>/);
      if (breakingNewsSection) {
        console.log("[Preview HTML] Breaking news section HTML:", breakingNewsSection[0].substring(0, 500));
        // Find all anchor tags in breaking news section
        const breakingNewsAnchors = breakingNewsSection[0].match(/<a[^>]*href="([^"]*)"[^>]*>/g);
        console.log("[Preview HTML] Breaking news anchor tags:", breakingNewsAnchors);
      } else {
        console.log("[Preview HTML] Breaking news section not found in rendered HTML");
      }
      
      // Check for news_box elements and their parent anchors
      const newsBoxMatches = rendered.match(/<a[^>]*>[\s\S]*?<div class="news_box">/g);
      console.log("[Preview HTML] Anchor tags wrapping news_box:", newsBoxMatches);
      
      // Inject base href for asset loading - keep full HTML document for iframe
      const finalHtml = injectBaseHref(rendered);
      console.log("[Preview HTML] Base href injected, final HTML length:", finalHtml.length);
      
      return finalHtml;
    } catch (err) {
      console.error("[Preview HTML] Rendering error:", err);
      return "";
    }
  }, [templateHtml, debouncedTemplateContext, previewNonce]);

  // Use ref to update iframe content
  const previewIframeRef = useRef(null);
  const iframeUpdateTimeoutRef = useRef(null);
  const lastUpdateTimeRef = useRef(0);

  useEffect(() => {
    if (!previewHtml || !previewIframeRef.current) {
      return;
    }

    const updateIframe = () => {
      const iframe = previewIframeRef.current;
      if (!iframe) return;
      
      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!iframeDoc) return;

      iframeDoc.open();
      iframeDoc.write(previewHtml);
      
      // Inject CSS to ensure email template is properly centered and constrained
      const style = iframeDoc.createElement('style');
      style.textContent = `
        html, body {
          margin: 0;
          padding: 0;
          width: 100%;
          display: flex;
          justify-content: center;
          background-color: #F3F4F6;
        }
        body > * {
          width: 100%;
          max-width: 650px;
        }
        /* Ensure center tag works properly */
        center {
          display: block;
          width: 100%;
          max-width: 650px;
          margin: 0 auto;
        }
      `;
      iframeDoc.head.appendChild(style);
      
      iframeDoc.close();
      
      // Adjust iframe height to match content, but cap at 2 viewport heights
      const adjustHeight = () => {
        try {
          const body = iframeDoc.body;
          const html = iframeDoc.documentElement;
          const contentHeight = Math.max(
            body?.scrollHeight || 0,
            body?.offsetHeight || 0,
            html?.clientHeight || 0,
            html?.scrollHeight || 0,
            html?.offsetHeight || 0
          );
          
          if (contentHeight > 0) {
            // Cap height at 2 viewport heights (2 * window.innerHeight)
            const maxHeight = window.innerHeight * 2;
            const finalHeight = Math.min(contentHeight, maxHeight);
            iframe.style.height = `${finalHeight}px`;
            iframe.style.overflow = 'auto';
          }
        } catch (e) {
          // Silently handle height adjustment errors
        }
      };
      
      // Wait for images and content to load
      if (iframeDoc.readyState === "complete") {
        adjustHeight();
      } else {
        iframe.onload = adjustHeight;
      }
      
      // Also try after a short delay for async content
      setTimeout(adjustHeight, 100);
    };

    // Throttle iframe updates to max once per 300ms
    const now = Date.now();
    const timeSinceLastUpdate = now - lastUpdateTimeRef.current;
    const throttleDelay = 300;

    if (timeSinceLastUpdate >= throttleDelay) {
      // Update immediately if enough time has passed
      updateIframe();
      lastUpdateTimeRef.current = now;
    } else {
      // Schedule update for later
      if (iframeUpdateTimeoutRef.current) {
        clearTimeout(iframeUpdateTimeoutRef.current);
      }
      iframeUpdateTimeoutRef.current = setTimeout(() => {
        updateIframe();
        lastUpdateTimeRef.current = Date.now();
      }, throttleDelay - timeSinceLastUpdate);
    }

    return () => {
      if (iframeUpdateTimeoutRef.current) {
        clearTimeout(iframeUpdateTimeoutRef.current);
      }
    };
  }, [previewHtml, previewNonce]);

  const handleDownload = async () => {
    if (!previewHtml || isDownloading) {
      return;
    }
    
    setIsDownloading(true);
    try {
      // Get date from form state (or use default)
      const dateValue = formState.date || getCurrentDateEST();
      
      // Step 1: Convert HTML to email-compatible format via backend (using new converter)
      const response = await fetch(apiRoutes.templates.downloadEmailNew, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ 
          html: previewHtml,
          date: dateValue,
        }),
      });
      
      if (!response.ok) {
        throw new Error(`Failed to convert HTML: ${response.statusText}`);
      }
      
      const data = await response.json();
      let emailHtml = data.html;
      
      // Step 2: Post-process the HTML (Dub links + minification)
      // Always run post-processing (minification), even without Dub API key
      const dubApiKey = formState.dubApiKey;
      let filename = `kalshi-column-${new Date().toISOString().split("T")[0]}.html`;
      
      const postProcessResponse = await fetch(apiRoutes.templates.postProcess, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          html: emailHtml,
          dub_api_key: dubApiKey && dubApiKey.trim() ? dubApiKey.trim() : null,
        }),
      });
      
      if (!postProcessResponse.ok) {
        throw new Error(`Failed to post-process HTML: ${postProcessResponse.statusText}`);
      }
      
      const postProcessData = await postProcessResponse.json();
      emailHtml = postProcessData.html;
      
      // Rename file to include "_dubbed" suffix if post-processing ran
      const dateStr = new Date().toISOString().split("T")[0];
      filename = `kalshi-column-${dateStr}_dubbed.html`;
      
      // Create a blob with the final HTML
      const blob = new Blob([emailHtml], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      
      // Create a temporary anchor element and trigger download
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      
      // Cleanup
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error downloading email HTML:", error);
      alert("Failed to download email HTML. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    onFormChange?.(name, value);
  };

  // Helper to create a simple ProseMirror document structure
  const createBodyJson = (text) => {
    return {
      type: "doc",
      attrs: { schemaVersion: "v1" },
      content: [
        {
          type: "paragraph",
          content: text.split("\n").map((line) => ({
            type: "text",
            text: line || " ",
          })),
        },
      ],
    };
  };

  const handlePostToSubstack = async () => {
    const substackSid = formState.substackSid?.trim();

    if (!substackSid) {
      alert("Please enter your Substack SID");
      return;
    }

    // Always use substack.com as the hostname
    const substackHostname = "substack.com";

    if (isPostingToSubstack) {
      return;
    }

    setIsPostingToSubstack(true);

    try {
      // Get current top stories and top news (similar to templateContext logic)
      const manualStories =
        formState.topStories && formState.topStories.length
          ? formState.topStories
              .map((story) => ({
                headline: (story.headline || "").trim(),
                body: story.body || "",
                url: story.link || "",
              }))
              .filter((story) => story.headline && story.url && story.url !== "#")
          : [];

      // Add topStoryHeadline if it exists
      if (formState.topStoryHeadline && formState.topStoryLink && formState.topStoryLink !== "#") {
        manualStories.unshift({
          headline: formState.topStoryHeadline,
          body: formState.topStoryBody || "",
          url: formState.topStoryLink,
        });
      }

      const manualTopNews =
        formState.topNews && formState.topNews.length
          ? formState.topNews
              .map((news) => ({
                title: (news.title || "").trim(),
                description: news.description || "",
                url: news.link || "",
              }))
              .filter((news) => news.title && news.url && news.url !== "#")
          : [];

      // Only post top news if available, otherwise post the first top story
      let itemsToPost = [];
      if (manualTopNews.length > 0) {
        // Post only the first top news item
        itemsToPost = [{ ...manualTopNews[0], type: "news" }];
      } else if (manualStories.length > 0) {
        // Post only the first top story
        itemsToPost = [{ ...manualStories[0], type: "story" }];
      }

      if (itemsToPost.length === 0) {
        alert("No top news or top story with valid URL to post. Please add a top news item or top story with a headline/title and link.");
        return;
      }

      let successCount = 0;
      let errorCount = 0;

      // Post each item via backend proxy (to avoid CORS issues)
      for (const item of itemsToPost) {
        try {
          const title = item.headline || item.title || "";
          const bodyText = item.body || item.description || "";

          // Build ProseMirror document structure
          const paragraphs = [];
          if (title) {
            paragraphs.push({
              type: "paragraph",
              content: [{ type: "text", text: title }],
            });
          }
          if (bodyText) {
            // Split body text into paragraphs by newlines
            const bodyLines = bodyText.split("\n").filter((line) => line.trim());
            bodyLines.forEach((line) => {
              paragraphs.push({
                type: "paragraph",
                content: [{ type: "text", text: line }],
              });
            });
          }
          
          // Ensure at least one paragraph
          if (paragraphs.length === 0) {
            paragraphs.push({
              type: "paragraph",
              content: [{ type: "text", text: " " }],
            });
          }

          const bodyJson = {
            type: "doc",
            attrs: { schemaVersion: "v1" },
            content: paragraphs,
          };

          // Call backend endpoint which proxies to Substack API
          const response = await fetch(apiRoutes.substack.postNote, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              hostname: substackHostname,
              sid: substackSid,
              url: item.url,
              bodyJson: bodyJson,
            }),
          });

          if (!response.ok) {
            let errorData;
            try {
              errorData = await response.json();
            } catch {
              errorData = { detail: await response.text() };
            }
            console.error(`Failed to post ${title} to Substack:`, errorData);
            errorCount++;
            continue;
          }

          const result = await response.json();
          if (result.success) {
            successCount++;
          } else {
            errorCount++;
          }
        } catch (error) {
          console.error(`Error posting ${item.headline || item.title} to Substack:`, error);
          errorCount++;
        }
      }

      if (successCount > 0) {
        alert(`Successfully posted ${successCount} item(s) to Substack${errorCount > 0 ? ` (${errorCount} failed)` : ""}`);
      } else {
        alert(`Failed to post items to Substack. Please check your SID and hostname, and ensure the items have valid URLs.`);
      }
    } catch (error) {
      console.error("Error posting to Substack:", error);
      alert("Failed to post to Substack. Please check the console for details.");
    } finally {
      setIsPostingToSubstack(false);
    }
  };

  return (
    <section className="workspace">
      <div className="workspace__column workspace__column--sidebar">
        <div className="panel form-panel">
          <div className="panel__header">
            <p className="app-shell__eyebrow">Template Inputs</p>
            <span className="panel__hint">Map directly to template tokens</span>
          </div>
          <div className="form-panel__grid">
            <label>
              Dub API Key
              <input
                name="dubApiKey"
                type="text"
                className="form-input"
                value={formState.dubApiKey || ""}
                onChange={handleInputChange}
                placeholder="dub_..."
              />
            </label>
            <label>
              Substack SID
              <input
                name="substackSid"
                type="text"
                className="form-input"
                value={formState.substackSid || ""}
                onChange={handleInputChange}
                placeholder="substack.sid value"
              />
            </label>
            <label>
              Date
              <input
                name="date"
                type="text"
                className="form-input"
                value={formState.date || ""}
                onChange={handleInputChange}
                placeholder="November 3rd, 2025"
              />
            </label>
            <label className="form-panel__full">
              Newsletter Intro
              <textarea
                name="intro"
                className="form-textarea"
                value={formState.intro || ""}
                onChange={handleInputChange}
                placeholder="Welcome back to Kalshi Column..."
              />
            </label>
            <label className="form-panel__full">
              Newsletter Outro
              <textarea
                name="outro"
                className="form-textarea"
                value={formState.outro || ""}
                onChange={handleInputChange}
                placeholder="That's all for today's Kalshi Column."
              />
            </label>
          </div>
          <div className="top-stories-editor" style={{ marginTop: "24px" }}>
            <div className="top-stories-editor__header">
              <p className="app-shell__eyebrow">Top News</p>
              <button type="button" className="pill-button" onClick={handleAddTopNews}>
                Add Top News
              </button>
            </div>
            {topNewsState.length === 0 ? (
              <div style={{ padding: "16px", textAlign: "center", color: "var(--text-secondary)", fontSize: "14px" }}>
                No top news items. Click "Add Top News" to add one.
              </div>
            ) : (
              topNewsState.map((news, index) => (
                <div key={`top-news-${index}`} className="top-story-card">
                  <div className="top-story-card__header">
                    <p>Top News {index + 1}</p>
                    {topNewsState.length > 1 && (
                      <button
                        type="button"
                        className="top-story-card__remove"
                        onClick={() => handleRemoveTopNews(index)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <label>
                    Image URL
                    <input
                      className="form-input"
                      value={news.imageUrl || ""}
                      onChange={(e) => handleTopNewsChange(index, "imageUrl", e.target.value)}
                      placeholder="https://i.ibb.co/..."
                    />
                  </label>
                  <label>
                    Title
                    <input
                      className="form-input"
                      value={news.title || ""}
                      onChange={(e) => handleTopNewsChange(index, "title", e.target.value)}
                      placeholder="Trump-Zohran Meeting Sparks Market Movement"
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      className="form-textarea"
                      value={news.description || ""}
                      onChange={(e) => handleTopNewsChange(index, "description", e.target.value)}
                      placeholder="Following the high-profile meeting..."
                    />
                  </label>
                  <label>
                    Link
                    <input
                      className="form-input"
                      value={news.link || ""}
                      onChange={(e) => handleTopNewsChange(index, "link", e.target.value)}
                      placeholder="https://kalshi.com/markets/..."
                    />
                  </label>
                </div>
              ))
            )}
          </div>
          <div className="top-stories-editor" style={{ marginTop: "24px" }}>
            <div className="top-stories-editor__header">
              <p className="app-shell__eyebrow">Top Stories</p>
              <button type="button" className="pill-button" onClick={handleAddTopStory}>
                Add Story
              </button>
            </div>
            {topStoriesState.map((story, index) => (
              <div key={`top-story-${index}`} className="top-story-card">
                <div className="top-story-card__header">
                  <p>Story {index + 1}</p>
                  {topStoriesState.length > 1 && (
                    <button
                      type="button"
                      className="top-story-card__remove"
                      onClick={() => handleRemoveTopStory(index)}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <label>
                  Headline
                  <input
                    className="form-input"
                    value={story.headline || ""}
                    onChange={(e) => handleTopStoryChange(index, "headline", e.target.value)}
                    placeholder="Shutdown end in sight?"
                  />
                </label>
                <label>
                  Body
                  <textarea
                    className="form-textarea"
                    value={story.body || ""}
                    onChange={(e) => handleTopStoryChange(index, "body", e.target.value)}
                    placeholder="With new bipartisan talks in the Senate..."
                  />
                </label>
                <label>
                  Link
                  <input
                    className="form-input"
                    value={story.link || ""}
                    onChange={(e) => handleTopStoryChange(index, "link", e.target.value)}
                    placeholder="https://kalshi.com/markets/..."
                  />
                </label>
              </div>
            ))}
          </div>
        </div>

        {categoryEntries.length === 0 ? (
          <div className="panel">
            <p>No menu data loaded yet.</p>
          </div>
        ) : (
          <div className="panel menu-browser">
            <div className="panel__header">
              <p className="app-shell__eyebrow">Market Library</p>
              <span className="panel__hint">
                {activeCategoryLabel} ({activeItems.length} entries)
              </span>
            </div>
            <div className="menu-browser__tabs">
              {categoryEntries.map(([category, entries]) => {
                const label = entries[0]?.label || category;
                const isActive = resolvedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    className={`menu-browser__tab ${isActive ? "menu-browser__tab--active" : ""}`}
                    onClick={() => setActiveCategory(category)}
                  >
                    {label}
                    <small>{entries.length}</small>
                  </button>
                );
              })}
            </div>
            <div className="menu-browser__list">
              {activeItems.map((entry) => {
                const isSelected = selections.includes(entry.id);
                const isWhaleMove = entry.category === "whale_moves";
                const whaleMoveTitles = formState.whaleMoveTitles || {};
                const currentTitle = isWhaleMove 
                  ? (whaleMoveTitles[entry.id] || entry.data?.title || "")
                  : (entry.data?.title || entry.data?.market);
                
                if (isWhaleMove) {
                  const originalTitle = entry.data?.title || "";
                  return (
                    <div
                      key={entry.id}
                      className={`menu-browser__item menu-browser__item--expanded ${
                        isSelected ? "menu-browser__item--selected" : ""
                      }`}
                      style={{ 
                        padding: "16px", 
                        border: "1px solid var(--border)", 
                        borderRadius: "8px", 
                        marginBottom: "12px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px"
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <label style={{ display: "block", marginBottom: "8px", fontSize: "12px", fontWeight: "600" }}>
                            Title
                            <input
                              type="text"
                              className="form-input"
                              value={currentTitle}
                              onChange={(e) => {
                                const titles = formState.whaleMoveTitles || {};
                                onFormChange?.("whaleMoveTitles", {
                                  ...titles,
                                  [entry.id]: e.target.value
                                });
                              }}
                              placeholder={originalTitle || "Enter title"}
                              onClick={(e) => e.stopPropagation()}
                              style={{ marginTop: "4px" }}
                            />
                          </label>
                          <div style={{ marginTop: "12px", fontSize: "12px", color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: "4px" }}>
                            <div><strong>Original Title:</strong> {originalTitle || "—"}</div>
                            <div><strong>Market:</strong> {entry.data?.market || "—"}</div>
                            {entry.data?.event && entry.data.event !== entry.data?.market && (
                              <div><strong>Event:</strong> {entry.data.event}</div>
                            )}
                            <div><strong>Amount:</strong> {formatCurrency(entry.data?.amount)}</div>
                            <div style={{ wordBreak: "break-word", overflowWrap: "break-word" }}>
                              <strong>User:</strong> {entry.data?.user_name || "Anonymous"}
                            </div>
                            <div style={{ marginTop: "4px", fontSize: "11px", color: "var(--text-tertiary)", wordBreak: "break-all", overflowWrap: "break-word" }}>
                              {entry.url}
                            </div>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelection?.(entry.id)}
                          className="menu-browser__checkbox"
                          style={{ marginTop: "0" }}
                        />
                      </div>
                    </div>
                  );
                }
                
                return (
                  <label
                    key={entry.id}
                    className={`menu-browser__item ${
                      isSelected ? "menu-browser__item--selected" : ""
                    }`}
                  >
                    <div className="menu-browser__item-content">
                      <p className="menu-browser__item-title">
                        {entry.data?.title || entry.data?.market}
                      </p>
                      <p className="menu-browser__item-meta">{entry.url}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelection?.(entry.id)}
                      className="menu-browser__checkbox"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Top Comments Section */}
        <div className="panel" style={{ marginTop: "24px" }}>
          <div className="panel__header">
            <p className="app-shell__eyebrow">Top Comments</p>
            <button
              type="button"
              onClick={handleAddTopComment}
              className="button button--small"
            >
              + Add Comment
            </button>
          </div>
          <div className="form-panel__grid">
            {topCommentsState.map((comment, index) => (
              <div key={`top-comment-${index}`} style={{ gridColumn: "1 / -1", padding: "16px", border: "1px solid var(--border)", borderRadius: "8px", marginBottom: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <span style={{ fontSize: "14px", fontWeight: "600" }}>Comment #{index + 1}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTopComment(index)}
                    className="button button--small button--danger"
                  >
                    Remove
                  </button>
                </div>
                <label>
                  Image URL
                  <input
                    type="text"
                    className="form-input"
                    value={comment.imageUrl || ""}
                    onChange={(e) => handleTopCommentChange(index, "imageUrl", e.target.value)}
                    placeholder="https://example.com/image.jpg"
                  />
                </label>
                <label>
                  Market URL
                  <input
                    type="text"
                    className="form-input"
                    value={comment.marketUrl || ""}
                    onChange={(e) => handleTopCommentChange(index, "marketUrl", e.target.value)}
                    placeholder="https://kalshi.com/markets/..."
                  />
                </label>
              </div>
            ))}
            {topCommentsState.length === 0 && (
              <p style={{ gridColumn: "1 / -1", textAlign: "center", color: "var(--text-secondary)", padding: "24px" }}>
                No comments added. Click "Add Comment" to add one.
              </p>
            )}
          </div>
        </div>

        {/* Last Word Section */}
        <div className="panel" style={{ marginTop: "24px" }}>
          <div className="panel__header">
            <p className="app-shell__eyebrow">Last Word</p>
            <button
              type="button"
              onClick={handleAddLastWord}
              className="button button--small"
            >
              + Add Last Word
            </button>
          </div>
          <div className="form-panel__grid">
            {lastWordState.map((item, index) => (
              <div key={`last-word-${index}`} style={{ gridColumn: "1 / -1", padding: "16px", border: "1px solid var(--border)", borderRadius: "8px", marginBottom: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <span style={{ fontSize: "14px", fontWeight: "600" }}>Last Word #{index + 1}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveLastWord(index)}
                    className="button button--small button--danger"
                  >
                    Remove
                  </button>
                </div>
                <label>
                  Image URL
                  <input
                    type="text"
                    className="form-input"
                    value={item.imageUrl || ""}
                    onChange={(e) => handleLastWordChange(index, "imageUrl", e.target.value)}
                    placeholder="https://example.com/image.jpg"
                  />
                </label>
                <label>
                  Title
                  <input
                    type="text"
                    className="form-input"
                    value={item.title || ""}
                    onChange={(e) => handleLastWordChange(index, "title", e.target.value)}
                    placeholder="Last Word Headline"
                  />
                </label>
                <label>
                  Description
                  <textarea
                    className="form-textarea"
                    value={item.description || ""}
                    onChange={(e) => handleLastWordChange(index, "description", e.target.value)}
                    placeholder="Last word description goes here..."
                  />
                </label>
                <label>
                  Link
                  <input
                    type="text"
                    className="form-input"
                    value={item.link || ""}
                    onChange={(e) => handleLastWordChange(index, "link", e.target.value)}
                    placeholder="https://kalshi.com/markets/..."
                  />
                </label>
              </div>
            ))}
            {lastWordState.length === 0 && (
              <p style={{ gridColumn: "1 / -1", textAlign: "center", color: "var(--text-secondary)", padding: "24px" }}>
                No last word added. Click "Add Last Word" to add one.
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="workspace__column workspace__column--preview">
        <div className="panel preview-panel">
          <header className="preview-panel__header">
            <p className="app-shell__eyebrow">Draft Preview</p>
            <span className="preview-panel__badge">HTML</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="preview-panel__rerender"
                onClick={handlePostToSubstack}
                disabled={isPostingToSubstack}
              >
                {isPostingToSubstack ? "Posting..." : "Post to Substack"}
              </button>
              <button
                type="button"
                className="preview-panel__rerender"
                onClick={handleDownload}
                disabled={!previewHtml || isDownloading}
              >
                {isDownloading ? "Downloading..." : "Download HTML"}
              </button>
            </div>
          </header>
          <div className="preview-panel__body">
            {templateError && <p className="gate__error">{templateError}</p>}
            {templateHtml ? (
              <>
                {previewHtml && (
                  <iframe
                    ref={previewIframeRef}
                    className="template-preview-iframe"
                    title="Newsletter Preview"
                    sandbox="allow-same-origin"
                  />
                )}
                {!previewHtml && (
                  <p className="preview-intro">Rendering preview...</p>
                )}
              </>
            ) : (
              <p className="preview-intro">
                Upload an index.html template to see the live preview here.
                <button className="link-button" type="button" onClick={onRefreshTemplate}>
                  Refresh template
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default Home;
